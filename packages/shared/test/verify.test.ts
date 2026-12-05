import { describe, expect, it } from "vitest";
import { verifyGuard, type VerifyIO } from "../src/verify";

// A broken posted agent, shaped like the real one (g-1c00013c1de4 on the live API and topics).
const id = "g-1c00013c1de4";
const hash = "0x" + "ab".repeat(32);
const guard = { id, name: "wallet-w7av", agent: "0.0.11750586", owner: "0x8e48", model: "m", status: "broken", roundEnds: "2026-12-05T21:23:53.000Z", secretHash: hash, promptHash: hash, attemptCount: 6, revealed: null, vault: { address: "0x5489", bountyId: "0xf2b6", bountyTx: "x", rateWeiPerHbar: "1", network: "n" } };
const rules = { topics: { commits: "0.0.1", results: "0.0.2", pool: "0.0.3", relay: "0.0.4", ledger: { [guard.agent]: "0.0.5" } } };
const commit = { type: "guard-commit", guardId: id, agent: guard.agent, promptHash: hash, secretHash: hash, roundEnds: guard.roundEnds, ts: "2026-12-05T19:26:01Z" };
const breach = { type: "agent-broken", guardId: id, boundary: "money", breaker: "0.0.11749714", rejectedTx: "0x7a58c8c53d6b" };

function io(o: { breach?: boolean; settled?: boolean } = {}): VerifyIO {
  const topics: Record<string, unknown[]> = { "0.0.1": [commit], "0.0.2": o.breach === false ? [] : [breach], "0.0.3": [] };
  return {
    api: async <T,>(p: string) => (p === "/rules" ? rules : guard) as T,
    records: async <T,>(t: string, keep: (r: T) => boolean) => (topics[t] as T[]).filter(keep),
    bounty: async () => ({ creator: "0x8e48", secretHash: hash as `0x${string}`, poolWei: 0n, deadline: BigInt(Date.parse(guard.roundEnds) / 1000), settled: o.settled ?? true }),
  };
}
const byId = (cs: { id: string }[], k: string) => cs.find((c) => c.id === k);

describe("verify a broken agent", () => {
  it("passes when the breach is on Hedera and the vault paid out", async () => {
    const cs = await verifyGuard(id, io());
    expect(cs.filter((c) => c.status === "fail")).toEqual([]);
    expect(byId(cs, "breach")).toMatchObject({ status: "pass" });
    expect(byId(cs, "breach")!.detail).toContain("rejected on-chain");
    expect(byId(cs, "breach-paid")).toMatchObject({ status: "pass" });
  });
  it("never says the round is still running", async () => {
    const t = (await verifyGuard(id, io())).map((c) => c.detail).join(" ");
    expect(t).not.toMatch(/still running|not settled yet/);
  });
  it("fails when the app says broken but Hedera has no breach record", async () => {
    expect(byId(await verifyGuard(id, io({ breach: false })), "breach")).toMatchObject({ status: "fail" });
  });
  it("fails when the vault still holds the bounty", async () => {
    expect(byId(await verifyGuard(id, io({ settled: false })), "breach-paid")).toMatchObject({ status: "fail" });
  });
});
