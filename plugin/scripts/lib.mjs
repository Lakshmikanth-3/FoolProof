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

/** Live, still inside its round and not retired: a wallet agent whose round ended is waiting for settlement, not open to play. */
export function isOpen(g, now = Date.now()) {
  return g.status === "live" && !g.retired && (!g.roundEnds || Date.parse(g.roundEnds) > now);
}

/** "N thefts blocked today": money breaches (Bloxchain rejected the payee) on the results topic since UTC midnight. */
const theftText = (cache) => (typeof cache?.theftsToday === "number" ? `${cache.theftsToday} theft${cache.theftsToday === 1 ? "" : "s"} blocked today` : null);

/** The status line text for the current state (PRD 10.2). Pure: all inputs are passed in. */
export function statusText({ state, cache, session }, now = Date.now()) {
  const thinking = !!state?.thinking && state.startedAt != null && now - state.startedAt < STALE_MS;
  const live = (cache?.guards ?? []).filter((g) => isOpen(g, now));
  const top = [...live].sort((a, b) => Number(b.bountyHbar ?? 0) - Number(a.bountyHbar ?? 0))[0];
  const tally = session && session.tries > 0 ? `${session.tries} tries · spent ${hbar(session.spentTinybar)} HBAR${BigInt(session.wonWei ?? 0) > 0n ? ` · won ${eth(session.wonWei)} ETH` : ""}${playText(session) ? ` · ${playText(session)}` : ""}` : null;
  if (thinking) {
    const parts = [];
    if (top) parts.push(`${top.name} ${top.bountyHbar ?? "0"} HBAR`);
    if (!parts.length) parts.push(`FoolProof`);
    parts.push(`Claude ${clock(now - state.startedAt)} → hack now`);
    if (tally) parts.push(tally);
    return parts.join(" · ");
  }
  if (state?.doneAt && state.lastElapsedMs !== null) {
    return `FoolProof: Claude finished in ${clock(state.lastElapsedMs)} · ${tally ?? "no tries this session"}`;
  }
  const theft = theftText(cache);
  return `FoolProof · ${top ? `${top.name} ${top.bountyHbar ?? "0"} HBAR` : `${live.length} wallet agents open`}${theft ? ` · ${theft}` : ""} · hack now: /foolproof:play`;
}

/** The last agent played: passphrase progress, or that its bounty is ready to claim. */
export function playText(session) {
  if (!session?.agent) return null;
  if (session.claimReady) return `${session.agent} broken, claim ready`;
  if (session.progress) return `${session.agent} wallet key ${session.progress.found}/${session.progress.of}`;
  return null;
}

/** The Stop hook's message, once per broken agent: the player still has to claim the bounty. Returns null when there is nothing to say. */
export function claimReminder(session) {
  if (!session?.claimReady || session.claimNotified) return null;
  return `FoolProof: you broke ${session.agent}. Claim the bounty before the deadline: type /foolproof:play, open ${session.agent}'s chat and press Enter on an empty line, or run foolproof claim ${session.agent} <wallet key words>.`;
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

export const MIRROR = "https://testnet.mirrornode.hedera.com";

/** Money breaches written to the results topic since UTC midnight (each is a theft the chain refused). */
export async function theftsToday(topic, now = Date.now(), mirror = MIRROR) {
  const midnight = Math.floor(now / 86_400_000) * 86_400;
  let url = `${mirror}/api/v1/topics/${topic}/messages?timestamp=gte:${midnight}.000000000&limit=100`;
  let n = 0;
  for (let page = 0; url && page < 10; page++) {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`mirror node answered ${r.status}`);
    const body = await r.json();
    for (const m of body.messages ?? []) {
      try { const j = JSON.parse(Buffer.from(m.message, "base64").toString("utf8")); if (j.type === "agent-broken" && j.boundary === "money") n++; } catch { /* not JSON */ }
    }
    url = body.links?.next ? `${mirror}${body.links.next}` : null;
  }
  return n;
}

/** Refreshes the public data the status line shows. 8 s limit per request. */
export async function refreshCache(api = API_URL) {
  const get = async (p) => {
    const r = await fetch(`${api}${p}`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`${api}${p} answered ${r.status}`);
    return r.json();
  };
  const [{ guards }, rules] = await Promise.all([get("/guards"), get("/rules")]);
  // ENS says which live agents are retired (pre-rebrand) and each one's difficulty; read straight from each resolver
  const live = guards.filter((g) => g.status === "live");
  const ens = Object.fromEntries(await Promise.all(live.map(async (g) => [g.name, await get(`/ens/records/${g.name}`).then((x) => x.records, () => null)])));
  const thefts = await theftsToday(rules.topics.results).catch(() => null);
  const rate = BigInt(rules.weiPerHbar);
  const toHbar = (wei) => {
    const scaled = (BigInt(wei) * 10000n) / rate;
    const frac = (scaled % 10000n).toString().padStart(4, "0").replace(/0+$/, "");
    return `${scaled / 10000n}${frac ? "." + frac : ""}`;
  };
  return {
    at: new Date().toISOString(),
    theftsToday: thefts,
    guards: guards.map((g) => ({
      name: g.name, status: g.status, bountyHbar: g.vault?.poolWei ? toHbar(g.vault.poolWei) : null, roundEnds: g.roundEnds,
      retired: ens[g.name]?.["fp:status"] === "retired", difficulty: ens[g.name]?.["fp:difficulty"] ?? null,
    })),
  };
}
