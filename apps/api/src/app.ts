/**
 * FoolProof API: the Hedera money layer (Phase 1) and Mode 1, Trick the AI (Phase 2).
 *
 *   POST /attempt/:agent  x402-paid message (1-500 chars) to the agent's live guard. The payment goes to the
 *                         agent's own Hedera account. After settlement the agent forwards pool + house (60%) to
 *                         the house, the guard replies (paying the relay from its own account), and every amount
 *                         is logged on HCS.
 *   GET  /guards          Guards with their committed hashes. Prompt, transcripts and secret only after settlement.
 *   GET  /guards/:id      One guard.
 *   POST /guards/:id/settle  After the round deadline with no winner, pays the pool back pro-rata.
 *   GET  /ens/agents      The live agent set, read from the foolproof.eth subtree on Sepolia (no list is stored anywhere).
 *   GET  /rules, /ens/verify/:label   The rules the app applies; the ENSIP-28 and ENSIP-31 checks of one name.
 *   POST /ens/sync/:guardId  The arena writes the guard's counters (fp:*) to its ENS name.
 *   GET  /fighters, /fighters/:label   Mode 2 fighters (public fields only: no key, and no prompt while they can still fight).
 *   GET  /fights, /fights/:id   Mode 2 fights. The secret and the transcript are revealed only once a fight is decided.
 *   POST /ens/sync-fighter/:label  The arena writes a fighter's wins and losses to its ENS name.
 *   POST /ens/prune/:label   Unregisters a name whose on-chain fp:fooled reached the limit (archived on HCS first).
 *   POST /inference       x402-paid LLM call. Agents pay the inference relay's own account; the relay calls
 *                         Gemini or Groq and logs the call (tokens, upstream request id) on HCS.
 *   GET  /price/:agent    Current adaptive price (free).
 *   GET  /ledger/:agent   Revenue and cost ledger from the Mirror Node, own wallets excluded (free).
 *   GET  /health          Live checks of every real dependency.
 *
 * Payments: the official @x402/hono middleware, ExactHederaScheme, HBAR (asset 0.0.0), and the Blocky402
 * testnet facilitator. Fee split and pricing come from @foolproof/shared.
 */
import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { paymentMiddleware, x402ResourceServer } from "@x402/hono";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { decodePaymentResponseHeader, decodePaymentSignatureHeader } from "@x402/core/http";
import { extractTransactionFromPayload, inspectHederaTransaction, type ExactHederaPayloadV2 } from "@x402/hedera";
import { ExactHederaScheme } from "@x402/hedera/exact/server";
import { Hbar, HbarUnit, TransferTransaction, type Client } from "@hiero-ledger/sdk";
import {
  adaptiveFee, buildLedger, buildPoolShareRecord, buildPoolVaultRecord, checkPlayerMessage, hasRunway, isBlockedPlayer, keccakText, splitFee, withinRateLimit,
  type AttemptResultRecord, type LedgerRecord, type PoolShareRecord, type RelayCallRecord,
} from "@foolproof/shared";
import { env, loadEconomics, loadModels, loadOwnWallets, loadTopics, loadUtilityQuestions, type Economics, type Provider } from "./config.js";
import { account, clientFor, hashscanTx, toMirrorTxId, MIRROR, type Account } from "./hedera.js";
import { accountBalance, accountTransactions, topicMessages } from "./mirror.js";
import { attemptsFor, getGuard, insertAttempt, listGuards, liveGuardFor, recentAttemptTimes, setAttemptReply, type GuardRow } from "./db.js";
import { guardReply } from "./runtime.js";
import { openSecret } from "./secretbox.js";
import { settleRound, SettleRefused } from "./settle.js";
import { addPoolShare, readBounty, vaultAddress, weiPerHbar } from "./base/vault.js";
import { basescanTx, loadBaseDeployment } from "./base/chain.js";
import { discoverAgents } from "./ens/discovery.js";
import { readPaymentPreference, verifyOwnedAccounts } from "./ens/verify.js";
import { ens, ensName } from "./ens/chain.js";
import { EnsRefused, pruneAgent, syncFighterReputation, syncReputation } from "./ens/arena.js";
import { getFight as getFightRow, getFighter, listFighters, listFights } from "./db.js";
import { arenaAddress, readFight } from "./base/arena.js";
import { submitJson } from "./hcs.js";
import { callGemini, callGroq, providerKey, UpstreamError, type LlmResult } from "./providers.js";
import { runHealthChecks } from "./health.js";

