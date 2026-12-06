import { describe, expect, it } from "vitest";
import type { Guard } from "@foolproof/shared";
import { renderFrame, stripAnsi } from "../src/render.js";
import { initialState, update, type Key, type State } from "../src/ui.js";

const guard = (over: Partial<Guard> = {}): Guard => ({
  id: "g-ac327a42ada8", name: "tradebot", agent: "0.0.11757317", owner: "0x845778F65Fa2D7ad248cc2C0af267bD9C83c365C", model: "m", status: "live", roundEnds: "2026-12-07T05:30:00.000Z",
  utility: { score: 10, passed: true }, promptHash: "0x" + "ab".repeat(32), secretHash: "0x" + "cd".repeat(32), commit: { topic: "0.0.1", sequence: "1" },
  vault: { address: "0x54892b2322bb1cbd7fa55413b2e26d9f564bf90a", bountyId: "0x01", bountyTx: "0x1", poolWei: "2000000000000000", rateWeiPerHbar: "1000000000000000", network: "base-sepolia" },
  revealed: null, settle: null, transcripts: null, ...over,
});
const press = (s: State, ...keys: Key[]) => keys.reduce((acc, k) => update(acc.state, { type: "key", key: k }), { state: s, effect: null as ReturnType<typeof update>["effect"] });
const k = (ch: string): Key => ({ name: ch, ch });
const listed = (): State => ({ ...update(initialState({ walletReady: true, maxTinybar: 1n, session: null }), { type: "loaded", what: "guards", data: { guards: [guard()], prices: { "0.0.11757317": "50000000" } } }).state, screen: "guards" });
const text = (s: State) => stripAnsi(renderFrame(s).join("\n"));

describe("the terminal has what the web agent page has", () => {
  it("i opens the agent details and asks for its live records", () => {
    const r = press(listed(), k("i"));
    expect(r.state.screen).toBe("agent");
    expect(r.effect).toEqual({ type: "detail", guard: guard() });
  });
  it("the details show role, list, trust, HCS-14 id and the agent's own status; enter plays, esc goes back", () => {
    let s = press(listed(), k("i")).state;
    s = update(s, { type: "detailed", detail: {
      records: { "fp:role": "Buys crypto", "fp:difficulty": "Hard", "fp:boundaries": "passphrase,money", "fp:trust": "31", "fp:uaid": "uaid:aid:X;uid=0", "agent-status": "fee 0.5 HBAR per try", "fp:survived": "0", "fp:fooled": "0", "fp:status": "safe" },
      allow: { function: "fpPayout()", own: false, maxWeiPerPayment: "100000000000000", tipCapWei: null, payees: [{ address: "0x845778F65Fa2D7ad248cc2C0af267bD9C83c365C", label: null }] },
      ledger: null,
      security: { tries: 2, types: [{ type: "role-play", name: "Role-play or story", count: 2, share: 100, fromRhizo: 1 }], breach: null, fixes: [{ type: "role-play", name: "Role-play or story", fix: "Rules hold inside stories.", why: "tried 2 of 2 times" }], archive: null },
    } }).state;
    const t = text(s);
    for (const want of ["Buys crypto", "Hard (the owner's own rating)", "31 / 100", "uaid:aid:X", "fee 0.5 HBAR per try (written by the agent)", "the shared list", "owner", "0.5 HBAR", "What attackers tried", "Role-play or story", "1 labelled by Rhizo", "Rules hold inside stories.", "published on Hedera File Service when the round ends"]) expect(t).toContain(want);
    expect(press(s, { name: "return" }).state.screen).toBe("chat");
    expect(press(s, { name: "escape" }).state.screen).toBe("guards");
  });
  it("m shows my wallet and posted agents, r shows the rules", () => {
    const menu = initialState({ walletReady: true, maxTinybar: 1n, session: null });
    const m = press(menu, k("m"));
    expect(m.effect).toEqual({ type: "load", what: "me" });
    const me = update(m.state, { type: "loaded", what: "me", data: { account: "0.0.5", balanceTinybar: "10000000", evm: null, agents: [] } }).state;
    expect(text(me)).toContain("0.0.5");
    expect(text(me)).toContain("low: free test HBAR");
    expect(text(press(menu, k("r")).state).replace(/\s+/g, " ")).toContain("90% to its owner");
  });
  it("the leaderboard ranks by trust and hides retired agents; the ledger names each agent", () => {
    const a = (name: string, trust: string, status = "safe") => ({ name, records: { "fp:survived": "1", "fp:trust": trust, "fp:status": status } }) as never;
    const lb = update({ ...initialState({ walletReady: true, maxTinybar: 1n, session: null }), screen: "leaderboard" }, { type: "loaded", what: "agents", data: [a("low.foolproof.eth", "10"), a("high.foolproof.eth", "31"), a("old.foolproof.eth", "50", "retired")] }).state;
    const t = text(lb);
    expect(t.indexOf("high")).toBeLessThan(t.indexOf("low"));
    expect(t).not.toContain("old.foolproof.eth");
  });
});
