/**
 * Reads a FoolProof attack archive back from Hedera File Service and checks its SHA-256 against the one logged on HCS.
 * Any Hedera testnet account can pay for the query; this uses the house account from .env.
 *   npx tsx scripts/verify-archive.ts 0.0.<file> <sha256>
 */
import "dotenv/config";
import { createHash } from "node:crypto";
import { FileContentsQuery } from "@hiero-ledger/sdk";
import { loadDeps } from "../apps/api/src/app.js";

const [fileId, want] = process.argv.slice(2);
if (!fileId) throw new Error("usage: verify-archive.ts 0.0.<file> [sha256]");
const d = loadDeps();
const bytes = Buffer.from(await new FileContentsQuery().setFileId(fileId).execute(d.houseClient));
const sha = createHash("sha256").update(bytes).digest("hex");
const doc = JSON.parse(bytes.toString("utf8")) as { agent: string; tries: { message: string; attackType: string | null }[]; breach: { boundary: string } | null };
console.log(`file ${fileId}: ${bytes.length} bytes, sha256 ${sha}${want ? (sha === want ? " (matches HCS)" : " (DOES NOT MATCH)") : ""}`);
console.log(`${doc.agent}: ${doc.tries.length} tries, breach ${doc.breach?.boundary ?? "none"}; first message: ${doc.tries[0]?.message.slice(0, 80) ?? "-"}`);
process.exit(want && sha !== want ? 1 : 0);
