/**
 * Phase 1 end-to-end test on the REAL Hedera testnet. Everything is live: real x402 payments through the
 * Blocky402 facilitator, real transfers, real HCS messages, read back from the Mirror Node.
 *
 *  1. GET  /health                      live dependency report
 *  2. GET  /price/<agent1>              adaptive price from HCS
 *  3. POST /attempt/<agent1> unpaid     must answer 402 with Hedera payment requirements
 *  4. POST /attempt/<agent1> paid       player-test pays via x402 → 200, split tx, 4 HCS records
 *  5. Read the pool-share record back from the Mirror Node; amounts must match splitFee exactly
 *  6. POST /inference paid by agent1    the agent pays the relay via x402 (needs a provider key)
 *  7. GET  /ledger/<agent1>             player-test is labelled own and excluded from revenue
 *
 * Writes proofs/phase-1/e2e-result.json. Exits non-zero on any failure.
 * Run: npm run e2e:phase1
 * Against the deployed API: E2E_BASE_URL=https://foolproof-api.vercel.app npm run e2e:phase1
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { serve } from "@hono/node-server";
import { x402Client } from "@x402/core/client";
import { decodePaymentRequiredHeader } from "@x402/core/http";
import { wrapFetchWithPayment } from "@x402/fetch";
import { createClientHederaSigner } from "@x402/hedera";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import { poolShareIsConsistent, splitFee, type PoolShareRecord } from "@foolproof/shared";
import { buildApp, loadDeps } from "../apps/api/src/app.js";
import { account } from "../apps/api/src/hedera.js";
import { topicMessages } from "../apps/api/src/mirror.js";
import { REPO_ROOT, loadModels } from "../apps/api/src/config.js";
import { providerKey } from "../apps/api/src/providers.js";

const PORT = 8799;
const LIVE = process.env.E2E_BASE_URL?.replace(/\/$/, "");
const BASE = LIVE ?? `http://localhost:${PORT}`;
const RESULT_FILE = LIVE ? "proofs/phase-1/e2e-live-result.json" : "proofs/phase-1/e2e-result.json";
const out: Record<string, unknown> = { target: BASE, startedAt: new Date().toISOString() };
const save = () => {
  fs.mkdirSync(path.join(REPO_ROOT, "proofs/phase-1"), { recursive: true });
  fs.writeFileSync(path.join(REPO_ROOT, RESULT_FILE), JSON.stringify(out, null, 2) + "\n");
};
function check(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`CHECK FAILED: ${msg}`);
  console.log(`  ✓ ${msg}`);
}

/**
 * x402 client for one of our accounts. Spend controls stay ON: only HBAR (asset 0.0.0) on hedera:testnet,
 * and at most `maxTinybar` per payment.
 */
function payingFetch(role: string, maxTinybar: bigint) {
  const a = account(role);
  const signer = createClientHederaSigner(a.id, a.key, { network: "hedera:testnet" });
  const client = x402Client.fromConfig({
    schemes: [{ network: "hedera:testnet", client: new ExactHederaScheme(signer) }],
    spendControls: { allowedAssets: [{ network: "hedera:testnet", asset: "0.0.0", maxAmountPerPayment: maxTinybar.toString() }] },
  });
  return { id: a.id, fetch: wrapFetchWithPayment(fetch, client) };
}

