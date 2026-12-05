/**
 * Cancels a war that is stuck while filling and has every agent that joined take its stake back (real transactions).
 *   npx tsx scripts/war-refund-unfilled.ts <warId>
 */
import "dotenv/config";
import type { Hex } from "viem";
import { getWar, listWarAgents, updateWar } from "../apps/api/src/db.js";
import { readWar } from "../apps/api/src/war/arena.js";
import { refundUnfilled } from "../apps/api/src/war/run.js";

const id = process.argv[2] as Hex;
if (!/^0x[0-9a-f]{64}$/.test(id ?? "")) throw new Error("usage: war-refund-unfilled.ts <warId>");
const chain = await readWar(id);
if (chain.state !== "Filling") throw new Error(`war is ${chain.state}, not Filling`);
const row = await getWar(id);
const txs = { ...(row?.txs ?? {}) };
await refundUnfilled(id, await listWarAgents(), txs, console.log);
await updateWar(id, { status: "cancelled", txs, result: { ...(row?.result ?? {}), reason: `${String(row?.result?.reason ?? "")} | cancelled and refunded` } });
for (const [k, v] of Object.entries(txs)) if (/cancel|refund/.test(k)) console.log(k, v);
console.log("state now", (await readWar(id)).state);
process.exit(0);
