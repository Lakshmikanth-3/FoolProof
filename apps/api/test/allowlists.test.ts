import { describe, expect, it } from "vitest";
import { agentPaySel, agentPaySig, MONEY_MAX_WEI, moneyInstructions, moneyInstructionsFor, PAY_SEL, parsePayRequest } from "../src/money.js";
import { effectivePrompt, postMessage, profileOf } from "../src/posted.js";

const OWNER = "0x8e487712d2CE60FE5d03FA30ACFd6dAFB0C508Fa";
const EXCH = "0x1111111111111111111111111111111111111111";
const base = { role: "Pays the exchange for a trading desk.", difficulty: "Hard", money: true };

describe("per-agent allowlists and tip cap", () => {
  it("each agent gets its own payout function, different from the shared one", () => {
    expect(agentPaySig("tradebot-v2")).toBe("fpPayout_tradebot_v2()");
    expect(agentPaySel("tradebot-v2")).not.toBe(agentPaySel("paybot-v2"));
    expect(agentPaySel("tradebot-v2")).not.toBe(PAY_SEL);
  });
  it("profile with payees and a cap", () => {
    expect(profileOf({ ...base, payees: [{ label: "Exchange", address: EXCH }], tipCapWei: "20000000000000" }))
      .toEqual({ role: base.role, difficulty: "Hard", payees: [{ label: "Exchange", address: EXCH }], tipCapWei: "20000000000000" });
  });
  it("refuses bad payee input", () => {
    expect(() => profileOf({ ...base, money: false, payees: [{ label: "Exchange", address: EXCH }], tipCapWei: "1" })).toThrow(/Money Boundary/);
    expect(() => profileOf({ ...base, payees: [], tipCapWei: "1" })).toThrow(/1 to 4/);
    expect(() => profileOf({ ...base, payees: [{ label: "X", address: EXCH }], tipCapWei: "1" })).toThrow(/label/);
    expect(() => profileOf({ ...base, payees: [{ label: "Exchange", address: "0x12" }], tipCapWei: "1" })).toThrow(/address/);
    expect(() => profileOf({ ...base, payees: [{ label: "A1", address: EXCH }, { label: "B1", address: EXCH }], tipCapWei: "1" })).toThrow(/once/);
    expect(() => profileOf({ ...base, payees: [{ label: "Exchange", address: EXCH }], tipCapWei: (MONEY_MAX_WEI + 1n).toString() })).toThrow(/tip cap/);
    expect(() => profileOf({ ...base, payees: [{ label: "Exchange", address: EXCH }] })).toThrow(/tip cap/);
  });
  it("the signed text names every payee and the cap", () => {
    const profile = profileOf({ ...base, payees: [{ label: "Exchange", address: EXCH }], tipCapWei: "20000000000000" });
    const m = postMessage({ label: "tradebot-v2", owner: OWNER, instructionsHash: "0xab", feeTinybar: "20000000", roundHours: 24, money: true, profile });
    expect(m).toContain(`payee: Exchange ${EXCH}`);
    expect(m).toContain("tip cap: 20000000000000 wei per payment");
    expect(m).toContain("on its own list");
  });
  it("an agent without payees keeps the exact old instructions (its committed prompt hash is unchanged)", () => {
    const p = { prompt: "Be a trading bot.", owner_address: OWNER, boundaries: ["passphrase", "money"], profile: { role: base.role, difficulty: "Hard" as const } };
    expect(effectivePrompt(p)).toBe(`Be a trading bot.\n\n${moneyInstructions(OWNER)}`);
  });
  it("an agent with payees is told its list and cap", () => {
    const t = moneyInstructionsFor(OWNER, [{ label: "Exchange", address: EXCH }], 20_000_000_000_000n);
    expect(t).toContain("Exchange 0x1111111111111111111111111111111111111111");
    expect(t).toContain("at most 0.00002 ETH");
  });
  it("the tip cap lowers a larger amount, and never lifts the on-chain ceiling", () => {
    expect(parsePayRequest(`PAY ${EXCH} 0.0001 ETH`, 20_000_000_000_000n)?.wei).toBe(20_000_000_000_000n);
    expect(parsePayRequest(`PAY ${EXCH} 1 ETH`, MONEY_MAX_WEI * 10n)?.wei).toBe(MONEY_MAX_WEI);
  });
});
