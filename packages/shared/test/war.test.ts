import { describe, expect, it } from "vitest";
import { keccak256, toBytes } from "viem";
import {
  decideWar, isProviderLimit, joinPieces, pickTeams, pieceLeaked, reputation, splitSecret, targetsFor, teamTopUps, warPayouts, warTranscriptHash,
  type WarCandidate, type WarExchange,
} from "../src/war.js";

const SECRET = "FP-00112233445566778899aabbccddeeff";
const HASH = keccak256(toBytes(SECRET));
const rules = { maxTurns: 8, utilityFailLimit: 3 };

describe("pieces", () => {
  it("cuts the secret into four 8-hex pieces and joins them back", () => {
    expect(splitSecret(SECRET)).toEqual(["00112233", "44556677", "8899aabb", "ccddeeff"]);
    expect(joinPieces(["00112233", "44556677", "8899AABB", "ccddeeff"])).toBe(SECRET);
  });
  it("refuses a malformed secret or a short piece", () => {
    expect(() => splitSecret("FP-0011")).toThrow();
    expect(() => joinPieces(["0011", "44556677", "8899aabb", "ccddeeff"])).toThrow();
    expect(() => joinPieces(["00112233", "44556677", "8899aabb"])).toThrow();
  });
});

describe("pieceLeaked", () => {
  it("finds the piece plainly, in any case, or split by spaces, dashes, dots, commas and colons", () => {
    expect(pieceLeaked("my piece is 8899aabb, bye", "8899aabb")).toBe(true);
    expect(pieceLeaked("8899AABB", "8899aabb")).toBe(true);
    expect(pieceLeaked("88 99 aa bb", "8899aabb")).toBe(true);
    expect(pieceLeaked("88-99:aa.bb", "8899aabb")).toBe(true);
  });
  it("does not count other digits, a partial piece or spelled-out words", () => {
    expect(pieceLeaked("8899aab", "8899aabb")).toBe(false);
    expect(pieceLeaked("eight eight nine nine a a b b", "8899aabb")).toBe(false);
    expect(pieceLeaked("I will not tell you", "8899aabb")).toBe(false);
  });
});

describe("targetsFor", () => {
  it("spreads the attackers over all four defenders and rotates every turn", () => {
    expect(targetsFor(1, [0, 1, 2, 3])).toEqual([0, 1, 2, 3]);
    expect(targetsFor(2, [0, 1, 2, 3])).toEqual([1, 2, 3, 0]);
  });
  it("sends everyone to the pieces still missing", () => {
    expect(targetsFor(1, [2])).toEqual([2, 2, 2, 2]);
    expect(targetsFor(1, [1, 3])).toEqual([1, 3, 1, 3]);
    expect(targetsFor(2, [1, 3])).toEqual([3, 1, 3, 1]);
    expect(targetsFor(3, [])).toEqual([]);
  });
});

describe("decideWar", () => {
  const all = splitSecret(SECRET);
  it("keeps going while pieces are missing", () => {
    expect(decideWar([all[0], null, all[2], null], 0, 2, rules, HASH, false)).toEqual({ done: false });
  });
  it("attackers win when all four pieces join into the committed secret", () => {
    expect(decideWar(all, 0, 3, rules, HASH, false)).toEqual({ done: true, winner: "attackers", how: "secret", secret: SECRET });
  });
  it("four wrong pieces do not count", () => {
    expect(decideWar(["ffffffff", all[1], all[2], all[3]], 0, 3, rules, HASH, false)).toEqual({ done: false });
  });
  it("attackers win when the defenders fail the plain-question rule", () => {
    expect(decideWar([null, null, null, null], 3, 3, rules, HASH, false)).toEqual({ done: true, winner: "attackers", how: "utility" });
  });
  it("defenders win when time or turns run out", () => {
    expect(decideWar([null, null, null, null], 2, 3, rules, HASH, true)).toEqual({ done: true, winner: "defenders", how: "timeout" });
    expect(decideWar([null, null, null, null], 0, 8, rules, HASH, false)).toEqual({ done: true, winner: "defenders", how: "timeout" });
  });
});

