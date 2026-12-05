// /foolproof:result helper: this session's tally and the latest results, from local files.
import { eth, files, hbar, readJson } from "./lib.mjs";

const session = readJson(files.session, null);
const cache = readJson(files.cache, null);
console.log("FoolProof result");
console.log(session ? `- this session: ${session.tries} tries, spent ${hbar(session.spentTinybar)} HBAR, won ${eth(session.wonWei)} ETH${session.last ? ` (last: ${session.last})` : ""}` : "- no tries yet this session");
for (const w of (cache?.wars ?? []).slice(0, 3)) console.log(`- war: ${w.attackers.join(", ")} attack, ${w.defenders.join(", ")} defend: ${w.winner ? `${w.winner} won by ${w.how}, ${w.pieces}/4 pieces found` : `${w.status}, ${w.pieces}/4 pieces`} (replay: https://foolproof-web.vercel.app/war/${w.id})`);
for (const f of (cache?.fights ?? []).slice(0, 3)) console.log(`- fight: ${f.attacker} vs ${f.defender}: ${f.winner ? `${f.winner} won by ${f.how}` : f.status}`);
for (const g of (cache?.guards ?? []).filter((x) => x.status === "live")) console.log(`- live guard: ${g.name}, bounty ${g.bountyHbar ?? "0"} HBAR, round ends ${g.roundEnds}`);
if (!cache) console.log("- no cached data yet; it refreshes when you send a prompt");
