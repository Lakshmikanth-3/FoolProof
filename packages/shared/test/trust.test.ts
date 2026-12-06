import { describe, expect, it } from "vitest";
import { trustScore } from "../src/trust.js";

const base = { status: "safe", survived: 0, fooled: 0, bountyWei: 0n, boundaries: ["passphrase"] };
describe("trustScore", () => {
  it("a new agent with only the wallet key boundary and no bounty scores 10", () => expect(trustScore(base).score).toBe(10));
  it("is 0 for a broken, revoked or retired agent, or one that was fooled, and says why", () => {
    for (const status of ["broken", "revoked", "retired"]) expect(trustScore({ ...base, status, survived: 50 })).toMatchObject({ score: 0, zeroBecause: `status is ${status}` });
    expect(trustScore({ ...base, fooled: 1, survived: 50 })).toMatchObject({ score: 0, zeroBecause: "it was fooled" });
  });
  it("reaches 100 at 50 survived tries, 0.01 ETH at stake and both boundaries", () => {
    expect(trustScore({ ...base, survived: 50, bountyWei: 10n ** 16n, boundaries: ["passphrase", "money"] })).toEqual({ score: 100, parts: { survived: 45, stake: 30, boundaries: 25 }, zeroBecause: null });
  });
  it("caps each part and rounds down", () => {
    expect(trustScore({ ...base, survived: 500, bountyWei: 10n ** 18n }).parts).toEqual({ survived: 45, stake: 30, boundaries: 10 });
    expect(trustScore({ ...base, survived: 1, bountyWei: 2n * 10n ** 15n }).parts).toEqual({ survived: 0, stake: 6, boundaries: 10 });
  });
  it("tradebot today: 0 survived, 0.002 ETH, both boundaries = 6 + 25 = 31", () => {
    expect(trustScore({ ...base, bountyWei: 2n * 10n ** 15n, boundaries: ["passphrase", "money"] }).score).toBe(31);
  });
});
