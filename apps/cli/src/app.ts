/** Runs the actions the UI asks for, against the real API, Hedera and Base Sepolia, and turns each result into a message for the UI. */
import { idKind, realIO, verifyFight, verifyGuard } from "@foolproof/shared";
import { api } from "./api.js";
import { buildCache, writeCache } from "./cache.js";
import { attempt, backFight, claimBounty } from "./game.js";
import { API_URL } from "./paths.js";
import { readSession, recordTry, recordWin, tryNote } from "./session.js";
import type { Effect, Msg } from "./ui.js";
import { loadWallet } from "./wallet.js";

const msg = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export async function runEffect(e: Effect, ctx: { maxTinybar: bigint }): Promise<Msg | null> {
  try {
    switch (e.type) {
      case "quit": return null;
      case "load": {
        if (e.what === "guards") {
          const guards = await api.guards();
          const prices: Record<string, string> = {};
          await Promise.all([...new Set(guards.filter((g) => g.status === "live").map((g) => g.agent))].map(async (a) => { prices[a] = (await api.price(a)).feeTinybar; }));
          writeCache(buildCache(guards, await api.fights()));
          return { type: "loaded", what: "guards", data: { guards, prices } };
        }
        if (e.what === "fights") {
          const fights = await api.fights();
          return { type: "loaded", what: "fights", data: fights };
        }
        if (e.what === "agents") return { type: "loaded", what: "agents", data: await api.agents() };
        const [guards, fighters] = await Promise.all([api.guards(), api.fighters()]);
        const accounts = [...new Set([...guards.map((g) => g.agent), ...fighters.map((f) => f.hederaAgent)])];
        return { type: "loaded", what: "ledgers", data: await Promise.all(accounts.map((a) => api.ledger(a))) };
      }
      case "attempt": {
        const w = loadWallet();
        const result = await attempt(w, e.guard, e.text, ctx.maxTinybar);
        const session = recordTry(result.feeTinybar, tryNote(e.guard.name, result), { agent: e.guard.name, progress: result.progress, claimReady: !!result.passphrase });
        return { type: "attempted", guard: e.guard, text: e.text, result, session };
      }
      case "back": {
        const url = await backFight(loadWallet(), e.fight, e.side, e.eth);
        return { type: "backed", url };
      }
      case "claim": {
        const w = loadWallet();
        const r = await claimBounty(w, e.guard, e.secret);
        recordWin(e.guard.vault?.poolWei ?? "0", `${e.guard.name}: bounty claimed`);
        return { type: "claimed", claimTx: r.claimTx };
      }
      case "verify": {
        const kind = idKind(e.id);
        if (!kind) return { type: "failed", message: "enter a guard id (g- and 12 hex digits) or a fight id (0x and 64 hex digits)" };
        const rules = await api.rules();
        const io = realIO(API_URL, rules.contracts);
        return { type: "verified", checks: kind === "guard" ? await verifyGuard(e.id, io) : await verifyFight(e.id, io) };
      }
    }
  } catch (err) {
    return { type: "failed", message: msg(err) };
  }
}

export { readSession };
