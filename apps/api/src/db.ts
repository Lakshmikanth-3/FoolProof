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
    await q`CREATE TABLE IF NOT EXISTS war_agents (
      label text PRIMARY KEY,
      side text NOT NULL,
      hedera_account text NOT NULL,
      hedera_key_sealed text NOT NULL,
      evm_address text NOT NULL,
      evm_key_sealed text NOT NULL,
      owner_address text NOT NULL,
      model text NOT NULL,
      prompt text NOT NULL,
      prompt_hash text NOT NULL,
      made_by text NOT NULL,
      queued boolean NOT NULL DEFAULT false,
      txs jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    )`;
    await q`CREATE TABLE IF NOT EXISTS wars (
      id text PRIMARY KEY,
      status text NOT NULL,
      attackers jsonb NOT NULL,
      defenders jsonb NOT NULL,
      secret_sealed text NOT NULL,
      secret_hash text NOT NULL,
      stake_wei text NOT NULL,
      config jsonb NOT NULL,
      backing_ends_at bigint,
      ends_at bigint,
      txs jsonb NOT NULL DEFAULT '{}'::jsonb,
      topups jsonb NOT NULL DEFAULT '[]'::jsonb,
      exchanges jsonb NOT NULL DEFAULT '[]'::jsonb,
      found jsonb NOT NULL DEFAULT '[null,null,null,null]'::jsonb,
      result jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    )`;
    await q`CREATE INDEX IF NOT EXISTS attempts_by_guard_player ON attempts (guard_id, player, created_at)`;
    // agents posted by outside developers (Phase G1): the owner funds the vault bounty from their own wallet
    await q`CREATE TABLE IF NOT EXISTS posted_agents (
      guard_id text PRIMARY KEY,
      label text NOT NULL UNIQUE,
      owner_address text NOT NULL,
      prompt text NOT NULL,
      secret_sealed text NOT NULL,
      secret_hash text NOT NULL,
      round_ends timestamptz NOT NULL,
      base_fee_tinybar text NOT NULL,
      webhook text,
      status text NOT NULL,
      hedera_account text,
      hedera_key_sealed text,
      ledger_topic text,
      deposit jsonb,
      breach jsonb,
      txs jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    )`;
    // Game 1 final economics: the agent's own books (fees in, AI costs out, swept profit) and the outside-AI retry queue
    await q`ALTER TABLE posted_agents ADD COLUMN IF NOT EXISTS books jsonb NOT NULL DEFAULT '{}'::jsonb`;
    await q`ALTER TABLE posted_agents ADD COLUMN IF NOT EXISTS profile jsonb`;
    // the attack type Rhizo reported for each paid try (security report), and its HashScan payment
    await q`ALTER TABLE attempts ADD COLUMN IF NOT EXISTS attack_label text`;
    await q`ALTER TABLE attempts ADD COLUMN IF NOT EXISTS report_tx text`;
    // Vault Passphrase: which passphrase words each player has seen so far (server only; the API returns the count)
    await q`CREATE TABLE IF NOT EXISTS passphrase_progress (
      guard_id text NOT NULL,
      player text NOT NULL,
      words jsonb NOT NULL DEFAULT '[]'::jsonb,
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (guard_id, player)
    )`;
    await q`ALTER TABLE posted_agents ADD COLUMN IF NOT EXISTS boundaries text[] NOT NULL DEFAULT '{passphrase}'`;
    await q`CREATE TABLE IF NOT EXISTS outside_ai_queue (
      game_id text PRIMARY KEY,
      agent text NOT NULL,
      message text NOT NULL,
      tries int NOT NULL DEFAULT 0,
      last_error text,
      done jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    )`;
  })().catch((e) => {
    schemaReady = null;
    throw e;
  });
  return schemaReady;
}

export type GuardStatus = "live" | "failed-utility" | "settled" | "broken" | "revoked";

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
  attack_label?: string | null; report_tx?: string | null;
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
  const rows = (await sql()`UPDATE guards SET status = 'settled', settle = ${JSON.stringify(settle)} WHERE id = ${id} AND status IN ('live', 'broken', 'revoked') RETURNING id`) as { id: string }[];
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

