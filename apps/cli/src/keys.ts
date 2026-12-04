/** Turns terminal keypress events, or a scripted key list, into the UI's Key values. */
import type { Key } from "./ui.js";

/** Node's readline keypress event -> Key. */
export function fromReadline(str: string | undefined, key: { name?: string; ctrl?: boolean; sequence?: string } | undefined): Key {
  const name = key?.name;
  const ch = str !== undefined && str.length === 1 && str >= " " && !key?.ctrl ? str : undefined;
  return { name: name === "enter" ? "return" : name, ch, ctrl: key?.ctrl };
}

/**
 * A scripted session: comma-separated tokens. `esc`, `enter`, `up`, `down`, `bs` are keys; `text:hello world` types the text;
 * anything else of length 1 is that key. Used to drive the real client without a terminal (tests, recordings).
 */
export function parseScript(script: string): Key[] {
  const out: Key[] = [];
  for (const raw of script.split(",")) {
    const t = raw.trim();
    if (!t) continue;
    if (t === "esc") out.push({ name: "escape" });
    else if (t === "enter") out.push({ name: "return" });
    else if (t === "up" || t === "down") out.push({ name: t });
    else if (t === "bs") out.push({ name: "backspace" });
    else if (t.startsWith("text:")) for (const ch of t.slice(5)) out.push({ ch });
    else if (t.length === 1) out.push({ name: t, ch: t });
    else throw new Error(`unknown script token: ${t}`);
  }
  return out;
}
