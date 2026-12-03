import { describe, expect, it } from "vitest";
import { PRODUCT } from "../src/index.js";

describe("smoke", () => {
  it("loads the package and the shared module", () => {
    expect(PRODUCT).toBe("FoolProof");
  });
});

import { NETWORKS } from "../src/index.js";
describe("networks", () => {
  it("pins the PRD networks", () => {
    expect(NETWORKS.vault.chainId).toBe(84532);
    expect(NETWORKS.ens.chainId).toBe(11155111);
    expect(NETWORKS.hedera).toBe("hedera:testnet");
  });
});
