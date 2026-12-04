/**
 * The player's wallet, stored locally. A Hedera testnet account pays the attempts (x402). An optional EVM key signs the
 * Base Sepolia moves: claiming a bounty and backing a fight. Keys are never printed or sent anywhere except to sign.
 */
import fs from "node:fs";
import path from "node:path";
import { PrivateKey } from "@hiero-ledger/sdk";
import { privateKeyToAccount } from "viem/accounts";
import type { Hex } from "viem";
import { files } from "./paths.js";

export interface WalletFile { hederaAccountId: string; hederaPrivateKey: string; evmPrivateKey?: string }
export interface Wallet { hederaAccountId: string; hederaKey: PrivateKey; evmKey?: Hex }

/** DER keys start with 0x30; a 64-hex key from the Hedera portal's "HEX Encoded Private Key" is ECDSA. */
export function parseHederaKey(raw: string): PrivateKey {
  const hex = raw.trim().replace(/^0x/, "");
  if (/^30[0-9a-fA-F]+$/.test(hex)) return PrivateKey.fromStringDer(hex);
  if (/^[0-9a-fA-F]{64}$/.test(hex)) return PrivateKey.fromStringECDSA(hex);
  throw new Error("the Hedera private key is neither DER nor 64 hex characters");
}

export function loadWallet(): Wallet {
  if (!fs.existsSync(files.wallet)) throw new Error(`no wallet yet: run \`foolproof wallet --account 0.0.x --key <hex>\` (file ${files.wallet})`);
  const w = JSON.parse(fs.readFileSync(files.wallet, "utf8")) as WalletFile;
  if (!/^0\.0\.\d+$/.test(w.hederaAccountId)) throw new Error("the wallet file has no valid Hedera account id");
  return { hederaAccountId: w.hederaAccountId, hederaKey: parseHederaKey(w.hederaPrivateKey), evmKey: w.evmPrivateKey ? (`0x${w.evmPrivateKey.replace(/^0x/, "")}` as Hex) : undefined };
}

export function saveWallet(w: WalletFile): void {
  if (!/^0\.0\.\d+$/.test(w.hederaAccountId)) throw new Error("account must look like 0.0.123");
  parseHederaKey(w.hederaPrivateKey); // validates
  if (w.evmPrivateKey) privateKeyToAccount(`0x${w.evmPrivateKey.replace(/^0x/, "")}` as Hex); // validates
  fs.mkdirSync(path.dirname(files.wallet), { recursive: true });
  fs.writeFileSync(files.wallet, JSON.stringify(w, null, 2) + "\n", { mode: 0o600 });
}

export const hasWallet = (): boolean => fs.existsSync(files.wallet);
export const evmAddress = (w: Wallet): string | null => (w.evmKey ? privateKeyToAccount(w.evmKey).address : null);
