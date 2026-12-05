/**
 * Agent War runner. Each round picks the teams by reputation from every agent that can pay (queued user agents first),
 * plays the war on the real testnets, then writes each fighter's new wins and losses to its ENS name.
 *   npx tsx scripts/war-run.ts            one round after another, with a pause between rounds (stop with Ctrl+C)
 *   npx tsx scripts/war-run.ts --once     a single round
 * A failed round is logged with its reason and marked "error" in the database; the next round starts after the pause.
 */
import "dotenv/config";
import { loadDeps } from "../apps/api/src/app.js";
import { listWars, updateWar } from "../apps/api/src/db.js";
import { syncWarReputation } from "../apps/api/src/ens/arena.js";
import { runWar } from "../apps/api/src/war/run.js";

const once = process.argv.includes("--once");
const PAUSE_MS = 90_000;
const d = loadDeps();
const t0 = () => new Date().toISOString().slice(11, 19);
const log = (m: string) => console.log(`[${t0()}] ${m}`);

for (let round = 1; ; round++) {
  log(`round ${round}: picking teams`);
  try {
    const s = await runWar(d, { hooks: { log, onBackingOpen: async (i) => log(`backing open on ${i.arena} until chain time ${i.backingEndsAt}: war ${i.warId}`) } });
    log(`RESULT ${s.winner} by ${s.how}; pieces ${s.found.filter(Boolean).length}/4; ${s.exchanges.length} exchanges; war ${s.warId}`);
    for (const l of [...s.attackers, ...s.defenders]) {
      const r = await syncWarReputation(l).catch((e) => ({ name: l, tx: null, unchanged: false, error: (e as Error).message }));
      log(`ENS ${r.name}: ${"error" in r ? `not synced (${r.error})` : r.unchanged ? "unchanged" : r.tx}`);
    }
  } catch (e) {
    log(`round ${round} failed: ${(e as Error).message}`);
    const stuck = (await listWars(5)).find((w) => ["filling", "backing", "fighting"].includes(w.status));
    if (stuck) await updateWar(stuck.id, { status: "error", result: { reason: (e as Error).message.slice(0, 500) } });
  }
  if (once) break;
  log(`next round in ${PAUSE_MS / 1000} s`);
  await new Promise((r) => setTimeout(r, PAUSE_MS));
}
process.exit(0);
