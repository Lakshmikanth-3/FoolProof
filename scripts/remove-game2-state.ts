/** Read-only: on-chain state of every fight and war, and every Backed event, to see who is still owed money. */
import "dotenv/config";
import fs from "node:fs";
import { formatEther, type Address, type Hex, type Abi } from "viem";
import { basePublic, loadBaseDeployment } from "../apps/api/src/base/chain.js";
import { listFights, listWars } from "../apps/api/src/db.js";

const pub = basePublic();
const d = loadBaseDeployment() as unknown as { arena: Address; teamArena: Address };
const A = JSON.parse(fs.readFileSync("contracts/artifacts/contracts/FoolProofArena.sol/FoolProofArena.json", "utf8")).abi as Abi;
const T = JSON.parse(fs.readFileSync("contracts/artifacts/contracts/FoolProofTeamArena.sol/FoolProofTeamArena.json", "utf8")).abi as Abi;
const j = (x: unknown) => JSON.stringify(x, (_k, v) => (typeof v === "bigint" ? v.toString() : v));
for (const f of await listFights()) {
  const s = await pub.readContract({ address: d.arena, abi: A, functionName: "getFight", args: [f.id as Hex] });
  console.log("FIGHT", f.id.slice(0, 10), f.status, j(s));
}
for (const w of await listWars(100)) {
  const s = await pub.readContract({ address: d.teamArena, abi: T, functionName: "getWar", args: [w.id as Hex] });
  console.log("WAR", w.id.slice(0, 10), w.status, j(s));
}
for (const [name, address, abi] of [["arena", d.arena, A], ["teamArena", d.teamArena, T]] as const) {
  const logs = await pub.getContractEvents({ address, abi, fromBlock: 0n } as never) as unknown as { eventName: string; args: Record<string, unknown> }[];
  for (const l of logs) if (/Backed|Claimed|Refund|Resolved|Withdrawn/.test(l.eventName)) console.log(name, l.eventName, j(l.args));
}
console.log(formatEther(0n));
process.exit(0);
