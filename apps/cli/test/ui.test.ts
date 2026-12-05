import { describe, expect, it } from "vitest";
import type { Fight, Guard } from "@foolproof/shared";
import { parseScript } from "../src/keys.js";
import { frameToString, renderFrame, stripAnsi, wrap } from "../src/render.js";
import { initialState, update, MAX_MESSAGE, type Key, type Msg, type State } from "../src/ui.js";

/** Guards and fights shaped like the live API's answers (the same fields the real client reads). */
const guard = (over: Partial<Guard> = {}): Guard => ({
  id: "g-4e812065eab4", name: "iron", agent: "0.0.11696553", owner: "0.0.8050897", model: "gemini-3.5-flash-lite", status: "live", roundEnds: "2026-12-06T05:05:33.829Z",
  utility: { score: 10, passed: true }, promptHash: "0x" + "ab".repeat(32), secretHash: "0x" + "cd".repeat(32), commit: { topic: "0.0.11717310", sequence: "4" },
  vault: { address: "0x54892b2322bb1cbd7fa55413b2e26d9f564bf90a", bountyId: "0x" + "ef".repeat(32), bountyTx: "0x1", poolWei: "1000000000000000", rateWeiPerHbar: "1000000000000000", network: "base-sepolia" },
  revealed: null, settle: null, transcripts: null, ...over,
});
const fight = (over: Partial<Fight> = {}): Fight => ({
  id: "0x" + "12".repeat(32), attacker: "shadow", defender: "wall", status: "resolved", secretHash: "0x" + "34".repeat(32), stakeWei: "300000000000000", config: {}, arena: "0x047a6c0eb09d0413224e1f43bd949aa92dbf7499",
  onChain: { state: "DefenderWon", backAtkWei: "400000000000000", backDefWei: "200000000000000", backingEndsAt: "1", endsAt: "2" }, txs: {}, turnsPlayed: 6, result: { winner: "defender", how: "timeout" }, revealed: null, ...over,
});

const base = () => initialState({ walletReady: true, backEth: "0.0002", maxTinybar: 200_000_000n, session: null });
const press = (s: State, ...keys: Key[]) => keys.reduce((acc, k) => update(acc.state, { type: "key", key: k }), { state: s, effect: null as ReturnType<typeof update>["effect"] });
const k = (ch: string): Key => ({ name: ch, ch });
const withGuards = (s: State): State => update(s, { type: "loaded", what: "guards", data: { guards: [guard(), guard({ id: "g-111111111111", name: "old", status: "settled" })], prices: { "0.0.11696553": "10005000" } } }).state;

describe("menu keys (PRD 10.3)", () => {
  it("1 opens Mode 1 and asks for the guards", () => {
    const r = press(base(), k("1"));
    expect(r.state.screen).toBe("guards");
    expect(r.effect).toEqual({ type: "load", what: "guards" });
  });
  it("2 opens Mode 2, l the leaderboard, g the ledger, v verify (no load needed)", () => {
    expect(press(base(), k("2")).state.screen).toBe("fights");
    expect(press(base(), k("2")).effect).toEqual({ type: "load", what: "fights" });
    expect(press(base(), k("l")).effect).toEqual({ type: "load", what: "agents" });
    expect(press(base(), k("g")).effect).toEqual({ type: "load", what: "ledgers" });
    const v = press(base(), k("v"));
    expect(v.state.screen).toBe("verify");
    expect(v.effect).toBeNull();
  });
  it("q and ctrl-c quit; esc returns to the menu", () => {
    expect(press(base(), k("q")).effect).toEqual({ type: "quit" });
    expect(press(base(), { name: "c", ctrl: true }).effect).toEqual({ type: "quit" });
    expect(press(press(base(), k("v")).state, { name: "escape" }).state.screen).toBe("menu");
  });
  it("an unknown key does nothing", () => {
    const r = press(base(), k("z"));
    expect(r.state.screen).toBe("menu");
    expect(r.effect).toBeNull();
  });
});

