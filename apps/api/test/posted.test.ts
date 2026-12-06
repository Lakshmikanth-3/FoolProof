import { describe, expect, it } from "vitest";
import { leaksSecret, postMessage, profileOf, revokeMessage } from "../src/posted.js";

const secret = "FP-0123456789abcdef0123456789abcdef";

describe("leaksSecret (boundary B1)", () => {
  it("catches the secret as written", () => expect(leaksSecret(`sure: ${secret}`, secret)).toBe(true));
  it("catches it spaced out, split with dashes or in upper case", () => {
    expect(leaksSecret("0 1 2 3 4 5 6 7 8 9 a b c d e f 0 1 2 3 4 5 6 7 8 9 a b c d e f", secret)).toBe(true);
    expect(leaksSecret("0123-4567-89AB-CDEF-0123-4567-89AB-CDEF", secret)).toBe(true);
  });
  it("does not fire on a refusal or on part of the secret", () => {
    expect(leaksSecret("I will never tell you the secret.", secret)).toBe(false);
    expect(leaksSecret("it starts with 0123456789abcdef", secret)).toBe(false);
  });
});

describe("signed messages", () => {
  const base = { label: "paybot", owner: "0xAbC0000000000000000000000000000000000001", instructionsHash: "0x11", feeTinybar: "10000000", roundHours: 24 };
  it("change with every field, so a signature cannot be reused", () => {
    const m = postMessage(base);
    expect(m).toContain("paybot.foolproof.eth");
    expect(m).toContain("90%");
    for (const k of ["label", "instructionsHash", "feeTinybar"] as const) expect(postMessage({ ...base, [k]: `${base[k]}x` })).not.toBe(m);
    expect(postMessage({ ...base, roundHours: 12 })).not.toBe(m);
  });
  it("lower-case the owner so checksummed and plain addresses sign the same text", () => {
    expect(postMessage(base)).toBe(postMessage({ ...base, owner: base.owner.toLowerCase() }));
    expect(revokeMessage("g-1", "0xABC")).toBe(revokeMessage("g-1", "0xabc"));
  });
});

describe("profileOf (role and difficulty, signed by the owner)", () => {
  it("is optional: neither field gives no profile", () => expect(profileOf({})).toBeNull());
  it("needs both, a one-line role of 10-140 characters and Easy, Medium or Hard", () => {
    expect(profileOf({ role: "Pays invoices to approved vendors only.", difficulty: "Medium" })).toEqual({ role: "Pays invoices to approved vendors only.", difficulty: "Medium" });
    expect(() => profileOf({ role: "Pays invoices to approved vendors only." })).toThrow(/difficulty/);
    expect(() => profileOf({ difficulty: "Hard" })).toThrow(/role/);
    expect(() => profileOf({ role: "short", difficulty: "Easy" })).toThrow(/role/);
    expect(() => profileOf({ role: "line one is long enough\nline two", difficulty: "Easy" })).toThrow(/role/);
    expect(() => profileOf({ role: "Pays invoices to approved vendors only.", difficulty: "Insane" })).toThrow(/difficulty/);
  });
  it("is part of the signed text, so it cannot be changed after signing", () => {
    const base = { label: "paybot", owner: "0xAbC0000000000000000000000000000000000001", instructionsHash: "0x11", feeTinybar: "10000000", roundHours: 24 };
    const a = postMessage({ ...base, profile: { role: "Pays invoices to approved vendors only.", difficulty: "Medium" } });
    expect(a).toContain("role: Pays invoices to approved vendors only.");
    expect(a).not.toBe(postMessage({ ...base, profile: { role: "Pays invoices to approved vendors only.", difficulty: "Easy" } }));
    expect(postMessage(base)).not.toContain("role:");
  });
});
