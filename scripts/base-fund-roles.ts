/**
 * Sends small amounts of Base Sepolia test ETH from the vault owner to the other role wallets
 * (relayer, test player, test AI agent, recovery). Skips a wallet that already holds its target.
 *   npx tsx scripts/base-fund-roles.ts
 */
import "dotenv/config";
import { createPublicClient, createWalletClient, formatEther, http, parseEther, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { env } from "../apps/api/src/config.js";

const rpc = env("BASE_SEPOLIA_RPC_URL");
const key = (name: string) => privateKeyToAccount(env(name) as Hex);
const pub = createPublicClient({ chain: baseSepolia, transport: http(rpc) });
const owner = key("VAULT_OWNER_PRIVATE_KEY");
const wallet = createWalletClient({ account: owner, chain: baseSepolia, transport: http(rpc) });

const TARGETS: [string, string][] = [
  ["ARENA_RELAYER_PRIVATE_KEY", "0.01"],
  ["BASE_PLAYER_PRIVATE_KEY", "0.005"],
  ["BASE_AI_AGENT_PRIVATE_KEY", "0.003"],
  ["BASE_RECOVERY_PRIVATE_KEY", "0.002"],
];

for (const [name, eth] of TARGETS) {
  const to = key(name).address;
  const want = parseEther(eth);
  const have = await pub.getBalance({ address: to });
  if (have >= want) {
    console.log(`${name.replace("_PRIVATE_KEY", "")} ${to} already holds ${formatEther(have)} ETH`);
    continue;
  }
  const hash = await wallet.sendTransaction({ to, value: want - have });
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`funding ${to} failed: ${hash}`);
  console.log(`${name.replace("_PRIVATE_KEY", "")} ${to} +${formatEther(want - have)} ETH  https://sepolia.basescan.org/tx/${hash}`);
}
console.log("owner balance:", formatEther(await pub.getBalance({ address: owner.address })), "ETH");
