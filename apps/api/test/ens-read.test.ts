// Reads real foolproof.eth records on Sepolia (no mocks): needs network access.
import { expect, it } from "vitest";

process.env.SEPOLIA_RPC_URL ??= "https://ethereum-sepolia-rpc.publicnode.com";
const { readText } = await import("../src/ens/records.js");

it("reads an agent's status from its own resolver", async () => {
  expect(await readText("tradebot.foolproof.eth", "fp:status")).toBe("safe");
}, 60_000);

it("refuses a name that is not registered", async () => {
  await expect(readText("nobody-here-xyz.foolproof.eth", "fp:status")).rejects.toThrow("has no resolver");
}, 60_000);
