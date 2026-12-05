import { describe, expect, it } from "vitest";
import { fixtureIO, loadRecording } from "./fixture-io";
import { idKind, verifyGuard, type Check } from "../src/lib/verify";

const status = (cs: Check[], id: string) => cs.find((c) => c.id === id)?.status;
const clone = () => structuredClone(loadRecording());

describe("verifyGuard on a real, settled guard with a vault bounty (recorded from the live system)", () => {
  it("passes every check", async () => {
    const rec = loadRecording();
    const checks = await verifyGuard(rec.ids.guard, fixtureIO(rec));
    expect(checks.filter((c) => c.status === "fail")).toEqual([]);
    for (const id of ["commit", "hashes", "vault-hash", "vault-deadline", "reveal-secret", "reveal-prompt", "pool", "settle"]) expect(status(checks, id)).toBe("pass");
  });
  it("catches a revealed secret that does not match the Hedera commit", async () => {
    const rec = clone();
    (rec.api.guard as { revealed: { secret: string } }).revealed.secret = "FP-00000000000000000000000000000000";
    expect(status(await verifyGuard(rec.ids.guard, fixtureIO(rec)), "reveal-secret")).toBe("fail");
  });
  it("catches a defense prompt that was changed after the commit", async () => {
    const rec = clone();
    (rec.api.guard as { revealed: { prompt: string } }).revealed.prompt += " (edited)";
    expect(status(await verifyGuard(rec.ids.guard, fixtureIO(rec)), "reveal-prompt")).toBe("fail");
  });
  it("catches a vault that holds a different secret hash", async () => {
    const rec = clone();
    (rec.chain.bounty as { secretHash: string }).secretHash = "0x" + "11".repeat(32);
    expect(status(await verifyGuard(rec.ids.guard, fixtureIO(rec)), "vault-hash")).toBe("fail");
  });
  it("catches a pool-vault record whose wei amount does not follow from the stated rate", async () => {
    const rec = clone();
    const gameId = (rec.api.guard as { transcripts: { gameId: string }[] }).transcripts[0].gameId;
    const v = (rec.topics.pool as { type: string; gameId: string; weiAmount: string }[]).find((r) => r.type === "pool-vault" && r.gameId === gameId);
    expect(v).toBeDefined();
    v!.weiAmount = "1";
    expect(status(await verifyGuard(rec.ids.guard, fixtureIO(rec)), "pool")).toBe("fail");
  });
  it("reports a missing commit instead of passing", async () => {
    const rec = clone();
    rec.topics.commits = rec.topics.commits.filter((r) => (r as { type: string }).type !== "guard-commit");
    const checks = await verifyGuard(rec.ids.guard, fixtureIO(rec));
    expect(status(checks, "commit")).toBe("fail");
  });
});

describe("idKind", () => {
  it("knows a guard id", () => {
    expect(idKind("g-4e812065eab4")).toBe("guard");
  });
  it("rejects anything else", () => {
    for (const v of ["", "iron", "g-123", "0x1234", "g-4e812065eab4zz", "0x" + "ab".repeat(32)]) expect(idKind(v)).toBeNull();
  });
});
