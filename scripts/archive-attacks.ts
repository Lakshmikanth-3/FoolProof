/**
 * Archives the attacks on finished posted agents (settled or broken) to Hedera File Service, then writes the file id on
 * each agent's ENS name (fp:attacks). Live agents are refused. Run after a round is settled:
 *   NODE_OPTIONS=--dns-result-order=ipv4first npx tsx scripts/archive-attacks.ts <label> [label ...]
 */
import "dotenv/config";
import fs from "node:fs";
import { loadDeps } from "../apps/api/src/app.js";
import { archiveAttacks } from "../apps/api/src/archive.js";
import { getPostedByLabel } from "../apps/api/src/db.js";
import { syncPostedRecords } from "../apps/api/src/ens/arena.js";

const d = loadDeps();
const DIR = "proofs/attack-archive";
fs.mkdirSync(DIR, { recursive: true });
const log = (s: string) => { console.log(s); fs.appendFileSync(`${DIR}/run.log`, s + "\n"); };
log(`# Attack archive ${new Date().toISOString()}`);
for (const label of process.argv.slice(2)) {
  const p = await getPostedByLabel(label);
  if (!p) { log(`${label}: not a posted agent`); continue; }
  try {
    const a = await archiveAttacks(d, p.guard_id);
    log(`${label} (${p.status}): ${a.tries} tries, ${a.bytes} bytes -> Hedera file ${a.fileId} ${a.hashscan} sha256 ${a.sha256}; HCS ${a.hcs.topic} seq ${a.hcs.sequence}`);
  } catch (e) { log(`${label}: ${e instanceof Error ? e.message : String(e)}`); }
  try {
    const s = await syncPostedRecords(p.guard_id);
    log(`  ENS ${s.name}: ${s.written["fp:attacks"] ? `fp:attacks = ${s.written["fp:attacks"]} ` : ""}${s.tx ?? "(unchanged)"}`);
  } catch (e) { log(`  ENS: ${e instanceof Error ? e.message : String(e)}`); }
}
process.exit(0);
