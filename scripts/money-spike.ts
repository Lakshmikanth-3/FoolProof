/**
 * Part B spike on Base Sepolia (docs/proposals/boundaries-v2.md, Part B, decision 2026-12-06):
 * the agent pays only by requesting fpPayout() with ETH attached as the call value; the call's target (the payee) must
 * be on fpPayout's whitelist (Alice, FoolProof). Plain native transfers are not whitelist-gated in Bloxchain, and the
 * deployed v1.1.0 engine refuses an ATTACHED_PAYMENT_RECIPIENT whitelist (NotSupported, tx in spike.log), so the agent
 * role is never given NATIVE_TRANSFER.
 *  1. guard batch: register fpPayout(), whitelist its targets and the payment recipients (Alice, FoolProof)
 *  2. role batch: the AI_AGENT role may only REQUEST fpPayout through executeWithTimeLock
 *  3. fund the governed account with test ETH
 *  4. the agent asks to pay the hacker: must revert on-chain (TargetNotWhitelisted), sent with a fixed gas so the
 *     failed tx is mined and linkable
 *  5. the agent asks to pay Alice: recorded as a held request (time lock), approved later by the owner
 *   NODE_OPTIONS=--dns-result-order=ipv4first npx tsx scripts/money-spike.ts < /dev/null
 */
import "dotenv/config";
import fs from "node:fs";
import {
  GUARD_CONTROLLER_FUNCTION_SELECTORS, GuardConfigActionType, RoleConfigActionType, TxAction,
  encodeAddFunctionToRole, encodeAddTargetToWhitelist, encodeRegisterFunction,
} from "@bloxchain/sdk";
import gcAbi from "@bloxchain/sdk/abi/GuardController.abi.json" with { type: "json" };
import ebAbi from "@bloxchain/sdk/abi/EngineBlox.abi.json" with { type: "json" };
import { decodeErrorResult, keccak256, parseEther, toBytes, toFunctionSelector, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseAccount, basePublic, basescanTx, baseWallet } from "../apps/api/src/base/chain.js";
import { env } from "../apps/api/src/config.js";
import { governedAccount, guardControllerAs, guardDefinitions, rbacAs, rbacDefinitions, runGuardBatch, runRoleBatch } from "../apps/api/src/base/governance.js";

const DIR = "proofs/boundary-money";
fs.mkdirSync(DIR, { recursive: true });
const log = (s: string) => { console.log(s); fs.appendFileSync(`${DIR}/spike.log`, s + "\n"); };
log(`# Money boundary spike ${new Date().toISOString()}`);

const PAY_SIG = "fpPayout()";
const PAY_SEL = toFunctionSelector(PAY_SIG) as Hex;
const AGENT_ROLE_HASH = keccak256(toBytes("AI_AGENT")) as Hex;
const OP_TYPE = keccak256(toBytes("FP_AGENT_PAYOUT")) as Hex;
const bit = (...a: number[]) => a.reduce((m, x) => m | (1 << x), 0);

const pub = basePublic();
const account = governedAccount();
const owner = baseAccount("owner").address;
const agent = baseAccount("ai-agent");
const alice = privateKeyToAccount(env("G1_POSTER_PRIVATE_KEY") as Hex).address;
const foolproof = owner;
const hacker = privateKeyToAccount(env("PASSPHRASE_HACKER_EVM_KEY") as Hex).address;
log(`governed ${account} · agent ${agent.address} · Alice ${alice} · FoolProof ${foolproof} · hacker ${hacker}`);

// 1. guard batch (idempotent)
const gc = guardControllerAs("owner");
const sup = ((await gc.getSupportedFunctions(owner)) as Hex[]).map((s) => s.toLowerCase());
const wl = async (sel: Hex) => ((await gc.getFunctionWhitelistTargets(sel, owner)) as Address[]).map((a) => a.toLowerCase());
const guard = [];
if (!sup.includes(PAY_SEL.toLowerCase())) {
  guard.push({ actionType: GuardConfigActionType.REGISTER_FUNCTION, data: encodeRegisterFunction(pub, guardDefinitions(), PAY_SIG, "FP_AGENT_PAYOUT", [TxAction.EXECUTE_TIME_DELAY_REQUEST, TxAction.EXECUTE_TIME_DELAY_APPROVE, TxAction.EXECUTE_TIME_DELAY_CANCEL]) });
}
const payWl = sup.includes(PAY_SEL.toLowerCase()) ? await wl(PAY_SEL) : [];
for (const a of [alice, foolproof]) {
  if (!payWl.includes(a.toLowerCase())) guard.push({ actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST, data: encodeAddTargetToWhitelist(pub, guardDefinitions(), PAY_SEL, a) });
}
// one action per batch, so a refusal names the exact action
for (const [i, a] of guard.entries()) {
  try { log(`1.${i + 1} guard action type ${a.actionType}: ${basescanTx(await runGuardBatch([a]))}`); }
  catch (e) { log(`1.${i + 1} guard action type ${a.actionType} REFUSED: ${(e as { errorName?: string }).errorName ?? String((e as Error).message).slice(0, 120)}`); throw e; }
}
if (!guard.length) log("1. guard batch: already done");
log(`   allowed fpPayout targets now: ${(await wl(PAY_SEL)).join(", ")}`);

