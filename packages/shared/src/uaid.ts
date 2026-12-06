import { sha384 } from "@noble/hashes/sha2";

/**
 * HCS-14 Universal Agent ID (AID target, https://hol.org/docs/standards/hcs-14, draft): the id is the Base58 SHA-384
 * of the canonical JSON of six fields. It is derived, not registered, so anyone can recompute it from the agent's
 * public facts: its ENS name, its version, the protocol it is reached over and its own Hedera account.
 */
export interface UaidInput { registry: string; name: string; version: string; protocol: string; nativeId: string; skills: number[] }

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export function base58(bytes: Uint8Array): string {
  let n = 0n;
  for (const b of bytes) n = (n << 8n) | BigInt(b);
  let out = "";
  while (n > 0n) { out = B58[Number(n % 58n)] + out; n /= 58n; }
  for (const b of bytes) { if (b !== 0) break; out = "1" + out; }
  return out;
}

/** Canonical JSON per the spec: registry and protocol lowercased, strings trimmed, skills ascending, keys sorted. */
export function uaidCanonical(i: UaidInput): string {
  for (const k of ["registry", "name", "version", "protocol", "nativeId"] as const) if (!i[k]?.trim()) throw new Error(`HCS-14: ${k} is required`);
  const o = { name: i.name.trim(), nativeId: i.nativeId.trim(), protocol: i.protocol.trim().toLowerCase(), registry: i.registry.trim().toLowerCase(), skills: [...i.skills].sort((a, b) => a - b), version: i.version.trim() };
  return JSON.stringify(o);   // keys above are already in lexicographic order
}

export function uaid(i: UaidInput, uid = "0"): string {
  const id = base58(sha384(new TextEncoder().encode(uaidCanonical(i))));
  return `uaid:aid:${id};uid=${uid};registry=${i.registry.trim().toLowerCase()};proto=${i.protocol.trim().toLowerCase()};nativeId=${i.nativeId.trim()}`;
}

/** The UAID of a FoolProof agent: reached over MCP, its native id is its own Hedera testnet account. */
export const foolproofUaid = (ensName: string, version: string, hederaAccount: string): string =>
  uaid({ registry: "foolproof", name: ensName, version, protocol: "mcp", nativeId: `hedera:testnet:${hederaAccount}`, skills: [] });