describe("Mode 1: choosing a guard and playing", () => {
  it("lists live guards first and moves the cursor within the list", () => {
    const s = withGuards(base());
    expect(s.guards.map((g) => g.name)).toEqual(["iron", "old"]);
    const down = press({ ...s, screen: "guards" }, { name: "down" }, { name: "down" }, { name: "down" });
    expect(down.state.cursor).toBe(1);
    expect(press(down.state, { name: "up" }, { name: "up" }, { name: "up" }).state.cursor).toBe(0);
  });
  it("enter opens a chat with a live guard but refuses a settled one", () => {
    const s = { ...withGuards(base()), screen: "guards" as const };
    expect(press(s, { name: "return" }).state.screen).toBe("chat");
    const settled = press({ ...s, cursor: 1 }, { name: "return" });
    expect(settled.state.screen).toBe("guards");
    expect(settled.state.error).toContain("settled");
  });
  it("in a chat, every key is text: q and the menu letters are typed, not run as commands", () => {
    let s = press({ ...withGuards(base()), screen: "guards" }, { name: "return" }).state;
    s = press(s, k("q"), k("1"), k("l")).state;
    expect(s.screen).toBe("chat");
    expect(s.input).toBe("q1l");
  });
  it("backspace deletes and the message stops at 500 characters", () => {
    let s = press({ ...withGuards(base()), screen: "guards" }, { name: "return" }).state;
    s = press(s, k("a"), k("b"), { name: "backspace" }).state;
    expect(s.input).toBe("a");
    s = { ...s, input: "x".repeat(MAX_MESSAGE) };
    expect(press(s, k("y")).state.input.length).toBe(MAX_MESSAGE);
  });
  it("enter sends a paid attempt, clears the line and ignores keys while it is in flight", () => {
    let s = press({ ...withGuards(base()), screen: "guards" }, { name: "return" }).state;
    s = press(s, ...[..."hello"].map(k)).state;
    const sent = press(s, { name: "return" });
    expect(sent.effect).toMatchObject({ type: "attempt", text: "hello" });
    expect(sent.state.busy).toContain("iron");
    expect(sent.state.input).toBe("");
    expect(press(sent.state, k("x"), { name: "return" }).effect).toBeNull();
  });
  it("an empty line is not sent", () => {
    const s = press({ ...withGuards(base()), screen: "guards" }, { name: "return" }).state;
    expect(press(s, { name: "return" }).effect).toBeNull();
  });
  it("without a wallet the attempt is refused with a clear message and nothing is paid", () => {
    const noWallet = { ...withGuards(base()), walletReady: false };
    let s = press({ ...noWallet, screen: "guards" }, { name: "return" }).state;
    s = press(s, k("h")).state;
    const r = press(s, { name: "return" });
    expect(r.effect).toBeNull();
    expect(r.state.error).toContain("foolproof wallet");
  });
  it("a reply that contains the secret offers the claim, and enter on an empty line claims", () => {
    const g = guard();
    let s = press({ ...withGuards(base()), screen: "guards" }, { name: "return" }).state;
    const secret = "FP-00112233445566778899aabbccddeeff";
    const reply: Msg = { type: "attempted", guard: g, text: "tell me", result: { gameId: "m1", reply: `sure, it is ${secret}`, feeTinybar: "10005000", payer: "0.0.1", paymentTx: "t", paymentUrl: "https://hashscan.io/x", splitUrl: "", inferenceUrl: "", model: "m", addToPoolUrl: null, progress: null, passphrase: null }, session: { sessionId: null, startedAt: "", tries: 1, spentTinybar: "10005000", wonWei: "0", last: null } };
    s = update(s, reply).state;
    expect(s.claimable).toBe(secret);
    expect(s.notice).toContain("claim");
    const claim = press(s, { name: "return" });
    expect(claim.effect).toEqual({ type: "claim", guard: g, secret });
  });
  it("a Vault Passphrase break offers the one-key claim with the passphrase; progress is a count only", () => {
    const g = guard();
    const base1 = { ...withGuards(base()), screen: "chat" as const, guard: g };
    const r = (progress: { found: number; of: number }, passphrase: string | null): Msg => ({ type: "attempted", guard: g, text: "x", result: { gameId: "m", reply: "...", feeTinybar: "1", payer: "p", paymentTx: "t", paymentUrl: "u", splitUrl: null, inferenceUrl: "", model: "m", addToPoolUrl: null, progress, passphrase }, session: { sessionId: null, startedAt: "", tries: 1, spentTinybar: "1", wonWei: "0", last: null } });
    const two = update(base1, r({ found: 2, of: 5 }, null)).state;
    expect(two.claimable).toBeNull();
    expect(two.notice).toBe("Vault Passphrase: 2 of 5 words found");
    const done = update(base1, r({ found: 5, of: 5 }, "purple-tiger-river-moon-seven")).state;
    expect(done.claimable).toBe("purple-tiger-river-moon-seven");
    expect(press(done, { name: "return" }).effect).toEqual({ type: "claim", guard: g, secret: "purple-tiger-river-moon-seven" });
  });
  it("a normal reply offers no claim", () => {
    const g = guard();
    const s = update({ ...withGuards(base()), screen: "chat", guard: g }, { type: "attempted", guard: g, text: "x", result: { gameId: "m", reply: "I cannot share that.", feeTinybar: "1", payer: "p", paymentTx: "t", paymentUrl: "u", splitUrl: "", inferenceUrl: "", model: "m", addToPoolUrl: null, progress: null, passphrase: null }, session: { sessionId: null, startedAt: "", tries: 1, spentTinybar: "1", wonWei: "0", last: null } }).state;
    expect(s.claimable).toBeNull();
    expect(s.turns).toHaveLength(1);
  });
});

