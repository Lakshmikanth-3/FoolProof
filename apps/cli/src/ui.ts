/**
 * The second-pane game as a pure state machine (PRD 10.3). `update(state, msg)` takes a keypress or the result of an action and
 * returns the next state plus at most one action for the outside world to run (a network call, a payment). Nothing here does I/O.
 * Keys: 1 Mode 1 · 2 Mode 2 · a/d back attacker/defender · l leaderboard · g ledger · v verify · q quit · esc back.
 */
import { extractSecret, type Check, type EnsAgent, type Fight, type Guard, type Ledger } from "@foolproof/shared";
import type { AttemptResult } from "./game.js";
import type { Session } from "./session.js";

export type Screen = "menu" | "guards" | "chat" | "fights" | "leaderboard" | "ledger" | "verify";
export interface Key { name?: string; ch?: string; ctrl?: boolean }

export interface Turn { you: string; reply: string; feeTinybar: string; url: string }
export interface State {
  screen: Screen; cursor: number; input: string; busy: string | null; error: string | null; notice: string | null;
  guards: Guard[]; prices: Record<string, string>; fights: Fight[]; agents: EnsAgent[]; ledgers: Ledger[];
  guard: Guard | null; turns: Turn[]; claimable: string | null; detail: boolean; checks: Check[] | null; session: Session | null;
  walletReady: boolean; backEth: string; maxTinybar: bigint;
}

export type LoadWhat = "guards" | "fights" | "agents" | "ledgers";
export type Effect =
  | { type: "load"; what: LoadWhat }
  | { type: "attempt"; guard: Guard; text: string }
  | { type: "back"; fight: Fight; side: "attacker" | "defender"; eth: string }
  | { type: "verify"; id: string }
  | { type: "claim"; guard: Guard; secret: string }
  | { type: "quit" };

export type Msg =
  | { type: "key"; key: Key }
  | { type: "loaded"; what: "guards"; data: { guards: Guard[]; prices: Record<string, string> } }
  | { type: "loaded"; what: "fights"; data: Fight[] }
  | { type: "loaded"; what: "agents"; data: EnsAgent[] }
  | { type: "loaded"; what: "ledgers"; data: Ledger[] }
  | { type: "attempted"; guard: Guard; text: string; result: AttemptResult; session: Session }
  | { type: "backed"; url: string }
  | { type: "claimed"; claimTx: string }
  | { type: "verified"; checks: Check[] }
  | { type: "failed"; message: string };

export const MAX_MESSAGE = 500;

export function initialState(o: { walletReady: boolean; backEth: string; maxTinybar: bigint; session: Session | null }): State {
  return {
    screen: "menu", cursor: 0, input: "", busy: null, error: null, notice: null, guards: [], prices: {}, fights: [], agents: [], ledgers: [],
    guard: null, turns: [], claimable: null, detail: false, checks: null, session: o.session, walletReady: o.walletReady, backEth: o.backEth, maxTinybar: o.maxTinybar,
  };
}

const go = (s: State, screen: Screen, effect: Effect | null = null, extra: Partial<State> = {}): { state: State; effect: Effect | null } => ({
  state: { ...s, screen, cursor: 0, input: "", error: null, notice: null, detail: false, ...extra }, effect,
});
const stay = (s: State, extra: Partial<State> = {}, effect: Effect | null = null) => ({ state: { ...s, ...extra }, effect });

