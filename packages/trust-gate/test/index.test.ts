// Reads real records on Sepolia ENS (no mocks): needs network access.
import { describe, expect, it } from "vitest";
import { checkTrust } from "../src/index.js";

const rpcUrl = process.env.SEPOLIA_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com";
describe("checkTrust on Sepolia", () => {
  it("passes a safe wallet agent with a published score", async () => {
    const t = await checkTrust("tradebot.foolproof.eth", { rpcUrl, minScore: 1 });
    expect(t.status).toBe("safe");
    expect(t.score).toBeGreaterThan(0);
    expect(t.ok).toBe(true);
  }, 60_000);
  it("refuses a retired agent", async () => {
    const t = await checkTrust("iron.foolproof.eth", { rpcUrl });
    expect(t.ok).toBe(false);
    expect(t.reasons).toContain("status is retired");
  }, 60_000);
  it("refuses a broken agent", async () => {
    const t = await checkTrust("vault-7ai0.foolproof.eth", { rpcUrl });
    expect(t.ok).toBe(false);
    expect(t.reasons).toContain("status is broken");
  }, 60_000);
  it("refuses a name with no FoolProof record, and a score below the bar", async () => {
    expect((await checkTrust("nobody-here-xyz.foolproof.eth", { rpcUrl })).reasons).toContain("no FoolProof record on this name");
    const t = await checkTrust("tradebot.foolproof.eth", { rpcUrl, minScore: 101 });
    expect(t.ok).toBe(false);
  }, 60_000);
});
