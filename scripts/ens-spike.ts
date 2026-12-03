/**
 * ENS spike: proves on Ethereum Sepolia (ENSv2), against the real name foolproof.eth, that:
 *   1. we can attach our own subname registry (UserRegistry) to foolproof.eth
 *   2. we can create spike.foolproof.eth with its own PermissionedResolver
 *   3. the arena can write exactly one key (fp:survived) and the owner cannot
 *   4. the owner can write its own key (description) and the arena cannot
 *   5. the subname can be found again from chain events: Blockscout lists them,
 *      and Alchemy re-checks each one in the node's transaction receipt
 *
 * Every step is a real transaction. Rejected writes are sent on purpose, with a fixed gas limit,
 * so they revert ON-CHAIN and leave a transaction id as proof.
 * The script can be re-run: finished steps are kept in proofs/phase-0/ens-spike.json.
 *
 * Run: npx tsx scripts/ens-spike.ts
 * Env: SEPOLIA_RPC_URL, ENS_OWNER_PRIVATE_KEY, ENS_ARENA_PRIVATE_KEY
 */
import "dotenv/config";
import fs from "node:fs";
import {
  createPublicClient, createWalletClient, http, parseAbi, encodeFunctionData, decodeEventLog,
  labelhash, namehash, toHex, stringToBytes, concat, type Hex, type Address,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";

// ---- Sepolia ENSv2 deployment (https://docs.ens.domains/learn/deployments#sepolia-ensv2) ----
const ETH_REGISTRY: Address = "0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4";
const USER_REGISTRY_IMPL: Address = "0x9bd8a88719068d09ecee662f36c0e3856708366a";
const RESOLVER_IMPL: Address = "0x115eb53f0c60696633855f90b138178fb40b2b2c";
const FACTORY: Address = "0xda70306c98e97ece36f997a21368e53298572991";
const UNIVERSAL_RESOLVER: Address = "0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe";
const BLOCKSCOUT = "https://eth-sepolia.blockscout.com/api/v2";
const ETHERSCAN = "https://sepolia.etherscan.io";

const PARENT = "foolproof";
const CHILD = process.env.ENS_SPIKE_LABEL ?? "spike";
const FULL = `${CHILD}.${PARENT}.eth`;
const ARENA_KEY = "fp:survived";
const OWNER_KEY = "description";
const STATE_FILE = "proofs/phase-0/ens-spike.json";

// ---- roles (verified deployed source, see docs/ENS-SPIKE.md §9) ----
const REG_REGISTRAR = 1n << 0n;
const REG_UNREGISTER = 1n << 12n;
const RES_SET_TEXT = 1n << 4n;
const RES_SET_TEXT_ADMIN = RES_SET_TEXT << 128n;

const factoryAbi = parseAbi([
  "function deployProxy(address implementation, uint256 salt, bytes data) returns (address)",
  "event ProxyDeployed(address indexed sender, address indexed proxyAddress, uint256 salt, address implementation)",
]);
const userRegistryInitAbi = parseAbi(["function initialize((address account, uint256 roleBitmap)[] grants)"]);
const resolverInitAbi = parseAbi(["function initialize((address account, uint256 roleBitmap)[] grants, bytes[] calls)"]);
const registryAbi = parseAbi([
  "function setSubregistry(uint256 anyId, address registry)",
  "function getSubregistry(string label) view returns (address)",
  "function register(string label, address owner, address registry, address resolver, uint256 roleBitmap, uint64 expiry) returns (uint256)",
  "event LabelRegistered(uint256 indexed tokenId, bytes32 indexed labelHash, string label, address owner, uint64 expiry, address indexed sender)",
  "event LabelUnregistered(uint256 indexed tokenId, address indexed sender)",
]);
const resolverAbi = parseAbi([
  "function setText(bytes name, string key, string value)",
  "function grantSetterRoles(bytes setter, address account) returns (bool)",
]);
const universalResolverAbi = parseAbi(["function resolve(bytes name, bytes data) view returns (bytes, address)"]);
const textAbi = parseAbi(["function text(bytes32 node, string key) view returns (string)"]);

function need(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`Missing ${name} in .env`);
  return v;
}
const pk = (v: string) => (v.startsWith("0x") ? v : `0x${v}`) as Hex;

/** DNS wire-format encoding of a name, as the ENSv2 resolver setters expect. */
export function dnsEncode(name: string): Hex {
  const parts = name.split(".").map((l) => {
    const b = stringToBytes(l);
    if (b.length > 63) throw new Error(`label too long: ${l}`);
    return concat([toHex(b.length, { size: 1 }), toHex(b)]);
  });
  return concat([...parts, "0x00"]);
}

