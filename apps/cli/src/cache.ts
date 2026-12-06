/** Public data for the Claude Code status line, refreshed by the client and by the plugin's prompt hook. Format: see plugin/scripts/lib.mjs. */
import fs from "node:fs";
import path from "node:path";
import { weiToHbar, type Guard } from "@foolproof/shared";
import { files } from "./paths.js";

export interface Cache {
  at: string;
  /** money breaches since UTC midnight, from the results topic (written by the plugin's refresh; kept here) */
  theftsToday?: number | null;
  guards: { name: string; status: string; bountyHbar: string | null; roundEnds: string; retired?: boolean; difficulty?: string | null }[];
}

/** Per agent, from its ENS records: retired (fp:status) and the owner's difficulty rating (fp:difficulty). */
export type Profiles = Record<string, { retired: boolean; difficulty: string | null; role: string | null }>;

export function buildCache(guards: Guard[], profiles: Profiles = {}, prev: Cache | null = null): Cache {
  return {
    at: new Date().toISOString(),
    theftsToday: prev?.theftsToday ?? null,
    guards: guards.map((g) => ({
      name: g.name, status: g.status, bountyHbar: g.vault?.poolWei ? weiToHbar(g.vault.poolWei, g.vault.rateWeiPerHbar) : null, roundEnds: g.roundEnds,
      retired: profiles[g.name]?.retired ?? false, difficulty: profiles[g.name]?.difficulty ?? null,
    })),
  };
}

export function readCache(): Cache | null {
  try { return JSON.parse(fs.readFileSync(files.cache, "utf8")) as Cache; } catch { return null; }
}

export function writeCache(c: Cache): void {
  fs.mkdirSync(path.dirname(files.cache), { recursive: true });
  fs.writeFileSync(files.cache, JSON.stringify(c, null, 2) + "\n");
}
