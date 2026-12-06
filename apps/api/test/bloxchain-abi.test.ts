import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { engineBloxErrors, guardControllerAbi } from "../src/abi/bloxchain.js";

const require = createRequire(import.meta.url);

describe("the bundled Bloxchain ABI copy", () => {
  it("equals the installed SDK's GuardController ABI", () => {
    expect(guardControllerAbi).toEqual(require("@bloxchain/sdk/abi/GuardController.abi.json"));
  });
  it("equals the SDK's EngineBlox errors (run node scripts/copy-bloxchain-abi.cjs after an SDK update)", () => {
    expect(engineBloxErrors).toEqual(require("@bloxchain/sdk/abi/EngineBlox.abi.json").filter((x: { type: string }) => x.type === "error"));
  });
});