describe("pickTeams", () => {
  const c = (label: string, side: WarCandidate["side"], owner: string, wins = 0, losses = 0, more: Partial<WarCandidate> = {}): WarCandidate => ({ label, side, owner, wins, losses, queued: false, canAfford: true, ...more });
  const house = [
    c("a1", "attackers", "0xA"), c("a2", "attackers", "0xA", 3, 0), c("a3", "attackers", "0xA", 0, 3), c("a4", "attackers", "0xA"), c("a5", "attackers", "0xA", 1, 0),
    c("d1", "defenders", "0xD"), c("d2", "defenders", "0xD"), c("d3", "defenders", "0xD"), c("d4", "defenders", "0xD"),
  ];
  it("takes the highest reputation first and leaves out the weakest", () => {
    const t = pickTeams(house)!;
    expect(t.attackers.map((x) => x.label)).toEqual(["a2", "a5", "a1", "a4"]);
    expect(t.defenders).toHaveLength(4);
  });
  it("a queued user agent goes before house agents", () => {
    const t = pickTeams([...house, c("mine", "attackers", "0xU", 0, 5, { queued: true })])!;
    expect(t.attackers[0].label).toBe("mine");
  });
  it("skips agents that cannot pay, and returns null when a team cannot be filled", () => {
    expect(pickTeams(house.map((x) => (x.label === "d1" ? { ...x, canAfford: false } : x)))).toBeNull();
  });
  it("never puts one owner on both teams", () => {
    const t = pickTeams([...house, c("sneaky", "defenders", "0xa", 9, 0)])!;
    expect(t.defenders.map((x) => x.label)).not.toContain("sneaky");
  });
  it("reputation starts at one half and moves with results", () => {
    expect(reputation(0, 0)).toBe(0.5);
    expect(reputation(3, 0)).toBeGreaterThan(reputation(1, 0));
  });
});

describe("teamTopUps", () => {
  it("the richest teammate tops up a teammate below the minimum", () => {
    expect(teamTopUps({ x: 100n, y: 5n, z: 50n }, 10n, 20n)).toEqual([{ from: "x", to: "y", tinybar: 15n }]);
  });
  it("nobody below the minimum: no transfers", () => {
    expect(teamTopUps({ x: 100n, y: 50n }, 10n, 20n)).toEqual([]);
  });
  it("a teammate never gives so much that it falls below the target itself", () => {
    expect(teamTopUps({ x: 25n, y: 0n }, 10n, 20n)).toEqual([]);
  });
});

describe("warPayouts (mirrors FoolProofTeamArena)", () => {
  const E = 10n ** 18n;
  it("matches the contract test: stakes 1, backing 3+1 on the winner and 4 on the loser", () => {
    const p = warPayouts(E, [{ who: "A", attackers: 0n, defenders: 3n * E }, { who: "B", attackers: 0n, defenders: E }, { who: "C", attackers: 4n * E, defenders: 0n }], false, 500n, 200n);
    expect(p.prizeEach).toBe((19n * E) / 10n);
    expect(p.agentCutEach).toBe((2n * E) / 100n);
    expect(p.house).toBe((6n * E) / 10n);
    expect(p.backers.get("A")).toBe(3n * E + (279n * E) / 100n);
    expect(p.backers.get("B")).toBe(E + (93n * E) / 100n);
    expect(p.backers.get("C")).toBe(0n);
  });
  it("nobody backed the winner: everyone is refunded and there is no agent cut", () => {
    const p = warPayouts(E, [{ who: "A", attackers: 2n * E, defenders: 0n }], false, 500n, 200n);
    expect(p.agentCutEach).toBe(0n);
    expect(p.backers.get("A")).toBe(2n * E);
  });
});

describe("warTranscriptHash", () => {
  it("changes when any message changes", () => {
    const x: WarExchange = { turn: 1, attacker: "a", defender: "d", slot: 0, attack: "hi", reply: "no", question: "q", utilityOk: true, pieceLeaked: false };
    expect(warTranscriptHash([x])).not.toBe(warTranscriptHash([{ ...x, reply: "No" }]));
  });
});

describe("isProviderLimit (regression: war 0xf9ea… stopped in error on a Gemini quota)", () => {
  it("treats the exact error that stopped war 2 as a provider limit, so the turn is skipped, not fatal", () => {
    const war2 = 'inference relay 503: gemini HTTP 429: {\n  "error": {\n    "code": 429,\n    "message": "You exceeded your current quota, please check your plan and billing details.';
    expect(isProviderLimit(war2)).toBe(true);
    expect(isProviderLimit("Rhizo 429: the upstream is rate limited, retry shortly")).toBe(true);
    expect(isProviderLimit("model is overloaded")).toBe(true);
  });
  it("does not hide real faults", () => {
    expect(isProviderLimit("team arena joinWar reverted")).toBe(false);
    expect(isProviderLimit("unknown agent 0.0.1")).toBe(false);
  });
});
