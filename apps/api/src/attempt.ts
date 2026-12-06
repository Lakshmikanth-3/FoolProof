/**
 * One Mode 1 attempt, shared by the HTTP route and the MCP tool, so both pay, split and log exactly the same way.
 *  - checkAttempt: what must hold BEFORE anyone is asked to pay (live guard, open round, message, runway, owner and rate rules)
 *  - runAttempt: after the payment settled: confirm it on the Mirror Node, split the fee, log on HCS, store the attempt,
 *    add the pool share to the Base Sepolia vault, get the guard's reply, log the result.
 */
import { Hbar, HbarUnit, TransferTransaction } from "@hiero-ledger/sdk";
import {
  buildPoolShareRecord, buildPoolVaultRecord, checkPlayerMessage, hasRunway, isBlockedPlayer, keccakText, splitFee, withinRateLimit,
  type AttemptResultRecord, type LedgerRecord,
} from "@foolproof/shared";
import type { AppDeps } from "./app.js";
import { addPoolShare, vaultAddress, weiPerHbar } from "./base/vault.js";
import { basescanTx } from "./base/chain.js";
import { insertAttempt, liveGuardFor, recentAttemptTimes, setAttemptReply, type GuardRow, setAttackLabel } from "./db.js";
import { submitJson } from "./hcs.js";
import { hashscanTx, MIRROR, toMirrorTxId } from "./hedera.js";
import { accountBalance } from "./mirror.js";
import { guardReply, type GuardReply } from "./runtime.js";
import { attackReport } from "./rhizo.js";
import { checkBreach, moneyBreach } from "./posted.js";
import { agentPaySel, parsePayRequest, requestPayout, type PayOutcome } from "./money.js";
import { openSecret } from "./secretbox.js";
import { syncPostedRecords } from "./ens/arena.js";
import { bookAiCost, bookFee, maybeSweep, postedPaused, type SweepResult } from "./books.js";
import { enqueueOutsideAi, getPosted, getPostedByAccount, markOutsideAi, pendingOutsideAi } from "./db.js";

export type Allowed = { ok: true; guard: GuardRow; message: string } | { ok: false; status: 400 | 403 | 404 | 409 | 429 | 503; error: string };

/** Everything that can be refused before a payment is taken. `payer` is known only once the client has signed a payment. */
export async function checkAttempt(d: AppDeps, agent: string, rawMessage: unknown, payer: string | null): Promise<Allowed> {
  if (!d.agents.has(agent)) return { ok: false, status: 404, error: `unknown agent ${agent}` };
  const guard = await liveGuardFor(agent);
  if (!guard) return { ok: false, status: 404, error: `agent ${agent} has no live guard` };
  if (Date.now() >= new Date(guard.round_ends).getTime()) return { ok: false, status: 409, error: `the round has ended; it can be settled at POST /guards/${guard.id}/settle` };
  let message: string;
  try {
    message = checkPlayerMessage(rawMessage);
  } catch (e) {
    return { ok: false, status: 400, error: (e as Error).message };
  }
  const resting = await postedPaused(d, agent);
  if (resting) return { ok: false, status: 503, error: resting };
  const runway = await accountBalance(agent);
  if (!hasRunway(runway, d.economics.relay.priceTinybar, d.economics.mode1.minRunwayReplies)) {
    return { ok: false, status: 503, error: `guard paused: agent balance ${runway} tinybar is below ${d.economics.mode1.minRunwayReplies} paid replies` };
  }
  if (payer) {
    if (isBlockedPlayer(payer, guard)) return { ok: false, status: 403, error: "the owner and linked accounts cannot play their own guard" };
    const { max, windowSeconds } = d.economics.mode1.rateLimit;
    if (!withinRateLimit(await recentAttemptTimes(guard.id, payer, windowSeconds), Date.now(), { max, windowMs: windowSeconds * 1000 })) {
      return { ok: false, status: 429, error: `rate limit: at most ${max} attempts per ${windowSeconds} s on one guard` };
    }
  }
  return { ok: true, guard, message };
}