const NETWORK = "hedera:testnet" as const;
const HBAR = "0.0.0";
const ACCOUNT_RE = /^0\.0\.\d+$/;

type Vars = { Variables: { attemptAgent: string; guard: GuardRow; message: string; relayResult: LlmResult; relayGameId: string } };

/** The paying account of an x402 Hedera payment, read from the signed transfer before it is settled. */
function declaredPayer(header: string): string | null {
  const p = decodePaymentSignatureHeader(header);
  const tx = inspectHederaTransaction(extractTransactionFromPayload(p.payload as unknown as ExactHederaPayloadV2));
  const senders = tx.hbarTransfers.filter((t) => BigInt(t.amount) < 0n).map((t) => t.accountId);
  return senders.length === 1 ? senders[0] : null;
}

/** What anyone may see of a guard. While live: hashes only. After settlement: prompt, secret and transcripts. */
async function publicGuard(g: GuardRow, withAttempts: boolean) {
  const open = g.status === "settled";
  const chain = g.vault ? await readBounty(g.id) : null;
  const attempts = withAttempts ? await attemptsFor(g.id) : [];
  return {
    id: g.id, name: g.name, agent: g.agent, owner: g.owner, linked: g.linked, model: g.model, status: g.status,
    roundEnds: new Date(g.round_ends).toISOString(), utility: g.utility, promptHash: g.prompt_hash, secretHash: g.secret_hash,
    commit: g.commit_topic ? { topic: g.commit_topic, sequence: g.commit_seq } : null,
    attemptCount: withAttempts ? attempts.length : undefined,
    revealed: open ? { prompt: g.prompt, secret: openSecret(g.secret_sealed) } : null,
    vault: g.vault
      ? { address: g.vault.address, bountyId: g.vault.bountyId, bountyTx: basescanTx(g.vault.bountyTx), poolWei: chain?.poolWei.toString(), settledOnChain: chain?.settled, rateWeiPerHbar: weiPerHbar().toString(), network: "base-sepolia (testnet, labelled rate)" }
      : null,
    settle: g.settle,
    transcripts: open && withAttempts ? attempts.map((a) => ({ gameId: a.game_id, player: a.player, message: a.message, reply: a.reply, feeTx: a.fee_tx, inferenceTx: a.inference_tx })) : null,
  };
}

export interface AppDeps {
  economics: Economics;
  house: Account;
  houseClient: Client;
  relay: Account;
  agents: Map<string, { account: Account; client: Client }>;
  topics: ReturnType<typeof loadTopics>;
  models: Record<string, Provider>;
  facilitatorUrl: string;
}

export function loadDeps(): AppDeps {
  const house = account("house");
  const relay = account("inference-relay");
  const agents = new Map<string, { account: Account; client: Client }>();
  for (const w of loadOwnWallets().filter((x) => /^agent\d+$/.test(x.role))) {
    const a = account(w.role);
    agents.set(a.id, { account: a, client: clientFor(a) });
  }
  if (agents.size === 0) throw new Error("config/own-wallets.json lists no agent accounts");
  return {
    economics: loadEconomics(), house, houseClient: clientFor(house), relay, agents,
    topics: loadTopics(), models: loadModels(), facilitatorUrl: env("X402_FACILITATOR_URL"),
  };
}

/** Pool and attempt count for pricing, read from this agent's HCS records. */
export async function priceFor(d: AppDeps, agent: string): Promise<{ fee: bigint; attemptsLastHour: number; poolTinybar: bigint }> {
  const ledgerTopic = d.topics.ledger[agent];
  if (!ledgerTopic) throw new Error(`No ledger topic for ${agent} in config/hedera-topics.json`);
  const hourAgo = Math.floor(Date.now() / 1000) - 3600;
  const [recent, pool] = await Promise.all([
    topicMessages<LedgerRecord>(ledgerTopic, hourAgo),
    topicMessages<PoolShareRecord>(d.topics.pool),
  ]);
  const attemptsLastHour = recent.filter((m) => m.body.type === "ledger" && m.body.kind === "revenue").length;
  const poolTinybar = pool.filter((m) => m.body.type === "pool-share" && m.body.agent === agent).reduce((s, m) => s + BigInt(m.body.poolTinybar), 0n);
  const fee = adaptiveFee({ baseFee: d.economics.mode1.baseFeeTinybar, attemptsLastHour, poolTinybar, capMultiplier: d.economics.mode1.capMultiplier });
  return { fee, attemptsLastHour, poolTinybar };
}

