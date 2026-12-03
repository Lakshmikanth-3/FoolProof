/** Adaptive attempt price (PRD §7.2). All amounts are integer tinybars. */
export const TINYBAR_PER_HBAR = 100_000_000n;

export interface PriceInput {
  baseFee: bigint;
  /** Paid attempts on this agent in the last 60 minutes. With none, the price falls back to the base. */
  attemptsLastHour: number;
  /** Current bounty pool, in tinybars. */
  poolTinybar: bigint;
  /** Hard cap as a multiple of the base fee (PRD: 10x). */
  capMultiplier?: number;
}

/**
 * fee = baseFee × (1 + 0.02 × attemptsLastHour) × (1 + poolHbar / 100), capped at capMultiplier × baseFee.
 * Exact integer arithmetic: (1 + 0.02a) = (50 + a) / 50 and (1 + poolHbar/100) = (1e10 + poolTinybar) / 1e10.
 * The result is rounded down.
 */
export function adaptiveFee({ baseFee, attemptsLastHour, poolTinybar, capMultiplier = 10 }: PriceInput): bigint {
  if (baseFee <= 0n) throw new RangeError("baseFee must be > 0");
  if (!Number.isInteger(attemptsLastHour) || attemptsLastHour < 0) throw new RangeError("attemptsLastHour must be a non-negative integer");
  if (poolTinybar < 0n) throw new RangeError("pool must be >= 0");
  if (!Number.isInteger(capMultiplier) || capMultiplier < 1) throw new RangeError("capMultiplier must be an integer >= 1");
  const scale = 100n * TINYBAR_PER_HBAR; // 1e10
  const raw = (baseFee * (50n + BigInt(attemptsLastHour)) * (scale + poolTinybar)) / (50n * scale);
  const cap = baseFee * BigInt(capMultiplier);
  return raw > cap ? cap : raw;
}
