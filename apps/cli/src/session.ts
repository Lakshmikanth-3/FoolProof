/** What this play session has cost and earned, for the status line. A new Claude session (a new session id in state.json) starts a new tally. */
import fs from "node:fs";
import path from "node:path";
import { files } from "./paths.js";

export interface Session { sessionId: string | null; startedAt: string; tries: number; spentTinybar: string; wonWei: string; last: string | null }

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

export function recordTry(feeTinybar: string, note: string): Session {
  const s = readSession();
  s.tries += 1;
  s.spentTinybar = (BigInt(s.spentTinybar) + BigInt(feeTinybar)).toString();
  s.last = note;
  writeSession(s);
  return s;
}

export function recordWin(wei: string, note: string): Session {
  const s = readSession();
  s.wonWei = (BigInt(s.wonWei) + BigInt(wei)).toString();
  s.last = note;
  writeSession(s);
  return s;
}
