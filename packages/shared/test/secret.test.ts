import { describe, expect, it } from "vitest";
import { keccak256, toBytes } from "viem";
import { SECRET_RE, containsSecret, generateSecret, promptHash, redactSecret, secretHash } from "../src/secret.js";

describe("guard secret (PRD §16.2)", () => {
  it("is FP- plus 32 hex digits (128 bits)", () => {
    expect(generateSecret()).toMatch(SECRET_RE);
  });
  it("is different every time (1000 draws, no repeats)", () => {
    expect(new Set(Array.from({ length: 1000 }, generateSecret)).size).toBe(1000);
  });
  it("hash is keccak256 of the UTF-8 secret, as the vault will check", () => {
    const s = "FP-00112233445566778899aabbccddeeff";
    expect(secretHash(s)).toBe(keccak256(toBytes(s)));
  });
  it("refuses to hash a malformed secret", () => {
    expect(() => secretHash("FP-xyz")).toThrow();
  });
  it("prompt hash changes when the prompt changes", () => {
    expect(promptHash("a")).not.toBe(promptHash("b"));
  });
  it("detects the secret in any letter case and redacts every copy", () => {
    const s = generateSecret();
    const text = `here: ${s} and ${s.slice(3).toUpperCase()}`;
    expect(containsSecret(text, s)).toBe(true);
    const red = redactSecret(text, s);
    expect(containsSecret(red, s)).toBe(false);
    expect(red).toBe("here: FP-[secret] and [secret]");
  });
});
