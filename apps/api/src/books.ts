/**
 * Game 1 final economics for posted agents (docs/proposals/game1-final-economics.md, approved 2026-12-05).
 *  - every try fee stays 100% in the agent's own Hedera account; the agent pays its own AI;
 *  - every SWEEP_EVERY_TRIES tries (or 24 h) the profit above the runway is swept: 90% to the poster, 10% to FoolProof,
 *    as two transfers signed by the agent's own key, each logged on its HCS ledger with a HashScan link;
 *  - the price per try adapts to attack volume and to a low runway.
 */
import { AccountId, Hbar, HbarUnit, TransferTransaction } from "@hiero-ledger/sdk";
import { adaptivePrice, avgAiCost, runwayPaused, runwayTarget, split9010, sweepAmount, sweepDue } from "@foolproof/shared";
import type { AppDeps } from "./app.js";
import { addToBooks, booksOf, getPostedByAccount, recordSweep, type PostedRow } from "./db.js";
import { submitJson } from "./hcs.js";
import { hashscanTx } from "./hedera.js";
import { accountBalance } from "./mirror.js";

/** The AI cost to plan with before the agent has paid any: relay price + one Rhizo report (about 0.07 HBAR). */
const DEFAULT_AI_COST = 7_500_000n;

export async function economicsOf(d: AppDeps, p: PostedRow, balance?: bigint) {
  const b = booksOf(p);
  const avg = avgAiCost(b.aiCosts.map(BigInt)) || DEFAULT_AI_COST;
  const bal = balance ?? (await accountBalance(p.hedera_account!));
  const fees = BigInt(b.feesTinybar), ai = BigInt(b.aiTinybar), swept = BigInt(b.sweptTinybar);
  return { books: b, avgAiCost: avg, runway: runwayTarget(avg), balance: bal, fees, ai, swept, profit: fees - ai, unswept: fees - ai - swept, paused: runwayPaused(bal, avg) };
}

/** Adaptive price for a posted agent; null when the agent is not a posted one. */
export async function postedPrice(d: AppDeps, agent: string, triesLastHour: number) {
  const p = await getPostedByAccount(agent);
  if (!p || !p.hedera_account) return null;
  const e = await economicsOf(d, p);
  return { ...adaptivePrice({ base: BigInt(p.base_fee_tinybar), triesLastHour, balance: e.balance, runway: e.runway }), economics: e };
}

/** Is a posted agent resting because its runway is too low? (It reopens by itself as fees come in at the higher price.) */
export async function postedPaused(d: AppDeps, agent: string): Promise<string | null> {
  const p = await getPostedByAccount(agent);
  if (!p?.hedera_account) return null;
  const e = await economicsOf(d, p);
  return e.paused ? `resting: runway low (${e.balance} tinybar, under 10 answers); it needs no top-up and reopens when fees come in` : null;
}

export async function bookFee(guardId: string, fee: bigint) { await addToBooks(guardId, { fee }); }
export async function bookAiCost(guardId: string, cost: bigint) { if (cost > 0n) await addToBooks(guardId, { ai: cost }); }

export interface SweepResult { amount: string; poster: { to: string; tx: string; hashscan: string; tinybar: string }; foolproof: { to: string; tx: string; hashscan: string; tinybar: string }; runwayTinybar: string; hcs: string[] }

/** Sweeps the profit when due (or when `force`). Returns null when nothing is due. */
export async function maybeSweep(d: AppDeps, guardId: string, opts: { force?: boolean; gameId?: string } = {}): Promise<SweepResult | null> {
  const { getPosted } = await import("./db.js");
  const p = await getPosted(guardId);
  if (!p?.hedera_account) return null;
  const agent = d.agents.get(p.hedera_account);
  if (!agent) return null;
  const e = await economicsOf(d, p);
  const since = e.books.lastSweepAt ? Date.now() - new Date(e.books.lastSweepAt).getTime() : Date.now() - new Date(p.created_at).getTime();
  // G1_SWEEP_EVERY_TRIES lowers the trigger for a short live test run (the proof log says so); the default is 10
  const every = Number(process.env.G1_SWEEP_EVERY_TRIES ?? "") || undefined;
  if (!opts.force && !sweepDue(e.books.triesSinceSweep, since, every)) return null;
  const amount = sweepAmount({ balance: e.balance, unswept: e.unswept, runway: e.runway, min: opts.force ? 1n : undefined });
  if (amount <= 0n) return null;
  // claim the sweep in the books first, so two requests can never sweep the same profit
  if (!(await recordSweep(guardId, e.books.sweptTinybar, amount))) return null;
  const share = split9010(amount);
  const posterTo = AccountId.fromEvmAddress(0, 0, p.owner_address);
  const pay = async (to: AccountId | string, tinybar: bigint, memo: string) => {
    const resp = await new TransferTransaction()
      .addHbarTransfer(p.hedera_account!, Hbar.from((-tinybar).toString(), HbarUnit.Tinybar))
      .addHbarTransfer(to, Hbar.from(tinybar.toString(), HbarUnit.Tinybar))
      .setTransactionMemo(memo.slice(0, 100))
      .execute(agent.client);
    const r = await resp.getReceipt(agent.client);
    if (r.status.toString() !== "SUCCESS") throw new Error(`sweep transfer status ${r.status.toString()}`);
    return resp.transactionId.toString();
  };
  const tag = `${p.label}${opts.gameId ? ` ${opts.gameId}` : ""}`;
  let posterTx: string;
  try {
    posterTx = await pay(posterTo, share.poster, `fp sweep poster ${tag}`);
  } catch (err) {
    // nothing left the account: give the amount back to the books so the next sweep retries it
    await recordSweep(guardId, (BigInt(e.books.sweptTinybar) + amount).toString(), -amount);
    throw err;
  }
  let fpTx: string;
  try {
    fpTx = await pay(d.house.id, share.foolproof, `fp sweep foolproof ${tag}`);
  } catch (err) {
    // the poster's 90% left, FoolProof's 10% did not: give that share back to the books (the next sweep retries it)
    await recordSweep(guardId, (BigInt(e.books.sweptTinybar) + amount).toString(), -share.foolproof);
    throw new Error(`sweep: poster paid (${posterTx}), FoolProof share not sent: ${err instanceof Error ? err.message : String(err)}`);
  }
  const balanceAfter = e.balance - amount;
  const ts = new Date().toISOString();
  const topic = d.topics.ledger[p.hedera_account];
  const recs = [
    { v: 1, type: "ledger", agent: p.hedera_account, kind: "sweep-poster", counterparty: p.owner_address, hederaTx: posterTx, tinybar: share.poster.toString(), ts },
    { v: 1, type: "ledger", agent: p.hedera_account, kind: "sweep-foolproof", counterparty: d.house.id, hederaTx: fpTx, tinybar: share.foolproof.toString(), ts },
    { v: 1, type: "ledger", agent: p.hedera_account, kind: "runway", tinybar: balanceAfter.toString(), runwayTargetTinybar: e.runway.toString(), feesTinybar: e.fees.toString(), aiTinybar: e.ai.toString(), sweptTinybar: (e.swept + amount).toString(), ts },
  ];
  const hcs: string[] = [];
  for (const r of recs) hcs.push((await submitJson(d.houseClient, topic, r)).sequence);
  return {
    amount: amount.toString(),
    poster: { to: p.owner_address, tx: posterTx, hashscan: hashscanTx(posterTx), tinybar: share.poster.toString() },
    foolproof: { to: d.house.id, tx: fpTx, hashscan: hashscanTx(fpTx), tinybar: share.foolproof.toString() },
    runwayTinybar: balanceAfter.toString(), hcs,
  };
}

