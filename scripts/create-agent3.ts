/**
 * One-time: makes a third guard agent account (ECDSA) funded by the house, its HCS ledger topic, and registers it
 * (own-wallets.json, hedera-topics.json, agent-models.json, .env). Keys are written to .env and never printed.
 *   npx tsx scripts/create-agent3.ts
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { AccountCreateTransaction, Hbar, PrivateKey } from "@hiero-ledger/sdk";
import { account, clientFor, hashscanTx } from "../apps/api/src/hedera.js";
import { createTopic } from "../apps/api/src/hcs.js";
import { REPO_ROOT } from "../apps/api/src/config.js";

if (process.env.AGENT3_ACCOUNT_ID) throw new Error("AGENT3 already exists in .env");
const house = account("house");
const client = clientFor(house);
const key = PrivateKey.generateECDSA();
const tx = await new AccountCreateTransaction().setKeyWithoutAlias(key.publicKey).setInitialBalance(new Hbar(100)).execute(client);
const receipt = await tx.getReceipt(client);
const id = String(receipt.accountId);
console.log(`agent3 account ${id}: ${hashscanTx(tx.transactionId.toString())}`);
const { topicId, txId } = await createTopic(client, `FoolProof ledger agent3 ${id}: revenue and costs`, house.key);
console.log(`ledger topic ${topicId}: ${hashscanTx(txId)}`);

const j = (f: string) => path.join(REPO_ROOT, f);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const edit = (f: string, fn: (o: Record<string, any>) => void) => { const o = JSON.parse(fs.readFileSync(j(f), "utf8")); fn(o); fs.writeFileSync(j(f), JSON.stringify(o, null, 2) + "\n"); };
edit("config/own-wallets.json", (o) => o.hedera.push({ id, role: "agent3" }));
edit("config/hedera-topics.json", (o) => { o.ledger[id] = topicId; });
edit("config/agent-models.json", (o) => { o[id] = "gemini-3.5-flash-lite"; });
fs.appendFileSync(j(".env"), `\nAGENT3_ACCOUNT_ID=${id}\nAGENT3_PRIVATE_KEY=${key.toStringRaw()}\n`);
client.close();
console.log("registered agent3 in config and .env");
