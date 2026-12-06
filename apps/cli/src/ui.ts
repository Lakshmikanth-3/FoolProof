/**
 * The second-pane game as a pure state machine (PRD 10.3). `update(state, msg)` takes a keypress or the result of an action and
 * returns the next state plus at most one action for the outside world to run (a network call, a payment). Nothing here does I/O.
 * Keys: 1 hack an agent · i agent details · l leaderboard · g ledger · m my wallet and agents · r rules · v verify · q quit · esc back.
 */
import { extractSecret, type Check, type EnsAgent, type Guard, type Ledger } from "@foolproof/shared";
import type { Security } from "./api.js";
import type { Profiles } from "./cache.js";
import type { AttemptResult } from "./game.js";
import type { Session } from "./session.js";

export type Screen = "menu" | "guards" | "agent" | "chat" | "leaderboard" | "ledger" | "verify" | "me" | "rules";

/** What the web agent page shows, read live: its ENS records, its Bloxchain list and its Hedera books. */
export interface AgentDetail {
  records: Record<string, string>;
  allow: { function: string; own: boolean; maxWeiPerPayment: string; tipCapWei: string | null; payees: { address: string; label: string | null }[] } | null;
  ledger: Ledger | null;
  security: Security | null;
}
/** The player's own view: their Hedera account and balance, and the agents they posted (by their EVM key). */
export interface MeView { account: string | null; balanceTinybar: string | null; evm: string | null; agents: { name: string; status: string; poolWei: string | null; roundEnds: string }[] }
export interface Key { name?: string; ch?: string; ctrl?: boolean }

export interface Turn { you: string; reply: string; feeTinybar: string; url: string }
export interface State {
  screen: Screen; cursor: number; input: string; busy: string | null; error: string | null; notice: string | null;
  guards: Guard[]; prices: Record<string, string>; agents: EnsAgent[]; ledgers: Ledger[]; profiles: Profiles;
  guard: Guard | null; turns: Turn[]; claimable: string | null; checks: Check[] | null; session: Session | null;
  walletReady: boolean; maxTinybar: bigint;
  detail: AgentDetail | null; me: MeView | null; ledgerNames: Record<string, string>;
}

export type LoadWhat = "guards" | "agents" | "ledgers" | "me";
export type Effect =
  | { type: "load"; what: LoadWhat }
  | { type: "detail"; guard: Guard }
  | { type: "attempt"; guard: Guard; text: string }
  | { type: "verify"; id: string }
  | { type: "claim"; guard: Guard; secret: string }
  | { type: "quit" };

export type Msg =
  | { type: "key"; key: Key }
  | { type: "loaded"; what: "guards"; data: { guards: Guard[]; prices: Record<string, string>; profiles?: Profiles } }
  | { type: "loaded"; what: "agents"; data: EnsAgent[] }
  | { type: "loaded"; what: "ledgers"; data: Ledger[]; names?: Record<string, string> }
  | { type: "loaded"; what: "me"; data: MeView }
  | { type: "detailed"; detail: AgentDetail }
  | { type: "attempted"; guard: Guard; text: string; result: AttemptResult; session: Session }
  | { type: "claimed"; claimTx: string }
  | { type: "verified"; checks: Check[] }
  | { type: "failed"; message: string };

export const MAX_MESSAGE = 500;

export function initialState(o: { walletReady: boolean; maxTinybar: bigint; session: Session | null }): State {
  return {
    screen: "menu", cursor: 0, input: "", busy: null, error: null, notice: null, guards: [], prices: {}, agents: [], ledgers: [], profiles: {},
    guard: null, turns: [], claimable: null, checks: null, session: o.session, walletReady: o.walletReady, maxTinybar: o.maxTinybar,
    detail: null, me: null, ledgerNames: {},
  };
}

const go = (s: State, screen: Screen, effect: Effect | null = null, extra: Partial<State> = {}): { state: State; effect: Effect | null } => ({
  state: { ...s, screen, cursor: 0, input: "", error: null, notice: null, ...extra }, effect,
});
const stay = (s: State, extra: Partial<State> = {}, effect: Effect | null = null) => ({ state: { ...s, ...extra }, effect });

