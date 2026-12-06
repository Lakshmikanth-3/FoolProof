/**
 * Creating an agent name (an OWNER operation: it needs the owner key, which never goes on the server).
 *
 *  1. owner registers the agent in the ERC-8004 Identity Registry and sets its agentURI (name, services, registration)
 *  2. arena deploys a PermissionedResolver for this agent only (no root role for anyone but the arena's admin roles)
 *  3. arena registers <label>.foolproof.eth in the parent's UserRegistry for the owner, with that resolver
 *  4. arena grants, key by key (one multicall): fp:* keys to the arena, the owner's keys to the owner, endpoints to the agent
 *  5. writes: owner (description, agent-context, ENSIP-25 link, ENSIP-28 accounts with consent, ENSIP-31 payment preference),
 *     arena (fp:* reputation), agent (its web endpoint). Each writer holds only its own keys.
 */
import {
  AGENT_ENDPOINT_KEYS, AGENT_REGISTRATION_VALUE, ARENA_KEYS, KEY_AGENT_CONTEXT, KEY_PAYMENT_PREFERENCE, accountProofKey, accountsKey, agentEndpointKey,
  agentRegistrationKey, encodeAccountProof, encodeAccounts, encodePaymentPreference, reputationRecords, type PaymentAsset,
} from "@foolproof/shared";
import { decodeEventLog, encodeFunctionData, keccak256, toBytes, type Address, type Hex } from "viem";
import {
  ADMIN_SHIFT, RES_SET_DATA, RES_SET_TEXT, ens, ensAccount, ensName, ensPublic, etherscanTx, factoryAbi, identityRegistryAbi, registryAbi,
  resolverAbi, resolverInitAbi, sendFrom,
} from "./chain.js";
import { parentRegistry } from "./discovery.js";
import { multicallData, setDataCall, setTextCall } from "./records.js";

export interface OwnedAccountConsent { chainId: number; account: Address; expiresAt: bigint; signature: Hex }

export interface CreateAgentInput {
  label: string;
  description: string;
  agentContext: string;
  /** Public page of the guard (a real URL served by the API), written by the agent as agent-endpoint[web]. */
  webEndpoint: string;
  promptHash: Hex;
  /** Guards: survived, fooled, bountyHbar. Fighters: wins, losses. */
  survived?: number; fooled?: number; bountyHbar?: string; wins?: number; losses?: number;
  /** Which human owner wallet owns the name. Default "owner". A second owner lets two fighters have different owners. */
  ownerRole?: "owner" | "owner2";
  parent?: string;
  payment: PaymentAsset[];
  /** Owned accounts with their signed consent (ENSIP-28). The consent node is namehash(<label>.foolproof.eth). */
  owned: OwnedAccountConsent[];
  /** Resume: an ERC-8004 registration tx this run already sent (its agent id is read from the receipt instead of registering again). */
  registrationTx?: Hex;
  /** Default true. Lifecycle test names (prune and spawn proofs) skip the ERC-8004 entry so the shared registry is not cluttered. */
  erc8004?: boolean;
  /**
   * A user's own wallet that owns the name (a user's war agent). We hold no key for it, so: no ERC-8004 entry, the arena writes
   * description and agent-context, and the owner-only account and payment records are left for the user to write later.
   */
  userOwner?: Address;
}

export interface CreatedAgent {
  name: string; label: string; agentId: bigint | null; resolver: Address; registry: Address;
  txs: Record<string, string>; keys: { arena: string[]; owner: string[]; ownerData: string[]; agent: string[] };
}

async function send(role: "owner" | "owner2" | "arena" | "agent", to: Address, data: Hex, label: string, txs: Record<string, string>): Promise<Hex> {
  const hash = await sendFrom(role, to, data);
  const r = await ensPublic().waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`${label} reverted: ${etherscanTx(hash)}`);
  txs[label] = etherscanTx(hash);
  console.log(`  ${label}: ${etherscanTx(hash)}`);
  return hash;
}

