/**
 * Phase 3, step 2: configure the governed account for the vault. Idempotent (reads back before each batch).
 *
 *  Guard batch (owner signs, relayer broadcasts):
 *    - register withdrawLarge(address,uint256) as a guarded function (request / approve / cancel after the time lock)
 *    - whitelist the vault as its only target
 *  Role batch:
 *    - role AI_AGENT (the test AI agent wallet): may only REQUEST the withdrawal
 *    - OWNER role: may APPROVE and CANCEL it (direct path, so the 1 day time lock applies)
 *
 *   npx tsx scripts/base-configure.ts
 */
import "dotenv/config";
import { GUARD_CONTROLLER_FUNCTION_SELECTORS, GuardConfigActionType, RoleConfigActionType, TxAction, encodeAddFunctionToRole, encodeAddTargetToWhitelist, encodeAddWallet, encodeCreateRole, encodeRegisterFunction } from "@bloxchain/sdk";
import { keccak256, toBytes, toFunctionSelector, type Address, type Hex } from "viem";
import { baseAccount, basePublic, basescanTx, loadBaseDeployment, saveBaseDeployment } from "../apps/api/src/base/chain.js";
import { governedAccount, guardControllerAs, guardDefinitions, rbacAs, rbacDefinitions, runGuardBatch, runRoleBatch } from "../apps/api/src/base/governance.js";

const WITHDRAW_SIG = "withdrawLarge(address,uint256)";
const WITHDRAW_SEL = toFunctionSelector(WITHDRAW_SIG) as Hex;
const AGENT_ROLE = "AI_AGENT";
const agentRoleHash = keccak256(toBytes(AGENT_ROLE)) as Hex;
const OWNER_ROLE_HASH = keccak256(toBytes("OWNER_ROLE")) as Hex;
const bit = (...a: number[]) => a.reduce((m, x) => m | (1 << x), 0);

const d = loadBaseDeployment();
const vault = d.vault as Address;
const pub = basePublic();
const owner = baseAccount("owner").address;
const gcOwner = guardControllerAs("owner");
console.log(`governed account ${governedAccount()}  vault ${vault}  withdrawLarge selector ${WITHDRAW_SEL}`);

// ---- guard batch ------------------------------------------------------------------------------------------------
const supported = (await gcOwner.getSupportedFunctions(owner)) as Hex[];
const registered = supported.map((s) => s.toLowerCase()).includes(WITHDRAW_SEL.toLowerCase());
let whitelisted = false;
if (registered) whitelisted = ((await gcOwner.getFunctionWhitelistTargets(WITHDRAW_SEL, owner)) as Address[]).some((t) => t.toLowerCase() === vault.toLowerCase());
const guardActions = [];
if (!registered) {
  guardActions.push({
    actionType: GuardConfigActionType.REGISTER_FUNCTION,
    data: encodeRegisterFunction(pub, guardDefinitions(), WITHDRAW_SIG, "VAULT_WITHDRAW_LARGE", [TxAction.EXECUTE_TIME_DELAY_REQUEST, TxAction.EXECUTE_TIME_DELAY_APPROVE, TxAction.EXECUTE_TIME_DELAY_CANCEL]),
  });
}
if (!whitelisted) guardActions.push({ actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST, data: encodeAddTargetToWhitelist(pub, guardDefinitions(), WITHDRAW_SEL, vault) });
if (guardActions.length) {
  const h = await runGuardBatch(guardActions);
  d.txs["guard-batch-register-and-whitelist"] = h;
  saveBaseDeployment(d);
  console.log(`guard batch done (inner status COMPLETED)  ${basescanTx(h)}`);
} else console.log("guard batch: already registered and whitelisted");

// ---- role batch -------------------------------------------------------------------------------------------------
const rbacOwner = rbacAs("owner");
const roles = ((await rbacOwner.getSupportedRoles(owner)) as Hex[]).map((r) => r.toLowerCase());
const roleActions = [];
const agent = baseAccount("ai-agent").address;
if (!roles.includes(agentRoleHash.toLowerCase())) {
  roleActions.push({ actionType: RoleConfigActionType.CREATE_ROLE, data: encodeCreateRole(pub, rbacDefinitions(), AGENT_ROLE, 2n) });
  roleActions.push({ actionType: RoleConfigActionType.ADD_WALLET, data: encodeAddWallet(pub, rbacDefinitions(), agentRoleHash, agent) });
  // the agent may only REQUEST a held withdrawal: on the vault function and on the controller's request handler
  roleActions.push({
    actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE,
    data: encodeAddFunctionToRole(pub, rbacDefinitions(), agentRoleHash, { functionSelector: WITHDRAW_SEL, grantedActionsBitmap: bit(TxAction.EXECUTE_TIME_DELAY_REQUEST), handlerForSelectors: [WITHDRAW_SEL] }),
  });
  roleActions.push({
    actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE,
    data: encodeAddFunctionToRole(pub, rbacDefinitions(), agentRoleHash, { functionSelector: GUARD_CONTROLLER_FUNCTION_SELECTORS.EXECUTE_WITH_TIMELOCK_SELECTOR, grantedActionsBitmap: bit(TxAction.EXECUTE_TIME_DELAY_REQUEST), handlerForSelectors: [GUARD_CONTROLLER_FUNCTION_SELECTORS.EXECUTE_WITH_TIMELOCK_SELECTOR] }),
  });
}
const ownerPerms = (await rbacOwner.getActiveRolePermissions(OWNER_ROLE_HASH, owner)) as { functionSelector: Hex; grantedActionsBitmap: number }[];
const ownerHas = (sel: Hex, act: number) => ownerPerms.some((p) => p.functionSelector.toLowerCase() === sel.toLowerCase() && (Number(p.grantedActionsBitmap) & (1 << act)) !== 0);
if (!ownerHas(WITHDRAW_SEL, TxAction.EXECUTE_TIME_DELAY_APPROVE) || !ownerHas(WITHDRAW_SEL, TxAction.EXECUTE_TIME_DELAY_CANCEL)) {
  roleActions.push({
    actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE,
    data: encodeAddFunctionToRole(pub, rbacDefinitions(), OWNER_ROLE_HASH, { functionSelector: WITHDRAW_SEL, grantedActionsBitmap: bit(TxAction.EXECUTE_TIME_DELAY_APPROVE, TxAction.EXECUTE_TIME_DELAY_CANCEL), handlerForSelectors: [WITHDRAW_SEL] }),
  });
}
if (roleActions.length) {
  const h = await runRoleBatch(roleActions);
  d.txs["role-batch-ai-agent-and-owner"] = h;
  saveBaseDeployment(d);
  console.log(`role batch done (inner status COMPLETED)  ${basescanTx(h)}`);
} else console.log("role batch: already configured");

console.log("owner role permissions now:", JSON.stringify(((await rbacOwner.getActiveRolePermissions(OWNER_ROLE_HASH, owner)) as { functionSelector: Hex; grantedActionsBitmap: number }[]).map((p) => [p.functionSelector, Number(p.grantedActionsBitmap)])));
