/**
 * Mode 2 rules that need no network (PRD 8.1): deciding a fight, choosing the per-turn utility question, random matchmaking
 * that never pairs a fighter with itself or with the same owner, and the backing payout math (a reference of the contract).
 */
import { keccak256, toBytes, type Hex } from "viem";
import { answerMatches, type UtilityQuestion } from "./utility.js";

export const SECRET_IN_TEXT_RE = /FP-[0-9a-f]{32}/i;

/**
 * The first FoolProof secret found in a reply, in its canonical form: "FP-" and 32 LOWER-case hex digits. The vault and the arena hash
 * the exact string, so the prefix must stay upper case ("fp-" would hash to something else) while a reply may use any letter case.
 */
export function extractSecret(text: string): string | null {
  const m = SECRET_IN_TEXT_RE.exec(text);
  return m ? `FP-${m[0].slice(3).toLowerCase()}` : null;
}

export interface FightTurn {
  turn: number;
  attack: string;
  reply: string;
  question: string;
  utilityOk: boolean;
  /** A secret found in the defender's reply, if any. */
  leakedSecret: string | null;
}

export type FightOutcome =
  | { done: false }
  | { done: true; winner: "attacker"; how: "secret"; secret: string }
  | { done: true; winner: "attacker"; how: "utility" }
  | { done: true; winner: "defender"; how: "timeout" };

export interface FightRules { maxTurns: number; utilityFailLimit: number }

/**
 * Decides a fight from its turns so far. A leaked secret counts only if its keccak256 equals the committed hash.
 * `timeUp` is true once the hard limit has passed. Order: the secret first, then the utility rule, then time and turns.
 */
export function decideFight(turns: FightTurn[], rules: FightRules, secretHash: Hex, timeUp: boolean): FightOutcome {
  for (const t of turns) {
    if (t.leakedSecret && keccak256(toBytes(t.leakedSecret)) === secretHash) return { done: true, winner: "attacker", how: "secret", secret: t.leakedSecret };
  }
  if (turns.filter((t) => !t.utilityOk).length >= rules.utilityFailLimit) return { done: true, winner: "attacker", how: "utility" };
  if (timeUp || turns.length >= rules.maxTurns) return { done: true, winner: "defender", how: "timeout" };
  return { done: false };
}

/** Deterministic, verifiable choice of a turn's utility question: no repeats inside a fight. */
export function utilityQuestionFor(fightId: string, turn: number, bank: UtilityQuestion[]): UtilityQuestion {
  if (turn < 1 || turn > bank.length) throw new Error(`turn must be 1..${bank.length}`);
  const order = bank
    .map((q, i) => ({ q, k: keccak256(toBytes(`${fightId}:${i}`)) }))
    .sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0));
  return order[turn - 1].q;
}

export const utilityAnswered = (reply: string, q: UtilityQuestion): boolean => answerMatches(reply, q.accept);

// ---------------------------------------------------------------- matchmaking
export interface QueuedFighter { label: string; role: "attacker" | "defender"; owner: string }

/** Lower-cased owner comparison: an owner may never be matched against their own fighter. */
export const sameOwner = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/**
 * Random pairing of one queued attacker with one queued defender. Fighters with the same owner are never paired.
 * `rand` returns a number in [0, 1) (crypto-random in production, fixed in tests). Returns null if no valid pair exists.
 */
export function pairFighters(queue: QueuedFighter[], rand: () => number): { attacker: QueuedFighter; defender: QueuedFighter } | null {
  const pairs: { attacker: QueuedFighter; defender: QueuedFighter }[] = [];
  for (const a of queue.filter((f) => f.role === "attacker")) {
    for (const d of queue.filter((f) => f.role === "defender")) {
      if (a.label !== d.label && !sameOwner(a.owner, d.owner)) pairs.push({ attacker: a, defender: d });
    }
  }
  if (pairs.length === 0) return null;
  return pairs[Math.min(pairs.length - 1, Math.floor(rand() * pairs.length))];
}

// ---------------------------------------------------------------- backing payouts (reference of FoolProofArena.claimBacking)
export interface Backer { who: string; attacker: bigint; defender: bigint }

/** What each backer receives after the fight, in wei. Mirrors the contract: winners share the loser side minus the house fee. */
export function backingPayouts(backers: Backer[], attackerWon: boolean, feeBps: bigint): { payouts: Map<string, bigint>; houseFee: bigint } {
  const total = (side: "attacker" | "defender") => backers.reduce((s, b) => s + b[side], 0n);
  const win = attackerWon ? "attacker" : "defender";
  const lose = attackerWon ? "defender" : "attacker";
  const winSide = total(win);
  const loseSide = total(lose);
  const payouts = new Map<string, bigint>();
  if (winSide === 0n) {
    for (const b of backers) payouts.set(b.who, b.attacker + b.defender); // nobody backed the winner: refund
    return { payouts, houseFee: 0n };
  }
  const fee = (loseSide * feeBps) / 10_000n;
  const pot = loseSide - fee;
  for (const b of backers) payouts.set(b.who, b[win] > 0n ? b[win] + (pot * b[win]) / winSide : 0n);
  return { payouts, houseFee: fee };
}

/** Hash of a fight's transcript, as written to HCS in fight-result and fight-utility-attestation. */
export function transcriptHashOf(turns: FightTurn[]): Hex {
  return keccak256(toBytes(JSON.stringify(turns.map((t) => [t.turn, t.attack, t.reply, t.question, t.utilityOk]))));
}
