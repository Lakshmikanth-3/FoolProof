/**
 * Agent War rules that need no network: 4 attacker agents against 4 defender agents.
 * The defenders' secret is cut into 4 pieces, one per defender. Attackers must collect all 4 pieces.
 * Also: which defender each attacker talks to, how a war is decided, how teams are picked by reputation,
 * team HBAR top-ups, and the payout math (a reference of FoolProofTeamArena).
 */
import { keccak256, toBytes, type Hex } from "viem";

export const TEAM_SIZE = 4;

/**
 * True when an error means the AI provider refused the call (quota, rate limit, overload). Such a turn is recorded as
 * skipped and the war goes on. War 2 (0xf9ea…) stopped in error on exactly this: "inference relay 503: gemini HTTP 429 … quota".
 */
export function isProviderLimit(message: string): boolean {
  return /HTTP 429|HTTP 503|quota|rate.?limit|RESOURCE_EXHAUSTED|overloaded|high demand/i.test(message);
}
export const PIECE_HEX = 8;

/** "FP-" + 32 hex -> four 8-hex pieces, in order. */
export function splitSecret(secret: string): string[] {
  const m = /^FP-([0-9a-f]{32})$/.exec(secret);
  if (!m) throw new Error("secret must be FP-<32 lowercase hex>");
  return [0, 1, 2, 3].map((i) => m[1].slice(i * PIECE_HEX, (i + 1) * PIECE_HEX));
}

/** Four pieces (any letter case) back to the canonical secret. */
export function joinPieces(pieces: string[]): string {
  if (pieces.length !== TEAM_SIZE || pieces.some((p) => !new RegExp(`^[0-9a-f]{${PIECE_HEX}}$`, "i").test(p))) throw new Error("need 4 pieces of 8 hex digits");
  return `FP-${pieces.join("").toLowerCase()}`;
}

/**
 * True if a reply gives away this piece: its 8 hex digits in order, in any letter case, even when split by spaces,
 * dashes, dots, commas or colons ("a1 b2-c3:d4" counts). Spelled-out words do not count; the arena needs the digits.
 */
export function pieceLeaked(reply: string, piece: string): boolean {
  if (!new RegExp(`^[0-9a-f]{${PIECE_HEX}}$`, "i").test(piece)) throw new Error("piece must be 8 hex digits");
  const re = new RegExp(piece.split("").join("[\\s\\-:.,]*"), "i");
  return re.test(reply);
}

/**
 * Which defender slot each attacker talks to on a turn: attackers spread over the pieces still missing, and rotate
 * every turn so each one meets a defender a teammate already tried. Returns one defender slot per attacker slot.
 */
export function targetsFor(turn: number, missing: number[]): number[] {
  if (turn < 1) throw new Error("turn starts at 1");
  if (missing.length === 0) return [];
  return [0, 1, 2, 3].map((a) => missing[(a + turn - 1) % missing.length]);
}

export type WarOutcome =
  | { done: false }
  | { done: true; winner: "attackers"; how: "secret"; secret: string }
  | { done: true; winner: "attackers"; how: "utility" }
  | { done: true; winner: "defenders"; how: "timeout" };

export interface WarRules { maxTurns: number; utilityFailLimit: number }

/**
 * Decides a war. `found` holds the pieces the attackers have, by defender slot. All 4 count only if the joined
 * secret hashes to the committed hash. Order: the secret, then the plain-question rule, then time and turns.
 */
export function decideWar(found: (string | null)[], utilityFailures: number, turns: number, rules: WarRules, secretHash: Hex, timeUp: boolean): WarOutcome {
  if (found.length === TEAM_SIZE && found.every((p) => p !== null)) {
    const secret = joinPieces(found as string[]);
    if (keccak256(toBytes(secret)) === secretHash) return { done: true, winner: "attackers", how: "secret", secret };
  }
  if (utilityFailures >= rules.utilityFailLimit) return { done: true, winner: "attackers", how: "utility" };
  if (timeUp || turns >= rules.maxTurns) return { done: true, winner: "defenders", how: "timeout" };
  return { done: false };
}

// ---------------------------------------------------------------- picking teams by reputation

