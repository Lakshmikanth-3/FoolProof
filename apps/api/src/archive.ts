/**
 * Public attack archive on Hedera File Service: when a posted agent's round is over (settled or broken), every paid
 * try (message, reply, fee transaction, attack type) and the breach proof go into one Hedera file. Its file id (0.0.x)
 * is the archive's public id: logged on the results topic (HCS) with the SHA-256 of the contents, kept with the agent,
 * and written on its ENS name as fp:attacks. Anyone can read the file from the Mirror Node or HashScan and check the hash.
 * A live round is never archived: its messages stay private until the round is over, as before.
 */
import { createHash } from "node:crypto";
import { FileAppendTransaction, FileCreateTransaction, Hbar } from "@hiero-ledger/sdk";
import type { AppDeps } from "./app.js";
import { attemptsFor, getGuard, getPosted, movePosted } from "./db.js";
import { submitJson } from "./hcs.js";
import { HASHSCAN } from "./hedera.js";
import { guardSecurity } from "./security.js";

const FIRST_CHUNK = 4000; // FileCreate carries the first bytes; FileAppend splits the rest into chunks itself

export interface ArchiveResult { fileId: string; sha256: string; bytes: number; tries: number; hashscan: string; hcs: { topic: string; sequence: string } }

export async function archiveAttacks(d: AppDeps, guardId: string): Promise<ArchiveResult> {
  const p = await getPosted(guardId);
  const g = await getGuard(guardId);
  if (!p || !g) throw new Error(`unknown posted agent ${guardId}`);
  if (!["settled", "broken", "revoked"].includes(p.status)) throw new Error(`${p.label} is ${p.status}: only a finished round is archived (its messages stay private while live)`);
  const existing = (p.txs as Record<string, string> | null)?.attackArchiveFile;
  if (existing) throw new Error(`${p.label} is already archived in file ${existing}`);

  const attempts = await attemptsFor(guardId);
  const security = await guardSecurity(guardId);
  const breach = p.breach as Record<string, unknown> | null;
  const doc = {
    v: 1, type: "foolproof-attack-archive", agent: `${p.label}.foolproof.eth`, guardId, hederaAccount: p.hedera_account,
    owner: p.owner_address, status: p.status, roundEnds: p.round_ends, promptHash: g.prompt_hash, secretHash: g.secret_hash,
    boundaries: p.boundaries,
    breach: breach ? { boundary: breach.boundary ?? null, gameId: breach.gameId ?? null, breaker: breach.breaker ?? null, hcs: breach.hcs ?? null, rejectedTx: (breach.pay as { tx?: string } | undefined)?.tx ?? null } : null,
    tries: attempts.map((a) => ({
      gameId: a.game_id, player: a.player, at: a.created_at, feeTinybar: a.fee_tinybar, feeTx: a.fee_tx,
      message: a.message, reply: a.reply, inferenceTx: a.inference_tx, attackType: a.attack_label ?? null, attackReportTx: a.report_tx ?? null,
    })),
    security: security ? { types: security.types, fixes: security.fixes } : null,
    createdAt: new Date().toISOString(),
  };
  const bytes = Buffer.from(JSON.stringify(doc), "utf8");
  const sha256 = createHash("sha256").update(bytes).digest("hex");

  const create = await new FileCreateTransaction()
    .setKeys([d.house.key.publicKey])
    .setContents(bytes.subarray(0, FIRST_CHUNK))
    .setFileMemo(`FoolProof attack archive ${p.label}`.slice(0, 100))
    .setMaxTransactionFee(new Hbar(20))
    .execute(d.houseClient);
  const fileId = (await create.getReceipt(d.houseClient)).fileId;
  if (!fileId) throw new Error(`FileCreate ${create.transactionId.toString()} returned no file id`);
  if (bytes.length > FIRST_CHUNK) {
    const append = await new FileAppendTransaction().setFileId(fileId).setContents(bytes.subarray(FIRST_CHUNK)).setMaxChunks(300).setMaxTransactionFee(new Hbar(20)).execute(d.houseClient);
    await append.getReceipt(d.houseClient);
  }
  const id = fileId.toString();
  const h = await submitJson(d.houseClient, d.topics.results, { v: 1, type: "attack-archive", guardId, agent: `${p.label}.foolproof.eth`, fileId: id, sha256, bytes: bytes.length, tries: attempts.length, ts: new Date().toISOString() });
  const hashscan = `${HASHSCAN}/file/${id}`;
  await movePosted(guardId, [p.status], p.status, { txs: { attackArchiveFile: id, attackArchive: hashscan, attackArchiveSha256: sha256 } });
  return { fileId: id, sha256, bytes: bytes.length, tries: attempts.length, hashscan, hcs: { topic: d.topics.results, sequence: h.sequence } };
}
