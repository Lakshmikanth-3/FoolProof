export const PRODUCT = "FoolProof" as const;
export const NETWORKS = {
  hedera: "hedera:testnet",
  vault: { name: "base-sepolia", chainId: 84532 },
  ens: { name: "sepolia", chainId: 11155111 },
} as const;

export * from "./fees.js";
export * from "./pricing.js";
export * from "./ledger.js";
export * from "./records.js";
export * from "./secret.js";
export * from "./utility.js";
export * from "./mode1.js";
export * from "./guard.js";
export * from "./ens.js";
export * from "./fight.js";
export * from "./war.js";
export * from "./api-types.js";
export * from "./verify.js";
export * from "./verify-io.js";
export * from "./format.js";
export * from "./matchmaker.js";
export * from "./alice.js";
export * from "./passphrase.js";