type State = Record<string, string>;
const state: State = fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) : {};
const save = () => fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2) + "\n");
const link = (h: string) => `${ETHERSCAN}/tx/${h}`;

const rpc = need("SEPOLIA_RPC_URL");
const owner = privateKeyToAccount(pk(need("ENS_OWNER_PRIVATE_KEY")));
const arena = privateKeyToAccount(pk(need("ENS_ARENA_PRIVATE_KEY")));
if (owner.address === arena.address) throw new Error("Owner and arena must be different accounts");

const pub = createPublicClient({ chain: sepolia, transport: http(rpc) });
const ownerW = createWalletClient({ account: owner, chain: sepolia, transport: http(rpc) });
const arenaW = createWalletClient({ account: arena, chain: sepolia, transport: http(rpc) });

async function send(step: string, who: typeof ownerW, to: Address, data: Hex, expectRevert = false) {
  if (state[step]) { console.log(`= ${step}: already done ${link(state[step])}`); return state[step] as Hex; }
  const hash = await who.sendTransaction({ to, data, ...(expectRevert ? { gas: 300_000n } : {}) });
  const r = await pub.waitForTransactionReceipt({ hash });
  const ok = r.status === "success";
  if (ok === expectRevert) throw new Error(`${step}: expected ${expectRevert ? "REVERT" : "SUCCESS"} but got ${r.status} ${link(hash)}`);
  console.log(`${ok ? "✅" : "❌ (rejected on-chain, as intended)"} ${step}: ${link(hash)}`);
  state[step] = hash; save();
  return hash;
}

async function deployProxy(step: string, impl: Address, init: Hex): Promise<Address> {
  const key = `${step}.address`;
  if (state[key]) { console.log(`= ${step}: ${state[key]}`); return state[key] as Address; }
  const salt = BigInt(labelhash(`${step}:${Date.now()}`));
  const hash = await send(step, arenaW, FACTORY, encodeFunctionData({ abi: factoryAbi, functionName: "deployProxy", args: [impl, salt, init] }));
  const r = await pub.getTransactionReceipt({ hash });
  for (const l of r.logs) {
    if (l.address.toLowerCase() !== FACTORY) continue;
    const ev = decodeEventLog({ abi: factoryAbi, ...l });
    state[key] = ev.args.proxyAddress; save();
    console.log(`   ${step} proxy: ${ev.args.proxyAddress}`);
    return ev.args.proxyAddress;
  }
  throw new Error(`${step}: no ProxyDeployed event in ${link(hash)}`);
}

async function readText(name: string, key: string): Promise<string> {
  const data = encodeFunctionData({ abi: textAbi, functionName: "text", args: [namehash(name), key] });
  const [out] = await pub.readContract({ address: UNIVERSAL_RESOLVER, abi: universalResolverAbi, functionName: "resolve", args: [dnsEncode(name), data] });
  return (await import("viem")).decodeFunctionResult({ abi: textAbi, functionName: "text", data: out });
}

async function discover(userRegistry: Address) {
  // 1) Blockscout lists the registry's events (no block-range limit).
  type BsLog = { transaction_hash: Hex; topics: (Hex | null)[]; data: Hex; index: number };
  let items: BsLog[] = [];
  for (let attempt = 1; attempt <= 12; attempt++) {
    const res = await fetch(`${BLOCKSCOUT}/addresses/${userRegistry}/logs`);
    if (!res.ok) throw new Error(`Blockscout HTTP ${res.status}`);
    items = (await res.json()).items ?? [];
    if (items.length) break;
    console.log(`   Blockscout has not indexed ${userRegistry} yet (attempt ${attempt}/12), waiting 10 s`);
    await new Promise((r) => setTimeout(r, 10_000));
  }
  if (!items.length) throw new Error("Blockscout returned no logs for the UserRegistry after 2 minutes");

  // 2) Alchemy re-checks every listed event in the node's own receipt.
  const live = new Map<Hex, { label: string; tx: Hex }>();
  const ordered = [...items].reverse(); // oldest first
  for (const it of ordered) {
    const receipt = await pub.getTransactionReceipt({ hash: it.transaction_hash });
    const onNode = receipt.logs.find((l) => l.address.toLowerCase() === userRegistry.toLowerCase() && l.data === it.data && l.topics[0] === it.topics[0]);
    if (!onNode) throw new Error(`Blockscout log not found in node receipt ${link(it.transaction_hash)}`);
    let ev;
    try { ev = decodeEventLog({ abi: registryAbi, data: onNode.data, topics: onNode.topics }); } catch { continue; } // event types we do not track (roles etc.)
    if (ev.eventName === "LabelRegistered") live.set(ev.args.labelHash, { label: ev.args.label, tx: it.transaction_hash });
    if (ev.eventName === "LabelUnregistered") {
      for (const [h, v] of live) if (BigInt(labelhash(v.label)) >> 32n === ev.args.tokenId >> 32n) live.delete(h);
    }
  }
  return [...live.values()];
}