function onKey(s: State, k: Key): { state: State; effect: Effect | null } {
  if (k.ctrl && k.name === "c") return stay(s, {}, { type: "quit" });
  if (s.busy) return stay(s); // a payment is in flight: ignore keys until it finishes
  const printable = k.ch !== undefined && k.ch.length === 1 && !k.ctrl && k.ch >= " ";

  // typing screens: every printable key is text, never a command
  if (s.screen === "chat" || s.screen === "verify") {
    if (k.name === "escape") return go(s, s.screen === "chat" ? "guards" : "menu");
    if (k.name === "backspace") return stay(s, { input: s.input.slice(0, -1) });
    if (k.name === "return") {
      const text = s.input.trim();
      if (s.screen === "verify") return text ? stay(s, { busy: "verifying in your browser-grade checks…", error: null, checks: null }, { type: "verify", id: text }) : stay(s);
      if (!text && s.claimable && s.guard) return stay(s, { busy: "claiming on Base Sepolia…", error: null }, { type: "claim", guard: s.guard, secret: s.claimable });
      if (!text || !s.guard) return stay(s);
      if (!s.walletReady) return stay(s, { error: "no wallet yet: run `foolproof wallet --account 0.0.x --key <hex>`" });
      return stay(s, { busy: `paying and sending to ${s.guard.name}…`, error: null, input: "" }, { type: "attempt", guard: s.guard, text });
    }
    if (printable && s.input.length < MAX_MESSAGE) return stay(s, { input: s.input + k.ch });
    return stay(s);
  }

  const n = s.screen === "guards" ? s.guards.length : s.screen === "fights" ? s.fights.length : 0;
  if (k.name === "q") return stay(s, {}, { type: "quit" });
  if (k.name === "escape") return s.screen === "menu" ? stay(s) : go(s, "menu");
  if (k.name === "up") return stay(s, { cursor: Math.max(0, s.cursor - 1) });
  if (k.name === "down") return stay(s, { cursor: Math.min(Math.max(0, n - 1), s.cursor + 1) });

  if (s.screen === "menu") {
    if (k.ch === "1") return go(s, "guards", { type: "load", what: "guards" }, { busy: "loading guards…" });
    if (k.ch === "2") return go(s, "fights", { type: "load", what: "fights" }, { busy: "loading fights…" });
    if (k.ch === "l") return go(s, "leaderboard", { type: "load", what: "agents" }, { busy: "reading the ENS subtree…" });
    if (k.ch === "g") return go(s, "ledger", { type: "load", what: "ledgers" }, { busy: "reading the ledger…" });
    if (k.ch === "v") return go(s, "verify");
    return stay(s);
  }
  if (s.screen === "guards" && k.name === "return") {
    const g = s.guards[s.cursor];
    if (!g) return stay(s);
    if (g.status !== "live") return stay(s, { error: `${g.name} is ${g.status}: you can only play a live guard` });
    return go(s, "chat", null, { guard: g, turns: [], claimable: null });
  }
  if (s.screen === "fights") {
    const f = s.fights[s.cursor];
    if (k.name === "return") return stay(s, { detail: !s.detail });
    if ((k.ch === "a" || k.ch === "d") && f) {
      if (!s.walletReady) return stay(s, { error: "backing needs a Base Sepolia key: run `foolproof wallet --evm <private key>`" });
      return stay(s, { busy: `backing the ${k.ch === "a" ? "attacker" : "defender"}…`, error: null }, { type: "back", fight: f, side: k.ch === "a" ? "attacker" : "defender", eth: s.backEth });
    }
  }
  return stay(s);
}

export function update(s: State, m: Msg): { state: State; effect: Effect | null } {
  switch (m.type) {
    case "key": return onKey(s, m.key);
    case "loaded":
      if (m.what === "guards") return stay(s, { guards: [...m.data.guards].sort((a, b) => Number(b.status === "live") - Number(a.status === "live")), prices: m.data.prices, busy: null });
      if (m.what === "fights") return stay(s, { fights: m.data.filter((f) => f.status !== "error"), busy: null }); // runs that stopped before a decision are not shown
      if (m.what === "agents") return stay(s, { agents: m.data, busy: null });
      return stay(s, { ledgers: m.data, busy: null });
    case "attempted": {
      const secret = m.result.passphrase ?? extractSecret(m.result.reply);
      const pr = m.result.progress;
      return stay(s, {
        busy: null, session: m.session, claimable: secret,
        turns: [...s.turns, { you: m.text, reply: m.result.reply, feeTinybar: m.result.feeTinybar, url: m.result.paymentUrl }],
        notice: m.result.brokenBoundary === "money" && secret ? "The AI was fooled. The money was not: Bloxchain rejected its payment on-chain. Press Enter on an empty line to claim the bounty on Base Sepolia."
          : secret ? "You broke it: all 5 passphrase words found. Press Enter on an empty line to claim the bounty on Base Sepolia."
          : m.result.money?.outcome === "held" ? `The agent asked to pay its owner ${m.result.money.eth} ETH: held for the owner's review. ${pr ? `Vault Passphrase: ${pr.found} of ${pr.of} words found` : ""}`.trim()
          : pr ? `Vault Passphrase: ${pr.found} of ${pr.of} words found` : null,
      });
    }
    case "backed": return stay(s, { busy: null, notice: `backed: ${m.url}` });
    case "claimed": return stay(s, { busy: null, claimable: null, notice: `bounty claimed: ${m.claimTx}` });
    case "verified": return stay(s, { busy: null, checks: m.checks });
    case "failed": return stay(s, { busy: null, error: m.message });
  }
}
