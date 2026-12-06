/**
 * Discovery (PRD 12.5): the agent list is built ONLY by reading the foolproof.eth subtree from chain data.
 *  1. the parent's subname registry is read from the ETHRegistry (not configured);
 *  2. Blockscout lists that registry's events (no block-range limit, which free node plans lack);
 *  3. each listed event is re-checked in the node's own transaction receipt (Blockscout is an index, not the authority);
 *  4. unregistered labels are dropped; each live name's records are read through the Universal Resolver.
 */
import { decodeEventLog, keccak256, toBytes, type Address, type Hex } from "viem";
import { ARENA_KEYS_LIST } from "./keys.js";
import { BLOCKSCOUT, ens, ensName, ensPublic, etherscanTx, registryAbi } from "./chain.js";
import { readText } from "./records.js";

export interface LiveName { label: string; name: string; tokenId: bigint; registeredTx: Hex }

export async function parentRegistry(): Promise<Address> {
  const r = (await ensPublic().readContract({ address: ens.contracts.ethRegistry, abi: registryAbi, functionName: "getSubregistry", args: [ens.parent] } as never)) as Address;
  if (/^0x0{40}$/.test(r)) throw new Error(`${ens.parent}.eth has no subname registry attached`);
  return r;
}

type BsLog = { transaction_hash: Hex; topics: (Hex | null)[]; data: Hex; index: number };

/** fetch with at most two retries on a dropped connection or a 5xx. Each retry is logged; a third failure throws. */
async function fetchRetry(url: string): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url);
      if (res.status < 500 || attempt >= 3) return res;
      console.warn(`[ens] ${url} answered ${res.status}; retry ${attempt} of 2`);
    } catch (e) {
      if (attempt >= 3) throw e;
      console.warn(`[ens] ${url} failed (${(e as Error).message}); retry ${attempt} of 2`);
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
}

async function registryLogs(registry: Address): Promise<BsLog[]> {
  const out: BsLog[] = [];
  let params = "";
  for (let page = 0; page < 20; page++) {
    const res = await fetchRetry(`${BLOCKSCOUT}/addresses/${registry}/logs${params}`);
    if (!res.ok) throw new Error(`Blockscout HTTP ${res.status} for ${registry}`);
    const body = (await res.json()) as { items?: BsLog[]; next_page_params?: Record<string, string | number> | null };
    out.push(...(body.items ?? []));
    if (!body.next_page_params) return out;
    params = "?" + new URLSearchParams(Object.entries(body.next_page_params).map(([k, v]) => [k, String(v)])).toString();
  }
  throw new Error("Blockscout returned more than 20 pages of registry logs; raise the page cap");
}

export async function listNames(): Promise<LiveName[]> {
  const registry = await parentRegistry();
  const items = (await registryLogs(registry)).reverse(); // oldest first
  const pub = ensPublic();
  const live = new Map<string, LiveName>(); // by labelHash
  // receipts are fetched together (one batched RPC request per 50) and then walked in order
  const receipts = await Promise.all([...new Set(items.map((it) => it.transaction_hash))].map(async (h) => [h, await pub.getTransactionReceipt({ hash: h })] as const));
  const receiptOf = new Map(receipts);
  for (const it of items) {
    const receipt = receiptOf.get(it.transaction_hash)!;
    // cast: the log type differs between local and Vercel's type check
    const nodeLogs = receipt.logs as unknown as { address: string; data: Hex; topics: [Hex, ...Hex[]] }[];
    const onNode = nodeLogs.find((l) => l.address.toLowerCase() === registry.toLowerCase() && l.data === it.data && l.topics[0] === it.topics[0]);
    if (!onNode) throw new Error(`Blockscout log not found in the node's receipt: ${etherscanTx(it.transaction_hash)}`);
    let ev;
    try { ev = decodeEventLog({ abi: registryAbi, data: onNode.data, topics: onNode.topics }); } catch { continue; } // other registry events
    if (ev.eventName === "LabelRegistered") {
      live.set(ev.args.labelHash, { label: ev.args.label, name: ensName(ev.args.label), tokenId: ev.args.tokenId, registeredTx: it.transaction_hash });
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
  const keys = ["description", "agent-endpoint[web]", "agent-endpoint[mcp]", ...ARENA_KEYS_LIST];
  const values = await Promise.all(keys.map((k) => readText(name, k).catch(() => "")));
  const records: Record<string, string> = {};
  keys.forEach((k, i) => { if (values[i]) records[k] = values[i]; });
  return records;
}

export const labelHashOf = (label: string): Hex => keccak256(toBytes(label));

/**
 * Polls the discovered set until `done(names)` holds. Blockscout indexes a new event some seconds after the block, and the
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