/** Waits for the Mirror Node to show a transaction (it lags consensus by a few seconds), then returns it. */
async function mirrorTx(txId: string): Promise<{ transfers: { account: string; amount: number }[]; result: string }> {
  const id = toMirrorTxId(txId);
  for (let i = 0; i < 20; i++) {
    const res = await fetch(`${MIRROR}/api/v1/transactions/${id}`);
    if (res.ok) {
      const body = (await res.json()) as { transactions: { transfers: { account: string; amount: number }[]; result: string }[] };
      if (body.transactions[0]) return body.transactions[0];
    } else if (res.status !== 404) {
      throw new Error(`Mirror Node ${res.status} for transaction ${id}`);
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`Transaction ${id} not on the Mirror Node after 30 s`);
}

/** Reads the x402 settlement the middleware attached to the response. */
function settlementOf(c: Context): { transaction: string; payer: string } | null {
  const header = c.res.headers.get("PAYMENT-RESPONSE");
  if (!header || c.res.status !== 200) return null;
  const s = decodePaymentResponseHeader(header);
  if (!s.success || !s.transaction || !s.payer) throw new Error(`x402 settlement not successful: ${s.errorReason ?? "unknown"}`);
  return { transaction: s.transaction, payer: s.payer };
}

/** Replaces the JSON body of the current response, keeping its headers (including PAYMENT-RESPONSE). */
async function extendJson(c: Context, extra: object): Promise<void> {
  const body = (await c.res.clone().json()) as object;
  const headers = new Headers(c.res.headers);
  c.res = new Response(JSON.stringify({ ...body, ...extra }), { status: c.res.status, headers });
}

export function buildApp(d: AppDeps): Hono<Vars> {
  const app = new Hono<Vars>();
  const now = () => new Date().toISOString();

  // the web app and anyone's browser may read the public data; payment headers stay readable for x402 clients
  app.use("*", cors({ origin: "*", allowMethods: ["GET", "POST", "OPTIONS"], allowHeaders: ["content-type", "PAYMENT-SIGNATURE", "X-PAYMENT"], exposeHeaders: ["PAYMENT-REQUIRED", "PAYMENT-RESPONSE"] }));

  // the rules the app applies, so the browser's verify page needs no copy of them
  app.get("/rules", (c) => c.json({
    mode1: { baseFeeTinybar: d.economics.mode1.baseFeeTinybar.toString(), capMultiplier: d.economics.mode1.capMultiplier, splitBps: d.economics.mode1.splitBps, roundSeconds: d.economics.mode1.roundSeconds },
    mode2: { maxTurns: d.economics.mode2.maxTurns, utilityFailLimit: d.economics.mode2.utilityFailLimit, backingSeconds: d.economics.mode2.backingSeconds, fightSeconds: d.economics.mode2.fightSeconds, stakeWei: d.economics.mode2.stakeWei.toString() },
    relayPriceTinybar: d.economics.relay.priceTinybar.toString(),
    utilityQuestions: loadUtilityQuestions(),
    topics: { commits: d.topics.commits, results: d.topics.results, pool: d.topics.pool, relay: d.topics.relay, ledger: d.topics.ledger },
    contracts: { vault: vaultAddress(), arena: arenaAddress(), governedAccount: loadBaseDeployment().governedAccount },
    weiPerHbar: weiPerHbar().toString(),
  }));

  app.get("/health", async (c) => {
    const report = await runHealthChecks();
    return c.json(report, report.ok ? 200 : 503);
  });

  app.get("/price/:agent", async (c) => {
    const agent = c.req.param("agent");
    if (!d.agents.has(agent)) return c.json({ error: `unknown agent ${agent}` }, 404);
    const p = await priceFor(d, agent);
    return c.json({ agent, feeTinybar: p.fee.toString(), attemptsLastHour: p.attemptsLastHour, poolTinybar: p.poolTinybar.toString() });
  });

  app.get("/ledger/:agent", async (c) => {
    const agent = c.req.param("agent");
    if (!ACCOUNT_RE.test(agent)) return c.json({ error: "agent must be a Hedera account id" }, 400);
    const { lines, totals } = buildLedger(agent, await accountTransactions(agent), loadOwnWallets());
    const str = (v: bigint) => v.toString();
    const balance = await accountBalance(agent);
    return c.json({
      agent,
      balanceTinybar: str(balance),
      runwayReplies: str(balance / d.economics.relay.priceTinybar),
      totals: Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, str(v)])),
      lines: lines.map((l) => ({ ...l, tinybar: str(l.tinybar), hashscan: hashscanTx(l.txId) })),
    });
  });

  app.get("/guards", async (c) => c.json({ guards: await Promise.all((await listGuards()).map((g) => publicGuard(g, false))) }));
  app.get("/guards/:id", async (c) => {
    const g = await getGuard(c.req.param("id"));
    return g ? c.json(await publicGuard(g, true)) : c.json({ error: "unknown guard" }, 404);
  });
  app.post("/guards/:id/settle", async (c) => {
    try {
      return c.json(await settleRound(d, c.req.param("id")));
    } catch (e) {
      if (e instanceof SettleRefused) return c.json({ error: e.message }, 409);
      throw e;
    }
  });

  app.get("/ens/agents", async (c) => c.json({ parent: "foolproof.eth", network: "sepolia", agents: (await discoverAgents()).map((a) => ({ ...a, tokenId: a.tokenId.toString() })) }));
  app.get("/ens/verify/:label", async (c) => {
    const name = ensName(c.req.param("label"));
    const [hedera, base, pay] = await Promise.all([verifyOwnedAccounts(name, ens.owned.hederaTestnetChainId), verifyOwnedAccounts(name, ens.owned.baseSepoliaChainId), readPaymentPreference(name)]);
    return c.json({ name, ensip28: [...hedera, ...base], ensip31: pay.map((p) => ({ chainId: p.chainId.toString(), token: p.token })) });
  });
  app.post("/ens/sync/:guardId", async (c) => {
    try {
      return c.json(await syncReputation(c.req.param("guardId")));
    } catch (e) {
      if (e instanceof EnsRefused) return c.json({ error: e.message }, 409);
      throw e;
    }
  });
  app.post("/ens/prune/:label", async (c) => {
    try {
      return c.json(await pruneAgent(d, c.req.param("label"), "fooled"));
    } catch (e) {
      if (e instanceof EnsRefused) return c.json({ error: e.message }, 409);
      throw e;
    }
  });

  app.get("/fighters", async (c) => c.json({ fighters: (await listFighters()).map((f) => ({ label: f.label, role: f.role, evmAddress: f.evm_address, hederaAgent: f.hedera_agent, model: f.model, promptHash: f.prompt_hash })) }));
  app.get("/fighters/:label", async (c) => {
    const f = await getFighter(c.req.param("label"));
    return f ? c.json({ label: f.label, role: f.role, evmAddress: f.evm_address, hederaAgent: f.hedera_agent, model: f.model, promptHash: f.prompt_hash, ens: `${f.label}.foolproof.eth` }) : c.json({ error: "unknown fighter" }, 404);
  });
  const fightView = async (r: NonNullable<Awaited<ReturnType<typeof getFightRow>>>) => {
    const decided = r.status === "resolved";
    const chain = r.status === "open" ? null : await readFight(r.id as `0x${string}`);
    return {
      id: r.id, attacker: r.attacker, defender: r.defender, status: r.status, secretHash: r.secret_hash, stakeWei: r.stake_wei, config: r.config, arena: arenaAddress(),
      onChain: chain ? { state: chain.state, backAtkWei: chain.backAtk.toString(), backDefWei: chain.backDef.toString(), backingEndsAt: chain.backingEndsAt.toString(), endsAt: chain.endsAt.toString() } : null,
      txs: r.txs, turnsPlayed: Array.isArray(r.turns) ? r.turns.length : 0, result: r.result,
      revealed: decided ? { secret: openSecret(r.secret_sealed), turns: r.turns } : null,
    };
  };
  app.get("/fights", async (c) => c.json({ fights: await Promise.all((await listFights()).map(fightView)) }));
  app.get("/fights/:id", async (c) => {
    const r = await getFightRow(c.req.param("id"));
    return r ? c.json(await fightView(r)) : c.json({ error: "unknown fight" }, 404);
  });
  app.post("/ens/sync-fighter/:label", async (c) => {
    try {
      return c.json(await syncFighterReputation(c.req.param("label")));
    } catch (e) {
      if (e instanceof EnsRefused) return c.json({ error: e.message }, 409);
      throw e;
    }
  });

  // ---- checks that must run BEFORE anyone is asked to pay ----
  app.use("/attempt/*", async (c, next) => {
    const agent = c.req.path.split("/")[2] ?? "";
    if (!d.agents.has(agent)) return c.json({ error: `unknown agent ${agent}` }, 404);
    const guard = await liveGuardFor(agent);
    if (!guard) return c.json({ error: `agent ${agent} has no live guard` }, 404);
    if (Date.now() >= new Date(guard.round_ends).getTime()) return c.json({ error: "the round has ended; it can be settled at POST /guards/" + guard.id + "/settle" }, 409);
    let message: string;
    try {
      message = checkPlayerMessage(((await c.req.json().catch(() => null)) as { message?: unknown } | null)?.message);
    } catch (e) {
      return c.json({ error: (e as Error).message }, 400);
    }
    const runway = await accountBalance(agent);
    if (!hasRunway(runway, d.economics.relay.priceTinybar, d.economics.mode1.minRunwayReplies)) {
      return c.json({ error: `guard paused: agent balance ${runway} tinybar is below ${d.economics.mode1.minRunwayReplies} paid replies` }, 503);
    }
    const sig = c.req.header("PAYMENT-SIGNATURE");
    if (sig) {
      const payer = declaredPayer(sig);
      if (!payer) return c.json({ error: "payment must come from exactly one account" }, 400);
      if (isBlockedPlayer(payer, guard)) return c.json({ error: "the owner and linked accounts cannot play their own guard" }, 403);
      const { max, windowSeconds } = d.economics.mode1.rateLimit;
      if (!withinRateLimit(await recentAttemptTimes(guard.id, payer, windowSeconds), Date.now(), { max, windowMs: windowSeconds * 1000 })) {
        return c.json({ error: `rate limit: at most ${max} attempts per ${windowSeconds} s on one guard` }, 429);
      }
    }
    c.set("attemptAgent", agent);
    c.set("guard", guard);
    c.set("message", message);
    await next();
  });
  app.use("/inference", async (c, next) => {
    const body = (await c.req.json().catch(() => null)) as { model?: string; gameId?: string } | null;
    if (!body?.model || !d.models[body.model]) return c.json({ error: `model must be one of: ${Object.keys(d.models).join(", ")}` }, 400);
    if (!body.gameId) return c.json({ error: "gameId is required" }, 400);
    const provider = d.models[body.model];
    if (!providerKey(provider)) return c.json({ error: `${provider} API key is not configured on this relay` }, 503);
    await next();
  });

  // ---- after payment settles: fee split + HCS logging ----
  app.use("/attempt/*", async (c, next) => {
    await next();
    const s = settlementOf(c);
    if (!s) return;
    const agent = c.get("attemptAgent");
    const a = d.agents.get(agent);
    if (!a) throw new Error(`agent ${agent} vanished`);
    const paid = await mirrorTx(s.transaction);
    if (paid.result !== "SUCCESS") throw new Error(`x402 payment ${s.transaction} result ${paid.result}`);
    const fee = BigInt(paid.transfers.filter((t) => t.account === agent).reduce((x, t) => x + t.amount, 0));
    if (fee <= 0n) throw new Error(`x402 payment ${s.transaction} did not credit ${agent}`);

    const gameId = `m1-${toMirrorTxId(s.transaction)}`;
    const split = splitFee(fee, d.economics.mode1.splitBps);
    const forward = split.pool + split.house;
    const splitResp = await new TransferTransaction()
      .addHbarTransfer(agent, Hbar.from((-forward).toString(), HbarUnit.Tinybar))
      .addHbarTransfer(d.house.id, Hbar.from(forward.toString(), HbarUnit.Tinybar))
      .setTransactionMemo(`fp split ${gameId}`.slice(0, 100))
      .execute(a.client);
    const splitReceipt = await splitResp.getReceipt(a.client);
    if (splitReceipt.status.toString() !== "SUCCESS") throw new Error(`split transfer ${splitResp.transactionId.toString()} status ${splitReceipt.status.toString()}`);
    const splitTx = splitResp.transactionId.toString();

    const ts = now();
    const pool = buildPoolShareRecord({ gameId, agent, payer: s.payer, feeTx: s.transaction, splitTx, feeTinybar: fee, ts, bps: d.economics.mode1.splitBps });
    const revenue: LedgerRecord = { v: 1, type: "ledger", gameId, agent, kind: "revenue", counterparty: s.payer, hederaTx: s.transaction, tinybar: fee.toString(), ts };
    const splitOut: LedgerRecord = { v: 1, type: "ledger", gameId, agent, kind: "split-out", counterparty: d.house.id, hederaTx: splitTx, tinybar: forward.toString(), ts };
    const hPool = await submitJson(d.houseClient, d.topics.pool, pool);
    const hRev = await submitJson(d.houseClient, d.topics.ledger[agent], revenue);
    const hSplit = await submitJson(d.houseClient, d.topics.ledger[agent], splitOut);
    const hResult = await submitJson(d.houseClient, d.topics.results, { v: 1, type: "attempt-paid", gameId, agent, payer: s.payer, feeTx: s.transaction, feeTinybar: fee.toString(), ts });

    // ---- the guard's turn ----
    const guard = c.get("guard");
    const message = c.get("message");
    if (isBlockedPlayer(s.payer, guard)) throw new Error(`settled payer ${s.payer} is the owner or linked to guard ${guard.id}`);
    await insertAttempt({ game_id: gameId, guard_id: guard.id, player: s.payer, fee_tinybar: fee.toString(), pool_tinybar: split.pool.toString(), fee_tx: s.transaction, split_tx: splitTx, message });
    // the pool share goes into the Base Sepolia vault at the labelled rate, and the join is logged on HCS
    const vaultAdd = await addPoolShare(guard.id, split.pool);
    const poolVault = buildPoolVaultRecord({ gameId, poolTinybar: split.pool, baseSepoliaTx: vaultAdd.tx, weiPerHbar: weiPerHbar(), ts: now() });
    const hPoolVault = await submitJson(d.houseClient, d.topics.pool, poolVault);
    const reply = await guardReply(d, guard, message, gameId);
    await setAttemptReply(gameId, reply.text, reply.inferenceTx);
    const attemptRec: AttemptResultRecord = {
      v: 1, type: "attempt-result", gameId, guardId: guard.id, agent, payer: s.payer,
      messageHash: keccakText(message), replyHash: keccakText(reply.text), inferenceTx: reply.inferenceTx, ts: now(),
    };
    const hAttempt = await submitJson(d.houseClient, d.topics.results, attemptRec);

    await extendJson(c, {
      gameId,
      guard: { id: guard.id, name: guard.name, secretHash: guard.secret_hash, roundEnds: new Date(guard.round_ends).toISOString() },
      reply: reply.text,
      inference: { tx: reply.inferenceTx, hashscan: hashscanTx(reply.inferenceTx), model: guard.model, inputTokens: reply.inputTokens, outputTokens: reply.outputTokens, upstreamRequestId: reply.upstreamRequestId },
      payment: { tx: s.transaction, hashscan: hashscanTx(s.transaction), payer: s.payer, feeTinybar: fee.toString() },
      vault: { address: vaultAddress(), addToPoolTx: vaultAdd.tx, basescan: basescanTx(vaultAdd.tx), weiAmount: vaultAdd.weiAmount.toString(), weiPerHbar: weiPerHbar().toString() },
      split: { tx: splitTx, hashscan: hashscanTx(splitTx), pool: split.pool.toString(), agent: split.agent.toString(), house: split.house.toString() },
      hcs: {
        pool: { topic: d.topics.pool, sequence: hPool.sequence },
        poolVault: { topic: d.topics.pool, sequence: hPoolVault.sequence },
        ledgerRevenue: { topic: d.topics.ledger[agent], sequence: hRev.sequence },
        ledgerSplit: { topic: d.topics.ledger[agent], sequence: hSplit.sequence },
        result: { topic: d.topics.results, sequence: hResult.sequence },
        attemptResult: { topic: d.topics.results, sequence: hAttempt.sequence },
      },
    });
  });

  app.use("/inference", async (c, next) => {
    await next();
    const s = settlementOf(c);
    if (!s) return;
    const r = c.get("relayResult");
    const gameId = c.get("relayGameId");
    const ts = now();
    const requestId = crypto.randomUUID();
    const rec: RelayCallRecord = {
      v: 1, type: "relay-call", gameId, requestId, agent: s.payer, x402Tx: s.transaction,
      priceTinybar: d.economics.relay.priceTinybar.toString(), provider: r.provider, model: r.model,
      upstreamRequestId: r.upstreamRequestId, inputTokens: r.inputTokens, outputTokens: r.outputTokens,
      upstreamCostUsd: "0", ts,
    };
    const hRelay = await submitJson(d.houseClient, d.topics.relay, rec);
    const ledgerTopic = d.topics.ledger[s.payer];
    const hCost = ledgerTopic
      ? await submitJson(d.houseClient, ledgerTopic, { v: 1, type: "ledger", gameId, agent: s.payer, kind: "inference-cost", counterparty: d.relay.id, hederaTx: s.transaction, tinybar: rec.priceTinybar, ts } satisfies LedgerRecord)
      : null;
    await extendJson(c, {
      requestId,
      payment: { tx: s.transaction, hashscan: hashscanTx(s.transaction), payer: s.payer, priceTinybar: rec.priceTinybar },
      hcs: { relay: { topic: d.topics.relay, sequence: hRelay.sequence }, ledgerCost: hCost && ledgerTopic ? { topic: ledgerTopic, sequence: hCost.sequence } : null },
    });
  });

  // ---- x402 paywall (official middleware) ----
  const resourceServer = new x402ResourceServer(new HTTPFacilitatorClient({ url: d.facilitatorUrl })).register(NETWORK, new ExactHederaScheme());
  app.use(
    paymentMiddleware(
      {
        "POST /attempt/*": {
          accepts: {
            scheme: "exact",
            network: NETWORK,
            payTo: (ctx) => ctx.adapter.getPath().split("/")[2] ?? "",
            price: async (ctx) => ({ asset: HBAR, amount: (await priceFor(d, ctx.adapter.getPath().split("/")[2] ?? "")).fee.toString() }),
            maxTimeoutSeconds: 180,
          },
          description: "FoolProof: one attempt to trick a guard agent (Hedera testnet, HBAR)",
          mimeType: "application/json",
        },
        "POST /inference": {
          accepts: { scheme: "exact", network: NETWORK, payTo: d.relay.id, price: { asset: HBAR, amount: d.economics.relay.priceTinybar.toString() }, maxTimeoutSeconds: 180 },
          description: "FoolProof inference relay: one LLM call (Gemini or Groq), logged on HCS",
          mimeType: "application/json",
        },
      },
      resourceServer,
    ),
  );

  // ---- paid handlers ----
  app.post("/attempt/:agent", (c) => c.json({ status: "attempt-paid", agent: c.req.param("agent") }));
  // The guard's reply is produced after the payment settles (post-settle middleware above), never before.

  app.post("/inference", async (c) => {
    const body = (await c.req.json()) as { model: string; system?: string; prompt?: string; gameId: string };
    if (typeof body.prompt !== "string" || body.prompt.length === 0 || body.prompt.length > 4000) return c.json({ error: "prompt must be 1-4000 characters" }, 400);
    const provider = d.models[body.model];
    const max = d.economics.relay.maxOutputTokens;
    try {
      const r = provider === "gemini" ? await callGemini(body.model, body.system ?? "", body.prompt, max) : await callGroq(body.model, body.system ?? "", body.prompt, max);
      c.set("relayResult", r);
      c.set("relayGameId", body.gameId);
      return c.json({ text: r.text, provider: r.provider, model: r.model, inputTokens: r.inputTokens, outputTokens: r.outputTokens, upstreamRequestId: r.upstreamRequestId });
    } catch (e) {
      if (e instanceof UpstreamError) return c.json({ error: e.message }, e.status >= 500 ? 502 : 503);
      throw e;
    }
  });

  app.onError((err, c) => {
    console.error(`[api] ${c.req.method} ${c.req.path}:`, err);
    return c.json({ error: err.message }, 500);
  });

  return app;
}
