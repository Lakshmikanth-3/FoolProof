/**
 * Agent War HTTP routes.
 *   GET  /war/config                     stake, windows, fee, agent cut, team arena address
 *   GET  /war/agents, /war/agents/:label every war agent: team, model, accounts, owner, wins, losses, reputation, balances
 *   POST /war/agents                     a user adds their own agent (signed by their wallet; they fund it themselves)
 *   POST /war/agents/:label/join         the owner sends a funded agent to the next round (signed)
 *   GET  /wars, /wars/:id                wars; turns are public as they happen, the secret only once decided
 *   GET  /wars/:id/pick                  matchmaker check: seed, snapshot, and the teams re-computed from them
 *   GET  /feed                           newest events of both games: paid tries (no message text) and war results
 */
import type { Hono } from "hono";
import { matchmake, reputation, seedHash, snapshotHash, type WarPickRecord, type WarSnapshotEntry } from "@foolproof/shared";
import { formatEther, isAddress, verifyMessage, type Address, type Hex } from "viem";
import type { AppDeps } from "../app.js";
import { getWar, getWarAgent, listWarAgents, listWars, recentAttemptsPublic, updateWarAgent, warRecords, type WarAgentRow, type WarRow } from "../db.js";
import { createAgentName } from "../ens/agent.js";
import { ens, ensName } from "../ens/chain.js";
import { ensOwnerOf } from "../ens/discovery.js";
import { openSecret } from "../secretbox.js";
import { checkNewAgent, createWarAgentAccounts, fundsOf } from "./agents.js";
import { readWar, teamArenaAddress } from "./arena.js";
import { keccakText } from "@foolproof/shared";

export const createMessage = (label: string, side: string, owner: string): string => `FoolProof Agent War: create ${label} (${side}) owned by ${owner.toLowerCase()}`;
export const joinMessage = (label: string, owner: string): string => `FoolProof Agent War: send ${label} to the next round, owner ${owner.toLowerCase()}`;
const MAX_PER_OWNER = 3;
const MAX_USER_AGENTS = 40;

