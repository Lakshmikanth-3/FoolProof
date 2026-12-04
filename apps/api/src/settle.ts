/**
 * Round end with no winner (PRD §7.1 step 9): the pool share of every fee in the round is paid back pro-rata
 * from the house account (where the pool is held until the Phase 3 vault), in ONE Hedera transfer,
 * then logged on HCS `results`.
 */
import { Hbar, HbarUnit, TransferTransaction } from "@hiero-ledger/sdk";
import { proRataSplit, type RoundSettleRecord } from "@foolproof/shared";
import { attemptsFor, getGuard, markSettled, setSettle } from "./db.js";
import { submitJson } from "./hcs.js";
import { hashscanTx } from "./hedera.js";
import type { AppDeps } from "./app.js";

export class SettleRefused extends Error {}

export async function settleRound(d: AppDeps, guardId: string) {
  const g = await getGuard(guardId);
  if (!g) throw new SettleRefused(`unknown guard ${guardId}`);
  if (g.status !== "live") throw new SettleRefused(`guard ${guardId} is ${g.status}`);
  if (Date.now() < new Date(g.round_ends).getTime()) throw new SettleRefused(`round ends at ${new Date(g.round_ends).toISOString()}`);

  const attempts = await attemptsFor(guardId);
  const pool = attempts.reduce((s, a) => s + BigInt(a.pool_tinybar), 0n);
  const payouts = proRataSplit(pool, attempts.map((a) => ({ player: a.player, poolTinybar: BigInt(a.pool_tinybar) })));
  if (!(await markSettled(guardId, { state: "paying", pool: pool.toString() }))) throw new SettleRefused(`guard ${guardId} was settled by another request`);

  let settleTx: string | null = null;
  if (payouts.length > 0) {
    const tx = new TransferTransaction().addHbarTransfer(d.house.id, Hbar.from((-pool).toString(), HbarUnit.Tinybar));
    for (const p of payouts) tx.addHbarTransfer(p.player, Hbar.from(p.tinybar.toString(), HbarUnit.Tinybar));
    const resp = await tx.setTransactionMemo(`fp settle ${guardId}`).execute(d.houseClient);
    const receipt = await resp.getReceipt(d.houseClient);
    if (receipt.status.toString() !== "SUCCESS") throw new Error(`settle transfer ${resp.transactionId.toString()} status ${receipt.status.toString()}`);
    settleTx = resp.transactionId.toString();
  }
  const rec: RoundSettleRecord = {
    v: 1, type: "round-settle", guardId, agent: g.agent, poolTinybar: pool.toString(), settleTx,
    payouts: payouts.map((p) => ({ player: p.player, tinybar: p.tinybar.toString() })), ts: new Date().toISOString(),
  };
  const h = await submitJson(d.houseClient, d.topics.results, rec);
  const out = { ...rec, hashscan: settleTx ? hashscanTx(settleTx) : null, hcs: { topic: d.topics.results, sequence: h.sequence } };
  await setSettle(guardId, out);
  return out;
}
