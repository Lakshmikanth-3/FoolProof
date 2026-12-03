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
