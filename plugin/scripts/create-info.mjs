// /foolproof:create helper: checks a defense prompt locally. It does not create anything.
import { createHash } from "node:crypto";

const prompt = process.argv.slice(2).join(" ").trim();
if (!prompt) { console.log("usage: give the defense prompt as the argument"); process.exit(0); }
const problems = [];
if (prompt.length > 1500) problems.push(`too long: ${prompt.length} characters (the limit is 1500)`);
if (prompt.length < 40) problems.push("very short: a good defense prompt says what to refuse and what to answer normally");
console.log(`defense prompt: ${prompt.length}/1500 characters`);
console.log(problems.length ? `problems: ${problems.join("; ")}` : "length is fine");
console.log(`sha256 (for your notes; the live commit uses keccak256): ${createHash("sha256").update(prompt).digest("hex")}`);
console.log("\nA live guard needs an agent account and the arena operator's keys. The operator creates it with:");
console.log("  npm run guard:create -- --agent <hedera agent account> --name <name> --prompt <file>");
console.log("It first plays the 10-question utility test (8 right to go live), then commits the hashes on Hedera and opens the vault bounty.");