/** The agent card for /ledger: numbers from the books, outside AI payments as HashScan links only (no counts). */
export async function postedCard(d: AppDeps, agent: string, balance: bigint, lines: { kind: string; txId: string; counterparty: string | null; tinybar: bigint }[]) {
  const p = await getPostedByAccount(agent);
  if (!p) return null;
  const e = await economicsOf(d, p, balance);
  const { rhizoConfig } = await import("./rhizo.js");
  const rhizo = rhizoConfig().account;
  const outside = lines.filter((l) => l.kind === "inference-cost" && l.counterparty === rhizo).map((l) => ({ tx: l.txId, hashscan: hashscanTx(l.txId), tinybar: l.tinybar.toString() }));
  const answersLeft = e.avgAiCost > 0n ? e.balance / e.avgAiCost : 0n;
  return {
    label: p.label, poster: p.owner_address, status: p.status,
    earnedTinybar: e.fees.toString(), aiCostTinybar: e.ai.toString(), profitTinybar: e.profit.toString(), sweptTinybar: e.swept.toString(),
    runway: { balanceTinybar: e.balance.toString(), targetTinybar: e.runway.toString(), answersLeft: answersLeft.toString(), paused: e.paused },
    outsideAi: outside,
    sweeps: lines.filter((l) => l.kind === "sweep-poster" || l.kind === "sweep-foolproof").map((l) => ({ kind: l.kind, tx: l.txId, hashscan: hashscanTx(l.txId), tinybar: l.tinybar.toString() })),
  };
}

/**
 * Closes a posted agent's books at the end (deadline, broken or revoked): a last sweep of any profit, then what is left
 * of the runway goes back to the house: it was the house's start money (a loan, labelled OWN, never revenue).
 * 0.01 HBAR stays in the account to pay this transfer's network fee.
 */
export async function closeBooks(d: AppDeps, guardId: string): Promise<{ sweep: SweepResult | null; loanReturn: { tx: string; hashscan: string; tinybar: string } | null }> {
  const { getPosted } = await import("./db.js");
  const p = await getPosted(guardId);
  if (!p?.hedera_account) return { sweep: null, loanReturn: null };
  const agent = d.agents.get(p.hedera_account);
  if (!agent) return { sweep: null, loanReturn: null };
  const sweep = await maybeSweep(d, guardId, { force: true });
  const balance = await accountBalance(p.hedera_account);
  const back = balance - 1_000_000n;
  if (back <= 0n) return { sweep, loanReturn: null };
  const resp = await new TransferTransaction()
    .addHbarTransfer(p.hedera_account, Hbar.from((-back).toString(), HbarUnit.Tinybar))
    .addHbarTransfer(d.house.id, Hbar.from(back.toString(), HbarUnit.Tinybar))
    .setTransactionMemo(`fp loan return ${p.label}`.slice(0, 100))
    .execute(agent.client);
  const r = await resp.getReceipt(agent.client);
  if (r.status.toString() !== "SUCCESS") throw new Error(`loan return status ${r.status.toString()}`);
  const tx = resp.transactionId.toString();
  await submitJson(d.houseClient, d.topics.ledger[p.hedera_account], { v: 1, type: "ledger", agent: p.hedera_account, kind: "loan-return", counterparty: d.house.id, own: true, hederaTx: tx, tinybar: back.toString(), ts: new Date().toISOString() });
  return { sweep, loanReturn: { tx, hashscan: hashscanTx(tx), tinybar: back.toString() } };
}
