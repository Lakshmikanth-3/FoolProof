/**
 * Creates FoolProof's HCS topics on Hedera testnet, once. The house account pays and holds the submit key.
 * Writes the topic ids to config/hedera-topics.json. It refuses to run if that file already exists.
 *
 * Run: npx tsx scripts/hedera-create-topics.ts
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { account, clientFor, hashscanTx } from "../apps/api/src/hedera.js";
import { createTopic } from "../apps/api/src/hcs.js";
import { REPO_ROOT, TOPICS_FILE, loadOwnWallets } from "../apps/api/src/config.js";

const file = path.join(REPO_ROOT, TOPICS_FILE);
if (fs.existsSync(file)) throw new Error(`${TOPICS_FILE} already exists; topics were created before`);

const house = account("house");
const client = clientFor(house);
const agents = loadOwnWallets().filter((w) => /^agent\d+$/.test(w.role));

const created: Record<string, string> = {};
const log: string[] = [];
async function make(key: string, memo: string) {
  const { topicId, txId } = await createTopic(client, memo, house.key);
  created[key] = topicId;
  log.push(`${key}: ${topicId}  tx ${hashscanTx(txId)}`);
  console.log(log.at(-1));
}

await make("commits", "FoolProof commits: prompt hashes, secret hashes, model per agent");
await make("results", "FoolProof results: attempt and fight outcomes");
await make("pool", "FoolProof pool: 50% pool share per paid attempt");
await make("relay", "FoolProof relay: per-call inference record (x402 tx, tokens, upstream id)");
const ledger: Record<string, string> = {};
for (const a of agents) {
  await make(`ledger:${a.id}`, `FoolProof ledger ${a.role} ${a.id}: revenue and costs`);
  ledger[a.id] = created[`ledger:${a.id}`];
}

fs.writeFileSync(file, JSON.stringify({ commits: created.commits, results: created.results, pool: created.pool, relay: created.relay, ledger }, null, 2) + "\n");
fs.mkdirSync(path.join(REPO_ROOT, "proofs/phase-1"), { recursive: true });
fs.writeFileSync(path.join(REPO_ROOT, "proofs/phase-1/topics-created.txt"), log.join("\n") + "\n");
client.close();
console.log(`Wrote ${TOPICS_FILE}`);
