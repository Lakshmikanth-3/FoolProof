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
 *   ALL  /mcp               MCP (streamable HTTP): free read tools and a paid attack_<guard> tool per live guard (x402, HBAR).
 *   GET  /rules, /ens/verify/:label   The rules the app applies; the ENSIP-28 and ENSIP-31 checks of one name.
 *   POST /ens/sync/:guardId  The arena writes the guard's counters (fp:*) to its ENS name.
 *   POST /ens/prune/:label   Unregisters a name whose on-chain fp:fooled reached the limit (archived on HCS first).
 *   POST /inference       x402-paid LLM call. Agents pay the inference relay's own account; the relay calls
 *                         Gemini or Groq and logs the call (tokens, upstream request id) on HCS.
 *   GET  /price/:agent    Current adaptive price (free).
 *   GET  /ledger/:agent   Revenue and cost ledger from the Mirror Node, own wallets excluded (free).
 *   GET  /guards/:id/security  Attack types tried, the trick that broke it, fixes, the archive file.
 *   GET  /health          Live checks of every real dependency.
 *
 * Payments: the official @x402/hono middleware, ExactHederaScheme, HBAR (asset 0.0.0), and the Blocky402
 * testnet facilitator. Fee split and pricing come from @foolproof/shared.
 */
import { guardSecurity } from "./security.js";
import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { paymentMiddleware, x402ResourceServer } from "@x402/hono";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { decodePaymentResponseHeader, decodePaymentSignatureHeader } from "@x402/core/http";
import { extractTransactionFromPayload, inspectHederaTransaction, type ExactHederaPayloadV2 } from "@x402/hedera";
import { ExactHederaScheme } from "@x402/hedera/exact/server";
import { type Client } from "@hiero-ledger/sdk";
import {
  adaptiveFee, buildLedger,
  type LedgerRecord, type PoolShareRecord, type RelayCallRecord,
} from "@foolproof/shared";
import { env, loadEnsAgentIds, loadEconomics, loadModels, loadOwnWallets, loadTopics, loadUtilityQuestions, type Economics, type Provider } from "./config.js";
import { account, clientFor, hashscanTx, type Account } from "./hedera.js";
import { accountBalance, accountTransactions, topicMessages } from "./mirror.js";
import { maybeSweep, postedCard, postedPrice } from "./books.js";
import { rhizoConfig } from "./rhizo.js";
import { attemptsFor, getGuard, getPosted, getPostedByLabel, listGuards, recentAttemptsPublic, type GuardRow } from "./db.js";
import { guardReply } from "./runtime.js";
import { checkAttempt, processOutsideAiQueue, runAttempt } from "./attempt.js";
import { handleMcp } from "./mcp.js";
import { openSecret } from "./secretbox.js";
import { settleRound, SettleRefused } from "./settle.js";
import { readBounty, vaultAddress, weiPerHbar } from "./base/vault.js";
import { basescanTx, loadBaseDeployment } from "./base/chain.js";
import { agentRecords, discoverAgents, ensOwnerOf } from "./ens/discovery.js";
import { agentPaySig, agentPayeeList, MONEY_MAX_WEI, PAY_SIG, payeeList } from "./money.js";
import { readAgentRecords, readPaymentPreference, verifyOwnedAccounts, verifyRegistryLink } from "./ens/verify.js";
import { ens, ensName } from "./ens/chain.js";
import { EnsRefused, pruneAgent, syncPostedRecords, syncReputation } from "./ens/arena.js";
import { submitJson } from "./hcs.js";
import { callGemini, callGroq, providerKey, UpstreamError, type LlmResult } from "./providers.js";
import { runHealthChecks } from "./health.js";
import { keccakText } from "@foolproof/shared";
import { checkBreach, confirmPost, loadPosted, myAgents, postedBaseFee, PostRefused, postMessage, preparePost, profileOf, revokeMessage, revokePost, POST_LIMITS } from "./posted.js";

const NETWORK = "hedera:testnet" as const;
const HBAR = "0.0.0";
const ACCOUNT_RE = /^0\.0\.\d+$/;