/** The ERC-8004 registration file, as a data: URI so it needs no hosting. */
export function agentURI(input: { name: string; description: string; webEndpoint: string; agentId: bigint }): string {
  const json = {
    type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
    name: input.name,
    description: input.description,
    services: [
      { name: "web", endpoint: input.webEndpoint },
      { name: "ENS", endpoint: input.name, version: "v1" },
    ],
    x402Support: true,
    active: true,
    registrations: [{ agentId: Number(input.agentId), agentRegistry: `eip155:${ens.agentRegistry.chainId}:${ens.agentRegistry.identityRegistry}` }],
    supportedTrust: ["reputation"],
  };
  return `data:application/json;base64,${Buffer.from(JSON.stringify(json)).toString("base64")}`;
}

export async function createAgentName(input: CreateAgentInput): Promise<CreatedAgent> {
  const name = ensName(input.label);
  const txs: Record<string, string> = {};
  const pub = ensPublic();
  const ownerRole = input.ownerRole ?? "owner";
  const owner = input.userOwner ?? ensAccount(ownerRole).address;
  const byUser = input.userOwner !== undefined;
  const arena = ensAccount("arena").address;
  const agent = ensAccount("agent").address;
  const registry = await parentRegistry();
  console.log(`Creating ${name}`);

  // 1. ERC-8004 identity
  const withRegistry = input.erc8004 !== false && !byUser;
  let agentId: bigint | null = null;
  if (withRegistry) {
  const regHash = input.registrationTx ?? (await send(ownerRole, ens.agentRegistry.identityRegistry, encodeFunctionData({ abi: identityRegistryAbi, functionName: "register" }), "1 owner registers the agent in ERC-8004", txs));
  if (input.registrationTx) txs["1 owner registers the agent in ERC-8004"] = etherscanTx(regHash);
  const regReceipt = await pub.getTransactionReceipt({ hash: regHash });
  let found: bigint | undefined;
  for (const l of regReceipt.logs as unknown as { address: string; data: Hex; topics: [Hex, ...Hex[]] }[]) {
    if (l.address.toLowerCase() !== ens.agentRegistry.identityRegistry.toLowerCase()) continue;
    try { const ev = decodeEventLog({ abi: identityRegistryAbi, data: l.data, topics: l.topics }) as { eventName: string; args: { agentId: bigint } }; if (ev.eventName === "Registered") found = ev.args.agentId; } catch { /* other event */ }
  }
  if (found === undefined) throw new Error(`no Registered event in ${etherscanTx(regHash)}`);
  agentId = found;
  await send(ownerRole, ens.agentRegistry.identityRegistry, encodeFunctionData({ abi: identityRegistryAbi, functionName: "setAgentURI", args: [found, agentURI({ name, description: input.description, webEndpoint: input.webEndpoint, agentId: found })] }), "2 owner sets the ERC-8004 agentURI", txs);
  }

  // 2. a resolver for this agent only; the arena holds the two admin roles it needs to grant keys, nobody holds a root write role
  const salt = BigInt(keccak256(toBytes(`${name}:${Date.now()}`)));
  const initData = encodeFunctionData({ abi: resolverInitAbi, functionName: "initialize", args: [[{ account: arena, roleBitmap: (RES_SET_TEXT << ADMIN_SHIFT) | (RES_SET_DATA << ADMIN_SHIFT) }], []] });
  const depHash = await send("arena", ens.contracts.verifiableFactory, encodeFunctionData({ abi: factoryAbi, functionName: "deployProxy", args: [ens.contracts.permissionedResolverImpl, salt, initData] }), "3 arena deploys this agent's resolver", txs);
  let resolver: Address | undefined;
  for (const l of (await pub.getTransactionReceipt({ hash: depHash })).logs as unknown as { address: string; data: Hex; topics: [Hex, ...Hex[]] }[]) {
    if (l.address.toLowerCase() !== ens.contracts.verifiableFactory.toLowerCase()) continue;
    const ev = decodeEventLog({ abi: factoryAbi, data: l.data, topics: l.topics }) as { args: { proxyAddress: Address } };
    resolver = ev.args.proxyAddress;
  }
  if (!resolver) throw new Error(`no ProxyDeployed event in ${etherscanTx(depHash)}`);

  // 3. the subname, owned by the owner, with no token roles (so the owner cannot swap the resolver)
  const parent = (await pub.getBlock()).timestamp;
  const expiry = BigInt(Math.min(Number(parent) + ens.subnameValiditySeconds, 1891012896));
  await send("arena", registry, encodeFunctionData({ abi: registryAbi, functionName: "register", args: [input.label, owner, "0x0000000000000000000000000000000000000000", resolver, 0n, expiry] }), "4 arena registers the subname", txs);

  // 4. per-key grants in one multicall
  const registrationKey = agentId === null ? null : agentRegistrationKey(ens.agentRegistry.chainId, ens.agentRegistry.identityRegistry, agentId);
  const ownerAccountKeys = input.owned.flatMap((o) => [accountsKey(o.chainId), accountProofKey(o.chainId, o.account)]);
  const keys = {
    arena: [...ARENA_KEYS] as string[],
    owner: registrationKey ? ["description", KEY_AGENT_CONTEXT, registrationKey] : ["description", KEY_AGENT_CONTEXT],
    ownerData: [...new Set(ownerAccountKeys), KEY_PAYMENT_PREFERENCE],
    agent: [...AGENT_ENDPOINT_KEYS] as string[],
  };
  const grant = (setter: Hex, account: Address): Hex => encodeFunctionData({ abi: resolverAbi, functionName: "grantSetterRoles", args: [setter, account] });
  const textSetter = (k: string): Hex => setTextCall(name, k, "");
  const dataSetter = (k: string): Hex => setDataCall(name, k, "0x");
  const grants: Hex[] = [
    ...keys.arena.map((k) => grant(textSetter(k), arena)),
    ...keys.owner.map((k) => grant(textSetter(k), byUser ? arena : owner)),
    ...keys.ownerData.map((k) => grant(dataSetter(k), owner)),
    ...keys.agent.map((k) => grant(textSetter(k), agent)),
  ];
  await send("arena", resolver, multicallData(grants), `5 arena grants ${grants.length} per-key roles (multicall)`, txs);

  // 5. writes, each by the role that holds the key
  const proofs = input.owned.flatMap((o) => [
    [accountProofKey(o.chainId, o.account), encodeAccountProof(o.expiresAt, o.signature)] as const,
  ]);
  const byChain = new Map<number, Address[]>();
  for (const o of input.owned) byChain.set(o.chainId, [...(byChain.get(o.chainId) ?? []), o.account]);
  const ownerCalls: Hex[] = [
    setTextCall(name, "description", input.description),
    setTextCall(name, KEY_AGENT_CONTEXT, input.agentContext),
    ...(registrationKey ? [setTextCall(name, registrationKey, AGENT_REGISTRATION_VALUE)] : []),
    ...[...byChain].map(([chainId, accounts]) => setDataCall(name, accountsKey(chainId), encodeAccounts(accounts))),
    ...proofs.map(([k, v]) => setDataCall(name, k, v)),
    setDataCall(name, KEY_PAYMENT_PREFERENCE, encodePaymentPreference(input.payment)),
  ];
  if (byUser) await send("arena", resolver, multicallData([setTextCall(name, "description", input.description), setTextCall(name, KEY_AGENT_CONTEXT, input.agentContext)]), "6 arena writes description and agent-context (the user writes their own account records)", txs);
  else await send(ownerRole, resolver, multicallData(ownerCalls), `6 owner writes ${ownerCalls.length} records (multicall)`, txs);

  const rep = reputationRecords({ survived: input.survived, fooled: input.fooled, bountyHbar: input.bountyHbar, wins: input.wins, losses: input.losses, promptHash: input.promptHash, parent: input.parent });
  await send("arena", resolver, multicallData(Object.entries(rep).map(([k, v]) => setTextCall(name, k, v))), `7 arena writes ${Object.keys(rep).length} fp: records (multicall)`, txs);
  const mcpEndpoint = new URL("/mcp", input.webEndpoint).toString();
  await send("agent", resolver, multicallData([setTextCall(name, agentEndpointKey("web"), input.webEndpoint), setTextCall(name, agentEndpointKey("mcp"), mcpEndpoint)]), "8 agent writes its own endpoints (web, mcp)", txs);

  return { name, label: input.label, agentId, resolver, registry, txs, keys };
}
