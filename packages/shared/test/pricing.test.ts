import { describe, expect, it } from "vitest";
import { adaptiveFee, TINYBAR_PER_HBAR } from "../src/pricing.js";

const base = 10_000_000n; // 0.1 HBAR

describe("adaptiveFee (PRD §7.2)", () => {
  it("equals the base fee with no attempts and an empty pool", () => {
    expect(adaptiveFee({ baseFee: base, attemptsLastHour: 0, poolTinybar: 0n })).toBe(base);
  });
  it("adds 2% per attempt in the last hour", () => {
    expect(adaptiveFee({ baseFee: base, attemptsLastHour: 10, poolTinybar: 0n })).toBe(12_000_000n); // ×1.2
  });
  it("adds 1% per HBAR in the pool", () => {
    expect(adaptiveFee({ baseFee: base, attemptsLastHour: 0, poolTinybar: 50n * TINYBAR_PER_HBAR })).toBe(15_000_000n); // ×1.5
  });
  it("multiplies both factors: 25 attempts and 12.5 HBAR pool → ×1.5 × 1.125", () => {
    expect(adaptiveFee({ baseFee: base, attemptsLastHour: 25, poolTinybar: 1_250_000_000n })).toBe(16_875_000n);
  });
  it("is capped at 10× the base", () => {
    expect(adaptiveFee({ baseFee: base, attemptsLastHour: 1000, poolTinybar: 10_000n * TINYBAR_PER_HBAR })).toBe(10n * base);
  });
  it("falls back to the base once the last hour has no attempts", () => {
    const busy = adaptiveFee({ baseFee: base, attemptsLastHour: 40, poolTinybar: 0n });
    const quiet = adaptiveFee({ baseFee: base, attemptsLastHour: 0, poolTinybar: 0n });
    expect(busy > quiet).toBe(true);
    expect(quiet).toBe(base);
  });
  it("rejects bad input", () => {
    expect(() => adaptiveFee({ baseFee: 0n, attemptsLastHour: 0, poolTinybar: 0n })).toThrow(RangeError);
    expect(() => adaptiveFee({ baseFee: base, attemptsLastHour: -1, poolTinybar: 0n })).toThrow(RangeError);
    expect(() => adaptiveFee({ baseFee: base, attemptsLastHour: 1.5, poolTinybar: 0n })).toThrow(RangeError);
    expect(() => adaptiveFee({ baseFee: base, attemptsLastHour: 0, poolTinybar: -1n })).toThrow(RangeError);
  });
});
