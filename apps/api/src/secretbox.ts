/**
 * Guard secrets at rest: AES-256-GCM with SECRET_STORE_KEY (64 hex characters = 32 bytes).
 * Stored form: base64(iv 12 bytes | tag 16 bytes | ciphertext). Decryption failure throws.
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { env } from "./config.js";

function key(): Buffer {
  const hex = env("SECRET_STORE_KEY");
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) throw new Error("SECRET_STORE_KEY must be 64 hex characters (32 bytes)");
  return Buffer.from(hex, "hex");
}

export function sealSecret(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}

export function openSecret(sealed: string): string {
  const raw = Buffer.from(sealed, "base64");
  const d = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
}