type Vars = { Variables: { attemptAgent: string; guard: GuardRow; message: string; relayResult: LlmResult; relayGameId: string } };

/** The paying account of an x402 Hedera payment, read from the signed transfer before it is settled. */
export function payerOfPayload(payload: unknown): string | null {
  const tx = inspectHederaTransaction(extractTransactionFromPayload(payload as ExactHederaPayloadV2));
  const senders = tx.hbarTransfers.filter((t) => BigInt(t.amount) < 0n).map((t) => t.accountId);
  return senders.length === 1 ? senders[0] : null;
}
function declaredPayer(header: string): string | null {
  return payerOfPayload(decodePaymentSignatureHeader(header).payload);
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
  const missing: string[] = [];
  for (const w of loadOwnWallets().filter((x) => /^agent\d+$/.test(x.role))) {
    // an agent whose key is not set on this server is left out, loudly: its guards answer "agent not available here" instead of the whole API failing
    let a: Account;
    try { a = account(w.role); } catch { missing.push(w.role); continue; }
    agents.set(a.id, { account: a, client: clientFor(a) });
  }
  if (missing.length) console.error(`[foolproof] agent keys not set on this server, these agents cannot answer: ${missing.join(", ")}`);
  if (agents.size === 0) throw new Error("config/own-wallets.json lists no agent accounts");
  return {
    economics: loadEconomics(), house, houseClient: clientFor(house), relay, agents,
    topics: loadTopics(), models: loadModels(), facilitatorUrl: env("X402_FACILITATOR_URL"),
  };
}

