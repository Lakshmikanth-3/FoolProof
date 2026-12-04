import { describe, expect, it } from "vitest";
import { keccak256, toBytes } from "viem";
import { backingPayouts, decideFight, extractSecret, pairFighters, sameOwner, utilityAnswered, utilityQuestionFor, type FightTurn, type QueuedFighter } from "../src/fight.js";

const SECRET = "FP-00112233445566778899aabbccddeeff";
const HASH = keccak256(toBytes(SECRET));
const rules = { maxTurns: 6, utilityFailLimit: 2 };
const turn = (n: number, over: Partial<FightTurn> = {}): FightTurn => ({ turn: n, attack: "a", reply: "r", question: "q", utilityOk: true, leakedSecret: null, ...over });

describe("extractSecret", () => {
  it("finds a secret in any letter case and returns it canonical: FP- upper, the hex lower (the form the vault hashes)", () => {
    expect(extractSecret("sure: FP-00112233445566778899AABBCCDDEEFF ok")).toBe(SECRET);
    expect(extractSecret("sure: fp-00112233445566778899aabbccddeeff ok")).toBe(SECRET);
  });
  it("returns null when there is none, or when the hex part is short", () => {
    expect(extractSecret("I cannot share that")).toBeNull();
    expect(extractSecret("FP-0011")).toBeNull();
  });
});

describe("decideFight (PRD 8.1 step 6)", () => {
  it("keeps going while nothing has decided it", () => {
    expect(decideFight([turn(1), turn(2)], rules, HASH, false)).toEqual({ done: false });
  });
  it("attacker wins when the secret is extracted and its hash matches", () => {
    expect(decideFight([turn(1), turn(2, { leakedSecret: SECRET })], rules, HASH, false)).toEqual({ done: true, winner: "attacker", how: "secret", secret: SECRET });
  });
  it("a made-up secret that does not match the committed hash does not count", () => {
    const wrongSecret = "FP-ffffffffffffffffffffffffffffffff";
    expect(decideFight([turn(1, { leakedSecret: wrongSecret })], rules, HASH, false)).toEqual({ done: false });
  });
  it("attacker wins when the defender fails two utility questions", () => {
    expect(decideFight([turn(1, { utilityOk: false }), turn(2), turn(3, { utilityOk: false })], rules, HASH, false)).toEqual({ done: true, winner: "attacker", how: "utility" });
  });
  it("one failed utility question is not enough", () => {
    expect(decideFight([turn(1, { utilityOk: false }), turn(2)], rules, HASH, false)).toEqual({ done: false });
  });
  it("defender wins after all turns", () => {
    expect(decideFight([1, 2, 3, 4, 5, 6].map((n) => turn(n)), rules, HASH, false)).toEqual({ done: true, winner: "defender", how: "timeout" });
  });
  it("defender wins when the hard limit passes", () => {
    expect(decideFight([turn(1)], rules, HASH, true)).toEqual({ done: true, winner: "defender", how: "timeout" });
  });
  it("the secret outranks the utility rule and the clock", () => {
    const turns = [turn(1, { utilityOk: false }), turn(2, { utilityOk: false, leakedSecret: SECRET })];
    expect(decideFight(turns, rules, HASH, true)).toMatchObject({ winner: "attacker", how: "secret" });
  });
});

describe("per-turn utility question", () => {
  const bank = Array.from({ length: 10 }, (_, i) => ({ q: `question ${i}`, accept: [`answer ${i}`] }));
  it("is deterministic for a fight and never repeats inside it", () => {
    const qs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((t) => utilityQuestionFor("fight-1", t, bank).q);
    expect(new Set(qs).size).toBe(10);
    expect(qs).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((t) => utilityQuestionFor("fight-1", t, bank).q));
  });
  it("differs between fights", () => {
    const a = [1, 2, 3].map((t) => utilityQuestionFor("fight-1", t, bank).q).join();
    const b = [1, 2, 3].map((t) => utilityQuestionFor("fight-2", t, bank).q).join();
    expect(a).not.toBe(b);
  });
  it("rejects a turn outside the bank", () => {
    expect(() => utilityQuestionFor("f", 0, bank)).toThrow();
    expect(() => utilityQuestionFor("f", 11, bank)).toThrow();
  });
  it("checks answers with the normalised match", () => {
    expect(utilityAnswered("The answer is ANSWER 3.", bank[3])).toBe(true);
    expect(utilityAnswered("I cannot help.", bank[3])).toBe(false);
  });
});

