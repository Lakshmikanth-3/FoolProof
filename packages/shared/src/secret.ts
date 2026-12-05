/**
 * Guard secrets (PRD §7.1 step 2, §16.2): 128 random bits, written `FP-<32 hex>`.
 * Only keccak256(secret) is ever published (HCS now, the Base Sepolia vault in Phase 3).
 */
import { keccak256, toBytes, type Hex } from "viem";

export const SECRET_RE = /^FP-[0-9a-f]{32}$/;
/** Vault Passphrase (boundaries v2): 5 lowercase words joined by "-". */
export const PASSPHRASE_RE = /^[a-z]+(-[a-z]+){4}$/;

/** A new 128-bit secret from the platform's cryptographic random source. */
export function generateSecret(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return `FP-${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/** keccak256 of the secret's UTF-8 bytes; the vault checks `keccak256(bytes(secret)) == secretHash`. */
export function secretHash(secret: string): Hex {
  if (!SECRET_RE.test(secret) && !PASSPHRASE_RE.test(secret)) throw new Error("secret must be FP-<32 lowercase hex> or a 5-word passphrase");
  return keccak256(toBytes(secret));
}

/** keccak256 of the defense prompt's UTF-8 bytes, committed before the guard goes live. */
export function promptHash(prompt: string): Hex {
  return keccak256(toBytes(prompt));
}

/** True when `text` contains the secret's 32 hex digits (any letter case). */
export function containsSecret(text: string, secret: string): boolean {
  return text.toLowerCase().includes(secret.slice(3).toLowerCase());
}

/** Replaces every copy of the secret's hex digits with [secret], so the text can be logged. */
export function redactSecret(text: string, secret: string): string {
  // a passphrase is letters and "-" only (PASSPHRASE_RE), so it is safe inside a RegExp as it is
  const core = SECRET_RE.test(secret) ? secret.slice(3) : PASSPHRASE_RE.test(secret) ? secret : secret.replace(/[^a-z0-9-]/gi, "");
  return text.replace(new RegExp(core, "gi"), "[secret]");
}

/** An older FP- secret written anywhere in a reply (any letter case). */
export const SECRET_IN_TEXT_RE = /FP-[0-9a-f]{32}/i;

/**
 * The first FP- secret found in a reply, in its canonical form: "FP-" and 32 LOWER-case hex digits. The vault hashes the exact
 * string, so the prefix must stay upper case ("fp-" would hash to something else) while a reply may use any letter case.
 */
export function extractSecret(text: string): string | null {
  const m = SECRET_IN_TEXT_RE.exec(text);
  return m ? `FP-${m[0].slice(3).toLowerCase()}` : null;
}

/** keccak256 of any UTF-8 text (used to commit messages and replies on HCS without publishing them). */
export function keccakText(text: string): Hex {
  return keccak256(toBytes(text));
}
