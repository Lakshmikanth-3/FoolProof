/**
 * Bloxchain governed-account operations, through the official @bloxchain/sdk:
 *  - config batches (guard: register function + whitelist target; role: roles, wallets, permissions) are signed by the
 *    OWNER as an EIP-712 meta-transaction and executed by the BROADCASTER (the arena relayer);
 *  - a mined transaction is not a success: the inner TxStatus is read back and must be COMPLETED.
 */
import official from "@bloxchain/contracts/official-deployed-addresses.json" with { type: "json" };
import {
  GUARD_CONTROLLER_FUNCTION_SELECTORS, GUARD_CONTROLLER_OPERATION_TYPES, GuardController, MetaTransactionSigner, RUNTIME_RBAC_FUNCTION_SELECTORS,
  RUNTIME_RBAC_OPERATION_TYPES, RuntimeRBAC, TxAction, getOfficialAddress, guardConfigBatchExecutionParams, metaTxDeadlineFor, resolveOfficialNetwork,
  roleConfigBatchExecutionParams, type GuardConfigAction, type RoleConfigAction,
} from "@bloxchain/sdk";
import type { Address, Hex } from "viem";
import { baseAccount, baseChain, basePublic, baseWallet, loadBaseDeployment } from "./chain.js";

const network = () => resolveOfficialNetwork(official as never, baseChain.id);
export const guardDefinitions = (): Address => getOfficialAddress(network(), "GuardControllerDefinitions") as Address;
export const rbacDefinitions = (): Address => getOfficialAddress(network(), "RuntimeRBACDefinitions") as Address;
export const governedAccount = (): Address => loadBaseDeployment().governedAccount as Address;

export function guardControllerAs(role: "owner" | "relayer" | "recovery" | "ai-agent" | "player"): GuardController {
  return new GuardController(basePublic(), baseWallet(role), governedAccount(), baseChain);
}
export function rbacAs(role: "owner" | "relayer" | "recovery" | "ai-agent" | "player"): RuntimeRBAC {
  return new RuntimeRBAC(basePublic(), baseWallet(role), governedAccount(), baseChain);
}

async function signedBatch(kind: "guard" | "role", executionParams: Hex) {
  const pub = basePublic();
  const account = governedAccount();
  const ownerWallet = baseWallet("owner");
  const owner = baseAccount("owner").address;
  const handler = kind === "guard" ? GUARD_CONTROLLER_FUNCTION_SELECTORS.GUARD_CONFIG_BATCH_META_SELECTOR : RUNTIME_RBAC_FUNCTION_SELECTORS.ROLE_CONFIG_BATCH_META_SELECTOR;
  const execSel = kind === "guard" ? GUARD_CONTROLLER_FUNCTION_SELECTORS.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR : RUNTIME_RBAC_FUNCTION_SELECTORS.ROLE_CONFIG_BATCH_EXECUTE_SELECTOR;
  const opType = kind === "guard" ? GUARD_CONTROLLER_OPERATION_TYPES.CONTROLLER_CONFIG_BATCH : RUNTIME_RBAC_OPERATION_TYPES.ROLE_CONFIG_BATCH;
  const gc = guardControllerAs("owner");
  const metaTxParams = await gc.createMetaTxParams(account, handler, TxAction.SIGN_META_REQUEST_AND_APPROVE, await metaTxDeadlineFor(pub, 3600n), 0n, owner);
  const signer = new MetaTransactionSigner(pub, ownerWallet, account, baseChain);
  const unsigned = await signer.createUnsignedMetaTransactionForNew(
    { requester: owner, target: account, value: 0n, gasLimit: kind === "guard" ? 1_000_000n : 0n, operationType: opType, executionSelector: execSel, executionParams },
    metaTxParams,
  );
  return signer.signMetaTransactionWithWallet(unsigned);
}

/** Owner signs, broadcaster executes, inner status is asserted COMPLETED. Returns the Base Sepolia tx hash. */
export async function runGuardBatch(actions: GuardConfigAction[]): Promise<Hex> {
  const params = guardConfigBatchExecutionParams(basePublic(), guardDefinitions(), actions);
  const meta = await signedBatch("guard", params);
  const gc = guardControllerAs("relayer");
  const res = await gc.guardConfigBatchRequestAndApprove(meta, { from: baseAccount("relayer").address, gas: 2_000_000n });
  await gc.waitForTransactionAndAssertInner(res);
  return res.hash;
}

export async function runRoleBatch(actions: RoleConfigAction[]): Promise<Hex> {
  const params = roleConfigBatchExecutionParams(basePublic(), rbacDefinitions(), actions);
  const meta = await signedBatch("role", params);
  const rbac = rbacAs("relayer");
  const res = await rbac.roleConfigBatchRequestAndApprove(meta, { from: baseAccount("relayer").address, gas: 6_000_000n });
  await rbac.waitForTransactionAndAssertInner(res);
  return res.hash;
}
