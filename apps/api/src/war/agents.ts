/**
 * War agents (Agent War, 4 vs 4). Each agent has its OWN Hedera testnet account (pays its AI calls via x402 and helps its
 * teammates with HBAR), its OWN Base Sepolia wallet (stakes, signs its joins and claims), and an ENS name under foolproof.eth.
 * Both keys are sealed at rest like guard secrets. House agents are funded by us; a user's agent is funded by the user.
 */
import { AccountCreateTransaction, Hbar, PrivateKey, TransferTransaction } from "@hiero-ledger/sdk";
import { keccakText } from "@foolproof/shared";
import { createWalletClient, formatEther, http, parseEther, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { baseAccount, baseChain, basePublic, basescanTx } from "../base/chain.js";
import { env, loadModels } from "../config.js";
import { getWarAgent, insertWarAgent, type WarAgentRow } from "../db.js";
import { accountBalance } from "../mirror.js";
import { clientFor, hashscanTx, parsePrivateKey, type Account } from "../hedera.js";
import { openSecret, sealSecret } from "../secretbox.js";

export const LABEL_RE = /^[a-z][a-z0-9-]{2,19}$/;
export const MAX_STRATEGY = 600;

export interface NewWarAgent {
  label: string; side: "attackers" | "defenders"; ownerAddress: Address; model: string; prompt: string; madeBy: "house" | "user";
  /** House agents only: what we fund them with. A user's agent starts empty and the user funds it. */
  startHbar?: number; startEth?: string;
}

export function checkNewAgent(i: Pick<NewWarAgent, "label" | "side" | "model" | "prompt">): void {
  if (!LABEL_RE.test(i.label)) throw new Error("name: 3-20 characters, lower-case letters, digits and dashes, starting with a letter");
  if (i.side !== "attackers" && i.side !== "defenders") throw new Error("side must be attackers or defenders");
  if (!loadModels()[i.model]) throw new Error(`model must be one of: ${Object.keys(loadModels()).join(", ")}`);
  if (typeof i.prompt !== "string" || i.prompt.trim().length < 10 || i.prompt.length > MAX_STRATEGY) throw new Error(`strategy: 10-${MAX_STRATEGY} characters`);
}

/** Makes the agent's two accounts and stores it. The ENS name is created separately (scripts/create-war-agents.ts or the user flow). */
export async function createWarAgentAccounts(house: Account, i: NewWarAgent): Promise<WarAgentRow> {
  checkNewAgent(i);
  if (await getWarAgent(i.label)) throw new Error(`war agent ${i.label} already exists`);
  const txs: Record<string, string> = {};

  // Hedera: an ECDSA account created (and for house agents funded) by the house
  const hKey = PrivateKey.generateECDSA();
  const client = clientFor(house);
  try {
    const create = await new AccountCreateTransaction().setKeyWithoutAlias(hKey.publicKey).setInitialBalance(new Hbar(i.startHbar ?? 0)).execute(client);
    const id = String((await create.getReceipt(client)).accountId);
    txs.hederaCreate = hashscanTx(create.transactionId.toString());

    // Base Sepolia: a fresh wallet, funded by the vault owner for house agents
    const eKey = generatePrivateKey();
    const evm = privateKeyToAccount(eKey);
    if (i.startEth) {
      const hash = await createWalletClient({ account: baseAccount("owner"), chain: baseChain, transport: http(env("BASE_SEPOLIA_RPC_URL")) }).sendTransaction({ to: evm.address, value: parseEther(i.startEth) } as never);
      const r = await basePublic().waitForTransactionReceipt({ hash });
      if (r.status !== "success") throw new Error(`funding ${evm.address} failed: ${basescanTx(hash)}`);
      txs.baseFund = basescanTx(hash);
    }
    const row: Omit<WarAgentRow, "created_at" | "queued"> = {
      label: i.label, side: i.side, hedera_account: id, hedera_key_sealed: sealSecret(hKey.toStringRaw()), evm_address: evm.address,
      evm_key_sealed: sealSecret(eKey), owner_address: i.ownerAddress, model: i.model, prompt: i.prompt.trim(), prompt_hash: keccakText(i.prompt.trim()),
      made_by: i.madeBy, txs,
    };
    await insertWarAgent(row);
    return { ...row, queued: false, created_at: new Date().toISOString() };
  } finally {
    client.close();
  }
}

export const warHedera = (a: WarAgentRow): Account => ({ role: `war:${a.label}`, id: a.hedera_account, key: parsePrivateKey(openSecret(a.hedera_key_sealed)) });
export const warEvm = (a: WarAgentRow) => privateKeyToAccount(openSecret(a.evm_key_sealed) as Hex);

export interface Funds { hbarTinybar: bigint; wei: bigint }
export async function fundsOf(a: WarAgentRow): Promise<Funds> {
  const [hbarTinybar, wei] = await Promise.all([accountBalance(a.hedera_account), basePublic().getBalance({ address: a.evm_address as Address })]);
  return { hbarTinybar, wei };
}

/** One teammate sends HBAR to another, signed by the sender's own key. */
export async function sendHbar(from: WarAgentRow, to: WarAgentRow, tinybar: bigint): Promise<string> {
  const payer = warHedera(from);
  const client = clientFor(payer);
  try {
    const tx = await new TransferTransaction().addHbarTransfer(payer.id, Hbar.fromTinybars((-tinybar).toString())).addHbarTransfer(to.hedera_account, Hbar.fromTinybars(tinybar.toString())).execute(client);
    const r = await tx.getReceipt(client);
    if (r.status.toString() !== "SUCCESS") throw new Error(`top-up ${from.label} -> ${to.label} failed: ${r.status}`);
    return hashscanTx(tx.transactionId.toString());
  } finally {
    client.close();
  }
}

export const ethText = (wei: bigint): string => formatEther(wei);
