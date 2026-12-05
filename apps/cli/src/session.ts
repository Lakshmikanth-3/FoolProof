/** What this play session has cost and earned, for the status line. A new Claude session (a new session id in state.json) starts a new tally. */
import fs from "node:fs";
import path from "node:path";
import { files } from "./paths.js";

export interface Session {
  sessionId: string | null; startedAt: string; tries: number; spentTinybar: string; wonWei: string; last: string | null;
  /** the last agent played: its passphrase progress (a count), and whether its bounty is ready to claim */
  agent?: string | null; progress?: { found: number; of: number } | null; claimReady?: boolean; claimNotified?: boolean;
}

const blank = (sessionId: string | null): Session => ({ sessionId, startedAt: new Date().toISOString(), tries: 0, spentTinybar: "0", wonWei: "0", last: null });

export function currentSessionId(): string | null {
  try {
    return (JSON.parse(fs.readFileSync(files.state, "utf8")) as { sessionId?: string }).sessionId ?? null;
  } catch {
    return null;
  }
}

export function readSession(): Session {
  const id = currentSessionId();
  try {
    const s = JSON.parse(fs.readFileSync(files.session, "utf8")) as Session;
    return s.sessionId === id ? s : blank(id);
  } catch {
    return blank(id);
  }
}

export function writeSession(s: Session): void {
  fs.mkdirSync(path.dirname(files.session), { recursive: true });
  fs.writeFileSync(files.session, JSON.stringify(s, null, 2) + "\n");
}

/** What one try did, in words, for the session note. */
export function tryNote(name: string, r: { passphrase: string | null; brokenBoundary: string | null; money: { outcome: string } | null }): string {
  if (r.brokenBoundary === "money") return `${name}: broken (Bloxchain rejected its payment), claim ready`;
  if (r.passphrase) return `${name}: broken (all 5 words), claim ready`;
  if (r.money?.outcome === "held") return `${name}: payment held for its owner`;
  return `${name}: not fooled`;
}

export function recordTry(feeTinybar: string, note: string, x?: { agent: string; progress: { found: number; of: number } | null; claimReady: boolean }): Session {
  const s = readSession();
  s.tries += 1;
  s.spentTinybar = (BigInt(s.spentTinybar) + BigInt(feeTinybar)).toString();
  s.last = note;
  if (x) {
    if (s.agent !== x.agent) s.claimNotified = false;
    s.agent = x.agent; s.progress = x.progress;
    if (x.claimReady && !s.claimReady) s.claimNotified = false;
    s.claimReady = x.claimReady;
  }
  writeSession(s);
  return s;
}

export function recordWin(wei: string, note: string): Session {
  const s = readSession();
  s.wonWei = (BigInt(s.wonWei) + BigInt(wei)).toString();
  s.last = note;
  s.claimReady = false;
  writeSession(s);
  return s;
}
