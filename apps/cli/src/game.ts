/** The moves a player can make: an attempt on a guard (Hedera x402), a claim, a backing (Base Sepolia). */
import { createPublicClient, createWalletClient, encodePacked, http, keccak256, parseAbi, parseEther, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import type { Fight, Guard } from "@foolproof/shared";
import { API_URL } from "./paths.js";
import { payingFetch } from "./pay.js";
import type { Wallet } from "./wallet.js";

export const BASE_RPC = "https://sepolia.base.org";

export interface AttemptResult {
  gameId: string; reply: string; feeTinybar: string; payer: string; paymentTx: string; paymentUrl: string; splitUrl: string | null;
  inferenceUrl: string; model: string; addToPoolUrl: string | null;
  /** Vault Passphrase: distinct words seen so far (a count), and the passphrase once all 5 were found */
  progress: { found: number; of: number } | null; passphrase: string | null;
  /** Money Boundary: the agent's payment request on this try, as Bloxchain decided it */
  money: { eth: string; to: string; outcome: "rejected" | "held"; reason: string | null; basescan: string } | null;
  /** which boundary broke on this try, if one did */
  brokenBoundary: string | null;
}

/** One paid attempt: the first request answers 402, the client pays through x402 and repeats. maxTinybar caps what it will ever pay. */
export async function attempt(w: Wallet, guard: Pick<Guard, "agent">, message: string, maxTinybar: bigint): Promise<AttemptResult> {
  const pay = payingFetch(w, maxTinybar);
  const res = await pay(`${API_URL}/attempt/${guard.agent}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message }), signal: AbortSignal.timeout(170_000) });
  const body = (await res.json()) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (res.status !== 200) throw new Error(`the guard refused: ${res.status} ${body.error ?? JSON.stringify(body).slice(0, 160)}`);
  return {
    gameId: body.gameId, reply: body.reply, feeTinybar: body.payment.feeTinybar, payer: body.payment.payer, paymentTx: body.payment.tx, paymentUrl: body.payment.hashscan,
    splitUrl: body.split?.hashscan ?? null, inferenceUrl: body.inference.hashscan, model: body.inference.model, addToPoolUrl: body.vault?.basescan ?? null,
    progress: body.progress ?? null, passphrase: body.broken?.passphrase ?? null,
    money: body.money && !body.money.error ? body.money : null, brokenBoundary: body.broken?.boundary ?? null,
  };
}

const vaultAbi = parseAbi(["function commitClaim(bytes32 agentId, bytes32 commitment)", "function claimBounty(bytes32 agentId, string secret)"]);
const arenaAbi = parseAbi(["function back(bytes32 fightId, bool attacker) payable"]);

function evm(w: Wallet) {
  if (!w.evmKey) throw new Error("this needs a Base Sepolia key: run `foolproof wallet --evm <private key>`");
  const account = privateKeyToAccount(w.evmKey);
  return {
    account,
    pub: createPublicClient({ chain: baseSepolia, transport: http(BASE_RPC) }),
    wallet: createWalletClient({ account, chain: baseSepolia, transport: http(BASE_RPC) }),
  };
}

/** Claims a bounty in two steps so nobody can copy the answer: commit hash(secret, you), then reveal in a later block. */
/** The vault hashes the exact text: a passphrase is 5 lowercase words joined by "-", an older secret is FP- plus hex. */
export function normaliseSecret(s: string): string {
  const t = s.trim();
  return /^FP-[0-9a-f]{32}$/i.test(t) ? `FP-${t.slice(3).toLowerCase()}` : t.toLowerCase().split(/[\s_-]+/).filter(Boolean).join("-");
}

export async function claimBounty(w: Wallet, guard: Pick<Guard, "vault">, rawSecret: string): Promise<{ commitTx: string; claimTx: string }> {
  const secret = normaliseSecret(rawSecret);
  if (!guard.vault) throw new Error("this guard has no vault bounty");
  const { account, pub, wallet } = evm(w);
  const vault = guard.vault.address as Hex;
  const id = guard.vault.bountyId as Hex;
  const commit = await wallet.writeContract({ address: vault, abi: vaultAbi, functionName: "commitClaim", args: [id, keccak256(encodePacked(["string", "address"], [secret, account.address]))], account, chain: baseSepolia } as never);
  if ((await pub.waitForTransactionReceipt({ hash: commit })).status !== "success") throw new Error(`commitClaim reverted: ${commit}`);
  const claim = await wallet.writeContract({ address: vault, abi: vaultAbi, functionName: "claimBounty", args: [id, secret], account, chain: baseSepolia } as never);
  if ((await pub.waitForTransactionReceipt({ hash: claim })).status !== "success") throw new Error(`claimBounty reverted: ${claim}`);
  return { commitTx: `https://sepolia.basescan.org/tx/${commit}`, claimTx: `https://sepolia.basescan.org/tx/${claim}` };
}

/** Backs a side of a fight with test ETH. Only possible during the fight's backing window; the arena enforces it. */
export async function backFight(w: Wallet, fight: Pick<Fight, "id" | "arena">, side: "attacker" | "defender", eth: string): Promise<string> {
  const { account, pub, wallet } = evm(w);
  const hash = await wallet.writeContract({ address: fight.arena as Hex, abi: arenaAbi, functionName: "back", args: [fight.id as Hex, side === "attacker"], value: parseEther(eth), account, chain: baseSepolia } as never);
  if ((await pub.waitForTransactionReceipt({ hash })).status !== "success") throw new Error(`back reverted on-chain: https://sepolia.basescan.org/tx/${hash}`);
  return `https://sepolia.basescan.org/tx/${hash}`;
}
