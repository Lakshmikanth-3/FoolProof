/**
 * Remove Game 2, step 1: pay back every user fund still in the 1v1 arena and the team arena with the EXISTING contract
 * functions, then print each contract's balance vs its house balance. Appends every tx to proofs/remove-game2/REFUNDS.md.
 *   node --import tsx scripts/remove-game2-refund.ts fight   # 1v1 arena: spectator B's one-sided backing on 0x7392f1b1
 *   node --import tsx scripts/remove-game2-refund.ts war2    # team arena: markRefundable + 8 claimStakeRefund (after 08:32 UTC 6 Dec)
 */
import "dotenv/config";
import fs from "node:fs";
import { createWalletClient, formatEther, http, parseAbi, type Abi, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseChain, basePublic, basescanTx, loadBaseDeployment } from "../apps/api/src/base/chain.js";
import { env } from "../apps/api/src/config.js";

const pub = basePublic();
const d = loadBaseDeployment() as unknown as { arena: Address; teamArena: Address };
const OUT = "proofs/remove-game2/REFUNDS.md";
const rec = (s: string) => { console.log(s); fs.appendFileSync(OUT, s + "\n"); };
const houseAbi = parseAbi(["function houseBalance() view returns (uint256)"]);
async function left(name: string, address: Address) {
  const bal = await pub.getBalance({ address });
  const house = (await pub.readContract({ address, abi: houseAbi, functionName: "houseBalance" })) as bigint;
  rec(`- ${name} \`${address}\`: balance ${formatEther(bal)} ETH, house ${formatEther(house)} ETH, **user funds ${formatEther(bal - house)} ETH**`);
}
async function send(key: Hex, address: Address, abi: Abi, functionName: string, args: unknown[]) {
  const wallet = createWalletClient({ account: privateKeyToAccount(key), chain: baseChain, transport: http(env("BASE_SEPOLIA_RPC_URL")) });
  const hash = await wallet.writeContract({ address, abi, functionName, args } as never);
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`${functionName} reverted ${basescanTx(hash)}`);
  return basescanTx(hash);
}

const what = process.argv[2];
if (what === "fight") {
  const A = JSON.parse(fs.readFileSync("contracts/artifacts/contracts/FoolProofArena.sol/FoolProofArena.json", "utf8")).abi as Abi;
  const id = "0x7392f1b1e3715165ca5fdfd076b3abeb8ca9d474339e740945847bfaf0de74f3" as Hex;
  rec(`\n## 1v1 arena: fight ${id.slice(0, 10)} (${new Date().toISOString()})`);
  rec("Only one backer, on the losing side (attacker). The contract refunds the whole amount when the winning side has no backing.");
  rec(`- claimBacking by spectator B (our test wallet 0xF053…B422), 0.0002 ETH: ${await send(env("BASE_SPECTATOR_B_PRIVATE_KEY") as Hex, d.arena, A, "claimBacking", [id])}`);
  await left("1v1 arena after", d.arena);
} else if (what === "war2") {
  const { listWarAgents } = await import("../apps/api/src/db.js");
  const { openSecret } = await import("../apps/api/src/secretbox.js");
  const T = JSON.parse(fs.readFileSync("contracts/artifacts/contracts/FoolProofTeamArena.sol/FoolProofTeamArena.json", "utf8")).abi as Abi;
  const id = "0xf9eab7ec3adb252d835e658762c705c0e3ac5c86f9e961a67df834c02f6fef45" as Hex;
  const w = (await pub.readContract({ address: d.teamArena, abi: T, functionName: "getWar", args: [id] })) as { endsAt: bigint; state: number; attackers: Address[]; defenders: Address[] };
  const opens = Number(w.endsAt) + 86400;
  const now = Number((await pub.getBlock()).timestamp);
  if (now <= opens) { console.log(`war 2 can be marked refundable only after ${new Date(opens * 1000).toISOString()} (chain time now ${new Date(now * 1000).toISOString()})`); process.exit(2); }
  rec(`\n## Team arena: war 2 ${id.slice(0, 10)} (${new Date().toISOString()})`);
  rec("Stopped by a technical fault (AI quota), no winner. After endsAt + 1 day anyone may mark it refundable; each agent then takes back its own stake.");
  const relayer = env("ARENA_RELAYER_PRIVATE_KEY") as Hex;
  if (w.state !== 5) rec(`- markRefundable: ${await send(relayer, d.teamArena, T, "markRefundable", [id])}`);
  const agents = await listWarAgents();
  for (const addr of [...w.attackers, ...w.defenders]) {
    const a = agents.find((x) => x.evm_address.toLowerCase() === addr.toLowerCase());
    if (!a) { rec(`- ${addr}: no key on record, NOT refunded`); continue; }
    rec(`- claimStakeRefund by ${a.label} (${addr.slice(0, 6)}…), 0.00005 ETH: ${await send(openSecret(a.evm_key_sealed) as Hex, d.teamArena, T, "claimStakeRefund", [id])}`);
  }
  await left("team arena after", d.teamArena);
} else if (what === "check") {
  await left("1v1 arena", d.arena);
  await left("team arena", d.teamArena);
}
process.exit(0);
