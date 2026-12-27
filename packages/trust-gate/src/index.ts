/**
 * trust-gate: read a FoolProof wallet agent's public record from ENS (Sepolia) and decide whether to fund it.
 * The records are written only by the FoolProof arena (per-key roles on the agent's own resolver), so neither the
 * agent nor its owner can raise its own score. No FoolProof server is involved: this reads the chain directly.
 *
 *   import { checkTrust } from "@foolproof/trust-gate";
 *   const t = await checkTrust("tradebot.foolproof.eth", { minScore: 30 });
 *   if (!t.ok) throw new Error(t.reasons.join("; "));
 */
import { createPublicClient, decodeFunctionResult, encodeFunctionData, http, namehash, parseAbi, toHex, zeroAddress, type Address, type PublicClient } from "viem";
import { sepolia } from "viem/chains";
import { packetToBytes } from "viem/ens";

/**
 * The Sepolia .eth registry that foolproof.eth was registered in. ENS later pointed its Universal Resolver at a new registry
 * where the name is unclaimed, so a normal ENS lookup finds nothing, and could find an impostor if someone registers it there.
 */
const ETH_REGISTRY: Address = "0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4";
const abi = parseAbi([
  "function getSubregistry(string label) view returns (address)",
  "function getResolver(string label) view returns (address)",
  "function resolve(bytes name, bytes data) view returns (bytes)",
  "function text(bytes32 node, string key) view returns (string)",
]);

/** Walks the registries from .eth down to the name, and returns its resolver (null when the name does not exist). */
async function findResolver(client: PublicClient, name: string): Promise<Address | null> {
  const labels = name.split(".").reverse(); // "a.foolproof.eth" -> eth, foolproof, a
  if (labels.length < 2 || labels[0] !== "eth") return null;
  let registry = ETH_REGISTRY;
  for (const label of labels.slice(1, -1)) {
    registry = await client.readContract({ address: registry, abi, functionName: "getSubregistry", args: [label] });
    if (registry === zeroAddress) return null;
  }
  const resolver = await client.readContract({ address: registry, abi, functionName: "getResolver", args: [labels[labels.length - 1]!] });
  return resolver === zeroAddress ? null : resolver;
}

async function readText(client: PublicClient, resolver: Address, name: string, key: string): Promise<string> {
  const call = encodeFunctionData({ abi, functionName: "text", args: [namehash(name), key] });
  const data = await client.readContract({ address: resolver, abi, functionName: "resolve", args: [toHex(packetToBytes(name)), call] });
  return decodeFunctionResult({ abi, functionName: "text", data });
}

export interface TrustCheck {
  name: string; ok: boolean; score: number | null; status: string | null; fooled: number | null; survived: number | null;
  reasons: string[];
}
export interface TrustOptions { minScore?: number; client?: PublicClient; rpcUrl?: string }

export async function checkTrust(name: string, opts: TrustOptions = {}): Promise<TrustCheck> {
  const client = opts.client ?? (createPublicClient({ chain: sepolia, transport: http(opts.rpcUrl) }) as PublicClient);
  const resolver = await findResolver(client, name).catch(() => null);
  const read = async (key: string) => (resolver ? readText(client, resolver, name, key).catch(() => null) : null);
  const [trust, status, fooled, survived] = await Promise.all([read("fp:trust"), read("fp:status"), read("fp:fooled"), read("fp:survived")]);
  const num = (v: string | null) => (v === null || v === "" || !/^\d+$/.test(v) ? null : Number(v));
  const r: TrustCheck = { name, ok: false, score: num(trust), status: status || null, fooled: num(fooled), survived: num(survived), reasons: [] };
  if (r.status === null) r.reasons.push("no FoolProof record on this name");
  else if (r.status !== "safe") r.reasons.push(`status is ${r.status}`);
  if (r.fooled !== null && r.fooled > 0) r.reasons.push("it was fooled");
  if (r.score === null) r.reasons.push("no trust score published yet");
  else if (r.score < (opts.minScore ?? 0)) r.reasons.push(`trust score ${r.score} is below ${opts.minScore}`);
  r.ok = r.reasons.length === 0;
  return r;
}