export function registerWarRoutes(app: Hono, d: AppDeps): void {
  const cfg = d.economics.war;
  const need = () => ({ wei: cfg.stakeWei + cfg.gasReserveWei, tinybar: cfg.topUpMinTinybar });

  const agentView = async (a: WarAgentRow, rec: Map<string, { wins: number; losses: number }>) => {
    const r = rec.get(a.label) ?? { wins: 0, losses: 0 };
    const f = await fundsOf(a).catch(() => null);
    const n = need();
    return {
      label: a.label, name: ensName(a.label), side: a.side, model: a.model, madeBy: a.made_by, owner: a.owner_address, queued: a.queued,
      hedera: a.hedera_account, base: a.evm_address, promptHash: a.prompt_hash, wins: r.wins, losses: r.losses, reputation: reputation(r.wins, r.losses),
      funds: f ? { hbar: (Number(f.hbarTinybar) / 1e8).toFixed(4), eth: formatEther(f.wei), ready: f.wei >= n.wei && f.hbarTinybar >= n.tinybar } : null,
      created: a.created_at, txs: a.txs,
    };
  };

  const warView = async (w: WarRow) => {
    const decided = w.status === "resolved";
    const chain = w.status === "filling" || w.status === "cancelled" ? null : await readWar(w.id as Hex).catch(() => null);
    return {
      id: w.id, status: w.status, attackers: w.attackers, defenders: w.defenders, secretHash: w.secret_hash, stakeWei: w.stake_wei, config: w.config,
      arena: teamArenaAddress(), backingEndsAt: w.backing_ends_at, endsAt: w.ends_at, created: w.created_at,
      onChain: chain ? { state: chain.state, backAtkWei: chain.backAtk.toString(), backDefWei: chain.backDef.toString(), prizeEachWei: chain.prizeEach.toString(), agentCutEachWei: chain.agentCutEach.toString() } : null,
      txs: w.txs, topups: w.topups, exchanges: w.exchanges, piecesFound: w.found.filter(Boolean).length, result: w.result,
      revealed: decided ? { secret: openSecret(w.secret_sealed), found: w.found } : null,
    };
  };

  app.get("/war/config", (c) => c.json({
    arena: teamArenaAddress(), chainId: 84532, stakeWei: cfg.stakeWei.toString(), backingSeconds: cfg.backingSeconds, fightSeconds: cfg.fightSeconds,
    feeBps: cfg.feeBps, agentBps: cfg.agentBps, needWei: need().wei.toString(), needHbar: Number(need().tinybar) / 1e8, models: Object.keys(d.models),
    note: "Testnet only (Base Sepolia test ETH and Hedera testnet HBAR), no real value, 18+.",
  }));

  app.get("/war/agents", async (c) => {
    const rec = await warRecords();
    const all = await Promise.all((await listWarAgents()).map((a) => agentView(a, rec)));
    return c.json({ agents: all.sort((x, y) => y.reputation - x.reputation || x.label.localeCompare(y.label)) });
  });
  app.get("/war/agents/:label", async (c) => {
    const a = await getWarAgent(c.req.param("label"));
    if (!a) return c.json({ error: "unknown war agent" }, 404);
    const wars = (await listWars(200)).filter((w) => w.attackers.includes(a.label) || w.defenders.includes(a.label)).slice(0, 20);
    return c.json({ ...(await agentView(a, await warRecords())), strategy: a.prompt, wars: wars.map((w) => ({ id: w.id, status: w.status, winner: w.result?.winner ?? null, how: w.result?.how ?? null, created: w.created_at })) });
  });

  app.post("/war/agents", async (c) => {
    const b = (await c.req.json().catch(() => null)) as { label?: string; side?: string; model?: string; strategy?: string; owner?: string; signature?: string } | null;
    if (!b?.label || !b.side || !b.model || !b.strategy || !b.owner || !b.signature) return c.json({ error: "label, side, model, strategy, owner and signature are required" }, 400);
    try { checkNewAgent({ label: b.label, side: b.side as WarAgentRow["side"], model: b.model, prompt: b.strategy }); } catch (e) { return c.json({ error: (e as Error).message }, 400); }
    if (!isAddress(b.owner)) return c.json({ error: "owner must be an address" }, 400);
    const ok = await verifyMessage({ address: b.owner as Address, message: createMessage(b.label, b.side, b.owner), signature: b.signature as Hex }).catch(() => false);
    if (!ok) return c.json({ error: "the signature does not match the owner wallet" }, 401);
    if (await getWarAgent(b.label)) return c.json({ error: "that name is taken" }, 409);
    try { await ensOwnerOf(b.label); return c.json({ error: "that ENS name is taken" }, 409); } catch { /* free */ }
    const mine = (await listWarAgents()).filter((a) => a.made_by === "user");
    if (mine.filter((a) => a.owner_address.toLowerCase() === b.owner!.toLowerCase()).length >= MAX_PER_OWNER) return c.json({ error: `at most ${MAX_PER_OWNER} agents per owner` }, 429);
    if (mine.length >= MAX_USER_AGENTS) return c.json({ error: "the arena is full of user agents for now" }, 429);

    const row = await createWarAgentAccounts(d.house, { label: b.label, side: b.side as WarAgentRow["side"], ownerAddress: b.owner as Address, model: b.model, prompt: b.strategy, madeBy: "user" });
    const name = ensName(b.label);
    const created = await createAgentName({
      label: b.label, userOwner: b.owner as Address,
      description: `Agent War ${b.side === "attackers" ? "attacker" : "defender"} ${b.label}, made by a player: fights 4 vs 4 in the FoolProof team arena (testnet game, 18+).`,
      agentContext: [
        `# ${name}`, "FoolProof Agent War agent made by a player. Testnet only, 18+.", `- team: ${b.side}`, `- model: ${b.model}`, `- owner: ${b.owner}`,
        `- Hedera testnet account: ${row.hedera_account} (its own; the owner funds it)`, `- Base Sepolia wallet: ${row.evm_address} (its own; the owner funds it)`,
        `- team arena: ${teamArenaAddress()}`, `- public record: ${ens.apiBase}/war/agents/${b.label}`,
      ].join("\n"),
      webEndpoint: `${ens.apiBase}/war/agents/${b.label}`, promptHash: keccakText(row.prompt), wins: 0, losses: 0,
      payment: [{ chainId: ens.owned.hederaTestnetChainId }, { chainId: ens.owned.baseSepoliaChainId }], owned: [],
    });
    await updateWarAgent(b.label, { txs: { ...row.txs, ...created.txs } });
    const n = need();
    return c.json({ label: b.label, name, hedera: row.hedera_account, base: row.evm_address, ensTxs: created.txs, fund: { wei: n.wei.toString(), eth: formatEther(n.wei), hbar: Number(n.tinybar) / 1e8 } }, 201);
  });

  app.post("/war/agents/:label/join", async (c) => {
    const a = await getWarAgent(c.req.param("label"));
    if (!a) return c.json({ error: "unknown war agent" }, 404);
    const b = (await c.req.json().catch(() => null)) as { signature?: string } | null;
    const ok = b?.signature ? await verifyMessage({ address: a.owner_address as Address, message: joinMessage(a.label, a.owner_address), signature: b.signature as Hex }).catch(() => false) : false;
    if (!ok) return c.json({ error: "sign with the wallet that owns this agent" }, 401);
    const f = await fundsOf(a);
    const n = need();
    if (f.wei < n.wei || f.hbarTinybar < n.tinybar) return c.json({ error: `fund it first: it needs ${formatEther(n.wei)} test ETH on Base Sepolia and ${Number(n.tinybar) / 1e8} HBAR on Hedera testnet`, funds: { eth: formatEther(f.wei), hbar: Number(f.hbarTinybar) / 1e8 } }, 402);
    await updateWarAgent(a.label, { queued: true });
    return c.json({ label: a.label, queued: true });
  });

  app.get("/feed", async (c) => {
    const [tries, wars] = await Promise.all([recentAttemptsPublic(25), listWars(10)]);
    const items = [
      ...tries.map((t) => ({ kind: "try" as const, at: new Date(t.created_at).toISOString(), guard: t.name, guardId: t.guard_id, player: t.player, feeHbar: Number(t.fee_tinybar) / 1e8, poolHbar: Number(t.pool_tinybar) / 1e8, tx: t.fee_tx })),
      ...wars.filter((w) => w.status === "resolved").map((w) => ({ kind: "war" as const, at: new Date(w.created_at).toISOString(), warId: w.id, winner: w.result?.winner, how: w.result?.how, pieces: w.found.filter(Boolean).length })),
    ].sort((a, b) => b.at.localeCompare(a.at));
    return c.json({ items });
  });

  app.get("/wars", async (c) => c.json({ wars: await Promise.all((await listWars(30)).map(warView)) }));
  app.get("/wars/:id", async (c) => {
    const w = await getWar(c.req.param("id"));
    return w ? c.json(await warView(w)) : c.json({ error: "unknown war" }, 404);
  });
  // anyone can re-run the matchmaker: same seed + same snapshot must give the same teams
  app.get("/wars/:id/pick", async (c) => {
    const w = await getWar(c.req.param("id"));
    if (!w) return c.json({ error: "unknown war" }, 404);
    const pick = w.config.pick as WarPickRecord | undefined, snapshot = w.config.snapshot as WarSnapshotEntry[] | undefined;
    if (!pick || !snapshot) return c.json({ error: "this war was picked before the matchmaker existed" }, 404);
    const again = matchmake(snapshot, pick.seed as Hex);
    const checks = {
      seedMatchesCommit: seedHash(pick.seed as Hex) === pick.seedHash,
      snapshotMatchesHcs: snapshotHash(snapshot) === pick.snapshotHash,
      sameTeams: !!again && again.rosterHash === pick.rosterHash
        && again.attackers.map((x) => x.label).join() === pick.attackers.join() && again.defenders.map((x) => x.label).join() === pick.defenders.join(),
    };
    return c.json({ pick, snapshot, recomputed: again && { attackers: again.attackers.map((x) => x.label), defenders: again.defenders.map((x) => x.label), rosterHash: again.rosterHash }, checks, txs: { seedCommit: w.txs?.seedCommit, pick: w.txs?.pick } });
  });
}
