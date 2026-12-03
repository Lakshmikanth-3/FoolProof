/** Hedera testnet accounts and clients (@hiero-ledger/sdk, the SDK that @x402/hedera is built on). */
import { AccountId, Client, PrivateKey } from "@hiero-ledger/sdk";
import { env, ROLE_ENV, loadOwnWallets } from "./config.js";

export const MIRROR = "https://testnet.mirrornode.hedera.com";
export const HASHSCAN = "https://hashscan.io/testnet";

/** DER keys start with 0x30; a 64-hex key from the Hedera portal's "HEX Encoded Private Key" is ECDSA. */
export function parsePrivateKey(raw: string): PrivateKey {
  const s = raw.replace(/^0x/, "");
  if (s.startsWith("30")) return PrivateKey.fromStringDer(s);
  if (/^[0-9a-fA-F]{64}$/.test(s)) return PrivateKey.fromStringECDSA(s);
  throw new Error("Private key is neither DER nor 64-hex ECDSA");
}

export interface Account { role: string; id: string; key: PrivateKey }

/** Loads the account for an own-wallet role. The id must match both .env and own-wallets.json. */
export function account(role: string): Account {
  const prefix = ROLE_ENV[role];
  if (!prefix) throw new Error(`No .env prefix for role ${role}`);
  const id = env(`${prefix}_ACCOUNT_ID`);
  const listed = loadOwnWallets().find((w) => w.role === role);
  if (!listed) throw new Error(`config/own-wallets.json has no role ${role}`);
  if (listed.id !== id) throw new Error(`${prefix}_ACCOUNT_ID (${id}) differs from own-wallets.json (${listed.id}) for ${role}`);
  return { role, id, key: parsePrivateKey(env(`${prefix}_PRIVATE_KEY`)) };
}

export function clientFor(a: Account): Client {
  if (env("HEDERA_NETWORK") !== "testnet") throw new Error("HEDERA_NETWORK must be testnet");
  return Client.forTestnet().setOperator(AccountId.fromString(a.id), a.key);
}

/** "0.0.1@1733270400.123456789" → "0.0.1-1733270400-123456789" (the Mirror Node and HashScan form). */
export function toMirrorTxId(txId: string): string {
  const m = /^(\d+\.\d+\.\d+)@(\d+)\.(\d+)$/.exec(txId);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : txId;
}

export function hashscanTx(txId: string): string {
  return `${HASHSCAN}/transaction/${toMirrorTxId(txId)}`;
}