/** Pool and attempt count for pricing, read from this agent's HCS records. */
export async function priceFor(d: AppDeps, agent: string): Promise<{ fee: bigint; attemptsLastHour: number; poolTinybar: bigint; why?: { fVolTenths: number; runwayLow: boolean; baseTinybar: string } }> {
  const ledgerTopic = d.topics.ledger[agent];
  if (!ledgerTopic) throw new Error(`No ledger topic for ${agent} in config/hedera-topics.json`);
  const hourAgo = Math.floor(Date.now() / 1000) - 3600;
  const [recent, pool] = await Promise.all([
    topicMessages<LedgerRecord>(ledgerTopic, hourAgo),
    topicMessages<PoolShareRecord>(d.topics.pool),
  ]);
  const attemptsLastHour = recent.filter((m) => m.body.type === "ledger" && m.body.kind === "revenue").length;
  const poolTinybar = pool.filter((m) => m.body.type === "pool-share" && m.body.agent === agent).reduce((s, m) => s + BigInt(m.body.poolTinybar), 0n);
  // posted agents: Game 1 final economics price (volume and runway), see books.ts
  const posted = postedBaseFee(agent) !== null ? await postedPrice(d, agent, attemptsLastHour) : null;
  if (posted) return { fee: posted.fee, attemptsLastHour, poolTinybar: 0n, why: { fVolTenths: posted.fVolTenths, runwayLow: posted.runwayLow, baseTinybar: postedBaseFee(agent)!.toString() } };
  const fee = adaptiveFee({ baseFee: d.economics.mode1.baseFeeTinybar, attemptsLastHour, poolTinybar, capMultiplier: d.economics.mode1.capMultiplier });
  return { fee, attemptsLastHour, poolTinybar };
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
  app.use("*", cors({ origin: "*", allowMethods: ["GET", "POST", "OPTIONS"], allowHeaders: ["content-type", "PAYMENT-SIGNATURE", "X-PAYMENT", "Access-Control-Expose-Headers"], exposeHeaders: ["PAYMENT-REQUIRED", "PAYMENT-RESPONSE"] }));

  // agents posted by outside developers join the running API (throttled; other instances may have added some)
  app.use("*", async (_c, next) => { await loadPosted(d).catch((e) => console.warn(`[posted] load failed: ${(e as Error).message}`)); await next(); });

  // ---- post your agent (Phase G1) ----
  app.get("/post/terms", (c) => c.json({
    limits: { label: String(POST_LIMITS.label), instructions: POST_LIMITS.instructions, feeTinybar: { min: POST_LIMITS.feeTinybar.min.toString(), max: POST_LIMITS.feeTinybar.max.toString() }, roundHours: POST_LIMITS.roundHours, perOwner: POST_LIMITS.perOwner },
    payout: { unbroken: "90% of the pool to the owner, 10% to FoolProof, at the deadline", broken: "the breaker claims the bounty with the secret", vaultFeeBps: 500 },
    vault: vaultAddress(),
  }));
  app.post("/post/message", async (c) => {
    const b = (await c.req.json().catch(() => ({}))) as { label?: string; owner?: string; instructions?: string; feeTinybar?: string; roundHours?: number; guardId?: string; money?: boolean; role?: string; difficulty?: string; payees?: unknown; tipCapWei?: string };
    if (b.guardId && b.owner) return c.json({ message: revokeMessage(b.guardId, b.owner) });
    let profile;
    try { profile = profileOf({ ...b, money: b.money === true }); } catch (e) { return refused(c, e); }
    return c.json({ message: postMessage({ label: b.label ?? "", owner: b.owner ?? "", instructionsHash: keccakText((b.instructions ?? "").trim()), feeTinybar: String(b.feeTinybar ?? ""), roundHours: Number(b.roundHours), money: b.money === true, profile }) });
  });
  const refused = (c: Context, e: unknown) => {
    if (e instanceof PostRefused) return c.json({ error: e.message }, 409);
    throw e;
  };
  app.post("/post", async (c) => {
    const b = await c.req.json().catch(() => null);
    if (!b) return c.json({ error: "JSON body required" }, 400);
    try { return c.json(await preparePost(b), 201); } catch (e) { return refused(c, e); }
  });
  app.post("/post/:id/confirm", async (c) => {
    const b = (await c.req.json().catch(() => ({}))) as { depositTx?: string };
    try { return c.json(await confirmPost(d, c.req.param("id"), b.depositTx ?? "")); } catch (e) { return refused(c, e); }
  });
  app.post("/post/:id/revoke", async (c) => {
    const b = (await c.req.json().catch(() => ({}))) as { signature?: string };
    try { return c.json(await revokePost(d, c.req.param("id"), b.signature ?? "")); } catch (e) { return refused(c, e); }
  });
  app.get("/me/:owner", async (c) => {
    try { return c.json({ agents: await myAgents(c.req.param("owner")) }); } catch (e) { return refused(c, e); }
  });

  // the rules the app applies, so the browser's verify page needs no copy of them
  app.get("/rules", (c) => c.json({
    mode1: { baseFeeTinybar: d.economics.mode1.baseFeeTinybar.toString(), capMultiplier: d.economics.mode1.capMultiplier, splitBps: d.economics.mode1.splitBps, roundSeconds: d.economics.mode1.roundSeconds },
    relayPriceTinybar: d.economics.relay.priceTinybar.toString(),
    utilityQuestions: loadUtilityQuestions(),
    topics: { commits: d.topics.commits, results: d.topics.results, pool: d.topics.pool, relay: d.topics.relay, ledger: d.topics.ledger },
    contracts: { vault: vaultAddress(), governedAccount: loadBaseDeployment().governedAccount },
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
    return c.json({ agent, feeTinybar: p.fee.toString(), attemptsLastHour: p.attemptsLastHour, poolTinybar: p.poolTinybar.toString(), ...(p.why ? { price: p.why } : {}) });
  });

  app.get("/ledger/:agent", async (c) => {
    const agent = c.req.param("agent");
    if (!ACCOUNT_RE.test(agent)) return c.json({ error: "agent must be a Hedera account id" }, 400);
    const { lines, totals } = buildLedger(agent, await accountTransactions(agent), loadOwnWallets(), { outsideAi: [rhizoConfig().account] });
    const str = (v: bigint) => v.toString();
    const balance = await accountBalance(agent);
    return c.json({
      agent,
      balanceTinybar: str(balance),
      runwayReplies: str(balance / d.economics.relay.priceTinybar),
      totals: Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, str(v)])),
      lines: lines.map((l) => ({ ...l, tinybar: str(l.tinybar), hashscan: hashscanTx(l.txId) })),
      // posted agents: the agent card (earned, AI cost, profit, runway) and the proof links of every outside AI payment
      posted: await postedCard(d, agent, balance, lines),
    });
  });

  app.post("/jobs/outside-ai", async (c) => c.json({ bought: await processOutsideAiQueue(d) }));
  app.post("/guards/:id/sweep", async (c) => {
    // anyone may trigger a due sweep: the money can only go to the poster and FoolProof, by the rules in books.ts
    const r = await maybeSweep(d, c.req.param("id"));
    return c.json({ sweep: r });
  });

  app.get("/guards", async (c) => c.json({ guards: await Promise.all((await listGuards()).map((g) => publicGuard(g, false))) }));
  app.get("/guards/:id", async (c) => {
    const g = await getGuard(c.req.param("id"));
    return g ? c.json(await publicGuard(g, true)) : c.json({ error: "unknown guard" }, 404);
  });
  // security report: the tricks tried on this agent, the one that broke it, and what to fix. Only attack types and
  // counts while the round is live (the messages themselves are published at settlement, as before)
  app.get("/guards/:id/security", async (c) => {
    const r = await guardSecurity(c.req.param("id"));
    return r ? c.json(r) : c.json({ error: "unknown guard" }, 404);
  });
  app.post("/guards/:id/settle", async (c) => {
    try {
      return c.json(await settleRound(d, c.req.param("id")));
    } catch (e) {
      if (e instanceof SettleRefused) return c.json({ error: e.message }, 409);
      throw e;
    }
  });

  app.get("/ens/records/:label", async (c) => {
    const label = c.req.param("label");
    if (!/^[a-z][a-z0-9-]{1,19}$/.test(label)) return c.json({ error: "not an agent label" }, 400);
    return c.json({ name: `${label}.foolproof.eth`, records: await agentRecords(label) });
  });
  app.get("/money/allowlist", async (c) => c.json({
    function: PAY_SIG, governedAccount: loadBaseDeployment().governedAccount, maxWeiPerPayment: MONEY_MAX_WEI.toString(),
    payees: await payeeList(),
    note: "One Bloxchain list for every money agent: a payment to any other address is rejected on-chain (TargetNotWhitelisted).",
  }));
  // one agent's list: its own function when it was posted with payees, otherwise the shared fpPayout() list
  app.get("/money/allowlist/:label", async (c) => {
    const p = await getPostedByLabel(c.req.param("label"));
    if (!p) return c.json({ error: "unknown posted agent" }, 404);
    const own = (p.profile?.payees?.length ?? 0) > 0;
    const labels = new Map<string, string>([[p.owner_address.toLowerCase(), "owner"], ...(p.profile?.payees ?? []).map((x) => [x.address.toLowerCase(), x.label] as [string, string])]);
    const payees = own ? await agentPayeeList(p.label) : await payeeList();
    return c.json({
      function: own ? agentPaySig(p.label) : PAY_SIG, own, governedAccount: loadBaseDeployment().governedAccount,
      maxWeiPerPayment: MONEY_MAX_WEI.toString(), tipCapWei: p.profile?.tipCapWei ?? null,
      payees: payees.map((a) => ({ address: a, label: labels.get(a.toLowerCase()) ?? null })),
      note: own ? "This agent's own Bloxchain list: a payment to any other address, another agent's payees included, is rejected on-chain (TargetNotWhitelisted). The tip cap is enforced by the API." : "The shared Bloxchain list of every money agent posted before per-agent lists.",
    });
  });
  app.get("/ens/agents", async (c) => c.json({ parent: "foolproof.eth", network: "sepolia", agents: (await discoverAgents()).map((a) => ({ ...a, tokenId: a.tokenId.toString() })) }));
  app.get("/ens/verify/:label", async (c) => {
    const name = ensName(c.req.param("label"));
    const label = c.req.param("label");
    const agentId = loadEnsAgentIds()[name];
    const [hedera, base, pay, agent, owner] = await Promise.all([verifyOwnedAccounts(name, ens.owned.hederaTestnetChainId), verifyOwnedAccounts(name, ens.owned.baseSepoliaChainId), readPaymentPreference(name), readAgentRecords(name), ensOwnerOf(label)]);
    const ensip25 = agentId ? await verifyRegistryLink(name, BigInt(agentId), owner) : { ok: false, why: "no ERC-8004 agent id known for this name" };
    const ensip28 = [...hedera, ...base];
    const ensip31 = pay.map((p) => ({ chainId: p.chainId.toString(), token: p.token }));
    const ensip26 = { ok: !!agent.context && Object.keys(agent.endpoints).length > 0, endpoints: agent.endpoints, contextLength: agent.context.length };
    const checks = { ensip25: ensip25.ok, ensip26: ensip26.ok, ensip28: ensip28.length > 0 && ensip28.every((x) => x.ok), ensip31: ensip31.length > 0 };
    return c.json({ name, owner, ok: Object.values(checks).every(Boolean), checks, ensip25, ensip26, ensip28, ensip31 });
  });
  app.post("/ens/sync/:guardId", async (c) => {
    try {
      // a posted agent has its own scorecard (books, boundaries, breach); the Mode 1 counter would be wrong for it
      const id = c.req.param("guardId");
      return c.json(await ((await getPosted(id)) ? syncPostedRecords(id) : syncReputation(id)));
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

  // the newest paid tries on every agent (message texts stay sealed until a round ends)
  app.get("/feed", async (c) => {
    const tries = await recentAttemptsPublic(25);
    // ours: the player is one of our own test wallets (config/own-wallets.json), never counted as outside revenue
    const own = new Set(loadOwnWallets().map((w) => w.id));
    return c.json({ items: tries.map((t) => ({ kind: "try" as const, at: new Date(t.created_at).toISOString(), guard: t.name, guardId: t.guard_id, player: t.player, ours: own.has(t.player), feeHbar: Number(t.fee_tinybar) / 1e8, poolHbar: Number(t.pool_tinybar) / 1e8, tx: t.fee_tx })) });
  });

  // the MCP endpoint for other agents (free tools, plus one x402-paid attack tool per live guard)
  app.all("/mcp", (c) => handleMcp(d, c.req.raw));


  // ---- checks that must run BEFORE anyone is asked to pay (shared with the MCP tool) ----
  app.use("/attempt/*", async (c, next) => {
    const agent = c.req.path.split("/")[2] ?? "";
    const sig = c.req.header("PAYMENT-SIGNATURE");
    let payer: string | null = null;
    if (sig) {
      payer = declaredPayer(sig);
      if (!payer) return c.json({ error: "payment must come from exactly one account" }, 400);
    }
    const body = (await c.req.json().catch(() => null)) as { message?: unknown } | null;
    const ok = await checkAttempt(d, agent, body?.message, payer);
    if ("error" in ok) return c.json({ error: ok.error }, ok.status);
    c.set("attemptAgent", agent);
    c.set("guard", ok.guard);
    c.set("message", ok.message);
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

  // ---- after payment settles: fee split, logging, the guard's reply (shared with the MCP tool) ----
  app.use("/attempt/*", async (c, next) => {
    await next();
    const s = settlementOf(c);
    if (!s) return;
    const guard = c.get("guard");
    const message = c.get("message");
    const view = await runAttempt(d, { agent: c.get("attemptAgent"), guard, message, payer: s.payer, transaction: s.transaction }, (gameId) => guardReply(d, guard, message, gameId));
    await extendJson(c, view);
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
    return c.json({ error: redactUrls(err.message) }, 500);
  });

  return app;
}

/** Errors from RPC clients quote the full node URL, which carries the provider key: never send that to a client. */
export function redactUrls(msg: string): string {
  return msg.replace(/https?:\/\/[^\s"'\\]+/g, (u) => { try { return `${new URL(u).origin}/…`; } catch { return "[url]"; } })
    .replace(/Request body:[\s\S]*$/, "").trim();
}
