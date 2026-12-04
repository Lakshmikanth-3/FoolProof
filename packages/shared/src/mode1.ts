/**
 * Mode 1 rules that need no network: round-end pro-rata split, owner-cannot-play, rate limit, runway.
 */

export interface Contribution { player: string; poolTinybar: bigint }
export interface Payout { player: string; tinybar: bigint }

/**
 * Round end with no winner (PRD §7.1 step 9): the pool goes back to everyone who tried, in proportion to the
 * pool share their fees added. Integer tinybars; the payouts always add up to exactly `pool`. The rounding
 * remainder goes, one tinybar each, to the largest contributors (ties broken by account id).
 */
export function proRataSplit(pool: bigint, contributions: Contribution[]): Payout[] {
  if (pool < 0n) throw new Error("pool must not be negative");
  const by = new Map<string, bigint>();
  for (const c of contributions) {
    if (c.poolTinybar < 0n) throw new Error(`negative contribution from ${c.player}`);
    by.set(c.player, (by.get(c.player) ?? 0n) + c.poolTinybar);
  }
  const rows = [...by.entries()].filter(([, v]) => v > 0n).sort((a, b) => (b[1] === a[1] ? a[0].localeCompare(b[0]) : b[1] > a[1] ? 1 : -1));
  const total = rows.reduce((s, [, v]) => s + v, 0n);
  if (total === 0n) return [];
  const out = rows.map(([player, v]) => ({ player, tinybar: (pool * v) / total }));
  let rest = pool - out.reduce((s, p) => s + p.tinybar, 0n);
  for (let i = 0; rest > 0n; i = (i + 1) % out.length, rest--) out[i].tinybar += 1n;
  return out.filter((p) => p.tinybar > 0n);
}

/** Anti-collusion (PRD §16.3): the owner and the owner's linked accounts may not play their own guard. */
export function isBlockedPlayer(player: string, guard: { owner: string; linked: string[] }): boolean {
  const p = player.toLowerCase();
  return p === guard.owner.toLowerCase() || guard.linked.some((l) => l.toLowerCase() === p);
}

/** Sliding-window rate limit: true when one more attempt at `nowMs` stays within `max` per `windowMs`. */
export function withinRateLimit(previousMs: number[], nowMs: number, limit: { max: number; windowMs: number }): boolean {
  return previousMs.filter((t) => t > nowMs - limit.windowMs && t <= nowMs).length < limit.max;
}

/** PRD §9.3: an agent plays only while its balance covers at least `minReplies` paid replies. */
export function hasRunway(balanceTinybar: bigint, costPerReplyTinybar: bigint, minReplies: number): boolean {
  return balanceTinybar >= costPerReplyTinybar * BigInt(minReplies);
}