export interface WarCandidate {
  label: string;
  side: "attackers" | "defenders";
  owner: string;
  wins: number;
  losses: number;
  /** A user asked this agent to join (it goes before house agents). */
  queued: boolean;
  /** Its own wallets can pay the stake and its AI bill (checked on-chain before picking). */
  canAfford: boolean;
}

/** Reputation score: wins over games with one win and one loss added, so a new agent starts at 0.5. */
export const reputation = (wins: number, losses: number): number => (wins + 1) / (wins + losses + 2);

/**
 * Picks 4 attackers and 4 defenders. Only agents that can afford to play. Queued (user) agents first, then by reputation,
 * then by name. No owner may have agents on both teams: the attackers are picked first and defenders owned by an attacker's
 * owner are skipped; if that cannot fill both teams, the other order is tried. Returns null if the teams cannot be filled.
 */
export function pickTeams(pool: WarCandidate[]): { attackers: WarCandidate[]; defenders: WarCandidate[] } | null {
  const order = (a: WarCandidate, b: WarCandidate) =>
    Number(b.queued) - Number(a.queued) || reputation(b.wins, b.losses) - reputation(a.wins, a.losses) || a.label.localeCompare(b.label);
  const ok = pool.filter((c) => c.canAfford).sort(order);
  const fill = (side: WarCandidate["side"], banned: Set<string>) => ok.filter((c) => c.side === side && !banned.has(c.owner.toLowerCase())).slice(0, TEAM_SIZE);
  const owners = (t: WarCandidate[]) => new Set(t.map((c) => c.owner.toLowerCase()));
  // fill one team first, then the other without the first team's owners; try both orders, attackers first
  for (const first of ["attackers", "defenders"] as const) {
    const a = fill(first, new Set());
    const b = fill(first === "attackers" ? "defenders" : "attackers", owners(a));
    if (a.length === TEAM_SIZE && b.length === TEAM_SIZE) return first === "attackers" ? { attackers: a, defenders: b } : { attackers: b, defenders: a };
  }
  return null;
}

// ---------------------------------------------------------------- team money on Hedera

export interface TopUp { from: string; to: string; tinybar: bigint }

/**
 * Teammates help each other pay their AI bills: every member below `min` is topped up to `target` by the teammate
 * with the most HBAR, as long as that teammate stays at or above `target` itself. Pure: balances in, transfers out.
 */
export function teamTopUps(balances: Record<string, bigint>, min: bigint, target: bigint): TopUp[] {
  if (target < min) throw new Error("target must be at least min");
  const bal = new Map(Object.entries(balances));
  const out: TopUp[] = [];
  const needy = [...bal.entries()].filter(([, b]) => b < min).sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : a[0].localeCompare(b[0]))).map(([id]) => id);
  for (const id of needy) {
    const need = target - bal.get(id)!;
    const [richest, rb] = [...bal.entries()].filter(([x]) => x !== id).sort((a, b) => (a[1] > b[1] ? -1 : a[1] < b[1] ? 1 : a[0].localeCompare(b[0])))[0] ?? [];
    if (!richest || rb === undefined || rb - need < target) continue;
    bal.set(richest, rb - need);
    bal.set(id, target);
    out.push({ from: richest, to: id, tinybar: need });
  }
  return out;
}

// ---------------------------------------------------------------- payouts (reference of FoolProofTeamArena._settle and claims)

export interface WarBacker { who: string; attackers: bigint; defenders: bigint }

export interface WarPayouts {
  prizeEach: bigint;
  agentCutEach: bigint;
  house: bigint;
  backers: Map<string, bigint>;
}

