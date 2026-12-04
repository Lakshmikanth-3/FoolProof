import { describe, expect, it } from "vitest";
import { buildPoolShareRecord, poolShareIsConsistent } from "../src/records.js";
import { splitFee } from "../src/fees.js";

describe("pool-share HCS record", () => {
  const input = {
    gameId: "m1-0.0.11696756-1733270400-000000001", agent: "0.0.11696553", payer: "0.0.11696756",
    feeTx: "0.0.11696756@1733270400.000000001", splitTx: "0.0.11696553@1733270405.000000002",
    feeTinybar: 12_345_679n, ts: "2026-12-04T00:00:00.000Z",
  };

  it("logs exactly the amounts of the fee split", () => {
    const r = buildPoolShareRecord(input);
    const s = splitFee(input.feeTinybar);
    expect(r.poolTinybar).toBe(s.pool.toString());
    expect(r.agentTinybar).toBe(s.agent.toString());
    expect(r.houseTinybar).toBe(s.house.toString());
    expect(BigInt(r.poolTinybar) + BigInt(r.agentTinybar) + BigInt(r.houseTinybar)).toBe(input.feeTinybar);
  });
  it("round-trips through JSON (as stored on HCS) and stays consistent", () => {
    const back = JSON.parse(JSON.stringify(buildPoolShareRecord(input)));
    expect(poolShareIsConsistent(back)).toBe(true);
  });
  it("flags a record whose pool amount was altered", () => {
    const r = buildPoolShareRecord(input);
    expect(poolShareIsConsistent({ ...r, poolTinybar: (BigInt(r.poolTinybar) + 1n).toString() })).toBe(false);
  });
});

import { buildPoolVaultRecord, poolVaultMatchesShare, weiForTinybar } from "../src/records.js";

describe("pool share joins the Base Sepolia vault record (Phase 3)", () => {
  const rate = 10n ** 15n; // 1 HBAR = 0.001 test ETH
  const share = buildPoolShareRecord({ gameId: "m1-0.0.7162784-1-2", agent: "0.0.1", payer: "0.0.2", feeTx: "0.0.7162784@1.2", splitTx: "0.0.1@3.4", feeTinybar: 10_000_000n, ts: "2026-12-04T00:00:00Z" });
  it("converts tinybars to wei at the stated rate, rounding down", () => {
    expect(weiForTinybar(100_000_000n, rate)).toBe(10n ** 15n);
    expect(weiForTinybar(5_000_000n, rate)).toBe(5n * 10n ** 13n);
    expect(weiForTinybar(1n, 99n)).toBe(0n);
  });
  it("the vault record carries the same game id and pool amount as the pool-share record", () => {
    const rec = buildPoolVaultRecord({ gameId: share.gameId, poolTinybar: BigInt(share.poolTinybar), baseSepoliaTx: "0xabc", weiPerHbar: rate, ts: "2026-12-04T00:00:10Z" });
    expect(poolVaultMatchesShare(rec, share)).toBe(true);
    expect(rec.weiAmount).toBe("50000000000000"); // 0.05 HBAR at 0.001 ETH per HBAR = 0.00005 ETH
  });
  it("detects a wrong wei amount, a wrong game or a wrong pool amount", () => {
    const rec = buildPoolVaultRecord({ gameId: share.gameId, poolTinybar: BigInt(share.poolTinybar), baseSepoliaTx: "0xabc", weiPerHbar: rate, ts: "t" });
    expect(poolVaultMatchesShare({ ...rec, weiAmount: "1" }, share)).toBe(false);
    expect(poolVaultMatchesShare({ ...rec, gameId: "other" }, share)).toBe(false);
    expect(poolVaultMatchesShare({ ...rec, poolTinybar: "1" }, share)).toBe(false);
  });
  it("refuses a zero or negative rate", () => {
    expect(() => weiForTinybar(1n, 0n)).toThrow();
  });
});
