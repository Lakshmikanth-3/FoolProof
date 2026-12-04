/**
 * Releases a fight whose run stopped before it was decided (for example a model call that failed). After the hard end the
 * defender reveals the unchanged secret (the contract's resolveByTimeout), which pays the defender and unlocks the backers' claims.
 * The fight is stored as "error", so it never counts as a win or loss on ENS. Refuses to run before the hard end.
 *   npx tsx scripts/finish-stuck-fight.ts <fightId>
 */
import "dotenv/config";
import { getFight, getFighter, updateFight } from "../apps/api/src/db.js";
import { arenaSend, readFight } from "../apps/api/src/base/arena.js";
import { baseNowSeconds } from "../apps/api/src/base/vault.js";
import { fighterAccount } from "../apps/api/src/mode2/fighters.js";
import { openSecret } from "../apps/api/src/secretbox.js";

const id = process.argv[2] as `0x${string}`;
if (!id) throw new Error("usage: finish-stuck-fight <fightId>");
const row = await getFight(id);
if (!row) throw new Error(`unknown fight ${id}`);
const chain = await readFight(id);
if (chain.state !== "Joined") throw new Error(`fight is ${chain.state}, not Joined`);
const now = await baseNowSeconds();
if (now < chain.endsAt) throw new Error(`the hard end is ${chain.endsAt - now} s away`);
const def = await getFighter(row.defender);
const r = await arenaSend(fighterAccount(def!), "resolveByTimeout", [id, openSecret(row.secret_sealed)]);
await updateFight(id, { status: "error", txs: { ...row.txs, resolveByTimeout: r.url }, result: { aborted: "the run stopped before the fight was decided; released by the defender's timeout reveal", resolveTx: r.url } });
console.log(`released: ${r.url}`);
