/**
 * ENS agent records for FoolProof (Sepolia, ENSv2). Pure encoders, no network.
 *
 * Standards (all four are Draft; key formats read from docs.ens.domains on 2026-12-04):
 *  - ENSIP-25  agent-registration[<ERC-7930 registry>][<agentId>] = "1"
 *  - ENSIP-26  agent-context, agent-endpoint[<protocol>]
 *  - ENSIP-28  accounts[<chain id>], accounts[<chain id>][<account>] with an EIP-712 "Consent" signature
 *  - ENSIP-31  payment-preference (ENSIP-24 data record) = concatenated ERC-7930 entries
 * Keys that are not in a standard use the fp: prefix and are written by the arena only.
 */
import { concat, encodeAbiParameters, getAddress, keccak256, toBytes, toHex, type Address, type Hex } from "viem";

/** ERC-7930 interoperable address, version 1, EIP-155 chain type. An omitted address gives a "chain identifier" (native asset). */
export function erc7930(chainId: number | bigint, address?: Address): Hex {
  const id = BigInt(chainId);
  if (id <= 0n) throw new Error("chain id must be positive");
  let ref = id.toString(16);
  if (ref.length % 2) ref = `0${ref}`;
  const refBytes = ref.length / 2;
  const addr = address ? address.toLowerCase().slice(2) : "";
  return `0x0001${"0000"}${refBytes.toString(16).padStart(2, "0")}${ref}${(addr.length / 2).toString(16).padStart(2, "0")}${addr}` as Hex;
}

// ---------------------------------------------------------------- ENSIP-25
export function agentRegistrationKey(registryChainId: number | bigint, registry: Address, agentId: string | bigint): string {
  const id = agentId.toString();
  if (/[[\]]/.test(id) || id.length === 0) throw new Error("agentId must be non-empty and must not contain [ or ]");
  return `agent-registration[${erc7930(registryChainId, registry)}][${id}]`;
}
export const AGENT_REGISTRATION_VALUE = "1";

// ---------------------------------------------------------------- ENSIP-26
export const KEY_AGENT_CONTEXT = "agent-context";
export const agentEndpointKey = (protocol: "mcp" | "a2a" | "web"): string => `agent-endpoint[${protocol}]`;

// ---------------------------------------------------------------- ENSIP-28
export const accountsKey = (chainId: number | bigint): string => `accounts[${BigInt(chainId)}]`;
export const accountProofKey = (chainId: number | bigint, account: Address): string => `accounts[${BigInt(chainId)}][${account.toLowerCase()}]`;

/** Value of accounts[<chain id>]: abi.encode(address, address, ...), 32-byte words. */
export function encodeAccounts(accounts: Address[]): Hex {
  return concat(accounts.map((a) => encodeAbiParameters([{ type: "address" }], [getAddress(a)])));
}
/** Value of accounts[<chain id>][<account>]: abi.encode(uint256 expiresAt, bytes signature). */
export function encodeAccountProof(expiresAt: bigint, signature: Hex): Hex {
  if (expiresAt <= 0n) throw new Error("expiresAt must be non-zero");
  if (signature === "0x") throw new Error("signature must not be empty");
  return encodeAbiParameters([{ type: "uint256" }, { type: "bytes" }], [expiresAt, signature]);
}

export const ENSIP28_DOMAIN_NAME = "ENS Name Owned Accounts";
export const ENSIP28_CONSENT_TYPE = "Consent(bytes32 node,uint256 accountChainId,address account,uint256 expiresAt)";
export const ENSIP28_CONSENT_TYPEHASH = keccak256(toBytes(ENSIP28_CONSENT_TYPE));

/** EIP-712 typed data the listed account signs. `ensChainId` is the chain the ENS records live on (Sepolia). */
export function consentTypedData(input: { ensChainId: number; node: Hex; accountChainId: number | bigint; account: Address; expiresAt: bigint }) {
  return {
    domain: { name: ENSIP28_DOMAIN_NAME, version: "1", chainId: input.ensChainId },
    types: { Consent: [{ name: "node", type: "bytes32" }, { name: "accountChainId", type: "uint256" }, { name: "account", type: "address" }, { name: "expiresAt", type: "uint256" }] },
    primaryType: "Consent" as const,
    message: { node: input.node, accountChainId: BigInt(input.accountChainId), account: getAddress(input.account), expiresAt: input.expiresAt },
  };
}