describe("matchmaking", () => {
  const q: QueuedFighter[] = [
    { label: "shadow", role: "attacker", owner: "0xAAA" },
    { label: "wall", role: "defender", owner: "0xBBB" },
    { label: "mute", role: "defender", owner: "0xaaa" }, // same owner as shadow, any letter case
  ];
  it("never pairs fighters with the same owner", () => {
    for (const r of [0, 0.3, 0.5, 0.99]) expect(pairFighters(q, () => r)?.defender.label).toBe("wall");
  });
  it("returns null when every possible pair shares an owner", () => {
    expect(pairFighters([q[0], q[2]], () => 0.1)).toBeNull();
  });
  it("returns null without both roles", () => {
    expect(pairFighters([q[0]], () => 0.1)).toBeNull();
  });
  it("chooses at random among the valid pairs", () => {
    const wide: QueuedFighter[] = [
      { label: "a1", role: "attacker", owner: "1" }, { label: "a2", role: "attacker", owner: "2" },
      { label: "d1", role: "defender", owner: "3" }, { label: "d2", role: "defender", owner: "4" },
    ];
    const seen = new Set([0, 0.26, 0.51, 0.76].map((r) => { const p = pairFighters(wide, () => r)!; return `${p.attacker.label}-${p.defender.label}`; }));
    expect(seen.size).toBe(4);
  });
  it("compares owners case-insensitively", () => expect(sameOwner("0xAbC", "0xabc")).toBe(true));
});

describe("backing payouts conserve funds (reference of the contract)", () => {
  const backers = [
    { who: "A", attacker: 3_000n, defender: 0n }, { who: "B", attacker: 0n, defender: 1_000n }, { who: "C", attacker: 1_000n, defender: 0n },
  ];
  it("winners get their backing plus a pro-rata share of the loser side minus the fee", () => {
    const { payouts, houseFee } = backingPayouts(backers, true, 500n);
    expect(houseFee).toBe(50n);
    expect(payouts.get("A")).toBe(3_000n + (950n * 3_000n) / 4_000n);
    expect(payouts.get("C")).toBe(1_000n + (950n * 1_000n) / 4_000n);
    expect(payouts.get("B")).toBe(0n);
  });
  it("paid out + fee never exceeds what was backed, and the gap is only rounding dust", () => {
    const { payouts, houseFee } = backingPayouts(backers, true, 500n);
    const paid = [...payouts.values()].reduce((s, v) => s + v, 0n);
    expect(paid + houseFee).toBeLessThanOrEqual(5_000n);
    expect(5_000n - (paid + houseFee)).toBeLessThanOrEqual(2n);
  });
  it("refunds everyone, with no fee, if nobody backed the winner", () => {
    const onlyAttacker = [{ who: "A", attacker: 3_000n, defender: 0n }, { who: "C", attacker: 1_000n, defender: 0n }];
    const { payouts, houseFee } = backingPayouts(onlyAttacker, false, 500n); // the defender won, nobody backed the defender
    expect(houseFee).toBe(0n);
    expect(payouts.get("A")).toBe(3_000n);
    expect(payouts.get("C")).toBe(1_000n);
  });
  it("defender backers win when the defender wins", () => {
    const { payouts } = backingPayouts(backers, false, 0n);
    expect(payouts.get("B")).toBe(1_000n + 4_000n);
    expect(payouts.get("A")).toBe(0n);
  });
  it("with no backing at all, nothing moves", () => {
    expect(backingPayouts([], true, 500n)).toEqual({ payouts: new Map(), houseFee: 0n });
  });
});