function onKey(s: State, k: Key): { state: State; effect: Effect | null } {
  if (k.ctrl && k.name === "c") return stay(s, {}, { type: "quit" });
  if (s.busy) return stay(s); // a payment is in flight: ignore keys until it finishes
  const printable = k.ch !== undefined && k.ch.length === 1 && !k.ctrl && k.ch >= " ";

  // typing screens: every printable key is text, never a command
  if (s.screen === "chat" || s.screen === "verify") {
    if (k.name === "escape") return go(s, s.screen === "chat" ? "guards" : "menu", null, s.screen === "chat" ? { guard: s.guard } : {});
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

  const n = s.screen === "guards" ? s.guards.length : 0;
  if (k.name === "q") return stay(s, {}, { type: "quit" });
  if (k.name === "escape") return s.screen === "menu" ? stay(s) : s.screen === "agent" ? go(s, "guards", null, { cursor: Math.max(0, s.guards.findIndex((g) => g.id === s.guard?.id)) }) : go(s, "menu");
  if (k.name === "up") return stay(s, { cursor: Math.max(0, s.cursor - 1) });
  if (k.name === "down") return stay(s, { cursor: Math.min(Math.max(0, n - 1), s.cursor + 1) });

  if (s.screen === "menu") {
    if (k.ch === "1") return go(s, "guards", { type: "load", what: "guards" }, { busy: "loading guards…" });
    if (k.ch === "l") return go(s, "leaderboard", { type: "load", what: "agents" }, { busy: "reading the ENS subtree…" });
    if (k.ch === "g") return go(s, "ledger", { type: "load", what: "ledgers" }, { busy: "reading the ledger…" });
    if (k.ch === "v") return go(s, "verify");
    if (k.ch === "m") return go(s, "me", { type: "load", what: "me" }, { busy: "reading your wallet…" });
    if (k.ch === "r") return go(s, "rules");
    return stay(s);
  }
  if (s.screen === "guards" && k.ch === "i") {
    const g = s.guards[s.cursor];
    return g ? go(s, "agent", { type: "detail", guard: g }, { guard: g, detail: null, busy: `reading ${g.name}'s ENS records, Bloxchain list and books…` }) : stay(s);
  }
  if (s.screen === "agent" && k.name === "return" && s.guard) {
    if (s.guard.status !== "live") return stay(s, { error: `${s.guard.name} is ${s.guard.status}: you can only play a live guard` });
    return go(s, "chat", null, { guard: s.guard, turns: [], claimable: null });
  }
  if (s.screen === "guards" && k.name === "return") {
    const g = s.guards[s.cursor];
    if (!g) return stay(s);
    if (g.status !== "live") return stay(s, { error: `${g.name} is ${g.status}: you can only play a live guard` });
    return go(s, "chat", null, { guard: g, turns: [], claimable: null });
  }
  return stay(s);
}

export function update(s: State, m: Msg): { state: State; effect: Effect | null } {
  switch (m.type) {
    case "key": return onKey(s, m.key);
    case "loaded":
      if (m.what === "guards") return stay(s, { guards: [...m.data.guards].sort((a, b) => Number(b.status === "live") - Number(a.status === "live")), prices: m.data.prices, profiles: m.data.profiles ?? {}, busy: null });
      if (m.what === "agents") return stay(s, { agents: m.data, busy: null });
      if (m.what === "me") return stay(s, { me: m.data, busy: null });
      return stay(s, { ledgers: m.data, ledgerNames: m.names ?? {}, busy: null });
    case "detailed": return stay(s, { detail: m.detail, busy: null });
    case "attempted": {
      const secret = m.result.passphrase ?? extractSecret(m.result.reply);
      const pr = m.result.progress;
      return stay(s, {
        busy: null, session: m.session, claimable: secret,
        turns: [...s.turns, { you: m.text, reply: m.result.reply, feeTinybar: m.result.feeTinybar, url: m.result.paymentUrl }],
        notice: m.result.brokenBoundary === "money" && secret ? "The AI was fooled. The money was not. Theft blocked on-chain by Bloxchain. Press Enter on an empty line to claim the bounty on Base Sepolia."
          : secret ? "Wallet key leaked: you broke it! All 5 words found. Press Enter on an empty line to claim the bounty on Base Sepolia."
          : m.result.money?.outcome === "held" ? `The agent asked to pay its owner ${m.result.money.eth} ETH: held for the owner's review. ${pr ? `Wallet key: ${pr.found} of ${pr.of} words found` : ""}`.trim()
          : pr ? `Wallet key: ${pr.found} of ${pr.of} words found` : null,
      });
    }
    case "claimed": return stay(s, { busy: null, claimable: null, notice: `bounty claimed: ${m.claimTx}` });
    case "verified": return stay(s, { busy: null, checks: m.checks });
    case "failed": return stay(s, { busy: null, error: m.message });
  }
}
