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
