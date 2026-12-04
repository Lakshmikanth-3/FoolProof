/**
 * Phase 3, last step: the OWNER approves the withdrawal that has been held since scripts/e2e-phase3.ts, after the
 * governed account's 1 day time lock. Refuses to run early (it prints the release time instead of sending a revert).
 * Reads the house balance and the recipient balance before and after, and asserts the amount actually moved.
 *
 *   npx tsx scripts/base-approve-held.ts
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { ALL_ERROR_ABI, explainError, txStatusName } from "@bloxchain/sdk";
import { formatEther, parseAbi, type Address } from "viem";
import { REPO_ROOT } from "../apps/api/src/config.js";
import { baseAccount, basePublic, basescanTx, loadBaseDeployment, saveBaseDeployment } from "../apps/api/src/base/chain.js";
import { guardControllerAs } from "../apps/api/src/base/governance.js";

const d = loadBaseDeployment();
const pending = (d as unknown as { pendingWithdrawal?: { txId: string; releaseTime: string; to: Address; amountWei: string } }).pendingWithdrawal;
if (!pending) throw new Error("no pendingWithdrawal in config/base-sepolia.json; run scripts/e2e-phase3.ts first");
const pub = basePublic();
const owner = baseAccount("owner").address;
const gc = guardControllerAs("owner");
const vault = d.vault as Address;
const vaultAbi = parseAbi(["function houseBalance() view returns (uint256)"]);

const txId = BigInt(pending.txId);
const rec = await gc.getTransaction(txId, owner);
console.log(`request ${txId}: ${txStatusName(rec.status)}, release time ${new Date(Number(rec.releaseTime) * 1000).toISOString()}`);
const chainNow = (await pub.getBlock()).timestamp;
if (chainNow < rec.releaseTime) {
  console.log(`Still held: ${Number(rec.releaseTime - chainNow)} s to go. Run this again after the release time.`);
  process.exit(2);
}
if (txStatusName(rec.status) !== "PENDING") throw new Error(`request ${txId} is ${txStatusName(rec.status)}, not PENDING`);

const houseBefore = (await pub.readContract({ address: vault, abi: vaultAbi, functionName: "houseBalance" })) as bigint;
const toBefore = await pub.getBalance({ address: pending.to });
let res;
try {
  res = await gc.approveTimeLockExecution(txId, { from: owner, gas: 1_500_000n });
} catch (e) {
  throw new Error(`approve failed: ${explainError(e, { abi: ALL_ERROR_ABI }).message}`);
}
await gc.waitForTransactionAndAssertInner(res);
const after = await gc.getTransaction(txId, owner);
const houseAfter = (await pub.readContract({ address: vault, abi: vaultAbi, functionName: "houseBalance" })) as bigint;
const toAfter = await pub.getBalance({ address: pending.to });
const amount = BigInt(pending.amountWei);
if (txStatusName(after.status) !== "COMPLETED") throw new Error(`status after approve: ${txStatusName(after.status)}`);
if (houseBefore - houseAfter !== amount) throw new Error(`house balance moved by ${houseBefore - houseAfter}, expected ${amount}`);
if (toAfter - toBefore < amount - 10n ** 15n) throw new Error(`recipient balance rose by ${toAfter - toBefore}`);
console.log(`APPROVED after the time lock: ${basescanTx(res.hash)}`);
console.log(`status ${txStatusName(after.status)}; house ${formatEther(houseBefore)} -> ${formatEther(houseAfter)} ETH; recipient +${formatEther(toAfter - toBefore)} ETH (includes owner's own gas if recipient is the owner)`);

const resultFile = path.join(REPO_ROOT, "proofs/phase-3/e2e-result.json");
const result = JSON.parse(fs.readFileSync(resultFile, "utf8"));
result.D_heldWithdrawal.request2.approvedAfterTimeLock = { tx: basescanTx(res.hash), finalStatus: txStatusName(after.status), houseBeforeWei: houseBefore.toString(), houseAfterWei: houseAfter.toString(), approvedAt: new Date().toISOString() };
fs.writeFileSync(resultFile, JSON.stringify(result, null, 2) + "\n");
d.txs["held-request-2-approved"] = res.hash;
saveBaseDeployment(d);
