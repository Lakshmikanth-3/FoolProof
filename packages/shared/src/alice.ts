/**
 * Game 1 final economics (docs/proposals/game1-final-economics.md, approved 2026-12-05). Pure math, all in tinybar / wei.
 *  - every try fee goes 100% to the agent's own account; the agent pays its own AI;
 *  - profit (fees in - AI costs) is swept 90% poster / 10% FoolProof, always keeping a runway of RUNWAY_ANSWERS answers;
 *  - at the deadline (not broken) the pool goes 90% poster / 10% FoolProof (vault settleExpired, weights 18:1);
 *  - broken: the hacker takes the whole pool (vault claimBounty, unchanged); swept profit stays with the poster.
 */
export const RUNWAY_ANSWERS = 50;
export const SWEEP_EVERY_TRIES = 10;
export const SWEEP_EVERY_MS = 24 * 3600 * 1000;
export const MIN_SWEEP_TINYBAR = 50_000_000n; // 0.5 HBAR
export const PAUSE_BELOW_ANSWERS = 10; // runway / 5
export const POSTER_BPS = 9000n;
export const PRICE_CAP_MULTIPLIER = 10;

/** Split an amount 90 / 10. The poster's share is rounded down; FoolProof gets the rest, so nothing is lost. */
export function split9010(amount: bigint): { poster: bigint; foolproof: bigint } {
  if (amount < 0n) throw new RangeError("amount must be >= 0");
  const poster = (amount * POSTER_BPS) / 10_000n;
  return { poster, foolproof: amount - poster };
}

/** Average AI cost per answer from the last 20 payments (integer). */
export function avgAiCost(costs: bigint[]): bigint {
  const last = costs.slice(-20);
  return last.length ? last.reduce((a, b) => a + b, 0n) / BigInt(last.length) : 0n;
}

export const runwayTarget = (avgCost: bigint): bigint => avgCost * BigInt(RUNWAY_ANSWERS);

/**
 * How much to sweep now. `unswept` = fees in - AI costs - already swept. The runway is never touched.
 * Returns 0 when below the minimum sweep (fees would eat it).
 */
export function sweepAmount(input: { balance: bigint; unswept: bigint; runway: bigint; min?: bigint }): bigint {
  const free = input.balance - input.runway;
  const s = input.unswept < free ? input.unswept : free;
  return s >= (input.min ?? MIN_SWEEP_TINYBAR) ? s : 0n;
}

export const sweepDue = (triesSinceSweep: number, msSinceSweep: number, everyTries = SWEEP_EVERY_TRIES): boolean =>
  triesSinceSweep >= everyTries || (triesSinceSweep > 0 && msSinceSweep >= SWEEP_EVERY_MS);

/** Tries are paused when the balance is under PAUSE_BELOW_ANSWERS answers. */
export const runwayPaused = (balance: bigint, avgCost: bigint): boolean => avgCost > 0n && balance < avgCost * BigInt(PAUSE_BELOW_ANSWERS);

/** Adaptive price: base x (1 + tries in the last hour / 10) x (1.5 if runway low), capped at 10x base. */
export function adaptivePrice(input: { base: bigint; triesLastHour: number; balance: bigint; runway: bigint }): { fee: bigint; fVolTenths: number; runwayLow: boolean } {
  const fVolTenths = 10 + input.triesLastHour; // (1 + v/10) in tenths
  const runwayLow = input.balance < input.runway;
  let fee = (input.base * BigInt(fVolTenths)) / 10n;
  if (runwayLow) fee = (fee * 3n) / 2n;
  const cap = input.base * BigInt(PRICE_CAP_MULTIPLIER);
  return { fee: fee > cap ? cap : fee, fVolTenths, runwayLow };
}

/** Deadline, not broken: pool to poster 90%, FoolProof 10% (what settleExpired with weights [18, 1] pays). */
export const settleNotBroken = (pool: bigint) => split9010(pool);
/** Broken: the hacker takes the whole pool (claimBounty, unchanged vault). */
export const settleBroken = (pool: bigint) => ({ hacker: pool, foolproof: 0n });
