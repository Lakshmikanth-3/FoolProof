/**
 * FoolProof API, Phase 1: the Hedera money layer.
 *
 *   POST /attempt/:agent  x402-paid "one attempt" on a guard agent. The payment goes to the agent's own
 *                         Hedera account. After settlement the agent forwards pool + house (60%) to the
 *                         house, and every amount is logged on HCS.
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
import { paymentMiddleware, x402ResourceServer } from "@x402/hono";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { decodePaymentResponseHeader } from "@x402/core/http";
import { ExactHederaScheme } from "@x402/hedera/exact/server";
import { Hbar, HbarUnit, TransferTransaction, type Client } from "@hiero-ledger/sdk";
import {
  adaptiveFee, buildLedger, buildPoolShareRecord, splitFee,
  type LedgerRecord, type PoolShareRecord, type RelayCallRecord,
} from "@foolproof/shared";
import { env, loadEconomics, loadModels, loadOwnWallets, loadTopics, type Economics, type Provider } from "./config.js";
import { account, clientFor, hashscanTx, toMirrorTxId, MIRROR, type Account } from "./hedera.js";
import { accountTransactions, topicMessages } from "./mirror.js";
import { submitJson } from "./hcs.js";
import { callGemini, callGroq, providerKey, UpstreamError, type LlmResult } from "./providers.js";
import { runHealthChecks } from "./health.js";

const NETWORK = "hedera:testnet" as const;
const HBAR = "0.0.0";
const ACCOUNT_RE = /^0\.0\.\d+$/;

type Vars = { Variables: { attemptAgent: string; relayResult: LlmResult; relayGameId: string } };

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
    return c.json({
      agent,
      totals: Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, str(v)])),
      lines: lines.map((l) => ({ ...l, tinybar: str(l.tinybar), hashscan: hashscanTx(l.txId) })),
    });
  });

  // ---- checks that must run BEFORE anyone is asked to pay ----
  app.use("/attempt/*", async (c, next) => {
    const agent = c.req.path.split("/")[2] ?? "";
    if (!d.agents.has(agent)) return c.json({ error: `unknown agent ${agent}` }, 404);
    c.set("attemptAgent", agent);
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

    await extendJson(c, {
      gameId,
      payment: { tx: s.transaction, hashscan: hashscanTx(s.transaction), payer: s.payer, feeTinybar: fee.toString() },
      split: { tx: splitTx, hashscan: hashscanTx(splitTx), pool: split.pool.toString(), agent: split.agent.toString(), house: split.house.toString() },
      hcs: {
        pool: { topic: d.topics.pool, sequence: hPool.sequence },
        ledgerRevenue: { topic: d.topics.ledger[agent], sequence: hRev.sequence },
        ledgerSplit: { topic: d.topics.ledger[agent], sequence: hSplit.sequence },
        result: { topic: d.topics.results, sequence: hResult.sequence },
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