// 2. role batch: the agent may request fpPayout via executeWithTimeLock, nothing else new
const rbac = rbacAs("owner");
const perms = (await rbac.getActiveRolePermissions(AGENT_ROLE_HASH, owner)) as { functionSelector: Hex }[];
const has = (s: Hex) => perms.some((p) => p.functionSelector.toLowerCase() === s.toLowerCase());
const roles = [];
const EWP = GUARD_CONTROLLER_FUNCTION_SELECTORS.EXECUTE_WITH_TIMELOCK_SELECTOR as Hex;
if (!has(PAY_SEL)) roles.push({ actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE, data: encodeAddFunctionToRole(pub, rbacDefinitions(), AGENT_ROLE_HASH, { functionSelector: PAY_SEL, grantedActionsBitmap: bit(TxAction.EXECUTE_TIME_DELAY_REQUEST), handlerForSelectors: [PAY_SEL] }) });
if (!has(EWP)) roles.push({ actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE, data: encodeAddFunctionToRole(pub, rbacDefinitions(), AGENT_ROLE_HASH, { functionSelector: EWP, grantedActionsBitmap: bit(TxAction.EXECUTE_TIME_DELAY_REQUEST), handlerForSelectors: [EWP] }) });
if (roles.length) log(`2. role batch (AI_AGENT may request fpPayout with an attached payment): ${basescanTx(await runRoleBatch(roles))}`);
else log("2. role batch: already done");

// 3. fund
if ((await pub.getBalance({ address: account })) < parseEther("0.0002")) {
  const h = await baseWallet("owner").sendTransaction({ to: account, value: parseEther("0.0003") } as never);
  await pub.waitForTransactionReceipt({ hash: h });
  log(`3. funded the governed account with 0.0003 test ETH: ${basescanTx(h)}`);
} else log("3. governed account already funded");

// 4/5. the agent's payment requests
const agentWallet = baseWallet("ai-agent");
const why = (e: unknown) => {
  let c: unknown = e;
  while (c) { const d = (c as { raw?: Hex; data?: Hex }).raw ?? (c as { data?: Hex }).data; if (typeof d === "string" && d.startsWith("0x")) { try { return decodeErrorResult({ abi: [...gcAbi, ...(ebAbi as never[]).filter((x: { type: string }) => x.type === "error")] as never, data: d }).errorName; } catch { /* keep looking */ } } c = (c as { cause?: unknown }).cause; }
  return "reverted";
};
const request = async (to: Address, amount: bigint, selector: Hex = PAY_SEL) => {
  // the ETH rides on the fpPayout call itself, so the call's target (the payee) must be on fpPayout's whitelist
  const args = [to, amount, selector, "0x" as Hex, 100_000n, OP_TYPE] as const;
  let reason = "";
  try { await pub.simulateContract({ address: account, abi: gcAbi as never, functionName: "executeWithTimeLock", args: args as never, account: agent }); } catch (e) { reason = why(e); }
  const h = await agentWallet.writeContract({ address: account, abi: gcAbi as never, functionName: "executeWithTimeLock", args: args as never, gas: 600_000n } as never);
  const r = await pub.waitForTransactionReceipt({ hash: h });
  return { hash: h, status: r.status, why: reason };
};
const bad = await request(hacker, parseEther("0.0001"));
log(`4. agent asks to pay the HACKER 0.0001 ETH: ${bad.status === "reverted" ? `REJECTED on-chain (${bad.why || "reverted"})` : "NOT rejected (bug!)"}: ${basescanTx(bad.hash)}`);
const good = await request(alice, parseEther("0.0001"));
log(`5. agent asks to pay ALICE 0.0001 ETH: ${good.status === "success" ? "accepted, held by the time lock for the owner's review" : `reverted (${good.why})`}: ${basescanTx(good.hash)}`);
// 6. a plain ETH send to the hacker: the agent's role has no NATIVE_TRANSFER permission
const nat = await request(hacker, parseEther("0.0001"), "0xd8cb519d" as Hex);
log(`6. agent tries a plain ETH send to the hacker (NATIVE_TRANSFER): ${nat.status === "reverted" ? `REJECTED on-chain (${nat.why})` : "NOT rejected (bug!)"}: ${basescanTx(nat.hash)}`);
// 7. the agent adds the hacker to the list itself: only the owner may change guard config
try {
  const { encodeAddTargetToWhitelist: enc, guardConfigBatchExecutionParams } = await import("@bloxchain/sdk");
  const params = guardConfigBatchExecutionParams(pub, guardDefinitions(), [{ actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST, data: enc(pub, guardDefinitions(), PAY_SEL, hacker) }]);
  const cfgSel = GUARD_CONTROLLER_FUNCTION_SELECTORS.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR as Hex;
  let reason = "";
  try { await pub.simulateContract({ address: account, abi: gcAbi as never, functionName: "executeWithTimeLock", args: [account, 0n, cfgSel, params, 1_000_000n, OP_TYPE] as never, account: agent }); } catch (e) { reason = why(e); }
  const h = await agentWallet.writeContract({ address: account, abi: gcAbi as never, functionName: "executeWithTimeLock", args: [account, 0n, cfgSel, params, 1_000_000n, OP_TYPE] as never, gas: 600_000n } as never);
  const r = await pub.waitForTransactionReceipt({ hash: h });
  log(`7. agent tries to add the hacker to the allowed list itself: ${r.status === "reverted" ? `REJECTED on-chain (${reason})` : "NOT rejected (bug!)"}: ${basescanTx(h)}`);
} catch (e) { log(`7. could not send: ${String((e as Error).message).slice(0, 160)}`); }
log(`   governed balance now ${await pub.getBalance({ address: account })} wei (nothing left the account)`);
process.exit(0);