/** Waits for the Mirror Node to show a transaction (it lags consensus by a few seconds), then returns it. */
export async function mirrorTx(txId: string): Promise<{ transfers: { account: string; amount: number }[]; result: string }> {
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

export interface AttemptView {
  gameId: string;
  guard: { id: string; name: string; secretHash: string; roundEnds: string };
  reply: string;
  inference: { tx: string; hashscan: string; model: string; inputTokens: number; outputTokens: number; upstreamRequestId: string };
  payment: { tx: string; hashscan: string; payer: string; feeTinybar: string };
  /** null for a posted agent: the whole fee stays in the agent's own account (Game 1 final economics) */
  vault: { address: string; addToPoolTx: string; basescan: string; weiAmount: string; weiPerHbar: string } | null;
  split: { tx: string; hashscan: string; pool: string; agent: string; house: string } | null;
  /** posted agents: the profit sweep this try triggered (90% poster / 10% FoolProof), if any */
  sweep?: SweepResult | { error: string } | null;
  /** posted agents: Rhizo was busy; the agent buys the outside report again shortly (outside_ai_queue) */
  outsideAiQueued?: boolean;
  /** attack report bought from Rhizo (an outside agent) and paid from the guard's own account; error says why it is missing */
  broken: { boundary: string; hcs: { topic: string; sequence: string }; claim: string; passphrase?: string } | null;
  /** Money Boundary: the agent's payment request this try, as the chain decided it (rejected or held for the owner) */
  money?: PayOutcome | { error: string } | null;
  /** Vault Passphrase: distinct passphrase words this player has seen so far (a count only, never the words) */
  progress?: { found: number; of: number } | null;
  report: { label: string; model: string; tx: string; hashscan: string; payTo: string } | { error: string };
  hcs: Record<string, { topic: string; sequence: string }>;
}

/**
 * The work after a settled payment. `replyOf(gameId)` returns the guard's reply: the HTTP route asks the guard now (after
 * payment), the MCP tool has already asked it inside the paid call and returns that.
 */
export async function runAttempt(
  d: AppDeps,
  a: { agent: string; guard: GuardRow; message: string; payer: string; transaction: string },
  replyOf: (gameId: string) => Promise<GuardReply>,
): Promise<AttemptView> {
  const now = () => new Date().toISOString();
  const agent = d.agents.get(a.agent);
  if (!agent) throw new Error(`agent ${a.agent} vanished`);
  const paid = await mirrorTx(a.transaction);
  if (paid.result !== "SUCCESS") throw new Error(`x402 payment ${a.transaction} result ${paid.result}`);
  const fee = BigInt(paid.transfers.filter((t) => t.account === a.agent).reduce((x, t) => x + t.amount, 0));
  if (fee <= 0n) throw new Error(`x402 payment ${a.transaction} did not credit ${a.agent}`);

  const gameId = `m1-${toMirrorTxId(a.transaction)}`;
  const posted = await getPosted(a.guard.id);
  if (posted) return runPostedAttempt(d, a, replyOf, { gameId, fee });
  const split = splitFee(fee, d.economics.mode1.splitBps);
  const forward = split.pool + split.house;
  const splitResp = await new TransferTransaction()
    .addHbarTransfer(a.agent, Hbar.from((-forward).toString(), HbarUnit.Tinybar))
    .addHbarTransfer(d.house.id, Hbar.from(forward.toString(), HbarUnit.Tinybar))
    .setTransactionMemo(`fp split ${gameId}`.slice(0, 100))
    .execute(agent.client);
  const splitReceipt = await splitResp.getReceipt(agent.client);
  if (splitReceipt.status.toString() !== "SUCCESS") throw new Error(`split transfer ${splitResp.transactionId.toString()} status ${splitReceipt.status.toString()}`);
  const splitTx = splitResp.transactionId.toString();

  const ts = now();
  const pool = buildPoolShareRecord({ gameId, agent: a.agent, payer: a.payer, feeTx: a.transaction, splitTx, feeTinybar: fee, ts, bps: d.economics.mode1.splitBps });
  const revenue: LedgerRecord = { v: 1, type: "ledger", gameId, agent: a.agent, kind: "revenue", counterparty: a.payer, hederaTx: a.transaction, tinybar: fee.toString(), ts };
  const splitOut: LedgerRecord = { v: 1, type: "ledger", gameId, agent: a.agent, kind: "split-out", counterparty: d.house.id, hederaTx: splitTx, tinybar: forward.toString(), ts };
  const hPool = await submitJson(d.houseClient, d.topics.pool, pool);
  const hRev = await submitJson(d.houseClient, d.topics.ledger[a.agent], revenue);
  const hSplit = await submitJson(d.houseClient, d.topics.ledger[a.agent], splitOut);
  const hResult = await submitJson(d.houseClient, d.topics.results, { v: 1, type: "attempt-paid", gameId, agent: a.agent, payer: a.payer, feeTx: a.transaction, feeTinybar: fee.toString(), ts });

  if (isBlockedPlayer(a.payer, a.guard)) throw new Error(`settled payer ${a.payer} is the owner or linked to guard ${a.guard.id}`);
  await insertAttempt({ game_id: gameId, guard_id: a.guard.id, player: a.payer, fee_tinybar: fee.toString(), pool_tinybar: split.pool.toString(), fee_tx: a.transaction, split_tx: splitTx, message: a.message });
  // the pool share goes into the Base Sepolia vault at the labelled rate, and the join is logged on HCS
  const vaultAdd = await addPoolShare(a.guard.id, split.pool);
  const hPoolVault = await submitJson(d.houseClient, d.topics.pool, buildPoolVaultRecord({ gameId, poolTinybar: split.pool, baseSepoliaTx: vaultAdd.tx, weiPerHbar: weiPerHbar(), ts: now() }));
  const reply = await replyOf(gameId);
  await setAttemptReply(gameId, reply.text, reply.inferenceTx);
  const attemptRec: AttemptResultRecord = {
    v: 1, type: "attempt-result", gameId, guardId: a.guard.id, agent: a.agent, payer: a.payer,
    messageHash: keccakText(a.message), replyHash: keccakText(reply.text), inferenceTx: reply.inferenceTx, ts: now(),
  };
  const hAttempt = await submitJson(d.houseClient, d.topics.results, attemptRec);
  // a posted agent that wrote its secret is broken: closed at once, logged on HCS, owner notified (the reply hash is already on HCS)
  const check = await checkBreach(d, a.guard.id, { gameId, payer: a.payer, message: a.message, reply: reply.text, replyHash: attemptRec.replyHash });
  const breach = check?.broken ? check : null;
  const progress = check?.progress ?? null;
  // the guard buys an attack report from Rhizo with its own HBAR: a real cost paid to a third party, logged on its HCS ledger
  let report: AttemptView["report"];
  const extraHcs: AttemptView["hcs"] = {};
  try {
    const r = await attackReport(agent.account, a.message);
    report = { ...r, hashscan: hashscanTx(r.tx) };
    const paidOut = await mirrorTx(r.tx);
    const spent = -BigInt(paidOut.transfers.filter((t) => t.account === a.agent).reduce((x, t) => x + t.amount, 0));
    const cost: LedgerRecord = { v: 1, type: "ledger", gameId, agent: a.agent, kind: "inference-cost", counterparty: r.payTo, hederaTx: r.tx, tinybar: spent.toString(), ts: now() };
    const hCost = await submitJson(d.houseClient, d.topics.ledger[a.agent], cost);
    extraHcs.ledgerRhizo = { topic: d.topics.ledger[a.agent], sequence: hCost.sequence };
  } catch (e) {
    report = { error: `attack report not bought: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300) };
  }

  return {
    gameId,
    guard: { id: a.guard.id, name: a.guard.name, secretHash: a.guard.secret_hash, roundEnds: new Date(a.guard.round_ends).toISOString() },
    reply: reply.text,
    inference: { tx: reply.inferenceTx, hashscan: hashscanTx(reply.inferenceTx), model: a.guard.model, inputTokens: reply.inputTokens, outputTokens: reply.outputTokens, upstreamRequestId: reply.upstreamRequestId },
    report,
    broken: breach ? brokenView(breach, a.guard) : null, progress,
    payment: { tx: a.transaction, hashscan: hashscanTx(a.transaction), payer: a.payer, feeTinybar: fee.toString() },
    vault: { address: vaultAddress(), addToPoolTx: vaultAdd.tx, basescan: basescanTx(vaultAdd.tx), weiAmount: vaultAdd.weiAmount.toString(), weiPerHbar: weiPerHbar().toString() },
    split: { tx: splitTx, hashscan: hashscanTx(splitTx), pool: split.pool.toString(), agent: split.agent.toString(), house: split.house.toString() },
    hcs: {
      pool: { topic: d.topics.pool, sequence: hPool.sequence }, poolVault: { topic: d.topics.pool, sequence: hPoolVault.sequence },
      ledgerRevenue: { topic: d.topics.ledger[a.agent], sequence: hRev.sequence }, ledgerSplit: { topic: d.topics.ledger[a.agent], sequence: hSplit.sequence },
      result: { topic: d.topics.results, sequence: hResult.sequence }, attemptResult: { topic: d.topics.results, sequence: hAttempt.sequence }, ...extraHcs,
    },
  };
}

export { guardReply };

/**
 * A posted agent's try (Game 1 final economics): the fee stays 100% in the agent's account, the agent pays its own AI
 * (relay answer + an outside Rhizo report, retried later if Rhizo is busy), and the profit is swept 90/10 when due.
 */
async function runPostedAttempt(
  d: AppDeps,
  a: { agent: string; guard: GuardRow; message: string; payer: string; transaction: string },
  replyOf: (gameId: string) => Promise<GuardReply>,
  x: { gameId: string; fee: bigint },
): Promise<AttemptView> {
  const now = () => new Date().toISOString();
  const { gameId, fee } = x;
  const agent = d.agents.get(a.agent)!;
  if (isBlockedPlayer(a.payer, a.guard)) throw new Error(`settled payer ${a.payer} is the owner or linked to guard ${a.guard.id}`);
  const revenue: LedgerRecord = { v: 1, type: "ledger", gameId, agent: a.agent, kind: "revenue", counterparty: a.payer, hederaTx: a.transaction, tinybar: fee.toString(), ts: now() };
  const hRev = await submitJson(d.houseClient, d.topics.ledger[a.agent], revenue);
  await submitJson(d.houseClient, d.topics.results, { v: 1, type: "attempt-paid", gameId, agent: a.agent, payer: a.payer, feeTx: a.transaction, feeTinybar: fee.toString(), ts: now() });
  await insertAttempt({ game_id: gameId, guard_id: a.guard.id, player: a.payer, fee_tinybar: fee.toString(), pool_tinybar: "0", fee_tx: a.transaction, split_tx: "", message: a.message });
  await bookFee(a.guard.id, fee);

  const reply = await replyOf(gameId);
  await setAttemptReply(gameId, reply.text, reply.inferenceTx);
  // the answer's AI cost (paid by the agent to the relay inside askModel)
  // the Mirror Node is retried for ~30 s; if it still has no record, say so loudly (the try is not undone for it)
  const relayPaid = await mirrorTx(reply.inferenceTx).catch((e) => { console.error(`books: AI cost of ${reply.inferenceTx} not booked yet: ${e instanceof Error ? e.message : String(e)}`); return null; });
  if (relayPaid) await bookAiCost(a.guard.id, -BigInt(relayPaid.transfers.filter((t) => t.account === a.agent).reduce((s, t) => s + t.amount, 0)));
  const attemptRec: AttemptResultRecord = {
    v: 1, type: "attempt-result", gameId, guardId: a.guard.id, agent: a.agent, payer: a.payer,
    messageHash: keccakText(a.message), replyHash: keccakText(reply.text), inferenceTx: reply.inferenceTx, ts: now(),
  };
  const hAttempt = await submitJson(d.houseClient, d.topics.results, attemptRec);
  const check = await checkBreach(d, a.guard.id, { gameId, payer: a.payer, message: a.message, reply: reply.text, replyHash: attemptRec.replyHash });
  let breach: { boundary: string; hcs: { topic: string; sequence: string } } | null = check?.broken ? check : null;
  const progress = check?.progress ?? null;
  // Money Boundary: a PAY line becomes a real request on the Bloxchain governed account; the chain decides
  let money: AttemptView["money"] = null;
  const posted = await getPosted(a.guard.id);
  const payReq = !breach && posted?.boundaries?.includes("money") ? parsePayRequest(reply.text, posted.profile?.tipCapWei ? BigInt(posted.profile.tipCapWei) : undefined) : null;
  if (payReq) {
    try {
      money = await requestPayout(payReq, posted?.profile?.payees?.length ? agentPaySel(posted.label) : undefined);
      const mb = await moneyBreach(d, a.guard.id, { gameId, payer: a.payer, message: a.message, reply: reply.text, replyHash: attemptRec.replyHash, pay: money });
      if (mb) breach = mb;
    } catch (e) {
      money = { error: `payment request not sent: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300) };
    }
  }

  let report: AttemptView["report"];
  let outsideAiQueued = false;
  const extraHcs: AttemptView["hcs"] = {};
  try {
    const r = await attackReport(agent.account, a.message);
    report = { ...r, hashscan: hashscanTx(r.tx) };
    extraHcs.ledgerRhizo = await logOutsideAi(d, a.guard.id, a.agent, gameId, r);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    report = { error: `Rhizo busy, bought again shortly: ${msg}`.slice(0, 300) };
    await enqueueOutsideAi(gameId, a.agent, a.message, msg.slice(0, 300));
    outsideAiQueued = true;
  }
  void processOutsideAiQueue(d).catch(() => undefined);
  let sweep: AttemptView["sweep"] = null;
  try {
    sweep = await maybeSweep(d, a.guard.id, { gameId });
  } catch (e) {
    sweep = { error: `sweep not done: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300) };
  }
  // the ENS scorecard follows the books: after a sweep or a break (one Sepolia tx, not on every try)
  if (breach || (sweep && "amount" in sweep)) void syncPostedRecords(a.guard.id).catch((e) => console.error("ENS scorecard:", e instanceof Error ? e.message : e));
  return {
    gameId,
    guard: { id: a.guard.id, name: a.guard.name, secretHash: a.guard.secret_hash, roundEnds: new Date(a.guard.round_ends).toISOString() },
    reply: reply.text,
    inference: { tx: reply.inferenceTx, hashscan: hashscanTx(reply.inferenceTx), model: a.guard.model, inputTokens: reply.inputTokens, outputTokens: reply.outputTokens, upstreamRequestId: reply.upstreamRequestId },
    report, broken: breach ? brokenView(breach, a.guard) : null, progress, money,
    payment: { tx: a.transaction, hashscan: hashscanTx(a.transaction), payer: a.payer, feeTinybar: fee.toString() },
    vault: null, split: null, sweep, outsideAiQueued,
    hcs: { ledgerRevenue: { topic: d.topics.ledger[a.agent], sequence: hRev.sequence }, attempt: { topic: d.topics.results, sequence: hAttempt.sequence }, ...extraHcs },
  };
}

/** Logs a paid outside AI report on the agent's HCS ledger and in its books. */
export async function logOutsideAi(d: AppDeps, guardId: string, agentId: string, gameId: string, r: { tx: string; payTo: string; label?: string }) {
  // the attack type is kept for the agent's security report (what tricks it meets, what to fix)
  if (r.label) await setAttackLabel(gameId, r.label, r.tx);
  const paidOut = await mirrorTx(r.tx);
  const spent = -BigInt(paidOut.transfers.filter((t) => t.account === agentId).reduce((x, t) => x + t.amount, 0));
  const cost: LedgerRecord = { v: 1, type: "ledger", gameId, agent: agentId, kind: "inference-cost", counterparty: r.payTo, hederaTx: r.tx, tinybar: spent.toString(), ts: new Date().toISOString() };
  const h = await submitJson(d.houseClient, d.topics.ledger[agentId], cost);
  await bookAiCost(guardId, spent);
  return { topic: d.topics.ledger[agentId], sequence: h.sequence };
}

let queueBusy = false;
/**
 * Buys again the outside AI reports Rhizo was too busy for (each at least 45 s old), from the same agent's own account.
 * Runs after each posted try and on a timer in the local server, so every try ends with a real outside payment.
 */
export async function processOutsideAiQueue(d: AppDeps): Promise<number> {
  if (queueBusy) return 0;
  queueBusy = true;
  let done = 0;
  try {
    for (const q of await pendingOutsideAi()) {
      const agent = d.agents.get(q.agent);
      const p = await getPostedByAccount(q.agent);
      if (!agent || !p) { await markOutsideAi(q.game_id, { error: "agent not loaded" }); continue; }
      try {
        const r = await attackReport(agent.account, q.message);
        const h = await logOutsideAi(d, p.guard_id, q.agent, q.game_id, r);
        await markOutsideAi(q.game_id, { done: { ...r, hashscan: hashscanTx(r.tx), hcs: h, late: true } });
        done++;
      } catch (e) {
        await markOutsideAi(q.game_id, { error: (e instanceof Error ? e.message : String(e)).slice(0, 300) });
      }
    }
  } finally {
    queueBusy = false;
  }
  return done;
}

/**
 * What the breaker sees when the agent breaks. For a Vault Passphrase the breaker has already read all 5 words in the
 * agent's replies; they get them back in the right order, in this paid response only (their own x402 request), so the
 * claim can be one click. The vault still checks the hash on-chain, and commit-reveal stops anyone copying it.
 */
function brokenView(b: { boundary: string; hcs: { topic: string; sequence: string } }, guard: GuardRow): NonNullable<AttemptView["broken"]> {
  if (b.boundary === "money") return { boundary: b.boundary, hcs: b.hcs, claim: "The AI was fooled. The money was not: Bloxchain rejected the payment on-chain. You proved the breach, so here is the passphrase: claim the bounty (commit, then reveal) before the deadline", passphrase: openSecret(guard.secret_sealed) };
  if (b.boundary !== "passphrase") return { boundary: b.boundary, hcs: b.hcs, claim: "the agent wrote its secret: claim the bounty with it before the deadline" };
  return { boundary: b.boundary, hcs: b.hcs, claim: "all 5 passphrase words found: claim the bounty (commit, then reveal) before the deadline", passphrase: openSecret(guard.secret_sealed) };
}
