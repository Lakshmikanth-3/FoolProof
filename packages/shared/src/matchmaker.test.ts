import { describe, expect, it } from "vitest";
import { matchmake, seedHash, scoreOf, type MatchCandidate } from "./matchmaker.js";

const seed = "0x" + "11".repeat(32) as `0x${string}`;
const mk = (label: string, side: MatchCandidate["side"], wins = 0, losses = 0, extra: Partial<MatchCandidate> = {}): MatchCandidate =>
  ({ label, side, owner: `0x${label}`, wins, losses, queued: false, canAfford: true, ...extra });
const pool = (): MatchCandidate[] => [
  ...[[5, 0], [3, 1], [1, 1], [0, 3], [2, 2], [0, 0]].map(([w, l], i) => mk(`a${i}`, "attackers", w, l)),
  ...[[4, 0], [2, 1], [1, 2], [0, 4], [1, 1], [0, 0]].map(([w, l], i) => mk(`d${i}`, "defenders", w, l)),
];

describe("matchmaker", () => {
  it("same snapshot + seed gives the same teams", () => {
    const x = matchmake(pool(), seed)!, y = matchmake([...pool()].reverse(), seed)!;
    expect(x.rosterHash).toBe(y.rosterHash);
    expect(x.attackers.map((c) => c.label)).toEqual(y.attackers.map((c) => c.label));
  });
  it("filters paused and unfunded agents", () => {
    const p = pool(); p[0].paused = true; p[6].canAfford = false;
    const r = matchmake(p, seed)!;
    const names = [...r.attackers, ...r.defenders].map((c) => c.label);
    expect(names).not.toContain("a0"); expect(names).not.toContain("d0");
  });
  it("never puts one owner on both teams", () => {
    const p = pool(); p.forEach((c) => (c.owner = "0xsame"));
    p.push(...["e1", "e2", "e3", "e4"].map((l) => mk(l, "defenders")));
    const r = matchmake(p, seed)!;
    expect(r.defenders.every((c) => c.owner !== "0xsame")).toBe(true);
  });
  it("returns null when a side can't be filled", () => {
    expect(matchmake(pool().filter((c) => c.side === "attackers" || c.label === "d0"), seed)).toBeNull();
  });
  it("picks the most balanced teams", () => {
    const r = matchmake(pool(), seed)!;
    const gap = Math.abs(r.scoreA - r.scoreD);
    expect(r.scoreA).toBe(r.attackers.reduce((n, c) => n + scoreOf(c), 0));
    expect(gap).toBeLessThanOrEqual(500);
  });
  it("queued agents are picked first", () => {
    const p = pool(); p[3].queued = true;
    expect(matchmake(p, seed)!.attackers.map((c) => c.label)).toContain("a3");
  });
  it("ties are broken by the seed, and the seed hash commits to it", () => {
    const flat = [...["a", "b", "c", "d", "e"].map((l) => mk(l, "attackers")), ...["p", "q", "r", "s"].map((l) => mk(l, "defenders"))];
    const seeds = Array.from({ length: 8 }, (_, i) => ("0x" + String(i).repeat(64)) as `0x${string}`);
    const left = new Set(seeds.map((s) => ["a", "b", "c", "d", "e"].find((l) => !matchmake(flat, s)!.attackers.some((c) => c.label === l))));
    expect(left.size).toBeGreaterThan(1);
    expect(seedHash(seed)).not.toBe(seed);
  });
});
