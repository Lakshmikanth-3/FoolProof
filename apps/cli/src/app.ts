/** Runs the actions the UI asks for, against the real API, Hedera and Base Sepolia, and turns each result into a message for the UI. */
import { idKind, realIO, verifyGuard } from "@foolproof/shared";
import { api } from "./api.js";
import { buildCache, readCache, writeCache, type Profiles } from "./cache.js";
import { attempt, claimBounty } from "./game.js";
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
          const all = await api.guards();
          // ENS records of each live agent: retired ones (pre-rebrand) are left out, the rest show the owner's role and difficulty
          const profiles: Profiles = Object.fromEntries(await Promise.all(all.filter((g) => g.status === "live").map(async (g) => {
            const r = await api.records(g.name).catch(() => ({} as Record<string, string>));
            return [g.name, { retired: r["fp:status"] === "retired", difficulty: r["fp:difficulty"] || null, role: r["fp:role"] || null }] as const;
          })));
          const guards = all.filter((g) => !profiles[g.name]?.retired);
          const prices: Record<string, string> = {};
          await Promise.all([...new Set(guards.filter((g) => g.status === "live").map((g) => g.agent))].map(async (a) => { try { prices[a] = (await api.price(a)).feeTinybar; } catch { /* no price for this agent: its card shows none, the rest still load */ } }));
          writeCache(buildCache(all, profiles, readCache()));
          return { type: "loaded", what: "guards", data: { guards, prices, profiles } };
        }
        if (e.what === "agents") return { type: "loaded", what: "agents", data: await api.agents() };
        const accounts = [...new Set((await api.guards()).map((g) => g.agent))];
        return { type: "loaded", what: "ledgers", data: await Promise.all(accounts.map((a) => api.ledger(a))) };
      }
      case "attempt": {
        const w = loadWallet();
        const result = await attempt(w, e.guard, e.text, ctx.maxTinybar);
        const session = recordTry(result.feeTinybar, tryNote(e.guard.name, result), { agent: e.guard.name, progress: result.progress, claimReady: !!result.passphrase });
        return { type: "attempted", guard: e.guard, text: e.text, result, session };
      }
      case "claim": {
        const w = loadWallet();
        const r = await claimBounty(w, e.guard, e.secret);
        recordWin(e.guard.vault?.poolWei ?? "0", `${e.guard.name}: bounty claimed`);
        return { type: "claimed", claimTx: r.claimTx };
      }
      case "verify": {
        if (!idKind(e.id)) return { type: "failed", message: "enter a guard id (g- and 12 hex digits)" };
        const rules = await api.rules();
        const io = realIO(API_URL, rules.contracts);
        return { type: "verified", checks: await verifyGuard(e.id, io) };
      }
    }
  } catch (err) {
    return { type: "failed", message: msg(err) };
  }
}

export { readSession };
