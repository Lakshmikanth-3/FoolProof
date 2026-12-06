// /foolproof:result helper: this session's tally and the latest results, from local files.
import { eth, files, hbar, isOpen, readJson } from "./lib.mjs";

const session = readJson(files.session, null);
const cache = readJson(files.cache, null);
console.log("FoolProof result");
console.log(session ? `- this session: ${session.tries} tries, spent ${hbar(session.spentTinybar)} HBAR, won ${eth(session.wonWei)} ETH${session.last ? ` (last: ${session.last})` : ""}` : "- no tries yet this session");
for (const g of (cache?.guards ?? []).filter((x) => isOpen(x))) console.log(`- wallet agent: ${g.name}, bounty ${g.bountyHbar ?? "0"} HBAR, round ends ${g.roundEnds}`);
for (const g of (cache?.guards ?? []).filter((x) => x.status === "live" && !x.retired && !isOpen(x))) console.log(`- round ended, waiting for settlement: ${g.name} (ended ${g.roundEnds})`);
if (!cache) console.log("- no cached data yet; it refreshes when you send a prompt");
