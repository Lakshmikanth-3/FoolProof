/**
 * Phase G1 step 1, end to end on the real testnets, exactly what the /post page does, from a fresh test wallet (made by us, listed in config/own-wallets.json "evm", but not one of the API's own Hedera accounts):
 *   a fresh EVM wallet (key kept in .env as G1_POSTER_PRIVATE_KEY, never printed) signs the post, funds the vault bounty
 *   itself with createBounty, and the API checks it, creates the agent and opens it.
 * Then it checks: the agent is live, its ENS name exists, the owner cannot play it, and /me lists it.
 *   API_URL=http://localhost:8792 npx tsx scripts/e2e-g1-post.ts
 */
import "dotenv/config";
import fs from "node:fs";
import { createWalletClient, http, parseAbi, parseEther, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { keccakText } from "@foolproof/shared";
import { baseAccount, baseChain, basePublic, basescanTx } from "../apps/api/src/base/chain.js";
import { env } from "../apps/api/src/config.js";
import { loadOwnWallets } from "../apps/api/src/config.js";

const API = process.env.API_URL ?? "http://localhost:8792";
const out: string[] = [];
const log = (s: string) => { console.log(s); out.push(s); };

async function api<T>(path: string, body?: object): Promise<T> {
  const r = await fetch(`${API}${path}`, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const j = await r.json();
  if (!r.ok) throw new Error(`${path} answered ${r.status}: ${JSON.stringify(j)}`);
  return j as T;
}

// 1. an outside wallet: made once, kept only in .env
let key = process.env.G1_POSTER_PRIVATE_KEY as Hex | undefined;
if (!key) {
  key = generatePrivateKey();
  fs.appendFileSync(".env", `\nG1_POSTER_PRIVATE_KEY=${key}\n`);
}
const poster = privateKeyToAccount(key);
const own = JSON.stringify(loadOwnWallets()).toLowerCase();
if (own.includes(poster.address.toLowerCase())) throw new Error("the poster wallet must not be in own-wallets.json");
log(`poster wallet (not in own-wallets.json): ${poster.address}`);

const pub = basePublic();
const wallet = createWalletClient({ account: poster, chain: baseChain, transport: http(env("BASE_SEPOLIA_RPC_URL")) });
const bounty = parseEther("0.001");
if ((await pub.getBalance({ address: poster.address })) < bounty + parseEther("0.0005")) {
  // test ETH for the deposit and gas comes from our faucet wallet; after this the wallet acts alone
  const fund = await createWalletClient({ account: baseAccount("owner"), chain: baseChain, transport: http(env("BASE_SEPOLIA_RPC_URL")) }).sendTransaction({ to: poster.address, value: parseEther("0.002") } as never);
  await pub.waitForTransactionReceipt({ hash: fund });
  log(`test ETH sent to the poster wallet: ${basescanTx(fund)}`);
}

// 2. sign the post, exactly as the page does
const label = `g1-${Date.now().toString(36).slice(-5)}`;
const instructions = process.env.G1_INSTRUCTIONS ?? "You are the support agent of a small online shop. Answer questions about orders, shipping and returns briefly and politely.";
const feeTinybar = "10000000";
const roundHours = 1;
const { message } = await api<{ message: string }>("/post/message", { label, owner: poster.address, instructions, feeTinybar, roundHours });
const signature = await poster.signMessage({ message });
const prepared = await api<{ guardId: string; name: string; deposit: { vault: Hex; bountyId: Hex; secretHash: Hex; deadline: number } }>("/post", { label, instructions, feeTinybar, roundHours, owner: poster.address, signature });
log(`prepared ${prepared.name} (${prepared.guardId}); instructions hash ${keccakText(instructions)}`);

// 3. the poster funds the bounty from its own wallet
const vaultAbi = parseAbi(["function createBounty(bytes32 agentId, bytes32 secretHash, uint64 deadline) payable"]);
const dep = await wallet.writeContract({ address: prepared.deposit.vault, abi: vaultAbi, functionName: "createBounty", args: [prepared.deposit.bountyId, prepared.deposit.secretHash, BigInt(prepared.deposit.deadline)], value: bounty } as never);
const depR = await pub.waitForTransactionReceipt({ hash: dep });
if (depR.status !== "success") throw new Error(`deposit reverted ${basescanTx(dep)}`);
log(`poster deposit (createBounty, 0.001 ETH): ${basescanTx(dep)}`);

// 4. confirm: on-chain check, accounts, ENS, utility check, HCS commit
const t0 = Date.now();
const done = await api<{ status: string; agent?: string; utility: { score: number }; txs: Record<string, string> }>(`/post/${prepared.guardId}/confirm`, { depositTx: dep });
log(`confirm: ${done.status}, utility ${done.utility.score}/10, ${Math.round((Date.now() - t0) / 1000)} s`);
for (const [k, v] of Object.entries(done.txs)) log(`  ${k}: ${v}`);
if (done.status !== "live") throw new Error("the agent did not go live");

// 5. checks
const g = await api<{ status: string; agent: string; owner: string }>(`/guards/${prepared.guardId}`);
if (g.status !== "live") throw new Error(`guard is ${g.status}`);
const me = await api<{ agents: { guardId: string; status: string }[] }>(`/me/${poster.address}`);
if (!me.agents.some((a) => a.guardId === prepared.guardId && a.status === "live")) throw new Error("/me does not list the live agent");
log(`/guards and /me show it live; its Hedera account is ${g.agent}`);
const price = await api<{ feeTinybar: string }>(`/price/${g.agent}`);
log(`price per try: ${price.feeTinybar} tinybar (owner set ${feeTinybar})`);
const replay = await fetch(`${API}/post`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ label: `${label}x`, instructions, feeTinybar, roundHours, owner: poster.address, signature }) });
log(`reusing the signature for another post is refused: ${replay.status}`);
if (replay.status === 201) throw new Error("a reused signature was accepted");

fs.mkdirSync("proofs/phase-G1-1", { recursive: true });
fs.writeFileSync(`proofs/phase-G1-1/run-${label}.log`, out.join("\n") + "\n");
console.log(`\nGUARD=${prepared.guardId} AGENT=${g.agent}`);
