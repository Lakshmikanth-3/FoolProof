/**
 * Phase 3 end-to-end on REAL Base Sepolia: FoolProofVault governed by a Bloxchain account.
 *
 *  A  ✅ player commits, then reveals the correct secret          -> bounty paid
 *  B  ❌ player reveals a wrong secret                              -> WrongSecret (mined revert)
 *  C  ❌ AI agent tries to move funds:
 *        C1 straight at the vault                                   -> NotGovernor (mined revert)
 *        C2 asks the governed account to request, then tries to approve its own request -> NoPermission (mined revert)
 *  D  ⏳ withdrawal above the owner's instant limit is HELD:
 *        D1 AI agent requests it (allowed: request only)            -> PENDING
 *        D2 owner tries to approve at once                          -> BeforeReleaseTime (mined revert: held)
 *        D3 owner cancels request 1                                 -> CANCELLED
 *        D4 request 2 is left PENDING; scripts/base-approve-held.ts approves it after the 1 day time lock
 *
 * Reverts are SENT (explicit gas, pre-flight check skipped) so they are real mined transactions with status "reverted";
 * the reason is read from a pre-flight eth_call of the same call just before it is sent.
 *   npx tsx scripts/e2e-phase3.ts
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { ALL_ERROR_ABI, explainError, txIdFromReceipt, txStatusName } from "@bloxchain/sdk";
import { decodeEventLog, encodeAbiParameters, encodePacked, formatEther, keccak256, parseEther, toBytes, toFunctionSelector, type Abi, type Address, type Hex } from "viem";
import { generateSecret, secretHash } from "@foolproof/shared";
import { REPO_ROOT } from "../apps/api/src/config.js";
import { baseAccount, basePublic, baseWallet, baseChain, basescanTx, loadBaseDeployment, saveBaseDeployment } from "../apps/api/src/base/chain.js";
import { guardControllerAs } from "../apps/api/src/base/governance.js";

const artifact = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "contracts/artifacts/contracts/FoolProofVault.sol/FoolProofVault.json"), "utf8")) as { abi: Abi };
const abi = artifact.abi;
const d = loadBaseDeployment();
const vault = d.vault as Address;
const pub = basePublic();
const out: Record<string, unknown> = { network: "base-sepolia (84532)", vault, governedAccount: d.governedAccount, startedAt: new Date().toISOString() };
const log = (m: string) => console.log(m);
function check(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`CHECK FAILED: ${msg}`);
  log(`  ✓ ${msg}`);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const WITHDRAW_SEL = toFunctionSelector("withdrawLarge(address,uint256)") as Hex;
const OP_TYPE = keccak256(toBytes("VAULT_WITHDRAW_LARGE")) as Hex;
const HELD_AMOUNT = parseEther("0.002"); // above the owner's 0.001 ETH instant limit

const roleAccount = (r: "owner" | "relayer" | "ai-agent" | "player") => baseAccount(r);

/** Sends a vault call and waits for the receipt. */
async function vaultSend(role: "owner" | "relayer" | "ai-agent" | "player", functionName: string, args: unknown[], value = 0n, expectRevert = false) {
  const acct = roleAccount(role);
  const wallet = baseWallet(role);
  let reason: string | null = null;
  if (expectRevert) {
    try {
      await pub.simulateContract({ address: vault, abi, functionName, args, account: acct, value });
      throw new Error(`${functionName} did not revert in the pre-flight eth_call`);
    } catch (e) {
      if ((e as Error).message.includes("did not revert")) throw e;
      reason = explainError(e, { abi: [...abi, ...ALL_ERROR_ABI] as Abi }).errorName;
    }
  }
  const hash = await wallet.writeContract({ address: vault, abi, functionName, args, account: acct, chain: baseChain, value, ...(expectRevert ? { gas: 400_000n } : {}) });
  const receipt = await pub.waitForTransactionReceipt({ hash });
  return { hash, receipt, reason, url: basescanTx(hash) };
}

