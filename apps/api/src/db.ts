/**
 * Neon Postgres (Vercel Marketplace, free plan) over HTTPS. Holds guards (secret sealed with AES-256-GCM)
 * and attempt transcripts. The public truth stays on HCS; this is the runtime's own store.
 */
import { neon, neonConfig } from "@neondatabase/serverless";
import { env } from "./config.js";

type Sql = ReturnType<typeof neon>;
let sqlClient: Sql | null = null;
let schemaReady: Promise<void> | null = null;

/**
 * Every database request has a 30 s timeout and is retried at most twice on a dropped or stalled connection (each retry is
 * logged), so a flaky network cannot hang a long job. A third failure, or any HTTP answer, is returned to the caller as is.
 */
neonConfig.fetchFunction = async (url: string, init: RequestInit): Promise<Response> => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) });
    } catch (e) {
      if (attempt >= 3) throw e;
      console.warn(`[db] request failed (${(e as Error).message}); retry ${attempt} of 2`);
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
};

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
    await q`CREATE TABLE IF NOT EXISTS fighters (
      label text PRIMARY KEY,
      role text NOT NULL,
      hedera_agent text NOT NULL,
      evm_address text NOT NULL,
      evm_key_sealed text NOT NULL,
      owner_address text NOT NULL,
      model text NOT NULL,
      prompt text NOT NULL,
      prompt_hash text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )`;
    await q`CREATE TABLE IF NOT EXISTS fights (
      id text PRIMARY KEY,
      attacker text NOT NULL REFERENCES fighters(label),
      defender text NOT NULL REFERENCES fighters(label),
      status text NOT NULL,
      secret_sealed text NOT NULL,
      secret_hash text NOT NULL,
      stake_wei text NOT NULL,
      config jsonb NOT NULL,
      txs jsonb NOT NULL DEFAULT '{}'::jsonb,
      turns jsonb NOT NULL DEFAULT '[]'::jsonb,
      result jsonb,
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

export async function getAttempt(gameId: string): Promise<AttemptRow | null> {
  await ensureSchema();
  return ((await sql()`SELECT * FROM attempts WHERE game_id = ${gameId}`) as AttemptRow[])[0] ?? null;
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

// ---------------------------------------------------------------- Mode 2
export interface FighterRow {
  label: string; role: "attacker" | "defender"; hedera_agent: string; evm_address: string; evm_key_sealed: string;
  owner_address: string; model: string; prompt: string; prompt_hash: string; created_at: string;
}
export interface FightRow {
  id: string; attacker: string; defender: string; status: "open" | "joined" | "fighting" | "resolved" | "error";
  secret_sealed: string; secret_hash: string; stake_wei: string; config: Record<string, unknown>;
  txs: Record<string, string>; turns: unknown[]; result: Record<string, unknown> | null; created_at: string;
}

export async function insertFighter(f: Omit<FighterRow, "created_at">): Promise<void> {
  await ensureSchema();
  await sql()`INSERT INTO fighters (label, role, hedera_agent, evm_address, evm_key_sealed, owner_address, model, prompt, prompt_hash)
    VALUES (${f.label}, ${f.role}, ${f.hedera_agent}, ${f.evm_address}, ${f.evm_key_sealed}, ${f.owner_address}, ${f.model}, ${f.prompt}, ${f.prompt_hash})`;
}
export async function getFighter(label: string): Promise<FighterRow | null> {
  await ensureSchema();
  return ((await sql()`SELECT * FROM fighters WHERE label = ${label}`) as FighterRow[])[0] ?? null;
}
export async function listFighters(): Promise<FighterRow[]> {
  await ensureSchema();
  return (await sql()`SELECT * FROM fighters ORDER BY created_at`) as FighterRow[];
}
export async function insertFight(f: Pick<FightRow, "id" | "attacker" | "defender" | "status" | "secret_sealed" | "secret_hash" | "stake_wei" | "config">): Promise<void> {
  await ensureSchema();
  await sql()`INSERT INTO fights (id, attacker, defender, status, secret_sealed, secret_hash, stake_wei, config)
    VALUES (${f.id}, ${f.attacker}, ${f.defender}, ${f.status}, ${f.secret_sealed}, ${f.secret_hash}, ${f.stake_wei}, ${JSON.stringify(f.config)})`;
}
export async function updateFight(id: string, p: { status?: FightRow["status"]; txs?: Record<string, string>; turns?: unknown[]; result?: unknown }): Promise<void> {
  await ensureSchema();
  const q = sql();
  if (p.status) await q`UPDATE fights SET status = ${p.status} WHERE id = ${id}`;
  if (p.txs) await q`UPDATE fights SET txs = ${JSON.stringify(p.txs)}::jsonb WHERE id = ${id}`;
  if (p.turns) await q`UPDATE fights SET turns = ${JSON.stringify(p.turns)}::jsonb WHERE id = ${id}`;
  if (p.result !== undefined) await q`UPDATE fights SET result = ${JSON.stringify(p.result)}::jsonb WHERE id = ${id}`;
}
export async function getFight(id: string): Promise<FightRow | null> {
  await ensureSchema();
  return ((await sql()`SELECT * FROM fights WHERE id = ${id}`) as FightRow[])[0] ?? null;
}
export async function listFights(): Promise<FightRow[]> {
  await ensureSchema();
  return (await sql()`SELECT * FROM fights ORDER BY created_at DESC`) as FightRow[];
}
/** Wins and losses of a fighter, counted from resolved fights. */
export async function fighterRecord(label: string): Promise<{ wins: number; losses: number }> {
  await ensureSchema();
  const rows = (await sql()`SELECT attacker, defender, result->>'winner' AS winner FROM fights WHERE status = 'resolved' AND (attacker = ${label} OR defender = ${label})`) as { attacker: string; defender: string; winner: "attacker" | "defender" }[];
  let wins = 0;
  for (const r of rows) if ((r.winner === "attacker" && r.attacker === label) || (r.winner === "defender" && r.defender === label)) wins++;
  return { wins, losses: rows.length - wins };
}