async function main() {
  console.log(`Owner ${owner.address}\nArena ${arena.address}\nName  ${FULL}\n`);
  const parentId = BigInt(labelhash(PARENT));

  // 1. Our own subname registry. The arena may register and unregister (prune); nobody else may.
  const userRegistry = await deployProxy("1-deploy-user-registry", USER_REGISTRY_IMPL,
    encodeFunctionData({ abi: userRegistryInitAbi, functionName: "initialize", args: [[{ account: arena.address, roleBitmap: REG_REGISTRAR | REG_UNREGISTER }]] }));

  // 2. Owner attaches it to foolproof.eth.
  const current = await pub.readContract({ address: ETH_REGISTRY, abi: registryAbi, functionName: "getSubregistry", args: [PARENT] });
  if (current.toLowerCase() !== userRegistry.toLowerCase()) {
    await send("2-owner-set-subregistry", ownerW, ETH_REGISTRY, encodeFunctionData({ abi: registryAbi, functionName: "setSubregistry", args: [parentId, userRegistry] }));
  } else console.log(`= 2-owner-set-subregistry: foolproof.eth already points at ${userRegistry}`);

  // 3. A resolver for this agent only. The arena holds only the admin role for text keys; nobody holds root write.
  const resolver = await deployProxy("3-deploy-agent-resolver", RESOLVER_IMPL,
    encodeFunctionData({ abi: resolverInitAbi, functionName: "initialize", args: [[{ account: arena.address, roleBitmap: RES_SET_TEXT_ADMIN }], []] }));

  // 4. Arena registers the subname for the owner (no token roles, so the owner cannot swap the resolver).
  const expiry = BigInt(Math.floor(Date.now() / 1000) + 365 * 24 * 3600);
  await send("4-arena-register-subname", arenaW, userRegistry,
    encodeFunctionData({ abi: registryAbi, functionName: "register", args: [CHILD, owner.address, "0x0000000000000000000000000000000000000000", resolver, 0n, expiry] }));

  // 5. Per-key grants: arena -> fp:survived only, owner -> description only.
  const name = dnsEncode(FULL);
  const setter = (key: string) => encodeFunctionData({ abi: resolverAbi, functionName: "setText", args: [name, key, ""] });
  await send("5a-grant-arena-fp-survived", arenaW, resolver, encodeFunctionData({ abi: resolverAbi, functionName: "grantSetterRoles", args: [setter(ARENA_KEY), arena.address] }));
  await send("5b-grant-owner-description", arenaW, resolver, encodeFunctionData({ abi: resolverAbi, functionName: "grantSetterRoles", args: [setter(OWNER_KEY), owner.address] }));

  // 6. Writes: two allowed, two rejected on-chain.
  const setText = (key: string, value: string) => encodeFunctionData({ abi: resolverAbi, functionName: "setText", args: [name, key, value] });
  await send("6a-arena-writes-fp-survived", arenaW, resolver, setText(ARENA_KEY, "0"));
  await send("6b-owner-writes-description", ownerW, resolver, setText(OWNER_KEY, "FoolProof ENS spike agent"));
  await send("6c-owner-writes-fp-survived-REJECTED", ownerW, resolver, setText(ARENA_KEY, "999"), true);
  await send("6d-arena-writes-description-REJECTED", arenaW, resolver, setText(OWNER_KEY, "arena overwrite"), true);

  // 7. Resolve through the Universal Resolver (proves the subtree resolves end to end).
  const fp = await readText(FULL, ARENA_KEY);
  const desc = await readText(FULL, OWNER_KEY);
  console.log(`\nResolved ${FULL}: ${ARENA_KEY}="${fp}", ${OWNER_KEY}="${desc}"`);
  if (fp !== "0") throw new Error(`${ARENA_KEY} should be "0" (owner overwrite must have failed), got "${fp}"`);
  state["7-resolved"] = JSON.stringify({ [ARENA_KEY]: fp, [OWNER_KEY]: desc }); save();

  // 8. Discovery from chain data.
  const children = await discover(userRegistry);
  console.log(`Discovered children of ${PARENT}.eth:`, children.map((c) => `${c.label}.${PARENT}.eth (${link(c.tx)})`));
  if (!children.some((c) => c.label === CHILD)) throw new Error(`${CHILD} not found by discovery`);
  state["8-discovered"] = JSON.stringify(children.map((c) => c.label)); save();
  console.log("\nENS spike passed. State: " + STATE_FILE);
}

main().catch((e) => { console.error("\nENS SPIKE FAILED:", e.shortMessage ?? e.message ?? e); process.exit(1); });
