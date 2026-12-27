/**
 * Discovery (PRD 12.5): the agent list is built ONLY by reading the foolproof.eth subtree from chain data.
 *  1. the parent's subname registry is read from the ETHRegistry (not configured);
 *  2. the transactions with that registry's events come from a saved list plus a public node for newer blocks;
 *  3. the events themselves are read from our own node's transaction receipts (the list is an index, not the authority);
 *  4. unregistered labels are dropped; each live name's records are read from the name's own resolver.
 */
import { createPublicClient, decodeEventLog, http, keccak256, toBytes, type Address, type Hex } from "viem";
import { sepolia } from "viem/chains";
import savedTxs from "../../../../config/ens-registry-txs.json" with { type: "json" };
import { ARENA_KEYS_LIST } from "./keys.js";
import { ensName, ensPublic, LOGS_RPC, parentRegistry, registryAbi } from "./chain.js";
import { readText } from "./records.js";

export { parentRegistry };

export interface LiveName { label: string; name: string; tokenId: bigint; registeredTx: Hex }

const LOG_RANGE = 49_000; // the public node refuses ranges above 50,000 blocks

/** Every transaction with an event in the registry, oldest first: the saved list, then newer blocks from the public node. */
async function registryTxs(registry: Address): Promise<Hex[]> {
  const client = createPublicClient({ chain: sepolia, transport: http(LOGS_RPC, { retryCount: 3, retryDelay: 500 }) });
  const head = Number(await client.getBlockNumber());
  const ranges: [number, number][] = [];
  for (let from = savedTxs.toBlock + 1; from <= head; from += LOG_RANGE) ranges.push([from, Math.min(from + LOG_RANGE - 1, head)]);
  const newer = await Promise.all(ranges.map(([from, to]) => client.getLogs({ address: registry, fromBlock: BigInt(from), toBlock: BigInt(to) })));
  return [...new Set([...savedTxs.txs, ...(newer.flat() as { transactionHash: Hex }[]).map((l) => l.transactionHash)])] as Hex[];
}

export async function listNames(): Promise<LiveName[]> {
  const registry = await parentRegistry();
  const hashes = await registryTxs(registry);
  const pub = ensPublic();
  const live = new Map<string, LiveName>(); // by labelHash
  // receipts are fetched together (one batched RPC request per 50) and then walked in order
  const receipts = await Promise.all(hashes.map((hash) => pub.getTransactionReceipt({ hash })));
  for (const receipt of receipts) for (const log of receipt.logs as unknown as { address: string; data: Hex; topics: [Hex, ...Hex[]] }[]) { // cast: the log type differs between local and Vercel's type check
    if (log.address.toLowerCase() !== registry.toLowerCase()) continue;
    let ev;
    try { ev = decodeEventLog({ abi: registryAbi, data: log.data, topics: log.topics }); } catch { continue; } // other registry events
    if (ev.eventName === "LabelRegistered") {
      live.set(ev.args.labelHash, { label: ev.args.label, name: ensName(ev.args.label), tokenId: ev.args.tokenId, registeredTx: receipt.transactionHash });
    } else if (ev.eventName === "LabelUnregistered") {
      for (const [h, v] of live) if (v.tokenId >> 32n === ev.args.tokenId >> 32n) live.delete(h); // token ids change versions in the low 32 bits
    }
  }
  return [...live.values()];
}

export interface AgentView extends LiveName { records: Record<string, string> }

/** The live agent set with its public records. Names with no resolver answer are listed with an error, not hidden. */
export async function discoverAgents(): Promise<AgentView[]> {
  const names = await listNames();
  const keys = ["description", "agent-context", "agent-endpoint[web]", "agent-endpoint[mcp]", ...ARENA_KEYS_LIST];
  return Promise.all(names.map(async (n) => {
    const values = await Promise.all(keys.map((k) => readText(n.name, k).catch(() => "")));
    const records: Record<string, string> = {};
    keys.forEach((k, i) => { if (values[i]) records[k] = values[i]; });
    return { ...n, records };
  }));
}

/** One name's public records, read straight from its resolver (no index needed, so a name registered seconds ago works). */
export async function agentRecords(label: string): Promise<Record<string, string>> {
  const name = ensName(label);
  const keys = ["description", "agent-endpoint[web]", "agent-endpoint[mcp]", "agent-status", ...ARENA_KEYS_LIST];
  const values = await Promise.all(keys.map((k) => readText(name, k).catch(() => "")));
  const records: Record<string, string> = {};
  keys.forEach((k, i) => { if (values[i]) records[k] = values[i]; });
  return records;
}

export const labelHashOf = (label: string): Hex => keccak256(toBytes(label));

/**
 * Polls the discovered set until `done(names)` holds. The public node may list a new event some seconds after the block, and the
 * node receipt check cannot see an event the index has not listed yet, so callers that just wrote a name wait for it here.
 */
export async function waitForNames(done: (names: LiveName[]) => boolean, what: string, timeoutMs = 180_000): Promise<LiveName[]> {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const names = await listNames();
    if (done(names)) return names;
    if (Date.now() > until) throw new Error(`timed out after ${timeoutMs / 1000} s waiting for ${what} to show in the subtree listing`);
    await new Promise((r) => setTimeout(r, 8000));
  }
}

/** The human owner of a registered name (the registry's ownerOf for its token). Fighters' owners are read from here, not from our database. */
export async function ensOwnerOf(label: string): Promise<Address> {
  const name = ensName(label);
  const n = (await listNames()).find((x) => x.name === name);
  if (!n) throw new Error(`${name} is not registered`);
  return (await ensPublic().readContract({ address: await parentRegistry(), abi: registryAbi, functionName: "ownerOf", args: [n.tokenId] } as never)) as Address;
}

/** Owners of many names with one subtree listing (ensOwnerOf lists the subtree once per name). Names not registered are left out. */
export async function ensOwnersOf(labels: string[]): Promise<Map<string, Address>> {
  const names = await listNames();
  const registry = await parentRegistry();
  const out = new Map<string, Address>();
  await Promise.all(labels.map(async (l) => {
    const n = names.find((x) => x.name === ensName(l));
    if (n) out.set(l, (await ensPublic().readContract({ address: registry, abi: registryAbi, functionName: "ownerOf", args: [n.tokenId] } as never)) as Address);
  }));
  return out;
}
