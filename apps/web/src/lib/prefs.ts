"use client";
/** Player preferences kept in this browser: sound (off by default), volume, graphics quality, auto camera. Plus original synthesized game-show sounds (Web Audio, no files). */
import { useSyncExternalStore } from "react";

export type Quality = "low" | "medium" | "high";
export interface Prefs { sound: boolean; volume: number; quality: Quality; autoCamera: boolean; tourDone: boolean }
const KEY = "foolproof.prefs";

function defaults(): Prefs {
  const weak = typeof navigator !== "undefined" && ((navigator.hardwareConcurrency ?? 8) <= 4 || /Mobi/.test(navigator.userAgent));
  return { sound: false, volume: 0.5, quality: weak ? "low" : "medium", autoCamera: true, tourDone: false };
}
let current: Prefs | null = null;
const subs = new Set<() => void>();
function read(): Prefs {
  if (!current) {
    try { current = { ...defaults(), ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Prefs>) }; } catch { current = defaults(); }
  }
  return current;
}
export function setPrefs(p: Partial<Prefs>): void {
  current = { ...read(), ...p };
  localStorage.setItem(KEY, JSON.stringify(current));
  subs.forEach((f) => f());
}
const SERVER: Prefs = { sound: false, volume: 0.5, quality: "medium", autoCamera: true, tourDone: true };
export function usePrefs(): Prefs {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, read, () => SERVER);
}

// ---- sounds ----
export type Sfx = "click" | "coin" | "think" | "block" | "win" | "verify" | "tick" | "gate";
const NOTES: Record<Sfx, [number, number, OscillatorType][]> = {
  click: [[660, 0.05, "square"]],
  coin: [[988, 0.08, "square"], [1319, 0.25, "square"]],
  think: [[330, 0.12, "sine"], [392, 0.12, "sine"], [440, 0.12, "sine"]],
  block: [[220, 0.15, "sawtooth"], [165, 0.2, "sawtooth"]],
  win: [[523, 0.12, "triangle"], [659, 0.12, "triangle"], [784, 0.12, "triangle"], [1047, 0.4, "triangle"]],
  verify: [[784, 0.1, "sine"], [1175, 0.3, "sine"]],
  tick: [[880, 0.03, "square"]],
  gate: [[294, 0.2, "triangle"], [440, 0.3, "triangle"]],
};
let ctx: AudioContext | null = null;
export function play(s: Sfx): void {
  const p = read();
  if (!p.sound || typeof window === "undefined") return;
  ctx ??= new AudioContext();
  let t = ctx.currentTime;
  for (const [f, d, type] of NOTES[s]) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0.12 * p.volume, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + d);
    t += d * 0.9;
  }
}
