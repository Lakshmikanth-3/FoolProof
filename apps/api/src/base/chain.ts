/**
 * Base Sepolia access for the vault and the Bloxchain governed account. Keys come from .env only; every address
 * the app uses comes from config/base-sepolia.json (written by scripts/base-deploy.ts), never typed in code.
 */
import fs from "node:fs";
import path from "node:path";
import { createPublicClient, createWalletClient, http, type Chain, type Hex, type PublicClient, type WalletClient } from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { REPO_ROOT, env } from "../config.js";
// Static import so the bundler packs the deployed addresses into the function (Vercel). Scripts that rewrite the
// file (base-deploy, base-configure) keep their own copy in memory.
import deploymentJson from "../../../../config/base-sepolia.json" with { type: "json" };

export const BASE_CONFIG_FILE = "config/base-sepolia.json";
export const BASESCAN = "https://sepolia.basescan.org";

export type BaseRole = "owner" | "relayer" | "recovery" | "ai-agent" | "player";
const ROLE_ENV: Record<BaseRole, string> = {
  owner: "VAULT_OWNER_PRIVATE_KEY",
  relayer: "ARENA_RELAYER_PRIVATE_KEY",
  recovery: "BASE_RECOVERY_PRIVATE_KEY",
  "ai-agent": "BASE_AI_AGENT_PRIVATE_KEY",
  player: "BASE_PLAYER_PRIVATE_KEY",
};

export interface BaseDeployment {
  chainId: 84532;
  bloxchain: { contracts: string; sdk: string; catalog: string; factory?: string; implementation?: string };
  governedAccount?: string;
  vault?: string;
  vaultParams?: { feeBps: number; instantLimitWei: string };
  roles: Record<string, string>;
  /** Fixed, labelled testnet conversion used when the pool share is added to the vault (wei per HBAR). */
  weiPerHbar?: string;
  /** Test ETH the vault bounty opens with, in wei. */
  bountyWei?: string;
  txs: Record<string, string>;
}

export function basescanTx(hash: string): string {
  return `${BASESCAN}/tx/${hash}`;
}

export function loadBaseDeployment(): BaseDeployment {
  return JSON.parse(JSON.stringify(deploymentJson)) as BaseDeployment;
}

export function saveBaseDeployment(d: BaseDeployment): void {
  fs.writeFileSync(path.join(REPO_ROOT, BASE_CONFIG_FILE), JSON.stringify(d, null, 2) + "\n");
}

export function baseAccount(role: BaseRole): PrivateKeyAccount {
  const raw = env(ROLE_ENV[role]);
  return privateKeyToAccount((raw.startsWith("0x") ? raw : `0x${raw}`) as Hex);
}

export const baseChain: Chain = baseSepolia;

// one shared read client: calls made together go out as one JSON-RPC batch, and a provider rate limit (429) is retried with backoff
let publicClient: PublicClient | null = null;
export function basePublic(): PublicClient {
  publicClient ??= createPublicClient({ chain: baseSepolia, transport: http(env("BASE_SEPOLIA_RPC_URL"), { batch: { wait: 20 }, retryCount: 5, retryDelay: 400 }) }) as PublicClient;
  return publicClient;
}

export function baseWallet(role: BaseRole): WalletClient {
  return createWalletClient({ account: baseAccount(role), chain: baseSepolia, transport: http(env("BASE_SEPOLIA_RPC_URL")) });
}