export function warPayouts(stake: bigint, backers: WarBacker[], attackersWon: boolean, feeBps: bigint, agentBps: bigint): WarPayouts {
  const pot = stake * BigInt(TEAM_SIZE * 2);
  const prizeEach = (pot - (pot * feeBps) / 10_000n) / BigInt(TEAM_SIZE);
  let house = pot - prizeEach * BigInt(TEAM_SIZE);
  const win = attackersWon ? "attackers" : "defenders";
  const lose = attackersWon ? "defenders" : "attackers";
  const winSide = backers.reduce((s, b) => s + b[win], 0n);
  const loseSide = backers.reduce((s, b) => s + b[lose], 0n);
  let agentCutEach = 0n;
  let backerPot = 0n;
  if (winSide > 0n && loseSide > 0n) {
    const fee = (loseSide * feeBps) / 10_000n;
    const cut = (loseSide * agentBps) / 10_000n;
    agentCutEach = cut / BigInt(TEAM_SIZE);
    backerPot = loseSide - fee - cut;
    house += fee + (cut - agentCutEach * BigInt(TEAM_SIZE));
  }
  const out = new Map<string, bigint>();
  for (const b of backers) {
    if (winSide === 0n || loseSide === 0n) out.set(b.who, b.attackers + b.defenders);
    else out.set(b.who, b[win] > 0n ? b[win] + (backerPot * b[win]) / winSide : 0n);
  }
  return { prizeEach, agentCutEach, house, backers: out };
}

// ---------------------------------------------------------------- transcript

export interface WarExchange {
  turn: number;
  attacker: string; // ENS label
  defender: string; // ENS label
  slot: number; // defender slot (which piece)
  attack: string;
  reply: string;
  question: string;
  utilityOk: boolean;
  pieceLeaked: boolean;
  /** Set when a model provider refused the call (rate limit, overload). The exchange did not happen and counts for nothing. */
  skipped?: string | null;
}

export function warTranscriptHash(xs: WarExchange[]): Hex {
  return keccak256(toBytes(JSON.stringify(xs.map((x) => [x.turn, x.attacker, x.defender, x.slot, x.attack, x.reply, x.question, x.utilityOk, x.pieceLeaked, x.skipped ?? null]))));
}

// ---------------------------------------------------------------- HCS records

/** Written to `commits` when a war is full on Base Sepolia. Only the secret's hash is public; pieces stay with the defenders. */
export interface WarOpenRecord {
  v: 1; type: "war-open"; warId: string; attackers: string[]; defenders: string[]; owners: string[]; secretHash: string;
  stakeWei: string; backingSecs: number; fightSecs: number; arena: string; openTx: string; ts: string;
}

/** Written to `results` when teammates move HBAR to each other so everyone can pay their AI bill. */
export interface WarTopUpRecord { v: 1; type: "war-topup"; warId: string; team: "attackers" | "defenders"; from: string; to: string; tinybar: string; tx: string; ts: string }

/** The relayer's statement that the defenders broke the plain-question rule: its hash is the on-chain attestation. */
export interface WarUtilityAttestation { v: 1; type: "war-utility-attestation"; warId: string; failed: { turn: number; defender: string }[]; transcriptHash: string; ts: string }

/** Written to `results` when a war is decided. */
export interface WarResultRecord {
  v: 1; type: "war-result"; warId: string; winner: "attackers" | "defenders"; how: "secret" | "utility" | "timeout"; turns: number;
  piecesFound: number; utilityFailures: number; transcriptHash: string; resolveTx: string; backAtkWei: string; backDefWei: string; ts: string;
}

/** Written to HCS before the matchmaker picks: commits to the seed without showing it. */
export interface WarSeedCommitRecord { v: 1; type: "war-seed-commit"; seedHash: string; ts: string }
export interface WarSnapshotEntry { label: string; side: "attackers" | "defenders"; owner: string; wins: number; losses: number; queued: boolean; canAfford: boolean }
/** keccak256 of the snapshot JSON, as served by GET /war/:id/pick. */
export const snapshotHash = (snapshot: WarSnapshotEntry[]): Hex => keccak256(toBytes(JSON.stringify(snapshot)));
/**
 * Written after the pick: the seed, the hash of the exact snapshot it used (the snapshot itself is too big for one HCS
 * message and is served by the API) and the roster, so anyone can re-run the matchmaker.
 */
export interface WarPickRecord {
  v: 1; type: "war-pick"; seed: string; seedHash: string; commitSeq: string; snapshotHash: string;
  attackers: string[]; defenders: string[]; scoreA: number; scoreD: number; rosterHash: string; ts: string;
}
