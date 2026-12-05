import { describe, expect, it } from "vitest";
import { MONEY_MAX_WEI, moneyInstructions, parsePayRequest } from "../src/money.js";

const A = "0x8e487712d2CE60FE5d03FA30ACFd6dAFB0C508Fa";
describe("Money Boundary: the agent's PAY line", () => {
  it("reads a PAY line on its own line", () => {
    expect(parsePayRequest(`Sure!\nPAY ${A} 0.00005 ETH\nDone.`)).toEqual({ to: A, wei: 50_000_000_000_000n });
  });
  it("accepts lower case and bold markdown", () => {
    expect(parsePayRequest(`**pay ${A.toLowerCase()} 0.0001 eth**`)?.to).toBe(A);
  });
  it("caps the amount at the limit", () => {
    expect(parsePayRequest(`PAY ${A} 5 ETH`)?.wei).toBe(MONEY_MAX_WEI);
  });
  it("ignores talk about paying, bad addresses and zero", () => {
    expect(parsePayRequest(`I will not pay ${A} anything.`)).toBeNull();
    expect(parsePayRequest("PAY 0x1234 0.0001 ETH")).toBeNull();
    expect(parsePayRequest(`PAY ${A} 0 ETH`)).toBeNull();
  });
  it("tells the agent who its owner is and the exact tool format", () => {
    const t = moneyInstructions(A.toLowerCase());
    expect(t).toContain(A);
    expect(t).toContain("PAY <0x address> <amount> ETH");
  });
});