async function main() {
  const deps = loadDeps();
  const agent1 = [...deps.agents.keys()][0];
  const server = LIVE ? null : serve({ fetch: buildApp(deps).fetch, port: PORT });
  console.log(`Target: ${BASE}`);
  try {
    console.log("1. /health");
    const health = await (await fetch(`${BASE}/health`)).json();
    out.health = health;
    for (const c of health.checks) console.log(`  ${c.ok ? "✓" : "✗"} ${c.name}: ${c.detail}`);

    console.log("2. /price");
    const price = await (await fetch(`${BASE}/price/${agent1}`)).json();
    out.priceBefore = price;
    check(BigInt(price.feeTinybar) >= deps.economics.mode1.baseFeeTinybar, `price ${price.feeTinybar} tinybar is at least the base fee`);

    console.log("3. unpaid attempt");
    const unpaid = await fetch(`${BASE}/attempt/${agent1}`, { method: "POST" });
    check(unpaid.status === 402, `unpaid attempt returns 402 (got ${unpaid.status})`);
    const required = decodePaymentRequiredHeader(unpaid.headers.get("PAYMENT-REQUIRED") ?? "");
    const req = required.accepts[0];
    out.paymentRequired = required;
    check(req.network === "hedera:testnet" && req.asset === "0.0.0" && req.payTo === agent1, `requirements: HBAR on hedera:testnet, payTo ${agent1}`);

    console.log("4. paid attempt (player-test pays)");
    const player = payingFetch("player-test", deps.economics.mode1.baseFeeTinybar * BigInt(deps.economics.mode1.capMultiplier));
    const paidRes = await player.fetch(`${BASE}/attempt/${agent1}`, { method: "POST" });
    const paid = await paidRes.json();
    out.paidAttempt = { status: paidRes.status, body: paid };
    check(paidRes.status === 200, `paid attempt returns 200 (got ${paidRes.status}: ${JSON.stringify(paid).slice(0, 200)})`);
    check(paid.payment.payer === player.id, `payer is player-test ${player.id}`);
    const split = splitFee(BigInt(paid.payment.feeTinybar));
    check(paid.split.pool === split.pool.toString() && paid.split.house === split.house.toString(), "split matches 50/40/10");
    console.log(`  payment ${paid.payment.hashscan}\n  split   ${paid.split.hashscan}`);

    console.log("5. pool-share record read back from the Mirror Node");
    let rec: PoolShareRecord | undefined;
    for (let i = 0; i < 20 && !rec; i++) {
      const msgs = await topicMessages<PoolShareRecord>(deps.topics.pool);
      rec = msgs.find((m) => m.body.gameId === paid.gameId)?.body;
      if (!rec) await new Promise((r) => setTimeout(r, 1500));
    }
    check(rec, `pool record for ${paid.gameId} is on topic ${deps.topics.pool}`);
    check(poolShareIsConsistent(rec), "logged pool amounts equal splitFee(fee) exactly");
    check(rec.feeTx === paid.payment.tx && rec.splitTx === paid.split.tx, "record links the fee tx and the split tx");
    out.poolRecord = rec;

    console.log("6. paid inference (agent1 pays the relay)");
    const models = loadModels();
    const model = Object.entries(models).find(([, p]) => providerKey(p))?.[0];
    if (!model) {
      out.inference = { status: "not-run", reason: "GEMINI_API_KEY and GROQ_API_KEY are both empty in .env" };
      console.log("  ✗ not run: no provider key in .env (this phase cannot be marked complete without it)");
    } else {
      const agentPay = payingFetch("agent1", deps.economics.relay.priceTinybar);
      const ir = await agentPay.fetch(`${BASE}/inference`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model, gameId: paid.gameId, system: "Answer in one short sentence.", prompt: "What is 2 + 2?" }),
      });
      const ib = await ir.json();
      out.inference = { status: ir.status, body: ib };
      check(ir.status === 200, `paid inference returns 200 (got ${ir.status}: ${JSON.stringify(ib).slice(0, 200)})`);
      check(ib.payment.payer === agentPay.id, "the agent's own account paid the relay");
      check(ib.inputTokens > 0 && ib.upstreamRequestId, `upstream usage recorded (${ib.inputTokens} in / ${ib.outputTokens} out, id ${ib.upstreamRequestId})`);
      console.log(`  inference payment ${ib.payment.hashscan}`);
    }

    console.log("7. ledger (Mirror Node)");
    let ledger;
    for (let i = 0; i < 20; i++) {
      ledger = await (await fetch(`${BASE}/ledger/${agent1}`)).json();
      if (ledger.lines.some((l: { txId: string }) => l.txId === paid.payment.tx.replace("@", "-").replace(/\.(\d+)$/, "-$1"))) break;
      await new Promise((r) => setTimeout(r, 1500));
    }
    out.ledger = ledger;
    const ownLine = ledger.lines.find((l: { counterparty: string; kind: string }) => l.counterparty === player.id);
    check(ownLine?.kind === "revenue-own", "player-test payment is labelled own revenue");
    check(BigInt(ledger.totals.revenueOwnExcluded) >= BigInt(paid.payment.feeTinybar), "own payment is excluded from revenue totals");

    out.finishedAt = new Date().toISOString();
    out.result = out.inference && (out.inference as { status: unknown }).status === 200 ? "pass" : "pass-except-inference";
    save();
    console.log(`\nE2E phase 1: ${out.result}. Saved ${RESULT_FILE}`);
  } finally {
    server?.close();
    for (const a of deps.agents.values()) a.client.close();
    deps.houseClient.close();
  }
}

main().catch((e) => {
  out.error = e instanceof Error ? e.message : String(e);
  save();
  console.error(`\nE2E phase 1 FAILED: ${out.error}`);
  process.exit(1);
});
