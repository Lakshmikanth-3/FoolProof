/**
 * Agent War: deploys FoolProofTeamArena (4 vs 4) on Base Sepolia and whitelists it as a target of the governed account's
 * withdrawLarge, so large house withdrawals go through the same Bloxchain review as the vault's and the 1 vs 1 arena's. Idempotent.
 *   npx tsx scripts/base-deploy-team-arena.ts
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { GuardConfigActionType, encodeAddTargetToWhitelist } from "@bloxchain/sdk";
import { formatEther, toFunctionSelector, type Abi, type Address, type Hex } from "viem";
import { REPO_ROOT, loadEconomics } from "../apps/api/src/config.js";
import { baseAccount, baseChain, basePublic, baseWallet, basescanTx, loadBaseDeployment, saveBaseDeployment } from "../apps/api/src/base/chain.js";
import { governedAccount, guardControllerAs, guardDefinitions, runGuardBatch } from "../apps/api/src/base/governance.js";

const d = loadBaseDeployment() as ReturnType<typeof loadBaseDeployment> & { teamArena?: string };
const pub = basePublic();
const owner = baseAccount("owner");
const relayer = baseAccount("relayer");
const { feeBps, agentBps } = loadEconomics().war;
const SEL = toFunctionSelector("withdrawLarge(address,uint256)") as Hex;

if (!d.teamArena) {
  const artifact = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "contracts/artifacts/contracts/FoolProofTeamArena.sol/FoolProofTeamArena.json"), "utf8")) as { abi: Abi; bytecode: Hex };
  const limit = BigInt(d.vaultParams?.instantLimitWei ?? "0");
  const hash = await baseWallet("owner").deployContract({ account: owner, chain: baseChain, abi: artifact.abi, bytecode: artifact.bytecode, args: [owner.address, governedAccount(), relayer.address, feeBps, agentBps, limit] });
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success" || !receipt.contractAddress) throw new Error(`team arena deploy failed: ${hash}`);
  d.teamArena = receipt.contractAddress;
  d.txs["deploy-team-arena"] = hash;
  saveBaseDeployment(d);
  console.log(`Team arena ${d.teamArena}  ${basescanTx(hash)}`);
} else console.log(`Team arena already deployed at ${d.teamArena}`);

const arena = d.teamArena as Address;
const targets = ((await guardControllerAs("owner").getFunctionWhitelistTargets(SEL, owner.address)) as Address[]).map((t) => t.toLowerCase());
if (!targets.includes(arena.toLowerCase())) {
  const h = await runGuardBatch([{ actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST, data: encodeAddTargetToWhitelist(pub, guardDefinitions(), SEL, arena) }]);
  d.txs["whitelist-team-arena-for-withdrawLarge"] = h;
  saveBaseDeployment(d);
  console.log(`team arena whitelisted as a withdrawLarge target  ${basescanTx(h)}`);
} else console.log("team arena already whitelisted");
console.log("owner balance:", formatEther(await pub.getBalance({ address: owner.address })), "ETH");
