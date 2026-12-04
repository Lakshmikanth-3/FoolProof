/**
 * Settles one guard whose round has ended (same code path as POST /guards/:id/settle).
 *   npx tsx scripts/settle-guard.ts <guardId>
 */
import "dotenv/config";
import { loadDeps } from "../apps/api/src/app.js";
import { settleRound } from "../apps/api/src/settle.js";

const id = process.argv[2];
if (!id) throw new Error("usage: settle-guard <guardId>");
const deps = loadDeps();
settleRound(deps, id)
  .then((r) => console.log(JSON.stringify(r, null, 2)))
  .catch((e) => {
    console.error(`settle FAILED: ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  })
  .finally(() => {
    for (const a of deps.agents.values()) a.client.close();
    deps.houseClient.close();
  });