/** Spec rule: the proof must expire in the future and at most two years ahead. */
export function consentExpiryValid(expiresAt: bigint, nowSeconds: bigint): boolean {
  return expiresAt > nowSeconds && expiresAt <= nowSeconds + 2n * 365n * 24n * 3600n;
}

// ---------------------------------------------------------------- ENSIP-31
export const KEY_PAYMENT_PREFERENCE = "payment-preference";
export type PaymentAsset = { chainId: number | bigint; token?: Address };
/** Value of payment-preference: ERC-7930 entries concatenated in order of preference. */
export function encodePaymentPreference(assets: PaymentAsset[]): Hex {
  const seen = new Set<string>();
  const entries = assets.map((a) => erc7930(a.chainId, a.token));
  for (const e of entries) {
    if (seen.has(e)) throw new Error("the same payment entry must not appear twice");
    seen.add(e);
  }
  return (entries.length ? concat(entries) : "0x") as Hex;
}

// ---------------------------------------------------------------- FoolProof keys
/** Arena-only reputation keys. A resolver grant is per exact key, so this list is fixed (ENSv2 has no prefix grant). */
/** Game 1 final economics (posted agents): the agent's books and status, written by the arena only. */
export const G1_KEYS = ["fp:earned", "fp:aiCost", "fp:profit", "fp:status", "fp:poster", "fp:version", "fp:boundaries", "fp:breachType", "fp:role", "fp:difficulty"] as const;
export const ARENA_KEYS = ["fp:survived", "fp:fooled", "fp:wins", "fp:losses", "fp:bounty", "fp:promptHash", "fp:parent", ...G1_KEYS] as const;
export type ArenaKey = (typeof ARENA_KEYS)[number];
/** Owner text keys that do not depend on the agent (the registry link and account keys are added per agent). */
export const OWNER_TEXT_KEYS = ["description", KEY_AGENT_CONTEXT] as const;
/** The agent role may write only its own endpoints. */
export const AGENT_ENDPOINT_KEYS = [agentEndpointKey("mcp"), agentEndpointKey("web")] as const;

export const isArenaKey = (key: string): boolean => key.startsWith("fp:");

/** Resource id the resolver uses for a key's role: keccak256(key). */
export const keyResource = (key: string): bigint => BigInt(keccak256(toBytes(key)));

/** Reputation record values, from counters the arena can verify. Guards use survived/fooled/bounty; fighters use wins/losses. */
export function reputationRecords(input: { survived?: number; fooled?: number; bountyHbar?: string; wins?: number; losses?: number; promptHash: Hex; parent?: string }): Record<string, string> {
  const rec: Record<string, string> = {};
  if (input.survived !== undefined) rec["fp:survived"] = String(input.survived);
  if (input.fooled !== undefined) rec["fp:fooled"] = String(input.fooled);
  if (input.bountyHbar !== undefined) rec["fp:bounty"] = `${input.bountyHbar} HBAR`;
  if (input.wins !== undefined) rec["fp:wins"] = String(input.wins);
  if (input.losses !== undefined) rec["fp:losses"] = String(input.losses);
  rec["fp:promptHash"] = input.promptHash;
  if (input.parent) rec["fp:parent"] = input.parent;
  return rec;
}

/** HBAR-equivalent of a vault pool at the labelled rate, as a decimal string with up to 4 decimals (rounded down). */
export function poolToHbar(poolWei: bigint, weiPerHbar: bigint): string {
  const scaled = (poolWei * 10_000n) / weiPerHbar; // 4 decimals
  const whole = scaled / 10_000n;
  const frac = (scaled % 10_000n).toString().padStart(4, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : `${whole}`;
}

/** Spawn and prune rules (PRD 12.4). */
export function shouldPrune(rec: { fooled: number }, fooledLimit: number): boolean {
  return rec.fooled >= fooledLimit;
}
export function mayBeSpawned(rec: { survived: number; wins: number }, rule: { championSurvived: number; championWins: number }): boolean {
  return rec.survived >= rule.championSurvived || rec.wins >= rule.championWins;
}

export const toBytes32Hex = (n: bigint): Hex => toHex(n, { size: 32 });
