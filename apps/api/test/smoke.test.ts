import { describe, expect, it } from "vitest";
import { PRODUCT } from "../src/index.js";

describe("smoke", () => {
  it("loads the package and the shared module", () => {
    expect(PRODUCT).toBe("FoolProof");
  });
});
