import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { base58, foolproofUaid, uaid, uaidCanonical } from "../src/uaid.js";

describe("HCS-14 UAID", () => {
  it("base58 matches known vectors", () => {
    expect(base58(new TextEncoder().encode("Hello World!"))).toBe("2NEpo7TZRRrLZSi2U");
    expect(base58(new Uint8Array([0, 0, 1]))).toBe("112");
  });
  it("canonical JSON normalizes and sorts", () => {
    expect(uaidCanonical({ registry: " HOL ", name: "A", version: "1", protocol: "MCP", nativeId: "hedera:testnet:0.0.1", skills: [17, 0] }))
      .toBe('{"name":"A","nativeId":"hedera:testnet:0.0.1","protocol":"mcp","registry":"hol","skills":[0,17],"version":"1"}');
  });
  it("id is the base58 SHA-384 of the canonical JSON, parameters in spec order", () => {
    const i = { registry: "foolproof", name: "tradebot.foolproof.eth", version: "1", protocol: "mcp", nativeId: "hedera:testnet:0.0.11757317", skills: [] };
    const id = base58(createHash("sha384").update(uaidCanonical(i)).digest());
    expect(uaid(i)).toBe(`uaid:aid:${id};uid=0;registry=foolproof;proto=mcp;nativeId=hedera:testnet:0.0.11757317`);
    expect(foolproofUaid("tradebot.foolproof.eth", "1", "0.0.11757317")).toBe(uaid(i));
  });
  it("any change to a canonical field changes the id", () => {
    expect(foolproofUaid("a.foolproof.eth", "1", "0.0.1")).not.toBe(foolproofUaid("a.foolproof.eth", "2", "0.0.1"));
  });
  it("refuses a missing field", () => {
    expect(() => uaid({ registry: "", name: "a", version: "1", protocol: "mcp", nativeId: "x", skills: [] })).toThrow(/registry/);
  });
});
