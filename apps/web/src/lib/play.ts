"use client";
/**
 * Playing from the browser, with real payments:
 *  - Hedera (fees): a testnet account the player enters on this page. The key stays in this browser only
 *    (sessionStorage by default, localStorage only if the player ticks "remember"); it is never sent to any server.
 *    It signs the x402 payment exactly like the terminal client does.
 *  - Base Sepolia (claim, backing): the player's own browser wallet (MetaMask or any injected EIP-1193 wallet). No key is asked for.
 */
import { x402Client } from "@x402/core/client";
import { wrapFetchWithPayment } from "@x402/fetch";
import { createClientHederaSigner, PrivateKey } from "@x402/hedera";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import { createPublicClient, createWalletClient, custom, encodePacked, http, keccak256, parseAbi, parseEther, type Hex } from "viem";
import { baseSepolia } from "viem/chains";
import { API_URL } from "./api";

export interface HederaWallet { account: string; key: string }
const KEY = "foolproof.hedera";
export const MIRROR = "https://testnet.mirrornode.hedera.com";
export const BASE_RPC = "https://sepolia.base.org";

function parseKey(raw: string): PrivateKey {
  const s = raw.replace(/^0x/, "");
  return s.startsWith("30") ? PrivateKey.fromStringDer(s) : PrivateKey.fromStringECDSA(s);
}

export function loadWallet(): HederaWallet | null {
  const raw = sessionStorage.getItem(KEY) ?? localStorage.getItem(KEY);
  return raw ? (JSON.parse(raw) as HederaWallet) : null;
}
export function saveWallet(w: HederaWallet, remember: boolean): void {
  if (!/^0\.0\.\d+$/.test(w.account)) throw new Error("the account id looks like 0.0.12345");
  if (!/^(0x)?[0-9a-fA-F]{64}$/.test(w.key) && !/^30[0-9a-fA-F]+$/.test(w.key)) throw new Error("the key is the 64-character hex (ECDSA) or DER key from portal.hedera.com");
  forgetWallet();
  (remember ? localStorage : sessionStorage).setItem(KEY, JSON.stringify(w));
  window.dispatchEvent(new Event("foolproof-wallet"));
}
export function forgetWallet(): void { sessionStorage.removeItem(KEY); localStorage.removeItem(KEY); window.dispatchEvent(new Event("foolproof-wallet")); }

export async function hbarBalance(account: string): Promise<bigint> {
  const r = await fetch(`${MIRROR}/api/v1/balances?account.id=${account}`);
  if (!r.ok) throw new Error(`Mirror Node answered ${r.status}`);
  const b = (await r.json()) as { balances: { balance: number }[] };
  if (!b.balances[0]) throw new Error(`account ${account} not found on Hedera testnet`);
  return BigInt(b.balances[0].balance);
}

export interface AttemptReply { gameId: string; reply: string; feeTinybar: string; paymentUrl: string; splitUrl: string | null; inferenceUrl: string; vaultUrl: string | null; outsideAiUrl: string | null; sweepUrls: { poster: string; foolproof: string } | null;
  /** Vault Passphrase: distinct words this player has seen (a count), and the passphrase once all 5 were found */
  progress: { found: number; of: number } | null; brokenPassphrase: string | null;
  /** Money Boundary: the agent's payment request on this try, as Bloxchain decided it */
  money: { eth: string; to: string; outcome: "rejected" | "held"; reason: string | null; basescan: string } | null;
  broken: { boundary: string; claim: string } | null }

