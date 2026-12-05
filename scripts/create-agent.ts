/**
 * One-time per agent: makes guard agent account N (ECDSA key with an EVM alias, so it can prove ownership in ENS),
 * funded by the house, with its own HCS ledger topic, and registers it in own-wallets.json, hedera-topics.json,
 * agent-models.json and .env. Keys are written to .env only and never printed.
 *   npx tsx scripts/create-agent.ts --n 4 --model openai/gpt-oss-120b --hbar 50
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { AccountCreateTransaction, Hbar, PrivateKey } from "@hiero-ledger/sdk";
import { account, clientFor, hashscanTx } from "../apps/api/src/hedera.js";
import { createTopic } from "../apps/api/src/hcs.js";
import { REPO_ROOT, loadModels } from "../apps/api/src/config.js";

function arg(name: string): string {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1 || !process.argv[i + 1]) throw new Error(`missing --${name}`);
  return process.argv[i + 1];
}

const n = Number(arg("n"));
const model = arg("model");
const hbar = Number(arg("hbar"));
if (!Number.isInteger(n) || n < 4) throw new Error("--n must be 4 or more (agents 1-3 exist)");
if (!loadModels()[model]) throw new Error(`model ${model} is not in config/models.json`);
if (!(hbar > 0 && hbar <= 100)) throw new Error("--hbar must be between 0 and 100");
const role = `agent${n}`;
if (process.env[`AGENT${n}_ACCOUNT_ID`]) throw new Error(`AGENT${n} already exists in .env`);

const house = account("house");
const client = clientFor(house);
const key = PrivateKey.generateECDSA();
const tx = await new AccountCreateTransaction().setECDSAKeyWithAlias(key).setInitialBalance(new Hbar(hbar)).execute(client);
const receipt = await tx.getReceipt(client);
const id = String(receipt.accountId);
console.log(`${role} account ${id} (${hbar} HBAR): ${hashscanTx(tx.transactionId.toString())}`);
const { topicId, txId } = await createTopic(client, `FoolProof ledger ${role} ${id}: revenue and costs`, house.key);
console.log(`ledger topic ${topicId}: ${hashscanTx(txId)}`);

const j = (f: string) => path.join(REPO_ROOT, f);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const edit = (f: string, fn: (o: Record<string, any>) => void) => { const o = JSON.parse(fs.readFileSync(j(f), "utf8")); fn(o); fs.writeFileSync(j(f), JSON.stringify(o, null, 2) + "\n"); };
edit("config/own-wallets.json", (o) => o.hedera.push({ id, role }));
edit("config/hedera-topics.json", (o) => { o.ledger[id] = topicId; });
edit("config/agent-models.json", (o) => { o[id] = model; });
fs.appendFileSync(j(".env"), `\nAGENT${n}_ACCOUNT_ID=${id}\nAGENT${n}_PRIVATE_KEY=${key.toStringRaw()}\n`);
client.close();
console.log(`registered ${role} in config and .env`);
