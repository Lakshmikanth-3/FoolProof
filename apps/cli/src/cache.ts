/** Public data for the Claude Code status line, refreshed by the client and by the plugin's prompt hook. Format: see plugin/scripts/lib.mjs. */
import fs from "node:fs";
import path from "node:path";
import { weiToHbar, type Guard } from "@foolproof/shared";
import { files } from "./paths.js";

export interface Cache {
  at: string;
  guards: { name: string; status: string; bountyHbar: string | null; roundEnds: string }[];
}

export function buildCache(guards: Guard[]): Cache {
  return {
    at: new Date().toISOString(),
    guards: guards.map((g) => ({ name: g.name, status: g.status, bountyHbar: g.vault?.poolWei ? weiToHbar(g.vault.poolWei, g.vault.rateWeiPerHbar) : null, roundEnds: g.roundEnds })),
  };
}

export function writeCache(c: Cache): void {
  fs.mkdirSync(path.dirname(files.cache), { recursive: true });
  fs.writeFileSync(files.cache, JSON.stringify(c, null, 2) + "\n");
}
