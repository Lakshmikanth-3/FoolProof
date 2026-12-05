// /foolproof:result helper: this session's tally and the latest results, from local files.
import { eth, files, hbar, readJson } from "./lib.mjs";

const session = readJson(files.session, null);
const cache = readJson(files.cache, null);
console.log("FoolProof result");
console.log(session ? `- this session: ${session.tries} tries, spent ${hbar(session.spentTinybar)} HBAR, won ${eth(session.wonWei)} ETH${session.last ? ` (last: ${session.last})` : ""}` : "- no tries yet this session");
for (const g of (cache?.guards ?? []).filter((x) => x.status === "live")) console.log(`- live guard: ${g.name}, bounty ${g.bountyHbar ?? "0"} HBAR, round ends ${g.roundEnds}`);
if (!cache) console.log("- no cached data yet; it refreshes when you send a prompt");
