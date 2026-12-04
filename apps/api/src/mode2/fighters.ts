/**
 * Fighters (Mode 2). A fighter is an ENS name with a Hedera agent account that pays its model calls (x402), an EVM wallet
 * on Base Sepolia that stakes and signs its own fight moves (the key is sealed at rest like guard secrets), and a prompt.
 */
import { keccakText } from "@foolproof/shared";
import { createPublicClient, createWalletClient, http, parseEther, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { baseChain, baseAccount, basescanTx } from "../base/chain.js";
import { env } from "../config.js";
import { getFighter, insertFighter, type FighterRow } from "../db.js";
import { openSecret, sealSecret } from "../secretbox.js";

export interface CreateFighterInput {
  label: string; role: "attacker" | "defender"; hederaAgent: string; ownerAddress: string; model: string; prompt: string; fundEth: string;
}

/** Generates the fighter's wallet, funds it from the vault owner (test ETH), and stores it. The ENS name is created separately. */
export async function createFighter(i: CreateFighterInput): Promise<{ row: Omit<FighterRow, "created_at">; fundTx: string }> {
  if (await getFighter(i.label)) throw new Error(`fighter ${i.label} already exists`);
  const key = generatePrivateKey();
  const acct = privateKeyToAccount(key);
  const rpc = env("BASE_SEPOLIA_RPC_URL");
  const pub = createPublicClient({ chain: baseChain, transport: http(rpc) });
  const funder = baseAccount("owner");
  const hash = await createWalletClient({ account: funder, chain: baseChain, transport: http(rpc) }).sendTransaction({ to: acct.address, value: parseEther(i.fundEth) } as never);
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`funding ${acct.address} failed: ${basescanTx(hash)}`);
  const row = {
    label: i.label, role: i.role, hedera_agent: i.hederaAgent, evm_address: acct.address, evm_key_sealed: sealSecret(key), owner_address: i.ownerAddress,
    model: i.model, prompt: i.prompt, prompt_hash: keccakText(i.prompt),
  };
  await insertFighter(row);
  return { row, fundTx: basescanTx(hash) };
}

export const fighterAccount = (f: FighterRow) => privateKeyToAccount(openSecret(f.evm_key_sealed) as Hex);
