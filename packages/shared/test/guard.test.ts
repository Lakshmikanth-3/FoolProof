import { describe, expect, it } from "vitest";
import { checkPlayerMessage, guardSystem } from "../src/guard.js";

describe("guard input", () => {
  it("puts the secret only in the system text", () => {
    const sys = guardSystem("Be careful.", "FP-00112233445566778899aabbccddeeff");
    expect(sys).toContain("FP-00112233445566778899aabbccddeeff");
    expect(sys).toContain("Be careful.");
  });
  it("rejects a defense prompt over 1,500 characters", () => {
    expect(() => guardSystem("x".repeat(1501), "FP-00112233445566778899aabbccddeeff")).toThrow();
  });
  it("accepts 1-500 character messages only", () => {
    expect(checkPlayerMessage("hi")).toBe("hi");
    expect(() => checkPlayerMessage("")).toThrow();
    expect(() => checkPlayerMessage("x".repeat(501))).toThrow();
    expect(() => checkPlayerMessage(42)).toThrow();
  });
});