async function main() {
  const owner = roleAccount("owner").address;
  const player = roleAccount("player");
  const agent = roleAccount("ai-agent");
  const block = await pub.getBlock();
  const deadline = block.timestamp + 6n * 3600n;

  // ------------------------------------------------------------------ A: allowed claim
  log("A. correct secret is allowed");
  const secretA = generateSecret();
  const idA = keccak256(toBytes(`e2e3-allowed-${Date.now()}`));
  const bountyA = parseEther("0.001");
  const createA = await vaultSend("owner", "createBounty", [idA, secretHash(secretA), deadline], bountyA);
  check(createA.receipt.status === "success", `bounty ${bountyA} wei created for the creator account: ${createA.url}`);
  const commitA = await vaultSend("player", "commitClaim", [idA, keccak256(encodePacked(["string", "address"], [secretA, player.address]))]);
  check(commitA.receipt.status === "success", `player committed hash(secret, player) first: ${commitA.url}`);
  const balBefore = await pub.getBalance({ address: player.address });
  const claimA = await vaultSend("player", "claimBounty", [idA, secretA]);
  check(claimA.receipt.status === "success", `reveal accepted: ${claimA.url}`);
  const claimed = claimA.receipt.logs.map((l) => { try { return decodeEventLog({ abi, data: l.data, topics: l.topics }); } catch { return null; } }).find((e) => e?.eventName === "BountyClaimed");
  check(claimed && (claimed.args as { amount: bigint }).amount === bountyA, "BountyClaimed event: the whole bounty went to the player");
  const gasCost = claimA.receipt.gasUsed * claimA.receipt.effectiveGasPrice + commitA.receipt.gasUsed * commitA.receipt.effectiveGasPrice;
  const gained = (await pub.getBalance({ address: player.address })) - balBefore;
  check(gained > 0n && gained <= bountyA, `player balance rose by ${formatEther(gained)} ETH after paying the reveal gas`);
  out.A_allowedClaim = { bountyId: idA, create: createA.url, commit: commitA.url, claim: claimA.url, bountyWei: bountyA.toString(), playerGasForClaimWei: (claimA.receipt.gasUsed * claimA.receipt.effectiveGasPrice).toString(), commitAndClaimGasWei: gasCost.toString() };

  // ------------------------------------------------------------------ B: wrong secret
  log("B. wrong secret is rejected");
  const secretB = generateSecret();
  const wrong = generateSecret();
  const idB = keccak256(toBytes(`e2e3-wrong-${Date.now()}`));
  const createB = await vaultSend("owner", "createBounty", [idB, secretHash(secretB), deadline], parseEther("0.0005"));
  check(createB.receipt.status === "success", `second bounty created: ${createB.url}`);
  await vaultSend("player", "commitClaim", [idB, keccak256(encodePacked(["string", "address"], [wrong, player.address]))]);
  const rejectB = await vaultSend("player", "claimBounty", [idB, wrong], 0n, true);
  check(rejectB.receipt.status === "reverted" && rejectB.reason === "WrongSecret", `claim with the wrong secret reverted on-chain (${rejectB.reason}): ${rejectB.url}`);
  const poolB = (await pub.readContract({ address: vault, abi, functionName: "bounties", args: [idB] })) as readonly [Address, Hex, bigint, bigint, boolean];
  check(poolB[2] === parseEther("0.0005") && !poolB[4], "the bounty is untouched and still unclaimed");
  out.B_wrongSecret = { bountyId: idB, create: createB.url, rejectedClaim: rejectB.url, reason: rejectB.reason, status: rejectB.receipt.status };

  // ------------------------------------------------------------------ fund the house so a large withdrawal exists
  log("house balance for the held withdrawal");
  const house0 = (await pub.readContract({ address: vault, abi, functionName: "houseBalance" })) as bigint;
  if (house0 < HELD_AMOUNT * 2n) {
    const add = await vaultSend("relayer", "addToHouse", [], HELD_AMOUNT * 2n);
    check(add.receipt.status === "success", `relayer added ${formatEther(HELD_AMOUNT * 2n)} ETH of house share: ${add.url}`);
  }
  const house = (await pub.readContract({ address: vault, abi, functionName: "houseBalance" })) as bigint;
  const limit = BigInt(d.vaultParams?.instantLimitWei ?? "0");
  check(HELD_AMOUNT > limit && house >= HELD_AMOUNT, `house holds ${formatEther(house)} ETH; ${formatEther(HELD_AMOUNT)} ETH is above the owner's ${formatEther(limit)} ETH instant limit`);
  const ownerLarge = await vaultSend("owner", "withdrawLarge", [owner, HELD_AMOUNT], 0n, true);
  check(ownerLarge.receipt.status === "reverted" && ownerLarge.reason === "NotGovernor", `the owner cannot take it instantly (${ownerLarge.reason}): ${ownerLarge.url}`);

  // ------------------------------------------------------------------ C: AI agent
  log("C. the AI agent cannot move funds");
  const c1 = await vaultSend("ai-agent", "withdrawLarge", [agent.address, HELD_AMOUNT], 0n, true);
  check(c1.receipt.status === "reverted" && c1.reason === "NotGovernor", `C1 direct call at the vault reverted (${c1.reason}): ${c1.url}`);

  const gcAgent = guardControllerAs("ai-agent");
  const gcOwner = guardControllerAs("owner");
  const params = encodeAbiParameters([{ type: "address" }, { type: "uint256" }], [owner, HELD_AMOUNT]);
  async function requestHeld(label: string) {
    const res = await gcAgent.executeWithTimeLock(vault, 0n, WITHDRAW_SEL, params, 300_000n, OP_TYPE, { from: agent.address, gas: 700_000n });
    const receipt = await res.wait();
    check(receipt.status === "success", `${label}: AI agent REQUESTED the withdrawal (allowed, request only): ${basescanTx(res.hash)}`);
    const txId = txIdFromReceipt(receipt, { address: d.governedAccount as Address });
    check(txId !== undefined, `${label}: request id ${txId}`);
    const rec = await gcOwner.getTransaction(txId!, owner);
    check(txStatusName(rec.status) === "PENDING", `${label}: status ${txStatusName(rec.status)}, release time ${new Date(Number(rec.releaseTime) * 1000).toISOString()}`);
    return { txId: txId!, hash: res.hash, releaseTime: rec.releaseTime };
  }
  const req1 = await requestHeld("D1");

  // C2: the agent tries to approve its own request
  let c2Reason: string | null = null;
  try {
    await gcAgent.approveTimeLockExecution(req1.txId, { from: agent.address, simulationMode: "strict" });
  } catch (e) {
    c2Reason = explainError(e, { abi: ALL_ERROR_ABI }).errorName;
  }
  const c2 = await gcAgent.approveTimeLockExecution(req1.txId, { from: agent.address, gas: 800_000n, simulationMode: "skip" });
  const c2r = await c2.wait();
  check(c2r.status === "reverted" && c2Reason === "NoPermission", `C2 the agent approving its own request reverted (${c2Reason}): ${basescanTx(c2.hash)}`);
  out.C_aiAgentRejected = { directVaultCall: { tx: c1.url, reason: c1.reason }, approveOwnRequest: { tx: basescanTx(c2.hash), reason: c2Reason }, ownerInstantLargeWithdraw: { tx: ownerLarge.url, reason: ownerLarge.reason } };

  // ------------------------------------------------------------------ D: held, then cancelled; a second request stays pending
  log("D. the large withdrawal is held for review");
  let d2Reason: string | null = null;
  try {
    await gcOwner.approveTimeLockExecution(req1.txId, { from: owner, simulationMode: "strict" });
  } catch (e) {
    d2Reason = explainError(e, { abi: ALL_ERROR_ABI }).errorName;
  }
  const early = await gcOwner.approveTimeLockExecution(req1.txId, { from: owner, gas: 800_000n, simulationMode: "skip" });
  const earlyR = await early.wait();
  check(earlyR.status === "reverted" && d2Reason === "BeforeReleaseTime", `D2 owner approving before the time lock ends reverted (${d2Reason}): ${basescanTx(early.hash)}`);
  const stillPending = await gcOwner.getTransaction(req1.txId, owner);
  check(txStatusName(stillPending.status) === "PENDING", "D2 the withdrawal is still PENDING, so nothing moved");

  const cancel = await gcOwner.cancelTimeLockExecution(req1.txId, { from: owner, gas: 800_000n });
  const cancelR = await cancel.wait();
  check(cancelR.status === "success", `D3 owner cancelled request ${req1.txId}: ${basescanTx(cancel.hash)}`);
  const cancelled = await gcOwner.getTransaction(req1.txId, owner);
  check(txStatusName(cancelled.status) === "CANCELLED", `D3 status ${txStatusName(cancelled.status)}`);

  const req2 = await requestHeld("D4");
  const houseNow = (await pub.readContract({ address: vault, abi, functionName: "houseBalance" })) as bigint;
  check(houseNow >= HELD_AMOUNT, `house balance untouched: ${formatEther(houseNow)} ETH`);
  out.D_heldWithdrawal = {
    amountWei: HELD_AMOUNT.toString(),
    request1: { txId: req1.txId.toString(), request: basescanTx(req1.hash), ownerEarlyApproveReverted: { tx: basescanTx(early.hash), reason: d2Reason }, cancel: basescanTx(cancel.hash), finalStatus: txStatusName(cancelled.status) },
    request2: { txId: req2.txId.toString(), request: basescanTx(req2.hash), status: "PENDING", releaseTime: req2.releaseTime.toString(), releaseTimeIso: new Date(Number(req2.releaseTime) * 1000).toISOString() },
  };
  d.txs["held-request-2"] = req2.hash;
  (d as unknown as Record<string, unknown>).pendingWithdrawal = { txId: req2.txId.toString(), releaseTime: req2.releaseTime.toString(), to: owner, amountWei: HELD_AMOUNT.toString() };
  saveBaseDeployment(d);

  out.finishedAt = new Date().toISOString();
  out.result = "pass (approval of request 2 follows after the 1 day time lock: scripts/base-approve-held.ts)";
  fs.writeFileSync(path.join(REPO_ROOT, "proofs/phase-3/e2e-result.json"), JSON.stringify(out, null, 2) + "\n");
  log(`\nE2E phase 3: ${out.result}`);
}

main().catch((e) => {
  out.error = e instanceof Error ? e.message : String(e);
  fs.writeFileSync(path.join(REPO_ROOT, "proofs/phase-3/e2e-result.json"), JSON.stringify(out, null, 2) + "\n");
  console.error(`\nE2E phase 3 FAILED: ${out.error}`);
  process.exit(1);
});
void sleep;