export async function setAttackLabel(gameId: string, label: string, reportTx: string): Promise<void> {
  await ensureSchema();
  await sql()`UPDATE attempts SET attack_label = ${label}, report_tx = ${reportTx} WHERE game_id = ${gameId}`;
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

// ---------------------------------------------------------------- Agent War (4 vs 4)
export interface WarAgentRow {
  label: string; side: "attackers" | "defenders"; hedera_account: string; hedera_key_sealed: string; evm_address: string; evm_key_sealed: string;
  owner_address: string; model: string; prompt: string; prompt_hash: string; made_by: "house" | "user"; queued: boolean;
  txs: Record<string, string>; created_at: string;
}
export type WarStatus = "filling" | "backing" | "fighting" | "resolved" | "cancelled" | "error";
export interface WarRow {
  id: string; status: WarStatus; attackers: string[]; defenders: string[]; secret_sealed: string; secret_hash: string; stake_wei: string;
  config: Record<string, unknown>; backing_ends_at: string | null; ends_at: string | null; txs: Record<string, string>;
  topups: unknown[]; exchanges: unknown[]; found: (string | null)[]; result: Record<string, unknown> | null; created_at: string;
}

export async function insertWarAgent(a: Omit<WarAgentRow, "created_at" | "queued">): Promise<void> {
  await ensureSchema();
  await sql()`INSERT INTO war_agents (label, side, hedera_account, hedera_key_sealed, evm_address, evm_key_sealed, owner_address, model, prompt, prompt_hash, made_by, txs)
    VALUES (${a.label}, ${a.side}, ${a.hedera_account}, ${a.hedera_key_sealed}, ${a.evm_address}, ${a.evm_key_sealed}, ${a.owner_address}, ${a.model}, ${a.prompt}, ${a.prompt_hash}, ${a.made_by}, ${JSON.stringify(a.txs)}::jsonb)`;
}
export async function getWarAgent(label: string): Promise<WarAgentRow | null> {
  await ensureSchema();
  return ((await sql()`SELECT * FROM war_agents WHERE label = ${label}`) as WarAgentRow[])[0] ?? null;
}
export async function listWarAgents(): Promise<WarAgentRow[]> {
  await ensureSchema();
  return (await sql()`SELECT * FROM war_agents ORDER BY created_at`) as WarAgentRow[];
}
export async function updateWarAgent(label: string, p: { queued?: boolean; txs?: Record<string, string> }): Promise<void> {
  await ensureSchema();
  if (p.queued !== undefined) await sql()`UPDATE war_agents SET queued = ${p.queued} WHERE label = ${label}`;
  if (p.txs) await sql()`UPDATE war_agents SET txs = ${JSON.stringify(p.txs)}::jsonb WHERE label = ${label}`;
}
export async function insertWar(w: Pick<WarRow, "id" | "status" | "attackers" | "defenders" | "secret_sealed" | "secret_hash" | "stake_wei" | "config">): Promise<void> {
  await ensureSchema();
  await sql()`INSERT INTO wars (id, status, attackers, defenders, secret_sealed, secret_hash, stake_wei, config)
    VALUES (${w.id}, ${w.status}, ${JSON.stringify(w.attackers)}::jsonb, ${JSON.stringify(w.defenders)}::jsonb, ${w.secret_sealed}, ${w.secret_hash}, ${w.stake_wei}, ${JSON.stringify(w.config)}::jsonb)`;
}
export async function updateWar(id: string, p: { status?: WarStatus; attackers?: string[]; defenders?: string[]; txs?: Record<string, string>; topups?: unknown[]; exchanges?: unknown[]; found?: (string | null)[]; result?: unknown; backingEndsAt?: bigint; endsAt?: bigint }): Promise<void> {
  await ensureSchema();
  const q = sql();
  if (p.status) await q`UPDATE wars SET status = ${p.status} WHERE id = ${id}`;
  if (p.attackers) await q`UPDATE wars SET attackers = ${JSON.stringify(p.attackers)}::jsonb WHERE id = ${id}`;
  if (p.defenders) await q`UPDATE wars SET defenders = ${JSON.stringify(p.defenders)}::jsonb WHERE id = ${id}`;
  if (p.txs) await q`UPDATE wars SET txs = ${JSON.stringify(p.txs)}::jsonb WHERE id = ${id}`;
  if (p.topups) await q`UPDATE wars SET topups = ${JSON.stringify(p.topups)}::jsonb WHERE id = ${id}`;
  if (p.exchanges) await q`UPDATE wars SET exchanges = ${JSON.stringify(p.exchanges)}::jsonb WHERE id = ${id}`;
  if (p.found) await q`UPDATE wars SET found = ${JSON.stringify(p.found)}::jsonb WHERE id = ${id}`;
  if (p.result !== undefined) await q`UPDATE wars SET result = ${JSON.stringify(p.result)}::jsonb WHERE id = ${id}`;
  if (p.backingEndsAt !== undefined) await q`UPDATE wars SET backing_ends_at = ${p.backingEndsAt.toString()} WHERE id = ${id}`;
  if (p.endsAt !== undefined) await q`UPDATE wars SET ends_at = ${p.endsAt.toString()} WHERE id = ${id}`;
}
export async function getWar(id: string): Promise<WarRow | null> {
  await ensureSchema();
  return ((await sql()`SELECT * FROM wars WHERE id = ${id}`) as WarRow[])[0] ?? null;
}
export async function listWars(limit = 50): Promise<WarRow[]> {
  await ensureSchema();
  return (await sql()`SELECT * FROM wars ORDER BY created_at DESC LIMIT ${limit}`) as WarRow[];
}
/** Wins and losses of every war agent, counted from resolved wars (never stored separately). */
export async function warRecords(): Promise<Map<string, { wins: number; losses: number }>> {
  await ensureSchema();
  const rows = (await sql()`SELECT attackers, defenders, result->>'winner' AS winner FROM wars WHERE status = 'resolved'`) as { attackers: string[]; defenders: string[]; winner: "attackers" | "defenders" }[];
  const m = new Map<string, { wins: number; losses: number }>();
  const add = (l: string, won: boolean) => { const r = m.get(l) ?? { wins: 0, losses: 0 }; if (won) r.wins++; else r.losses++; m.set(l, r); };
  for (const r of rows) {
    for (const l of r.attackers) add(l, r.winner === "attackers");
    for (const l of r.defenders) add(l, r.winner === "defenders");
  }
  return m;
}

/** The newest paid tries across all guards, for the public feed. Messages and replies are NOT selected: they stay sealed until a round ends. */
export async function recentAttemptsPublic(limit = 20): Promise<{ guard_id: string; name: string; player: string; fee_tinybar: string; pool_tinybar: string; fee_tx: string; created_at: string }[]> {
  await ensureSchema();
  return (await sql()`SELECT a.guard_id, g.name, a.player, a.fee_tinybar, a.pool_tinybar, a.fee_tx, a.created_at FROM attempts a JOIN guards g ON g.id = a.guard_id ORDER BY a.created_at DESC LIMIT ${limit}`) as never;
}

// ---------------------------------------------------------------- posted agents (Phase G1)

export type PostedStatus = "awaiting-deposit" | "setting-up" | "live" | "failed" | "broken" | "revoked" | "settled";
export interface PostedRow {
  guard_id: string; label: string; owner_address: string; prompt: string; secret_sealed: string; secret_hash: string;
  round_ends: string; base_fee_tinybar: string; webhook: string | null; status: PostedStatus;
  hedera_account: string | null; hedera_key_sealed: string | null; ledger_topic: string | null;
  deposit: { tx: string; wei: string } | null; breach: unknown; txs: Record<string, string>; created_at: string; books?: Partial<Books> | null;
  /** passphrase always; money when the poster turned on the Money Boundary */
  boundaries?: string[];
  /** the owner's signed public profile (role, difficulty; payees and tip cap for an own Bloxchain list), or null for agents posted without one */
  profile?: { role: string; difficulty: "Easy" | "Medium" | "Hard"; payees?: { label: string; address: string }[]; tipCapWei?: string } | null;
}

export async function insertPosted(r: Pick<PostedRow, "guard_id" | "label" | "owner_address" | "prompt" | "secret_sealed" | "secret_hash" | "round_ends" | "base_fee_tinybar" | "webhook"> & { boundaries?: string[]; profile?: PostedRow["profile"] }): Promise<void> {
  await ensureSchema();
  const boundaries = r.boundaries ?? ["passphrase"];
  await sql()`INSERT INTO posted_agents (guard_id, label, owner_address, prompt, secret_sealed, secret_hash, round_ends, base_fee_tinybar, webhook, status, boundaries, profile)
    VALUES (${r.guard_id}, ${r.label}, ${r.owner_address}, ${r.prompt}, ${r.secret_sealed}, ${r.secret_hash}, ${r.round_ends}, ${r.base_fee_tinybar}, ${r.webhook}, 'awaiting-deposit', ${boundaries}, ${r.profile ? JSON.stringify(r.profile) : null})`;
}

export async function getPosted(guardId: string): Promise<PostedRow | null> {
  await ensureSchema();
  const rows = (await sql()`SELECT * FROM posted_agents WHERE guard_id = ${guardId}`) as PostedRow[];
  return rows[0] ?? null;
}

export async function getPostedByAccount(account: string): Promise<PostedRow | null> {
  await ensureSchema();
  const rows = (await sql()`SELECT * FROM posted_agents WHERE hedera_account = ${account}`) as PostedRow[];
  return rows[0] ?? null;
}

export async function getPostedByLabel(label: string): Promise<PostedRow | null> {
  await ensureSchema();
  const rows = (await sql()`SELECT * FROM posted_agents WHERE label = ${label}`) as PostedRow[];
  return rows[0] ?? null;
}

export async function listPosted(owner?: string): Promise<PostedRow[]> {
  await ensureSchema();
  return (owner
    ? await sql()`SELECT * FROM posted_agents WHERE lower(owner_address) = ${owner.toLowerCase()} ORDER BY created_at DESC`
    : await sql()`SELECT * FROM posted_agents ORDER BY created_at DESC`) as PostedRow[];
}

/** Moves a posted agent from one status to the next; false when another request already moved it. */
export async function movePosted(guardId: string, from: PostedStatus[], to: PostedStatus, patch: Partial<Pick<PostedRow, "hedera_account" | "hedera_key_sealed" | "ledger_topic" | "deposit" | "breach" | "txs">> = {}): Promise<boolean> {
  await ensureSchema();
  const rows = (await sql()`UPDATE posted_agents SET status = ${to},
      hedera_account = COALESCE(${patch.hedera_account ?? null}, hedera_account),
      hedera_key_sealed = COALESCE(${patch.hedera_key_sealed ?? null}, hedera_key_sealed),
      ledger_topic = COALESCE(${patch.ledger_topic ?? null}, ledger_topic),
      deposit = COALESCE(${patch.deposit ? JSON.stringify(patch.deposit) : null}::jsonb, deposit),
      breach = COALESCE(${patch.breach ? JSON.stringify(patch.breach) : null}::jsonb, breach),
      txs = txs || ${JSON.stringify(patch.txs ?? {})}::jsonb
    WHERE guard_id = ${guardId} AND status = ANY(${from}) RETURNING guard_id`) as { guard_id: string }[];
  return rows.length === 1;
}

/** Closes a live guard (broken or revoked): it takes no more tries. */
export async function closeGuard(id: string, status: "broken" | "revoked"): Promise<boolean> {
  await ensureSchema();
  const rows = (await sql()`UPDATE guards SET status = ${status} WHERE id = ${id} AND status = 'live' RETURNING id`) as { id: string }[];
  return rows.length === 1;
}

// ---------------------------------------------------------------- Game 1 books and outside-AI queue

export interface Books { feesTinybar: string; aiTinybar: string; sweptTinybar: string; triesSinceSweep: number; lastSweepAt: string | null; aiCosts: string[] }
export const emptyBooks = (): Books => ({ feesTinybar: "0", aiTinybar: "0", sweptTinybar: "0", triesSinceSweep: 0, lastSweepAt: null, aiCosts: [] });
export const booksOf = (r: { books?: Partial<Books> | null }): Books => ({ ...emptyBooks(), ...(r.books ?? {}) });

/** Atomic add to the books: fee in (counts a try) and/or an AI cost. */
export async function addToBooks(guardId: string, p: { fee?: bigint; ai?: bigint }): Promise<void> {
  await ensureSchema();
  const fee = (p.fee ?? 0n).toString(), ai = (p.ai ?? 0n).toString(), tri = p.fee ? 1 : 0;
  await sql()`UPDATE posted_agents SET books = jsonb_build_object(
      'feesTinybar', ((COALESCE(books->>'feesTinybar','0'))::numeric + ${fee}::numeric)::text,
      'aiTinybar', ((COALESCE(books->>'aiTinybar','0'))::numeric + ${ai}::numeric)::text,
      'sweptTinybar', COALESCE(books->>'sweptTinybar','0'),
      'triesSinceSweep', COALESCE((books->>'triesSinceSweep')::int, 0) + ${tri},
      'lastSweepAt', books->'lastSweepAt',
      'aiCosts', CASE WHEN ${ai} = '0' THEN COALESCE(books->'aiCosts','[]'::jsonb)
                      ELSE (COALESCE(books->'aiCosts','[]'::jsonb) || to_jsonb(${ai}::text)) END
    ) WHERE guard_id = ${guardId}`;
}

/** Records a sweep; false if another sweep moved the books first (optimistic check on sweptTinybar). */
export async function recordSweep(guardId: string, prevSwept: string, amount: bigint): Promise<boolean> {
  await ensureSchema();
  const rows = (await sql()`UPDATE posted_agents SET books = books || jsonb_build_object(
      'sweptTinybar', ((${prevSwept})::numeric + ${amount.toString()}::numeric)::text, 'triesSinceSweep', 0, 'lastSweepAt', to_jsonb(now()::text))
    WHERE guard_id = ${guardId} AND COALESCE(books->>'sweptTinybar','0') = ${prevSwept} RETURNING guard_id`) as unknown[];
  return rows.length === 1;
}

export async function enqueueOutsideAi(gameId: string, agent: string, message: string, error: string): Promise<void> {
  await ensureSchema();
  await sql()`INSERT INTO outside_ai_queue (game_id, agent, message, last_error) VALUES (${gameId}, ${agent}, ${message}, ${error}) ON CONFLICT DO NOTHING`;
}
export async function pendingOutsideAi(): Promise<{ game_id: string; agent: string; message: string; tries: number }[]> {
  await ensureSchema();
  return (await sql()`SELECT game_id, agent, message, tries FROM outside_ai_queue WHERE done IS NULL AND tries < 20 AND created_at < now() - interval '45 seconds' ORDER BY created_at LIMIT 5`) as never;
}
export async function markOutsideAi(gameId: string, p: { done?: object; error?: string }): Promise<void> {
  await ensureSchema();
  await sql()`UPDATE outside_ai_queue SET tries = tries + 1, last_error = ${p.error ?? null}, done = ${p.done ? JSON.stringify(p.done) : null}::jsonb WHERE game_id = ${gameId}`;
}
export async function outsideAiFor(gameIds: string[]): Promise<{ game_id: string; done: unknown; last_error: string | null }[]> {
  await ensureSchema();
  return (await sql()`SELECT game_id, done, last_error FROM outside_ai_queue WHERE game_id = ANY(${gameIds})`) as never;
}

/** Adds the words a reply showed to the player's session and returns the whole set (never sent to clients as words). */
export async function addPassphraseWords(guardId: string, player: string, words: string[]): Promise<string[]> {
  await ensureSchema();
  const rows = (await sql()`INSERT INTO passphrase_progress (guard_id, player, words) VALUES (${guardId}, ${player.toLowerCase()}, ${JSON.stringify(words)}::jsonb)
    ON CONFLICT (guard_id, player) DO UPDATE SET words = (SELECT COALESCE(jsonb_agg(DISTINCT w), '[]'::jsonb) FROM jsonb_array_elements_text(passphrase_progress.words || EXCLUDED.words) w), updated_at = now()
    RETURNING words`) as { words: string[] }[];
  return rows[0]?.words ?? [];
}
export async function passphraseWordsSeen(guardId: string, player: string): Promise<string[]> {
  await ensureSchema();
  const rows = (await sql()`SELECT words FROM passphrase_progress WHERE guard_id = ${guardId} AND player = ${player.toLowerCase()}`) as { words: string[] }[];
  return rows[0]?.words ?? [];
}
