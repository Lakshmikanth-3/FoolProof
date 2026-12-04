import { describe, expect, it } from "vitest";
import { hasRunway, isBlockedPlayer, proRataSplit, withinRateLimit } from "../src/mode1.js";
import { adaptiveFee } from "../src/pricing.js";

describe("round-end pro-rata split (PRD §7.1 step 9)", () => {
  it("splits in proportion to pool share added", () => {
    const p = proRataSplit(900n, [{ player: "0.0.1001", poolTinybar: 200n }, { player: "0.0.1002", poolTinybar: 100n }]);
    expect(p).toEqual([{ player: "0.0.1001", tinybar: 600n }, { player: "0.0.1002", tinybar: 300n }]);
  });
  it("adds up several attempts by the same player", () => {
    const p = proRataSplit(100n, [{ player: "0.0.1001", poolTinybar: 5n }, { player: "0.0.1002", poolTinybar: 5n }, { player: "0.0.1001", poolTinybar: 10n }]);
    expect(p).toEqual([{ player: "0.0.1001", tinybar: 75n }, { player: "0.0.1002", tinybar: 25n }]);
  });
  it("always pays out exactly the pool; the remainder goes to the largest contributors", () => {
    const p = proRataSplit(10n, [{ player: "0.0.1003", poolTinybar: 1n }, { player: "0.0.1001", poolTinybar: 1n }, { player: "0.0.1002", poolTinybar: 1n }]);
    expect(p.reduce((s, x) => s + x.tinybar, 0n)).toBe(10n);
    expect(p).toEqual([{ player: "0.0.1001", tinybar: 4n }, { player: "0.0.1002", tinybar: 3n }, { player: "0.0.1003", tinybar: 3n }]);
  });
  it("exact for real-sized numbers", () => {
    const c = [{ player: "0.0.1001", poolTinybar: 5_000_000n }, { player: "0.0.1002", poolTinybar: 5_200_000n }, { player: "0.0.1003", poolTinybar: 7_777_777n }];
    const p = proRataSplit(17_977_777n, c);
    expect(p.reduce((s, x) => s + x.tinybar, 0n)).toBe(17_977_777n);
  });
  it("returns nothing when nobody tried", () => {
    expect(proRataSplit(0n, [])).toEqual([]);
  });
});

describe("anti-collusion (PRD §16.3)", () => {
  const guard = { owner: "0.0.8050897", linked: ["0.0.555"] };
  it("blocks the owner", () => expect(isBlockedPlayer("0.0.8050897", guard)).toBe(true));
  it("blocks a linked account", () => expect(isBlockedPlayer("0.0.555", guard)).toBe(true));
  it("allows anyone else", () => expect(isBlockedPlayer("0.0.11696756", guard)).toBe(false));
});

describe("rate limit", () => {
  const limit = { max: 3, windowMs: 60_000 };
  it("allows up to max attempts in the window", () => expect(withinRateLimit([1000, 2000], 3000, limit)).toBe(true));
  it("refuses the next one", () => expect(withinRateLimit([1000, 2000, 2500], 3000, limit)).toBe(false));
  it("forgets attempts older than the window", () => expect(withinRateLimit([1000, 2000, 2500], 62_500, limit)).toBe(true));
});

describe("runway (PRD §9.3)", () => {
  it("plays with at least 20 replies of balance", () => expect(hasRunway(10_000_000n, 500_000n, 20)).toBe(true));
  it("pauses below 20 replies", () => expect(hasRunway(9_999_999n, 500_000n, 20)).toBe(false));
});

describe("adaptive price after attempts (PRD §7.2)", () => {
  it("rises with every attempt in the last hour", () => {
    const fees = [0, 1, 2, 3].map((a) => adaptiveFee({ baseFee: 10_000_000n, attemptsLastHour: a, poolTinybar: 0n }));
    expect(fees).toEqual([10_000_000n, 10_200_000n, 10_400_000n, 10_600_000n]);
  });
});
