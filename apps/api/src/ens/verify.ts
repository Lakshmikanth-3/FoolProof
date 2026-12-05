/**
 * Client-side verification of an agent name against the ENS standards, from on-chain records only.
 *  - ENSIP-25: agent-registration[<registry>][<id>] must be non-empty, and the ERC-8004 entry must be owned by the name's owner
 *  - ENSIP-28: every listed account needs a proof whose EIP-712 signature recovers to it (accounts with contract code are reported
 *    as "unsupported here": they need an ERC-1271 call on their own chain)
 *  - ENSIP-31: the payment-preference record parses as ERC-7930 entries
 */
import { accountProofKey, accountsKey, agentRegistrationKey, consentExpiryValid, consentTypedData, KEY_PAYMENT_PREFERENCE } from "@foolproof/shared";
import { decodeAbiParameters, namehash, recoverTypedDataAddress, type Address, type Hex } from "viem";
import { ens, ensPublic } from "./chain.js";
import { readData, readText } from "./records.js";

export interface AccountCheck { chainId: number; account: Address; ok: boolean; why: string }

export async function verifyOwnedAccounts(name: string, chainId: number): Promise<AccountCheck[]> {
  const listing = await readData(name, accountsKey(chainId));
  if (listing === "0x") return [];
  if ((listing.length - 2) % 64 !== 0) throw new Error(`accounts[${chainId}] is not whole 32-byte words`);
  const accounts: Address[] = [];
  for (let i = 2; i < listing.length; i += 64) accounts.push(`0x${listing.slice(i + 24, i + 64)}` as Address);
  const node = namehash(name);
  const now = BigInt(Math.floor(Date.now() / 1000));
  const out: AccountCheck[] = [];
  for (const account of accounts) {
    const proof = await readData(name, accountProofKey(chainId, account));
    if (proof === "0x") { out.push({ chainId, account, ok: false, why: "no proof record" }); continue; }
    const [expiresAt, signature] = decodeAbiParameters([{ type: "uint256" }, { type: "bytes" }], proof) as [bigint, Hex];
    if (signature === "0x") { out.push({ chainId, account, ok: false, why: "empty signature" }); continue; }
    if (!consentExpiryValid(expiresAt, now)) { out.push({ chainId, account, ok: false, why: "proof expired or valid for more than two years" }); continue; }
    const recovered = await recoverTypedDataAddress({ ...consentTypedData({ ensChainId: ens.chainId, node, accountChainId: chainId, account, expiresAt }), signature });
    out.push({ chainId, account, ok: recovered.toLowerCase() === account.toLowerCase(), why: recovered.toLowerCase() === account.toLowerCase() ? "signature recovers to the account" : `signature recovers to ${recovered}` });
  }
  return out;
}

/**
 * ENSIP-25 both ways: the name's agent-registration record must be non-empty, and the ERC-8004 entry must be owned by the
 * name's owner (`nameOwner`, from the ENS registry). Without `nameOwner` only the record is checked.
 */
export async function verifyRegistryLink(name: string, agentId: bigint, nameOwner?: Address): Promise<{ ok: boolean; key: string; agentId: string; registryOwner: Address; why: string }> {
  const key = agentRegistrationKey(ens.agentRegistry.chainId, ens.agentRegistry.identityRegistry, agentId);
  const value = await readText(name, key);
  const registryOwner = (await ensPublic().readContract({ address: ens.agentRegistry.identityRegistry, abi: [{ type: "function", name: "ownerOf", stateMutability: "view", inputs: [{ name: "tokenId", type: "uint256" }], outputs: [{ type: "address" }] }], functionName: "ownerOf", args: [agentId] } as never)) as Address;
  if (!value) return { ok: false, key, agentId: agentId.toString(), registryOwner, why: "agent-registration record is empty" };
  if (nameOwner && nameOwner.toLowerCase() !== registryOwner.toLowerCase()) return { ok: false, key, agentId: agentId.toString(), registryOwner, why: `registry entry is owned by ${registryOwner}, the name by ${nameOwner}` };
  return { ok: true, key, agentId: agentId.toString(), registryOwner, why: nameOwner ? "record set and the same owner holds the name and the registry entry" : "record set" };
}

/** ENSIP-26: the agent-context and agent-endpoint records (mcp, a2a, web) that are set. */
export async function readAgentRecords(name: string): Promise<{ context: string; endpoints: Record<string, string> }> {
  const [context, mcp, a2a, web] = await Promise.all(["agent-context", "agent-endpoint[mcp]", "agent-endpoint[a2a]", "agent-endpoint[web]"].map((k) => readText(name, k)));
  const endpoints = Object.fromEntries(Object.entries({ mcp, a2a, web }).filter(([, v]) => v));
  return { context, endpoints };
}

/** Parses an ENSIP-31 record into ERC-7930 entries; throws if any entry is malformed (the whole record is then ignored). */
export function parsePaymentPreference(record: Hex): { chainId: bigint; token: Address | null }[] {
  const hex = record.slice(2);
  const out: { chainId: bigint; token: Address | null }[] = [];
  let i = 0;
  while (i < hex.length) {
    if (hex.slice(i, i + 8) !== "00010000") throw new Error("not an ERC-7930 v1 EIP-155 entry");
    const refLen = parseInt(hex.slice(i + 8, i + 10), 16);
    const chainId = BigInt(`0x${hex.slice(i + 10, i + 10 + refLen * 2)}`);
    const addrLen = parseInt(hex.slice(i + 10 + refLen * 2, i + 12 + refLen * 2), 16);
    const start = i + 12 + refLen * 2;
    if (start + addrLen * 2 > hex.length) throw new Error("truncated ERC-7930 entry");
    out.push({ chainId, token: addrLen === 0 ? null : (`0x${hex.slice(start, start + addrLen * 2)}` as Address) });
    i = start + addrLen * 2;
  }
  return out;
}

export async function readPaymentPreference(name: string) {
  return parsePaymentPreference(await readData(name, KEY_PAYMENT_PREFERENCE));
}