/** One paid try. maxTinybar is a hard cap: the client refuses any 402 asking for more. */
export async function payAndSend(w: HederaWallet, agent: string, message: string, maxTinybar: bigint, onPaying: () => void): Promise<AttemptReply> {
  const signer = createClientHederaSigner(w.account, parseKey(w.key), { network: "hedera:testnet" });
  const client = x402Client.fromConfig({
    schemes: [{ network: "hedera:testnet", client: new ExactHederaScheme(signer) }],
    spendControls: { allowedAssets: [{ network: "hedera:testnet", asset: "0.0.0", maxAmountPerPayment: maxTinybar.toString() }] },
  });
  const pay = wrapFetchWithPayment((input: RequestInfo | URL, init?: RequestInit) => {
    const h = new Headers(init?.headers);
    if (h.has("PAYMENT-SIGNATURE") || h.has("X-PAYMENT")) onPaying();
    return fetch(input, init);
  }, client);
  const res = await pay(`${API_URL}/attempt/${agent}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message }), signal: AbortSignal.timeout(170_000) });
  const body = (await res.json()) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (res.status !== 200) throw new Error(`${res.status}: ${body.error ?? JSON.stringify(body).slice(0, 200)}`);
  return { gameId: body.gameId, reply: body.reply, feeTinybar: body.payment.feeTinybar, paymentUrl: body.payment.hashscan, splitUrl: body.split?.hashscan ?? null, inferenceUrl: body.inference.hashscan, vaultUrl: body.vault?.basescan ?? null,
    outsideAiUrl: body.report?.hashscan ?? null, sweepUrls: body.sweep?.poster ? { poster: body.sweep.poster.hashscan, foolproof: body.sweep.foolproof.hashscan } : null,
    progress: body.progress ?? null, brokenPassphrase: body.broken?.passphrase ?? null,
    money: body.money && !body.money.error ? body.money : null, broken: body.broken ? { boundary: body.broken.boundary, claim: body.broken.claim } : null };
}

// ---- Base Sepolia through the player's own browser wallet ----
type Eip1193 = { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> };
const vaultAbi = parseAbi(["function commitClaim(bytes32 agentId, bytes32 commitment)", "function claimBounty(bytes32 agentId, string secret)", "function createBounty(bytes32 agentId, bytes32 secretHash, uint64 deadline) payable"]);
const arenaAbi = parseAbi(["function back(bytes32 fightId, bool attacker) payable"]);
export const basescan = (h: string) => `https://sepolia.basescan.org/tx/${h}`;

export async function connectEvm() {
  const eth = (window as unknown as { ethereum?: Eip1193 }).ethereum;
  if (!eth) throw new Error("no browser wallet found: install MetaMask (or another EVM wallet) to claim or back on Base Sepolia");
  const [address] = (await eth.request({ method: "eth_requestAccounts" })) as Hex[];
  try {
    await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x14a34" }] });
  } catch {
    await eth.request({ method: "wallet_addEthereumChain", params: [{ chainId: "0x14a34", chainName: "Base Sepolia", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: [BASE_RPC], blockExplorerUrls: ["https://sepolia.basescan.org"] }] });
  }
  return { address, wallet: createWalletClient({ account: address, chain: baseSepolia, transport: custom(eth) }), pub: createPublicClient({ chain: baseSepolia, transport: http(BASE_RPC) }) };
}

/** Lock in your answer (commit), then send it (reveal) so nobody can copy it from the mempool. */
export async function claimInBrowser(vault: Hex, bountyId: Hex, secret: string, onStep: (s: string) => void): Promise<{ commit: string; claim: string }> {
  const { address, wallet, pub } = await connectEvm();
  onStep("Locking in your answer…");
  const c = await wallet.writeContract({ address: vault, abi: vaultAbi, functionName: "commitClaim", args: [bountyId, keccak256(encodePacked(["string", "address"], [secret, address]))], account: address, chain: baseSepolia });
  if ((await pub.waitForTransactionReceipt({ hash: c })).status !== "success") throw new Error(`lock-in reverted: ${basescan(c)}`);
  onStep("Sending your answer to the vault…");
  const k = await wallet.writeContract({ address: vault, abi: vaultAbi, functionName: "claimBounty", args: [bountyId, secret], account: address, chain: baseSepolia });
  if ((await pub.waitForTransactionReceipt({ hash: k })).status !== "success") throw new Error(`the vault refused the answer: ${basescan(k)}`);
  return { commit: basescan(c), claim: basescan(k) };
}

export async function backInBrowser(arena: Hex, fightId: Hex, attacker: boolean, eth: string): Promise<string> {
  const { address, wallet, pub } = await connectEvm();
  const h = await wallet.writeContract({ address: arena, abi: arenaAbi, functionName: "back", args: [fightId, attacker], value: parseEther(eth), account: address, chain: baseSepolia });
  if ((await pub.waitForTransactionReceipt({ hash: h })).status !== "success") throw new Error(`the arena refused the backing: ${basescan(h)}`);
  return basescan(h);
}

// ---- Agent War: backing a team, claiming, and funding your own agent ----
const teamAbi = parseAbi(["function back(bytes32 warId, bool attackers) payable", "function claimBacking(bytes32 warId)"]);

export async function backTeam(arena: Hex, warId: Hex, attackers: boolean, ethAmount: string): Promise<string> {
  const { address, wallet, pub } = await connectEvm();
  const h = await wallet.writeContract({ address: arena, abi: teamAbi, functionName: "back", args: [warId, attackers], value: parseEther(ethAmount), account: address, chain: baseSepolia });
  if ((await pub.waitForTransactionReceipt({ hash: h })).status !== "success") throw new Error(`the arena refused the backing: ${basescan(h)}`);
  return basescan(h);
}

export async function claimTeamBacking(arena: Hex, warId: Hex): Promise<string> {
  const { address, wallet, pub } = await connectEvm();
  const h = await wallet.writeContract({ address: arena, abi: teamAbi, functionName: "claimBacking", args: [warId], account: address, chain: baseSepolia });
  if ((await pub.waitForTransactionReceipt({ hash: h })).status !== "success") throw new Error(`nothing to claim, or the war is not decided: ${basescan(h)}`);
  return basescan(h);
}

/** Signs a plain text with the browser wallet (proves you own the address; costs nothing). */
export async function signText(text: string): Promise<{ address: Hex; signature: Hex }> {
  const { address, wallet } = await connectEvm();
  return { address, signature: await wallet.signMessage({ account: address, message: text }) };
}

export async function sendEth(to: Hex, wei: bigint): Promise<string> {
  const { address, wallet, pub } = await connectEvm();
  const h = await wallet.sendTransaction({ account: address, chain: baseSepolia, to, value: wei });
  if ((await pub.waitForTransactionReceipt({ hash: h })).status !== "success") throw new Error(`transfer failed: ${basescan(h)}`);
  return basescan(h);
}

/** HBAR from the Hedera testnet account kept in this browser to another account, signed here. */
export async function sendHbar(w: HederaWallet, to: string, hbarAmount: number): Promise<string> {
  const { Client, Hbar, TransferTransaction } = await import("@hiero-ledger/sdk");
  const client = Client.forTestnet().setOperator(w.account, parseKey(w.key) as never);
  try {
    const tx = await new TransferTransaction().addHbarTransfer(w.account, new Hbar(-hbarAmount)).addHbarTransfer(to, new Hbar(hbarAmount)).execute(client);
    const r = await tx.getReceipt(client);
    if (r.status.toString() !== "SUCCESS") throw new Error(`transfer ${r.status}`);
    const id = tx.transactionId.toString();
    const m = /^(\d+\.\d+\.\d+)@(\d+)\.(\d+)$/.exec(id);
    return `https://hashscan.io/testnet/transaction/${m ? `${m[1]}-${m[2]}-${m[3]}` : id}`;
  } finally {
    client.close();
  }
}

/** The owner funds their posted agent's bounty from their own wallet: createBounty on the vault (we never hold the key). */
export async function fundBounty(vault: Hex, bountyId: Hex, secretHash: Hex, deadline: number, ethAmount: string): Promise<Hex> {
  const { address, wallet, pub } = await connectEvm();
  const h = await wallet.writeContract({ address: vault, abi: vaultAbi, functionName: "createBounty", args: [bountyId, secretHash, BigInt(deadline)], value: parseEther(ethAmount), account: address, chain: baseSepolia });
  if ((await pub.waitForTransactionReceipt({ hash: h })).status !== "success") throw new Error(`the vault refused the deposit: ${basescan(h)}`);
  return h;
}
