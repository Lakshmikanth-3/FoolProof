import { describe, expect, it } from "vitest";
import { parsePaymentPreference } from "../src/ens/verify.js";

describe("ENSIP-31 parser (spec example)", () => {
  const specRecord = "0x00010000010114a0b86991c6218b36c1d19d4a2e9eb0ce3606eb480001000002210514833589fcd6edb6e08f4c7c32d4f71b54bda0291300010000010100" as const;
  it("reads USDC on Ethereum, USDC on Base and native ETH in order", () => {
    expect(parsePaymentPreference(specRecord)).toEqual([
      { chainId: 1n, token: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48" },
      { chainId: 8453n, token: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" },
      { chainId: 1n, token: null },
    ]);
  });
  it("an empty record means no preference", () => expect(parsePaymentPreference("0x")).toEqual([]));
  it("ignores the whole record if any entry is malformed", () => {
    expect(() => parsePaymentPreference(`${specRecord}ff`)).toThrow();
    expect(() => parsePaymentPreference(specRecord.slice(0, -4) as `0x${string}`)).toThrow();
  });
  it("HBAR on Hedera testnet then ETH on Base Sepolia", () => {
    expect(parsePaymentPreference("0x00010000020128000001000003014a3400")).toEqual([{ chainId: 296n, token: null }, { chainId: 84532n, token: null }]);
  });
});
