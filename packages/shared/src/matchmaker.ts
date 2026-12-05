/**
 * The matchmaker: a pure, deterministic pick of 4 attackers and 4 defenders.
 * Same snapshot + same seed => same teams, so anyone can re-run it (docs/MATCHMAKER.md).
 *
 * 1. Filter: drop paused agents and agents that can't pay.
 * 2. Rank each side: queued (user) agents first, then score (reputation in basis points), then a seeded tie-break
 *    keccak256(seed + ":" + label), so nobody can choose names to win ties.
 * 3. Take the top POOL_PER_SIDE per side (the whole side if owner conflicts leave no valid teams there) and try every 4-of-each combination (15 x 15 at most).
 *    Reject any pair of teams that shares an owner. Prefer: more queued agents, then the smallest score gap
 *    between the teams, then the highest total score, then the lowest seeded roster hash.
 */
import { keccak256, toBytes, type Hex } from "viem";
import { reputation, TEAM_SIZE, type WarCandidate } from "./war.js";

export const POOL_PER_SIDE = 6;

export interface MatchCandidate extends WarCandidate {
  /** The owner paused it: it is not picked. */
  paused?: boolean;
}

export interface MatchResult {
  attackers: MatchCandidate[];
  defenders: MatchCandidate[];
  /** Sum of scores per team, in basis points. */
  scoreA: number;
  scoreD: number;
  /** keccak256 of the roster, used for the final tie-break and shown on the Verify page. */
  rosterHash: Hex;
}

/** Score in basis points (integer, so no float differences between machines). */
export const scoreOf = (c: Pick<WarCandidate, "wins" | "losses">): number => Math.round(reputation(c.wins, c.losses) * 10_000);

/** Hash published before the pick; the seed itself is revealed after. */
export const seedHash = (seed: Hex): Hex => keccak256(seed);

const tie = (seed: Hex, label: string): Hex => keccak256(toBytes(`${seed}:${label}`));

export const rosterHash = (seed: Hex, attackers: string[], defenders: string[]): Hex =>
  keccak256(toBytes(`${seed}|${attackers.join(",")}|${defenders.join(",")}`));

function combos<T>(xs: T[], k: number): T[][] {
  if (k === 0) return [[]];
  const out: T[][] = [];
  for (let i = 0; i <= xs.length - k; i++) for (const rest of combos(xs.slice(i + 1), k - 1)) out.push([xs[i], ...rest]);
  return out;
}

export function matchmake(snapshot: MatchCandidate[], seed: Hex): MatchResult | null {
  // the top POOL_PER_SIDE first; if owner conflicts leave no valid teams there, widen to the whole pool
  return pickWithin(snapshot, seed, POOL_PER_SIDE) ?? pickWithin(snapshot, seed, Infinity);
}

function pickWithin(snapshot: MatchCandidate[], seed: Hex, width: number): MatchResult | null {
  const rank = (a: MatchCandidate, b: MatchCandidate) =>
    Number(b.queued) - Number(a.queued) || scoreOf(b) - scoreOf(a) || (tie(seed, a.label) < tie(seed, b.label) ? -1 : 1);
  const ok = snapshot.filter((c) => c.canAfford && !c.paused);
  const side = (s: WarCandidate["side"]) => ok.filter((c) => c.side === s).sort(rank).slice(0, width);
  const owners = (t: MatchCandidate[]) => new Set(t.map((c) => c.owner.toLowerCase()));
  const sum = (t: MatchCandidate[]) => t.reduce((n, c) => n + scoreOf(c), 0);
  const queued = (t: MatchCandidate[]) => t.filter((c) => c.queued).length;

  let best: (MatchResult & { q: number }) | null = null;
  for (const a of combos(side("attackers"), TEAM_SIZE)) {
    const ao = owners(a);
    for (const d of combos(side("defenders"), TEAM_SIZE)) {
      if (d.some((c) => ao.has(c.owner.toLowerCase()))) continue;
      const cand = { attackers: a, defenders: d, scoreA: sum(a), scoreD: sum(d), q: queued(a) + queued(d), rosterHash: rosterHash(seed, a.map((c) => c.label), d.map((c) => c.label)) };
      if (!best) { best = cand; continue; }
      const gap = Math.abs(cand.scoreA - cand.scoreD), bestGap = Math.abs(best.scoreA - best.scoreD);
      const better = cand.q !== best.q ? cand.q > best.q
        : gap !== bestGap ? gap < bestGap
        : cand.scoreA + cand.scoreD !== best.scoreA + best.scoreD ? cand.scoreA + cand.scoreD > best.scoreA + best.scoreD
        : cand.rosterHash < best.rosterHash;
      if (better) best = cand;
    }
  }
  if (!best) return null;
  const { q: _q, ...result } = best;
  return result;
}
