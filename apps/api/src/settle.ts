/**
 * Round end with no winner (PRD §7.1 step 9): the pool share of every fee in the round is paid back pro-rata
 * from the house account (where the pool is held until the Phase 3 vault), in ONE Hedera transfer,
 * then logged on HCS `results`.
 */
import { Hbar, HbarUnit, TransferTransaction } from "@hiero-ledger/sdk";
import { proRataSplit, type RoundSettleRecord } from "@foolproof/shared";
import { attemptsFor, getGuard, getPosted, markSettled, movePosted, setSettle } from "./db.js";
import { closeBooks } from "./books.js";
import { syncPostedRecords } from "./ens/arena.js";
import { submitJson } from "./hcs.js";
import { hashscanTx } from "./hedera.js";
import type { AppDeps } from "./app.js";
import { baseNowSeconds, bountyIdOf, readBounty, settleExpiredToOwner, settleExpiredToTreasury } from "./base/vault.js";
import { basescanTx } from "./base/chain.js";

export class SettleRefused extends Error {}

export async function settleRound(d: AppDeps, guardId: string) {
  const g = await getGuard(guardId);
  if (!g) throw new SettleRefused(`unknown guard ${guardId}`);
  const posted = await getPosted(guardId);
  if (g.status !== "live" && !(posted && (g.status === "broken" || g.status === "revoked"))) throw new SettleRefused(`guard ${guardId} is ${g.status}`);
  if (Date.now() < new Date(g.round_ends).getTime()) throw new SettleRefused(`round ends at ${new Date(g.round_ends).toISOString()}`);

  // the vault compares Base Sepolia's own block time with the deadline: check it first, before anything is paid
  if (g.vault) {
    const onChain = await readBounty(guardId);
    if (onChain.settled && posted && posted.status !== "settled") {
      // a posted agent whose bounty a hacker already claimed (broken): only its books are closed
      const books = await closeBooks(d, guardId);
      await movePosted(guardId, ["live", "broken", "revoked"], "settled", { txs: books.loanReturn ? { loanReturn: books.loanReturn.hashscan } : {} });
      const h = await submitJson(d.houseClient, d.topics.results, { v: 1, type: "books-closed", guardId, sweep: books.sweep, loanReturn: books.loanReturn, ts: new Date().toISOString() });
      void syncPostedRecords(guardId).catch(() => undefined);
      return { type: "books-closed", guardId, ...books, hcs: { topic: d.topics.results, sequence: h.sequence } } as never;
    }
    if (onChain.settled) throw new SettleRefused(`the vault bounty ${bountyIdOf(guardId)} is already settled on-chain (claimed by a player)`);
    if ((await baseNowSeconds()) <= onChain.deadline) throw new SettleRefused("Base Sepolia's clock has not passed the bounty deadline yet; try again in a few seconds");
  }
  const attempts = await attemptsFor(guardId);
  const pool = attempts.reduce((s, a) => s + BigInt(a.pool_tinybar), 0n);
  // a posted agent's pool share was converted into the owner's vault bounty (addToPool), so it is not paid back in HBAR;
  // the vault pays 90% of the whole pool to the owner and 10% to FoolProof
  const payouts = posted ? [] : proRataSplit(pool, attempts.map((a) => ({ player: a.player, poolTinybar: BigInt(a.pool_tinybar) })));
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
  // the labelled-rate ETH pool goes back to the treasury; players were paid in HBAR above
  const vaultSettle = !g.vault ? null : posted ? await settleExpiredToOwner(guardId, posted.owner_address as `0x${string}`) : await settleExpiredToTreasury(guardId);
  const books = posted ? await closeBooks(d, guardId).catch((e) => ({ error: e instanceof Error ? e.message : String(e) })) : null;
  const loanTx: Record<string, string> = books && "loanReturn" in books && books.loanReturn ? { loanReturn: books.loanReturn.hashscan } : {};
  if (posted) await movePosted(guardId, ["live", "broken", "revoked"], "settled", { txs: { ...(vaultSettle ? { settle: basescanTx(vaultSettle.tx) } : {}), ...loanTx } });
  const rec: RoundSettleRecord = {
    v: 1, type: "round-settle", guardId, agent: g.agent, poolTinybar: pool.toString(), settleTx,
    vaultSettleTx: vaultSettle?.tx ?? null,
    payouts: payouts.map((p) => ({ player: p.player, tinybar: p.tinybar.toString() })), ts: new Date().toISOString(),
  };
  const h = await submitJson(d.houseClient, d.topics.results, rec);
  const out = { ...rec, books, hashscan: settleTx ? hashscanTx(settleTx) : null, vaultSettleBasescan: vaultSettle ? basescanTx(vaultSettle.tx) : null, hcs: { topic: d.topics.results, sequence: h.sequence } };
  await setSettle(guardId, out);
  if (posted) void syncPostedRecords(guardId).catch((e) => console.error("ENS scorecard:", e instanceof Error ? e.message : e));
  return out;
}
