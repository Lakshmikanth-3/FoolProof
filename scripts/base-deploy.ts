/**
 * Phase 3, step 1: Base Sepolia deployment. Idempotent: every address is saved to config/base-sepolia.json
 * as soon as it exists, and a re-run skips what is already deployed.
 *
 *  1. Mint the Bloxchain governed account with the OFFICIAL BasicFactory -> BasicAccount (createx-v1.1.0 catalog).
 *     owner = vault owner EOA, broadcaster = arena relayer, recovery = recovery EOA, time lock = 1 day (the minimum).
 *  2. Deploy FoolProofVault with owner EOA, governor = the governed account, relayer, 5% fee, 0.001 ETH instant limit.
 *
 *   npx tsx scripts/base-deploy.ts
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import official from "@bloxchain/contracts/official-deployed-addresses.json" with { type: "json" };
import { BasicFactory, assertNetworkIsOfficial, basicFactorySendGasLimit, getOfficialBasicMint, resolveOfficialNetwork, assertOwnedAccount } from "@bloxchain/sdk";
import { formatEther, parseEther, type Abi, type Address, type Hex } from "viem";
import { REPO_ROOT } from "../apps/api/src/config.js";
import { baseAccount, baseChain, basePublic, baseWallet, basescanTx, loadBaseDeployment, saveBaseDeployment, type BaseDeployment } from "../apps/api/src/base/chain.js";

const FEE_BPS = 500;
const INSTANT_LIMIT = parseEther("0.001");
const TIME_LOCK_SEC = 86_400n; // BasicAccount minimum: 1 day

let d: BaseDeployment;
try {
  d = loadBaseDeployment();
} catch {
  d = { chainId: 84532, bloxchain: { contracts: "2.0.0", sdk: "2.0.2", catalog: "createx-v1.1.0" }, roles: {}, txs: {} };
}

const pub = basePublic();
const owner = baseAccount("owner");
const broadcaster = baseAccount("relayer");
const recovery = baseAccount("recovery");
d.roles = {
  owner: owner.address, relayer: broadcaster.address, recovery: recovery.address,
  "ai-agent": baseAccount("ai-agent").address, player: baseAccount("player").address,
};

// ---- 1. governed account from the official factory -------------------------------------------------------------
const network = resolveOfficialNetwork(official as never, baseChain.id);
assertNetworkIsOfficial(network);
const mint = getOfficialBasicMint(network);
d.bloxchain.factory = mint.factory;
d.bloxchain.implementation = mint.account;
console.log(`Official BasicFactory ${mint.factory} (catalog ${d.bloxchain.catalog}, Base Sepolia status: ${network.status})`);

if (!d.governedAccount) {
  const factory = new BasicFactory(pub, baseWallet("owner"), mint.factory as Address, baseChain, basicFactorySendGasLimit(network));
  const inputs = { deployer: owner.address, initialOwner: owner.address, index: 0n };
  const predicted = await factory.predictClone(inputs);
  console.log(`Minting governed account (predicted ${predicted})...`);
  const res = await factory.cloneBloxDeterministic(
    { initialOwner: owner.address, broadcaster: broadcaster.address, recovery: recovery.address, timeLockPeriodSec: TIME_LOCK_SEC, index: 0n },
    { from: owner.address },
  );
  const receipt = await res.wait();
  if (receipt.status !== "success") throw new Error(`mint reverted: ${res.hash}`);
  d.governedAccount = predicted;
  d.txs["mint-governed-account"] = res.hash;
  saveBaseDeployment(d);
  console.log(`  ${predicted}  ${basescanTx(res.hash)}`);
}
const governed = d.governedAccount as Address;
await assertOwnedAccount(pub, governed, owner.address);
console.log(`Governed account ${governed} passes the shape gate (owner ${owner.address})`);

// ---- 2. the vault -----------------------------------------------------------------------------------------------
if (!d.vault) {
  const artifact = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "contracts/artifacts/contracts/FoolProofVault.sol/FoolProofVault.json"), "utf8")) as { abi: Abi; bytecode: Hex };
  const wallet = baseWallet("owner");
  const hash = await wallet.deployContract({
    account: owner, chain: baseChain, abi: artifact.abi, bytecode: artifact.bytecode,
    args: [owner.address, governed, broadcaster.address, FEE_BPS, INSTANT_LIMIT],
  });
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success" || !receipt.contractAddress) throw new Error(`vault deploy failed: ${hash}`);
  d.vault = receipt.contractAddress;
  d.vaultParams = { feeBps: FEE_BPS, instantLimitWei: INSTANT_LIMIT.toString() };
  d.txs["deploy-vault"] = hash;
  saveBaseDeployment(d);
  console.log(`Vault ${d.vault}  ${basescanTx(hash)}`);
} else {
  console.log(`Vault already deployed at ${d.vault}`);
}
console.log("owner balance:", formatEther(await pub.getBalance({ address: owner.address })), "ETH");
