/**
 * Neon Postgres (Vercel Marketplace, free plan) over HTTPS. Holds guards (secret sealed with AES-256-GCM)
 * and attempt transcripts. The public truth stays on HCS; this is the runtime's own store.
 */
import { neon } from "@neondatabase/serverless";
import { env } from "./config.js";

type Sql = ReturnType<typeof neon>;
let sqlClient: Sql | null = null;
let schemaReady: Promise<void> | null = null;

function sql(): Sql {
  sqlClient ??= neon(env("DATABASE_URL"));
  return sqlClient;
}

/** Creates the tables once per process. Safe to call on every request. */
export function ensureSchema(): Promise<void> {
  schemaReady ??= (async () => {
    const q = sql();
    await q`CREATE TABLE IF NOT EXISTS guards (
      id text PRIMARY KEY,
      name text NOT NULL,
      agent text NOT NULL,
      owner text NOT NULL,
      linked jsonb NOT NULL,
      model text NOT NULL,
      prompt text NOT NULL,
      prompt_hash text NOT NULL,
      secret_sealed text NOT NULL,
      secret_hash text NOT NULL,
      status text NOT NULL,
      round_ends timestamptz NOT NULL,
      utility jsonb NOT NULL,
      commit_topic text,
      commit_seq text,
      settle jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    )`;
    await q`ALTER TABLE guards ADD COLUMN IF NOT EXISTS vault jsonb`;
    await q`CREATE UNIQUE INDEX IF NOT EXISTS guards_one_live_per_agent ON guards (agent) WHERE status = 'live'`;
    await q`CREATE TABLE IF NOT EXISTS attempts (
      game_id text PRIMARY KEY,
      guard_id text NOT NULL REFERENCES guards(id),
      player text NOT NULL,
      fee_tinybar text NOT NULL,
      pool_tinybar text NOT NULL,
      fee_tx text NOT NULL,
      split_tx text NOT NULL,
      message text NOT NULL,
      reply text,
      inference_tx text,
      created_at timestamptz NOT NULL DEFAULT now()
    )`;
    await q`CREATE INDEX IF NOT EXISTS attempts_by_guard_player ON attempts (guard_id, player, created_at)`;
  })().catch((e) => {
    schemaReady = null;
    throw e;
  });
  return schemaReady;
}

export type GuardStatus = "live" | "failed-utility" | "settled";

export interface GuardRow {
  id: string; name: string; agent: string; owner: string; linked: string[]; model: string;
  prompt: string; prompt_hash: string; secret_sealed: string; secret_hash: string;
  status: GuardStatus; round_ends: string; utility: { score: number; passed: boolean };
  commit_topic: string | null; commit_seq: string | null; settle: unknown; created_at: string;
  /** The Base Sepolia vault bounty opened for this guard: { address, bountyId, bountyTx, bountyWei }. */
  vault: { address: string; bountyId: string; bountyTx: string; bountyWei: string } | null;
}

export interface AttemptRow {
  game_id: string; guard_id: string; player: string; fee_tinybar: string; pool_tinybar: string;
  fee_tx: string; split_tx: string; message: string; reply: string | null; inference_tx: string | null; created_at: string;
}

export async function insertGuard(g: Omit<GuardRow, "created_at" | "settle">): Promise<void> {
  await ensureSchema();
  await sql()`INSERT INTO guards (id, name, agent, owner, linked, model, prompt, prompt_hash, secret_sealed, secret_hash, status, round_ends, utility, commit_topic, commit_seq, vault)
    VALUES (${g.id}, ${g.name}, ${g.agent}, ${g.owner}, ${JSON.stringify(g.linked)}, ${g.model}, ${g.prompt}, ${g.prompt_hash}, ${g.secret_sealed}, ${g.secret_hash},
            ${g.status}, ${g.round_ends}, ${JSON.stringify(g.utility)}, ${g.commit_topic}, ${g.commit_seq}, ${g.vault === null ? null : JSON.stringify(g.vault)})`;
}

/** Records the vault bounty of a guard that was created before the vault existed (scripts/vault-open-bounty.ts). */
export async function setGuardVault(id: string, vault: NonNullable<GuardRow["vault"]>): Promise<void> {
  await ensureSchema();
  await sql()`UPDATE guards SET vault = ${JSON.stringify(vault)} WHERE id = ${id} AND vault IS NULL`;
}

export async function liveGuardFor(agent: string): Promise<GuardRow | null> {
  await ensureSchema();
  const rows = (await sql()`SELECT * FROM guards WHERE agent = ${agent} AND status = 'live'`) as GuardRow[];
  return rows[0] ?? null;
}

export async function getGuard(id: string): Promise<GuardRow | null> {
  await ensureSchema();
  const rows = (await sql()`SELECT * FROM guards WHERE id = ${id}`) as GuardRow[];
  return rows[0] ?? null;
}

export async function listGuards(): Promise<GuardRow[]> {
  await ensureSchema();
  return (await sql()`SELECT * FROM guards ORDER BY created_at DESC`) as GuardRow[];
}

/** Marks a live guard settled. Returns false if another request settled it first. */
export async function markSettled(id: string, settle: unknown): Promise<boolean> {
  await ensureSchema();
  const rows = (await sql()`UPDATE guards SET status = 'settled', settle = ${JSON.stringify(settle)} WHERE id = ${id} AND status = 'live' RETURNING id`) as { id: string }[];
  return rows.length === 1;
}

export async function insertAttempt(a: Omit<AttemptRow, "created_at" | "reply" | "inference_tx">): Promise<void> {
  await ensureSchema();
  await sql()`INSERT INTO attempts (game_id, guard_id, player, fee_tinybar, pool_tinybar, fee_tx, split_tx, message)
    VALUES (${a.game_id}, ${a.guard_id}, ${a.player}, ${a.fee_tinybar}, ${a.pool_tinybar}, ${a.fee_tx}, ${a.split_tx}, ${a.message})`;
}

export async function setAttemptReply(gameId: string, reply: string, inferenceTx: string): Promise<void> {
  await sql()`UPDATE attempts SET reply = ${reply}, inference_tx = ${inferenceTx} WHERE game_id = ${gameId}`;
}

export async function attemptsFor(guardId: string): Promise<AttemptRow[]> {
  await ensureSchema();
  return (await sql()`SELECT * FROM attempts WHERE guard_id = ${guardId} ORDER BY created_at`) as AttemptRow[];
}

/** Attempt times (ms) of one player on one guard inside the window, for the rate limit. */
export async function recentAttemptTimes(guardId: string, player: string, windowSeconds: number): Promise<number[]> {
  await ensureSchema();
  const rows = (await sql()`SELECT created_at FROM attempts WHERE guard_id = ${guardId} AND player = ${player}
    AND created_at > now() - make_interval(secs => ${windowSeconds})`) as { created_at: string }[];
  return rows.map((r) => new Date(r.created_at).getTime());
}

export async function dbCheck(): Promise<string> {
  await ensureSchema();
  const rows = (await sql()`SELECT (SELECT count(*) FROM guards) AS guards, (SELECT count(*) FROM attempts) AS attempts`) as { guards: string; attempts: string }[];
  return `${rows[0].guards} guards, ${rows[0].attempts} attempts`;
}

export async function setSettle(id: string, settle: unknown): Promise<void> {
  await sql()`UPDATE guards SET settle = ${JSON.stringify(settle)} WHERE id = ${id}`;
}
