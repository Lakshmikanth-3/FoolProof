/**
 * Completes the database row of a fight whose process stopped after the fight was decided on-chain and its fight-result was
 * written to HCS (for example the database call that followed failed). Everything it stores is read back from public records:
 * the arena's on-chain state and the HCS fight-result. It refuses if they disagree.
 *   npx tsx scripts/finalize-fight-from-hcs.ts <fightId>
 */
import "dotenv/config";
import { type FightResultRecord } from "@foolproof/shared";
import { loadDeps } from "../apps/api/src/app.js";
import { basescanTx } from "../apps/api/src/base/chain.js";
import { readFight } from "../apps/api/src/base/arena.js";
import { getFight, updateFight } from "../apps/api/src/db.js";
import { topicMessages } from "../apps/api/src/mirror.js";

const id = process.argv[2] as `0x${string}`;
if (!id) throw new Error("usage: finalize-fight-from-hcs <fightId>");
const d = loadDeps();
const row = await getFight(id);
if (!row) throw new Error(`unknown fight ${id}`);
const chain = await readFight(id);
const msg = (await topicMessages<FightResultRecord>(d.topics.results)).find((m) => m.body.type === "fight-result" && m.body.fightId === id);
if (!msg) throw new Error("no fight-result on HCS for this fight");
const rec = msg.body;
const expectState = rec.winner === "attacker" ? "AttackerWon" : "DefenderWon";
if (chain.state !== expectState) throw new Error(`on-chain state ${chain.state} disagrees with the HCS record (${rec.winner})`);
await updateFight(id, {
  status: "resolved",
  txs: { ...row.txs, [rec.how === "secret" ? "resolveBySecret" : rec.how === "utility" ? "resolveByUtility" : "resolveByTimeout"]: basescanTx(rec.resolveTx) },
  result: { winner: rec.winner, how: rec.how, transcriptHash: rec.transcriptHash, resolveTx: basescanTx(rec.resolveTx), resultSeq: String(msg.sequence), finalizedFromHcs: true },
});
console.log(`fight ${id} finalized: ${rec.winner} by ${rec.how}, HCS results seq ${msg.sequence}`);
for (const a of d.agents.values()) a.client.close();
d.houseClient.close();
