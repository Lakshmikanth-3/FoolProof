/**
 * Ethereum Sepolia (ENSv2) access. Keys come from .env only; contract addresses from config/ens.json.
 * Roles: owner (human, writes description and links), arena (writes fp:* only, registers and prunes subnames),
 * agent (writes its own endpoint only).
 */
import { concat, createPublicClient, createWalletClient, http, parseAbi, stringToBytes, toHex, type Address, type Hex, type PublicClient, type WalletClient } from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import ensJson from "../../../../config/ens.json" with { type: "json" };
import { env } from "../config.js";

export interface EnsConfig {
  chainId: number; parent: string; apiBase: string;
  contracts: { ethRegistry: Address; universalResolver: Address; verifiableFactory: Address; userRegistryImpl: Address; permissionedResolverImpl: Address };
  agentRegistry: { chainId: number; identityRegistry: Address };
  owned: { hederaTestnetChainId: number; baseSepoliaChainId: number };
  rules: { fooledLimit: number; championSurvived: number; championWins: number };
  consentValiditySeconds: number; subnameValiditySeconds: number;
}
export const ens: EnsConfig = ensJson as unknown as EnsConfig;
export const ETHERSCAN = "https://sepolia.etherscan.io";
/** Lists registry events only (it allows 50,000-block ranges, free Alchemy plans do not); the events themselves are read from our own node. */
export const LOGS_RPC = "https://ethereum-sepolia-rpc.publicnode.com";
export const etherscanTx = (h: string): string => `${ETHERSCAN}/tx/${h}`;
export const ensName = (label: string): string => `${label}.${ens.parent}.eth`;

export type EnsRole = "owner" | "owner2" | "arena" | "agent";
const ROLE_ENV: Record<EnsRole, string> = { owner: "ENS_OWNER_PRIVATE_KEY", owner2: "ENS_OWNER2_PRIVATE_KEY", arena: "ENS_ARENA_PRIVATE_KEY", agent: "BASE_AI_AGENT_PRIVATE_KEY" };

export function ensAccount(role: EnsRole): PrivateKeyAccount {
  const raw = env(ROLE_ENV[role]);
  return privateKeyToAccount((raw.startsWith("0x") ? raw : `0x${raw}`) as Hex);
}
// one shared client: parallel reads are grouped into multicall batches and retried, so a leaderboard of many names
// (17 records each) is a few RPC calls instead of hundreds (Alchemy answered 429 otherwise)
let pubClient: PublicClient | null = null;
export const ensPublic = (): PublicClient =>
  (pubClient ??= createPublicClient({ chain: sepolia, batch: { multicall: { wait: 20, batchSize: 4096 } }, transport: http(env("SEPOLIA_RPC_URL"), { batch: { wait: 20, batchSize: 50 }, retryCount: 5, retryDelay: 500 }) }) as PublicClient);
export const ensWallet = (role: EnsRole): WalletClient => createWalletClient({ account: ensAccount(role), chain: sepolia, transport: http(env("SEPOLIA_RPC_URL")) });

/** DNS wire-format name, as the ENSv2 resolver setters expect. */
export function dnsEncode(name: string): Hex {
  return concat([...name.split(".").map((l) => {
    const b = stringToBytes(l);
    if (b.length === 0 || b.length > 63) throw new Error(`bad label: ${l}`);
    return concat([toHex(b.length, { size: 1 }), toHex(b)]);
  }), "0x00"]);
}

// role bits (verified deployed source, docs/ENS-SPIKE.md section 9)
export const REG_REGISTRAR = 1n << 0n;
export const REG_UNREGISTER = 1n << 12n;
export const RES_SET_TEXT = 1n << 4n;
export const RES_SET_DATA = 1n << 24n;
export const ADMIN_SHIFT = 128n;

export const factoryAbi = parseAbi([
  "function deployProxy(address implementation, uint256 salt, bytes data) returns (address)",
  "event ProxyDeployed(address indexed sender, address indexed proxyAddress, uint256 salt, address implementation)",
]);
export const resolverInitAbi = parseAbi(["function initialize((address account, uint256 roleBitmap)[] grants, bytes[] calls)"]);
export const registryAbi = parseAbi([
  "function getSubregistry(string label) view returns (address)",
  "function getResolver(string label) view returns (address)",
  "function register(string label, address owner, address registry, address resolver, uint256 roleBitmap, uint64 expiry) returns (uint256)",
  "function unregister(uint256 anyId)",
  "function getExpiry(uint256 anyId) view returns (uint64)",
  "function ownerOf(uint256 tokenId) view returns (address)",
  "event LabelRegistered(uint256 indexed tokenId, bytes32 indexed labelHash, string label, address owner, uint64 expiry, address indexed sender)",
  "event LabelUnregistered(uint256 indexed tokenId, address indexed sender)",
]);
export const resolverAbi = parseAbi([
  "function setText(bytes name, string key, string value)",
  "function setData(bytes name, string key, bytes value)",
  "function grantSetterRoles(bytes setter, address account) returns (bool)",
  "function multicall(bytes[] calls) returns (bytes[])",
  "function hasRoles(uint256 resource, uint256 roleBitmap, address account) view returns (bool)",
]);
export const identityRegistryAbi = parseAbi([
  "function register() returns (uint256 agentId)",
  "function setAgentURI(uint256 agentId, string newURI)",
  "function tokenURI(uint256 tokenId) view returns (string)",
  "function ownerOf(uint256 tokenId) view returns (address)",
  "event Registered(uint256 indexed agentId, string agentURI, address indexed owner)",
]);

/** The registry that holds the parent's subnames, read from the ETHRegistry. */
export async function parentRegistry(): Promise<Address> {
  const r = (await ensPublic().readContract({ address: ens.contracts.ethRegistry, abi: registryAbi, functionName: "getSubregistry", args: [ens.parent] } as never)) as Address;
  if (/^0x0{40}$/.test(r)) throw new Error(`${ens.parent}.eth has no subname registry attached`);
  return r;
}

/** Sends a transaction as `role`. The cast keeps Vercel's stricter viem typing from rejecting the plain request. */
export async function sendFrom(role: EnsRole, to: Address, data: Hex, gas?: bigint): Promise<Hex> {
  return ensWallet(role).sendTransaction({ account: ensAccount(role), chain: null, to, data, ...(gas ? { gas } : {}) } as never);
}
