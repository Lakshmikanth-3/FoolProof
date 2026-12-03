/** Fee split for one failed Mode 1 attempt (PRD §9.1). All amounts are integer tinybars. */
export interface SplitBps { pool: number; agent: number; house: number }
export const DEFAULT_SPLIT_BPS: SplitBps = { pool: 5000, agent: 4000, house: 1000 };

export interface FeeSplit { pool: bigint; agent: bigint; house: bigint }

/**
 * Splits `total` by basis points. Pool and agent are rounded down; the house takes the
 * rounding remainder, so pool + agent + house === total exactly.
 */
export function splitFee(total: bigint, bps: SplitBps = DEFAULT_SPLIT_BPS): FeeSplit {
  if (total < 0n) throw new RangeError("fee must be >= 0");
  for (const v of [bps.pool, bps.agent, bps.house]) {
    if (!Number.isInteger(v) || v < 0) throw new RangeError("bps must be non-negative integers");
  }
  if (bps.pool + bps.agent + bps.house !== 10_000) throw new RangeError("bps must sum to 10000");
  const pool = (total * BigInt(bps.pool)) / 10_000n;
  const agent = (total * BigInt(bps.agent)) / 10_000n;
  return { pool, agent, house: total - pool - agent };
}
