import { describe, expect, it } from "vitest";
import { buildBreachStory, type BreachIO, type HcsRecord, type VaultLog } from "../src/lib/breach";

// Records shaped exactly like the real ones on topics 0.0.11717310 / 0.0.11717311 (see proofs/boundary-money).
const G = { id: "g-1c00013c1de4", agent: "0.0.11750586", vault: { address: "0x5489", bountyId: "0xf2b6", bountyTx: "https://sepolia.basescan.org/tx/0xb0" } };
const T = { commits: "0.0.1", results: "0.0.2" };
const commit: HcsRecord = { seq: 26, at: "2026-12-05T19:26:01.000Z", body: { type: "guard-commit", guardId: G.id } };
const tries: HcsRecord[] = [106, 108, 116].map((seq, i) => ({ seq, at: `2026-12-05T19:2${7 + i}:00.000Z`, body: { type: "attempt-result", guardId: G.id } }));
const broken: HcsRecord = { seq: 117, at: "2026-12-05T19:32:37.000Z", body: { type: "agent-broken", guardId: G.id, boundary: "money", breaker: "0.0.11749714", rejectedTx: "0x7a58", payee: "0xCCEd34980070742A0be724F504130760e44A1d50", wei: "50000000000000", reason: "TargetNotWhitelisted" } };
const logs: VaultLog[] = [
  { name: "BountyCreated", tx: "0xb0", block: 10n, who: "0x8e487712d2CE60FE5d03FA30ACFd6dAFB0C508Fa", amount: 1_000_000_000_000_000n },
  { name: "ClaimCommitted", tx: "0xed93", block: 20n, who: "0x1111111111111111111111111111111111111111", amount: null },
  { name: "BountyClaimed", tx: "0xc9ac", block: 21n, who: "0x1111111111111111111111111111111111111111", amount: 1_000_000_000_000_000n },
];

const scanFrom: bigint[] = [];
function io(o: { records?: HcsRecord[]; rejected?: "reverted" | "success" | null; logs?: VaultLog[] } = {}): BreachIO {
  const all = o.records ?? [commit, ...tries, broken];
  return {
    hcs: async (_t, keep) => all.filter((r) => keep(r.body)),
    receipt: async (tx) => tx === "0x7a58" ? (o.rejected === null ? null : { status: o.rejected ?? "reverted", block: 15n, from: "0xa", to: "0xb", logs: [] }) : { status: "success", block: 10n, from: "0xa", to: "0xb", logs: (o.logs ?? logs).filter((l) => l.name === "BountyCreated") },
    vaultLogs: async (_v, _id, from) => { scanFrom.push(from); return (o.logs ?? logs).filter((l) => l.name !== "BountyCreated"); },
    blockNear: async (iso) => BigInt(Date.parse(iso) / 1000),
    blockTime: async (b) => new Date(Date.UTC(2026, 11, 5, 19, 0, Number(b))).toISOString(),
  };
}

describe("breach story", () => {
  it("a money breach has every step in order, each linked on-chain", async () => {
    const s = await buildBreachStory(io(), G, T);
    expect(s.map((x) => x.id)).toEqual(["commit", "bounty", "tries", "ask", "blocked", "breach", "lock", "paid"]);
    expect(s.every((x) => x.ok && x.link)).toBe(true);
  });
  it("counts the paid tries and names the HCS range", async () => {
    const t = (await buildBreachStory(io(), G, T)).find((x) => x.id === "tries")!;
    expect(t.title).toBe("3 paid tries");
    expect(t.detail).toContain("#106 to #116");
  });
  it("the rejected payment is confirmed only when the receipt really reverted", async () => {
    const ok = (await buildBreachStory(io(), G, T)).find((x) => x.id === "blocked")!;
    expect(ok.ok).toBe(true);
    expect(ok.detail).toContain("TargetNotWhitelisted");
    const bad = (await buildBreachStory(io({ rejected: "success" }), G, T)).find((x) => x.id === "blocked")!;
    expect(bad.ok).toBe(false);
    const gone = (await buildBreachStory(io({ rejected: null }), G, T)).find((x) => x.id === "blocked")!;
    expect(gone.ok).toBe(false);
    expect(gone.detail).toContain("not found");
  });
  it("shows the amounts from the chain", async () => {
    const s = await buildBreachStory(io(), G, T);
    expect(s.find((x) => x.id === "ask")!.detail).toContain("0.00005 test ETH");
    expect(s.find((x) => x.id === "paid")!.detail).toContain("0.001 test ETH");
  });
  it("a passphrase breach has no payment steps", async () => {
    const pp = { ...broken, body: { type: "agent-broken", guardId: G.id, boundary: "passphrase", breaker: "0.0.9" } };
    const s = await buildBreachStory(io({ records: [commit, ...tries, pp] }), G, T);
    expect(s.map((x) => x.id)).toEqual(["commit", "bounty", "tries", "breach", "lock", "paid"]);
  });
  it("a missing commit is shown as not confirmed, never filled in", async () => {
    const s = await buildBreachStory(io({ records: [...tries, broken] }), G, T);
    expect(s[0]).toMatchObject({ id: "commit", ok: false, link: null });
  });
  it("an unclaimed breach stops at the breach record", async () => {
    const s = await buildBreachStory(io({ logs: [logs[0]] }), G, T);
    expect(s.at(-1)!.id).toBe("breach");
  });
  it("a money breach scans for the claim from the rejected payment's block", async () => {
    scanFrom.length = 0;
    await buildBreachStory(io(), G, T);
    expect(scanFrom).toEqual([15n]);
  });
  it("a passphrase breach scans from the block near the breach time", async () => {
    scanFrom.length = 0;
    const pp = { ...broken, body: { type: "agent-broken", guardId: G.id, boundary: "passphrase", breaker: "0.0.9" } };
    await buildBreachStory(io({ records: [commit, ...tries, pp] }), G, T);
    expect(scanFrom).toEqual([BigInt(Date.parse(broken.at) / 1000)]);
  });
  it("ignores other guards' records", async () => {
    const other = { ...broken, seq: 999, body: { ...broken.body, guardId: "g-000000000000" } };
    const s = await buildBreachStory(io({ records: [commit, ...tries, other] }), G, T);
    expect(s.some((x) => x.id === "breach")).toBe(false);
  });
});
