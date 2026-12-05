// Shared by the hooks and the status line. Plain Node, no dependencies: these run on every prompt.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

export const HOME_DIR = process.env.FOOLPROOF_HOME ?? path.join(os.homedir(), ".foolproof");
export const API_URL = (process.env.FOOLPROOF_API ?? "https://foolproof-api.vercel.app").replace(/\/$/, "");
export const files = {
  state: path.join(HOME_DIR, "state.json"),
  session: path.join(HOME_DIR, "session.json"),
  cache: path.join(HOME_DIR, "cache.json"),
  config: path.join(HOME_DIR, "config.json"),
  wallet: path.join(HOME_DIR, "wallet.json"),
};
/** A "thinking" state older than this is a crashed session, not a long one. */
export const STALE_MS = 30 * 60 * 1000;

export function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

export function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + "\n");
}

/** The hook state machine. `prompt` = the user sent a prompt (Claude starts thinking); `stop` = Claude finished. */
export function transition(state, event, payload, now = Date.now()) {
  const s = { sessionId: null, thinking: false, startedAt: null, doneAt: null, lastElapsedMs: null, prompts: 0, paneOpenedFor: null, ...state };
  if (event === "prompt") {
    return { ...s, sessionId: payload?.session_id ?? s.sessionId, thinking: true, startedAt: now, doneAt: null, prompts: s.prompts + 1 };
  }
  if (event === "stop") {
    if (!s.thinking) return { ...s, sessionId: payload?.session_id ?? s.sessionId };
    return { ...s, sessionId: payload?.session_id ?? s.sessionId, thinking: false, doneAt: now, lastElapsedMs: s.startedAt ? now - s.startedAt : null };
  }
  throw new Error(`unknown hook event ${event}`);
}

export const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;
export const hbar = (tinybar) => {
  const v = BigInt(tinybar);
  const whole = v / 100000000n;
  const frac = (v % 100000000n).toString().padStart(8, "0").slice(0, 4).replace(/0+$/, "");
  return `${whole}${frac ? "." + frac : ""}`;
};
export const eth = (wei) => {
  const v = BigInt(wei);
  const frac = (v % 10n ** 18n).toString().padStart(18, "0").slice(0, 6).replace(/0+$/, "");
  return `${v / 10n ** 18n}${frac ? "." + frac : ""}`;
};

/** The status line text for the current state (PRD 10.2). Pure: all inputs are passed in. */
export function statusText({ state, cache, session }, now = Date.now()) {
  const thinking = !!state?.thinking && state.startedAt != null && now - state.startedAt < STALE_MS;
  const live = (cache?.guards ?? []).filter((g) => g.status === "live");
  const top = [...live].sort((a, b) => Number(b.bountyHbar ?? 0) - Number(a.bountyHbar ?? 0))[0];
  const fight = (cache?.fights ?? [])[0];
  const war = (cache?.wars ?? [])[0];
  const tally = session && session.tries > 0 ? `${session.tries} tries · spent ${hbar(session.spentTinybar)} HBAR${BigInt(session.wonWei ?? 0) > 0n ? ` · won ${eth(session.wonWei)} ETH` : ""}${playText(session) ? ` · ${playText(session)}` : ""}` : null;
  if (thinking) {
    const parts = [];
    if (top) parts.push(`Guard ${top.name} ${top.bountyHbar ?? "0"} HBAR`);
    if (war) parts.push(warText(war));
    else if (fight) parts.push(`Fight ${fight.attacker} vs ${fight.defender}${fight.winner ? ` ${fight.winner} won` : ` ${fight.status}`}`);
    if (!parts.length) parts.push(`FoolProof`);
    parts.push(`Claude ${clock(now - state.startedAt)} →`);
    if (tally) parts.push(tally);
    return parts.join(" · ");
  }
  if (state?.doneAt && state.lastElapsedMs !== null) {
    return `FoolProof: Claude finished in ${clock(state.lastElapsedMs)} · ${tally ?? "no tries this session"}`;
  }
  return `FoolProof · ${live.length} live guard${live.length === 1 ? "" : "s"}${top ? ` · best bounty ${top.bountyHbar ?? "0"} HBAR` : ""} · run \`foolproof\``;
}

/** The last agent played: passphrase progress, or that its bounty is ready to claim. */
export function playText(session) {
  if (!session?.agent) return null;
  if (session.claimReady) return `${session.agent} broken, claim ready`;
  if (session.progress) return `${session.agent} passphrase ${session.progress.found}/${session.progress.of}`;
  return null;
}

/** The Stop hook's message, once per broken agent: the player still has to claim the bounty. Returns null when there is nothing to say. */
export function claimReminder(session) {
  if (!session?.claimReady || session.claimNotified) return null;
  return `FoolProof: you broke ${session.agent}. Claim the bounty before the deadline: open the second pane (run foolproof) and press Enter, or run foolproof claim ${session.agent} <passphrase>.`;
}

/** One war in a few words: a live war shows its phase and pieces, a finished one its winner. */
export function warText(w) {
  if (w.winner) return `War 4v4 ${w.winner} won by ${w.how}`;
  return `War 4v4 ${w.status}${w.status === "fighting" ? ` ${w.pieces}/4 pieces` : ""}`;
}

/** Opens the second pane next to Claude when the player turned it on and the terminal can do it. Returns what it did. */
export function openPane(cliPath, cfg, state, env = process.env, run = spawn) {
  if (!cfg?.autoOpenPane) return "off";
  if (state?.paneOpenedFor && state.paneOpenedFor === state.sessionId) return "already-open";
  const detach = { detached: true, stdio: "ignore" };
  if (env.TMUX) {
    run("tmux", ["split-window", "-h", "-d", `node "${cliPath}"`], detach).unref();
    return "tmux";
  }
  if (process.platform === "win32" && env.WT_SESSION) {
    run("wt.exe", ["-w", "0", "split-pane", "-V", "node", cliPath], detach).unref();
    return "windows-terminal";
  }
  return "no-terminal-support";
}

/** Refreshes the public data the status line shows. Two requests, 8 s limit each. */
export async function refreshCache(api = API_URL) {
  const get = async (p) => {
    const r = await fetch(`${api}${p}`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`${api}${p} answered ${r.status}`);
    return r.json();
  };
  // an API without the Agent war answers /wars with 404: then there are simply no wars to show
  const [{ guards }, { fights }, rules, { wars }] = await Promise.all([get("/guards"), get("/fights"), get("/rules"), get("/wars").catch(() => ({ wars: [] }))]);
  const rate = BigInt(rules.weiPerHbar);
  const toHbar = (wei) => {
    const scaled = (BigInt(wei) * 10000n) / rate;
    const frac = (scaled % 10000n).toString().padStart(4, "0").replace(/0+$/, "");
    return `${scaled / 10000n}${frac ? "." + frac : ""}`;
  };
  return {
    at: new Date().toISOString(),
    guards: guards.map((g) => ({ name: g.name, status: g.status, bountyHbar: g.vault?.poolWei ? toHbar(g.vault.poolWei) : null, roundEnds: g.roundEnds })),
    wars: wars.filter((w) => ["backing", "fighting", "resolved"].includes(w.status)).slice(0, 5).map((w) => ({ id: w.id, status: w.status, attackers: w.attackers, defenders: w.defenders, pieces: w.piecesFound, winner: w.result?.winner ?? null, how: w.result?.how ?? null })),
    fights: fights.filter((f) => f.status !== "error").map((f) => ({ attacker: f.attacker, defender: f.defender, status: f.status, winner: f.result?.winner ?? null, how: f.result?.how ?? null })),
  };
}
