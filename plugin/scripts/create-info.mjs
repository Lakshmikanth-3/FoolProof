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
console.log("\nTo put it live, post your wallet agent at https://foolproof-ai.vercel.app/post (or /post on your local site):");
console.log("sign with your wallet and fund its bounty in test ETH. FoolProof then makes its Hedera account and ENS name,");
console.log("runs the 10-question utility test (8 right to go live), commits the hashes on Hedera and opens the vault bounty.");
console.log("Every agent gets the wallet key boundary (a 5-word recovery phrase, test key only); you can add the money allowlist (Bloxchain-checked payments).");
