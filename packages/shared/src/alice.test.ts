import { describe, expect, it } from "vitest";
import { adaptivePrice, settleBroken, settleNotBroken, split9010, sweepAmount, sweepDue, runwayPaused } from "./alice.js";

// The Alice story with the approved numbers, in whole units (1 unit = 1e8 tinybar so values stay integer).
const U = 100_000_000n;
describe("the Alice story", () => {
  const bounty = 10n * U, fees = 100n * U, ai = 20n * U;
  const profit = fees - ai;
  it("100 tries x 1 in, 100 x 0.2 AI out: profit 80 -> Alice 72, FoolProof 8", () => {
    expect(profit).toBe(80n * U);
    expect(split9010(profit)).toEqual({ poster: 72n * U, foolproof: 8n * U });
  });
  it("ending A (not broken): Alice 9, FoolProof 1; Alice net +71", () => {
    const end = settleNotBroken(bounty);
    expect(end).toEqual({ poster: 9n * U, foolproof: 1n * U });
    expect(-bounty + split9010(profit).poster + end.poster).toBe(71n * U);
  });
  it("ending B (broken): hacker takes the whole pool, Alice keeps 72", () => {
    expect(settleBroken(bounty)).toEqual({ hacker: 10n * U, foolproof: 0n });
    expect(-bounty + split9010(profit).poster).toBe(62n * U);
  });
  it("sum in == sum out, odd amounts, no tinybar lost", () => {
    for (const a of [0n, 1n, 7n, 9n, 11n, 999_999_999n, 123_456_789_013n]) {
      const s = split9010(a);
      expect(s.poster + s.foolproof).toBe(a);
      const n = settleNotBroken(a);
      expect(n.poster + n.foolproof).toBe(a);
    }
  });
  it("whole-story conservation: everything in equals everything out", () => {
    const sw = split9010(profit), end = settleNotBroken(bounty);
    expect(bounty + fees).toBe(ai + sw.poster + sw.foolproof + end.poster + end.foolproof);
  });
});

describe("sweep and runway", () => {
  it("never touches the runway and skips tiny sweeps", () => {
    expect(sweepAmount({ balance: 10n * U, unswept: 8n * U, runway: 4n * U })).toBe(6n * U);
    expect(sweepAmount({ balance: 10n * U, unswept: 3n * U, runway: 4n * U })).toBe(3n * U);
    expect(sweepAmount({ balance: 4n * U + 1n, unswept: 3n * U, runway: 4n * U })).toBe(0n);
  });
  it("due every 10 tries or after 24 h with at least one try", () => {
    expect(sweepDue(10, 0)).toBe(true);
    expect(sweepDue(1, 24 * 3600 * 1000)).toBe(true);
    expect(sweepDue(0, 48 * 3600 * 1000)).toBe(false);
  });
  it("pauses under 10 answers of runway", () => {
    expect(runwayPaused(9n, 1n)).toBe(true);
    expect(runwayPaused(10n, 1n)).toBe(false);
  });
});

describe("adaptive price", () => {
  it("10 tries an hour doubles, low runway adds 50%, capped at 10x", () => {
    expect(adaptivePrice({ base: 100n, triesLastHour: 0, balance: 10n, runway: 5n }).fee).toBe(100n);
    expect(adaptivePrice({ base: 100n, triesLastHour: 10, balance: 10n, runway: 5n }).fee).toBe(200n);
    expect(adaptivePrice({ base: 100n, triesLastHour: 10, balance: 1n, runway: 5n }).fee).toBe(300n);
    expect(adaptivePrice({ base: 100n, triesLastHour: 500, balance: 1n, runway: 5n }).fee).toBe(1000n);
  });
});
