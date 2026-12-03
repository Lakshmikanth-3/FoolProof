import { describe, expect, it } from "vitest";
import { splitFee, DEFAULT_SPLIT_BPS } from "../src/fees.js";

describe("splitFee (PRD §9.1: 50 pool / 40 agent / 10 house)", () => {
  it("splits 0.1 HBAR exactly", () => {
    expect(splitFee(10_000_000n)).toEqual({ pool: 5_000_000n, agent: 4_000_000n, house: 1_000_000n });
  });
  it("matches the PRD example: 100 tries × 0.1 = 10 HBAR → pool 5, agent 4, house 1", () => {
    const s = splitFee(100n * 10_000_000n);
    expect([s.pool, s.agent, s.house]).toEqual([500_000_000n, 400_000_000n, 100_000_000n]);
  });
  it("always sums to the fee exactly, including odd amounts", () => {
    for (const total of [0n, 1n, 3n, 7n, 9_999n, 12_345_679n, 10n ** 18n + 7n]) {
      const s = splitFee(total);
      expect(s.pool + s.agent + s.house).toBe(total);
      expect(s.house >= 0n).toBe(true);
    }
  });
  it("gives the rounding remainder to the house", () => {
    expect(splitFee(7n)).toEqual({ pool: 3n, agent: 2n, house: 2n });
  });
  it("rejects bad input", () => {
    expect(() => splitFee(-1n)).toThrow(RangeError);
    expect(() => splitFee(10n, { pool: 5000, agent: 4000, house: 999 })).toThrow(RangeError);
    expect(() => splitFee(10n, { pool: 5000.5, agent: 3999.5, house: 1000 })).toThrow(RangeError);
  });
  it("default bps sum to 10000", () => {
    expect(DEFAULT_SPLIT_BPS.pool + DEFAULT_SPLIT_BPS.agent + DEFAULT_SPLIT_BPS.house).toBe(10_000);
  });
});
