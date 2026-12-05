/**
 * Remove Game 2, step 1: how much user money the 1v1 arena and the team arena still hold on Base Sepolia,
 * and which fights / wars it belongs to. Read-only. node --import tsx scripts/remove-game2-audit.ts < /dev/null
 */
import "dotenv/config";
import { formatEther, parseAbi, type Address } from "viem";
import { basePublic, loadBaseDeployment } from "../apps/api/src/base/chain.js";
import { listFights, listWars } from "../apps/api/src/db.js";

const pub = basePublic();
const d = loadBaseDeployment() as unknown as { arena: Address; teamArena: Address };
const abi = parseAbi(["function houseBalance() view returns (uint256)"]);
for (const [name, address] of [["1v1 arena", d.arena], ["team arena", d.teamArena]] as const) {
  const bal = await pub.getBalance({ address });
  const house = await pub.readContract({ address, abi, functionName: "houseBalance" });
  console.log(`${name} ${address}: balance ${formatEther(bal)} ETH, house ${formatEther(house)} ETH, user funds ${formatEther(bal - house)} ETH`);
}
const wars = await listWars(100);
for (const w of wars) console.log(`war ${w.id} status ${w.status} ends ${w.ends_at} created ${w.created_at}`);
const fights = await listFights();
for (const f of fights) console.log(`fight ${f.id} status ${f.status} created ${f.created_at}`);
process.exit(0);
