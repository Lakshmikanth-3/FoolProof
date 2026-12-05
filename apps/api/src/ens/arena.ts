/**
 * Arena-side ENS operations (the arena key may be on the server: it can write fp:* and register or unregister
 * subnames, and nothing else; owners and agents cannot write fp:*).
 *  - syncReputation: writes the guard's verifiable counters to its ENS name (only values that changed)
 *  - pruneAgent: archives the records to HCS, then unregisters the name. Allowed only when the on-chain rule is met.
 */
import { ARENA_KEYS, poolToHbar, reputationRecords, shouldPrune, type EnsPruneRecord } from "@foolproof/shared";
import { encodeFunctionData, type Hex } from "viem";
import type { AppDeps } from "../app.js";
import { weiPerHbar, readBounty } from "../base/vault.js";
import { attemptsFor, fighterRecord, getFighter, getGuard, getWarAgent, warRecords } from "../db.js";
import { submitJson } from "../hcs.js";
import { ens, ensName, ensPublic, etherscanTx, registryAbi, sendFrom } from "./chain.js";
import { listNames, parentRegistry } from "./discovery.js";
import { multicallData, readText, resolverOf, sendResolver, setTextCall } from "./records.js";

export class EnsRefused extends Error {}

export async function readReputation(name: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const k of ARENA_KEYS) {
    const v = await readText(name, k);
    if (v) out[k] = v;
  }
  return out;
}

/** The guard's counters, from sources the arena can verify: attempt rows, the vault bounty and the committed prompt hash. */
export async function syncReputation(guardId: string): Promise<{ name: string; written: Record<string, string>; tx: string | null; unchanged: boolean }> {
  const g = await getGuard(guardId);
  if (!g) throw new EnsRefused(`unknown guard ${guardId}`);
  const name = ensName(g.name);
  if (!(await listNames()).some((n) => n.name === name)) throw new EnsRefused(`${name} is not registered`);
  const attempts = await attemptsFor(guardId);
  const chain = g.vault ? await readBounty(guardId) : null;
  // a vault bounty that settled while the round is still live means a player claimed it: the guard was fooled
  const fooled = chain && chain.settled && g.status === "live" ? 1 : 0;
  const bountyHbar = chain ? poolToHbar(chain.poolWei, weiPerHbar()) : "0";
  const want = reputationRecords({ survived: attempts.length, fooled, bountyHbar, promptHash: g.prompt_hash as Hex });
  const have = await readReputation(name);
  const changed = Object.entries(want).filter(([k, v]) => have[k] !== v);
  if (changed.length === 0) return { name, written: {}, tx: null, unchanged: true };
  const resolver = await resolverOf(name);
  const r = await sendResolver("arena", resolver, multicallData(changed.map(([k, v]) => setTextCall(name, k, v))));
  return { name, written: Object.fromEntries(changed), tx: r.url, unchanged: false };
}

/** Archive on HCS, then unregister. The rule (fp:fooled >= limit) is read from the name's own records on chain. */
export async function pruneAgent(d: AppDeps, label: string, reason: string, override?: string): Promise<{ name: string; archiveSeq: string; tx: string }> {
  const name = ensName(label);
  const listed = (await listNames()).find((n) => n.name === name);
  if (!listed) throw new EnsRefused(`${name} is not registered`);
  const records = await readReputation(name);
  // `override` is for operator scripts only (the HTTP route never passes it) and is written into the HCS archive
  if (!override && !shouldPrune({ fooled: Number(records["fp:fooled"] ?? "0") }, ens.rules.fooledLimit)) {
    throw new EnsRefused(`${name} has fp:fooled=${records["fp:fooled"] ?? "0"}; it is pruned only at ${ens.rules.fooledLimit} or more`);
  }
  const rec: EnsPruneRecord = { v: 1, type: "ens-prune", name, reason: override ? `operator override: ${override}` : reason, records, ts: new Date().toISOString() };
  const archived = await submitJson(d.houseClient, d.topics.results, rec);
  const registry = await parentRegistry();
  const hash = await sendFrom("arena", registry, encodeFunctionData({ abi: registryAbi, functionName: "unregister", args: [listed.tokenId] }));
  const receipt = await ensPublic().waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`unregister reverted: ${etherscanTx(hash)}`);
  return { name, archiveSeq: archived.sequence, tx: etherscanTx(hash) };
}

/** A fighter's wins and losses, counted from resolved fights, written by the arena to its ENS name (changed values only). */
export async function syncFighterReputation(label: string): Promise<{ name: string; written: Record<string, string>; tx: string | null; unchanged: boolean }> {
  const fighter = await getFighter(label);
  if (!fighter) throw new EnsRefused(`unknown fighter ${label}`);
  const name = ensName(label);
  if (!(await listNames()).some((n) => n.name === name)) throw new EnsRefused(`${name} is not registered`);
  const { wins, losses } = await fighterRecord(label);
  const want = reputationRecords({ wins, losses, promptHash: fighter.prompt_hash as Hex });
  const have = await readReputation(name);
  const changed = Object.entries(want).filter(([k, v]) => have[k] !== v);
  if (changed.length === 0) return { name, written: {}, tx: null, unchanged: true };
  const r = await sendResolver("arena", await resolverOf(name), multicallData(changed.map(([k, v]) => setTextCall(name, k, v))));
  return { name, written: Object.fromEntries(changed), tx: r.url, unchanged: false };
}

/** Writes a war agent's wins and losses (counted from resolved wars) to its ENS name, by the arena role. Only changed keys. */
export async function syncWarReputation(label: string): Promise<{ name: string; written: Record<string, string>; tx: string | null; unchanged: boolean }> {
  const agent = await getWarAgent(label);
  if (!agent) throw new EnsRefused(`unknown war agent ${label}`);
  const name = ensName(label);
  if (!(await listNames()).some((n) => n.name === name)) throw new EnsRefused(`${name} is not registered`);
  const { wins, losses } = (await warRecords()).get(label) ?? { wins: 0, losses: 0 };
  const want = reputationRecords({ wins, losses, promptHash: agent.prompt_hash as Hex });
  const have = await readReputation(name);
  const changed = Object.entries(want).filter(([k, v]) => have[k] !== v);
  if (changed.length === 0) return { name, written: {}, tx: null, unchanged: true };
  const r = await sendResolver("arena", await resolverOf(name), multicallData(changed.map(([k, v]) => setTextCall(name, k, v))));
  return { name, written: Object.fromEntries(changed), tx: r.url, unchanged: false };
}