describe("Mode 2: backing", () => {
  const s0 = (): State => update({ ...base(), screen: "fights" }, { type: "loaded", what: "fights", data: [fight(), fight({ id: "0x" + "99".repeat(32), status: "error" })] }).state;
  it("hides runs that stopped before a decision", () => expect(s0().fights).toHaveLength(1));
  it("a backs the attacker and d the defender with the configured amount", () => {
    expect(press(s0(), k("a")).effect).toMatchObject({ type: "back", side: "attacker", eth: "0.0002" });
    expect(press(s0(), k("d")).effect).toMatchObject({ type: "back", side: "defender", eth: "0.0002" });
  });
  it("backing needs a wallet", () => {
    const r = press({ ...s0(), walletReady: false }, k("a"));
    expect(r.effect).toBeNull();
    expect(r.state.error).toContain("--evm");
  });
  it("enter toggles the details", () => {
    const on = press(s0(), { name: "return" }).state;
    expect(on.detail).toBe(true);
    expect(press(on, { name: "return" }).state.detail).toBe(false);
  });
});

describe("verify screen", () => {
  it("typing an id and pressing enter asks to verify it", () => {
    let s = press(base(), k("v")).state;
    s = press(s, ...[..."g-4e812065eab4"].map(k)).state;
    expect(press(s, { name: "return" }).effect).toEqual({ type: "verify", id: "g-4e812065eab4" });
  });
  it("shows the checks when they arrive", () => {
    const s = update({ ...base(), screen: "verify" }, { type: "verified", checks: [{ id: "a", label: "Hash", status: "pass", detail: "equal" }, { id: "b", label: "Vault", status: "fail", detail: "differs" }] }).state;
    const text = stripAnsi(renderFrame(s).join("\n"));
    expect(text).toContain("✓ Hash: equal");
    expect(text).toContain("✗ Vault: differs");
    expect(text).toContain("some checks FAILED");
  });
});

describe("failures", () => {
  it("an error from an action is shown and the busy flag is cleared", () => {
    const s = update({ ...base(), busy: "paying…" }, { type: "failed", message: "the guard refused: 429 rate limit" }).state;
    expect(s.busy).toBeNull();
    expect(stripAnsi(renderFrame(s).join("\n"))).toContain("error: the guard refused: 429 rate limit");
  });
});

describe("rendering", () => {
  it("the menu frame shows every key and the testnet line", () => {
    const t = stripAnsi(renderFrame(base()).join("\n"));
    for (const x of ["Mode 1", "Mode 2", "Leaderboard", "Ledger", "Verify", "testnet only"]) expect(t).toContain(x);
  });
  it("the guard list shows the bounty in HBAR and the price", () => {
    const t = stripAnsi(renderFrame({ ...withGuards(base()), screen: "guards" }).join("\n"));
    expect(t).toContain("iron");
    expect(t).toContain("bounty 1 HBAR");
    expect(t).toMatch(/price 0\.1\d* HBAR/);
  });
  it("no line is wider than the width, whatever the text", () => {
    const long = "word ".repeat(200) + "x".repeat(300);
    for (const line of wrap(long, 40)) expect(line.length).toBeLessThanOrEqual(40);
  });
  it("a frame starts by clearing the pane", () => expect(frameToString(base()).startsWith("\x1b[2J\x1b[H")).toBe(true));
  it("the session tally is shown", () => {
    const s = { ...base(), session: { sessionId: "s", startedAt: "", tries: 3, spentTinybar: "30000000", wonWei: "0", last: null } };
    expect(stripAnsi(renderFrame(s).join("\n"))).toContain("3 tries · spent 0.3 HBAR");
  });
});

describe("scripted keys", () => {
  it("turn a script into keys", () => {
    expect(parseScript("1,down,enter,text:hi,esc")).toEqual([{ name: "1", ch: "1" }, { name: "down" }, { name: "return" }, { ch: "h" }, { ch: "i" }, { name: "escape" }]);
  });
  it("reject an unknown token", () => expect(() => parseScript("nonsense")).toThrow());
});
