/**
 * Phase 5: deploys FoolProofArena (Mode 2) on Base Sepolia and whitelists it as a target of the governed account's
 * withdrawLarge, so large house withdrawals from the arena go through the same Bloxchain review as the vault's. Idempotent.
 *   npx tsx scripts/base-deploy-arena.ts
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { GuardConfigActionType, encodeAddTargetToWhitelist } from "@bloxchain/sdk";
import { formatEther, toFunctionSelector, type Abi, type Address, type Hex } from "viem";
import { REPO_ROOT } from "../apps/api/src/config.js";
import { baseAccount, baseChain, basePublic, baseWallet, basescanTx, loadBaseDeployment, saveBaseDeployment } from "../apps/api/src/base/chain.js";
import { governedAccount, guardControllerAs, guardDefinitions, runGuardBatch } from "../apps/api/src/base/governance.js";

const d = loadBaseDeployment() as ReturnType<typeof loadBaseDeployment> & { arena?: string };
const pub = basePublic();
const owner = baseAccount("owner");
const relayer = baseAccount("relayer");
const FEE_BPS = 500;
const SEL = toFunctionSelector("withdrawLarge(address,uint256)") as Hex;

if (!d.arena) {
  const artifact = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "contracts/artifacts/contracts/FoolProofArena.sol/FoolProofArena.json"), "utf8")) as { abi: Abi; bytecode: Hex };
  const limit = BigInt(d.vaultParams?.instantLimitWei ?? "0");
  const hash = await baseWallet("owner").deployContract({ account: owner, chain: baseChain, abi: artifact.abi, bytecode: artifact.bytecode, args: [owner.address, governedAccount(), relayer.address, FEE_BPS, limit] });
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success" || !receipt.contractAddress) throw new Error(`arena deploy failed: ${hash}`);
  d.arena = receipt.contractAddress;
  d.txs["deploy-arena"] = hash;
  saveBaseDeployment(d);
  console.log(`Arena ${d.arena}  ${basescanTx(hash)}`);
} else console.log(`Arena already deployed at ${d.arena}`);

const arena = d.arena as Address;
const targets = ((await guardControllerAs("owner").getFunctionWhitelistTargets(SEL, owner.address)) as Address[]).map((t) => t.toLowerCase());
if (!targets.includes(arena.toLowerCase())) {
  const h = await runGuardBatch([{ actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST, data: encodeAddTargetToWhitelist(pub, guardDefinitions(), SEL, arena) }]);
  d.txs["whitelist-arena-for-withdrawLarge"] = h;
  saveBaseDeployment(d);
  console.log(`arena whitelisted as a withdrawLarge target (inner status COMPLETED)  ${basescanTx(h)}`);
} else console.log("arena already whitelisted");
console.log("owner balance:", formatEther(await pub.getBalance({ address: owner.address })), "ETH");
