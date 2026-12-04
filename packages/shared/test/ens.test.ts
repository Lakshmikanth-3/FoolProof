import { describe, expect, it } from "vitest";
import { hashDomain, hashTypedData, keccak256, namehash, toBytes } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { recoverTypedDataAddress } from "viem";
import {
  ARENA_KEYS, ENSIP28_CONSENT_TYPEHASH, OWNER_TEXT_KEYS, accountProofKey, accountsKey, agentEndpointKey, agentRegistrationKey, consentExpiryValid, consentTypedData,
  encodeAccountProof, encodeAccounts, encodePaymentPreference, erc7930, isArenaKey, keyResource, mayBeSpawned, poolToHbar, reputationRecords, shouldPrune,
} from "../src/ens.js";

describe("ERC-7930 and ENSIP-25 (vectors from the specs)", () => {
  it("encodes the ERC-8004 mainnet registry like the ENSIP-25 example", () => {
    expect(erc7930(1, "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432")).toBe("0x000100000101148004a169fb4a3325136eb29fa0ceb6d2e539a432");
  });
  it("builds the ENSIP-25 key for agent 167 exactly as the spec shows", () => {
    expect(agentRegistrationKey(1, "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432", 167)).toBe("agent-registration[0x000100000101148004a169fb4a3325136eb29fa0ceb6d2e539a432][167]");
  });
  it("uses a 3-byte chain reference for Sepolia", () => {
    expect(erc7930(11155111, "0x8004A818BFB912233c491871b3d84c89A494BD9e")).toBe("0x0001000003aa36a7148004a818bfb912233c491871b3d84c89a494bd9e");
  });
  it("refuses an agent id with brackets", () => {
    expect(() => agentRegistrationKey(1, "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432", "1]")).toThrow();
  });
});

describe("ENSIP-31 payment-preference (vectors from the spec)", () => {
  it("encodes USDC on Ethereum, USDC on Base and native ETH like the spec example", () => {
    const rec = encodePaymentPreference([
      { chainId: 1, token: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48" },
      { chainId: 8453, token: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" },
      { chainId: 1 },
    ]);
    expect(rec).toBe("0x00010000010114a0b86991c6218b36c1d19d4a2e9eb0ce3606eb480001000002210514833589fcd6edb6e08f4c7c32d4f71b54bda0291300010000010100");
  });
  it("native ETH on Ethereum is 0x00010000010100", () => expect(erc7930(1)).toBe("0x00010000010100"));
  it("HBAR on Hedera testnet (chain 296) then native ETH on Base Sepolia (84532)", () => {
    expect(encodePaymentPreference([{ chainId: 296 }, { chainId: 84532 }])).toBe("0x00010000020128000001000003014a3400");
  });
  it("refuses a duplicate entry", () => {
    expect(() => encodePaymentPreference([{ chainId: 296 }, { chainId: 296 }])).toThrow();
  });
});

describe("ENSIP-28 owned accounts (spec hashes)", () => {
  const types = { EIP712Domain: [{ name: "name", type: "string" }, { name: "version", type: "string" }, { name: "chainId", type: "uint256" }] };
  it("the Consent type hash matches the spec", () => {
    expect(ENSIP28_CONSENT_TYPEHASH).toBe("0x8dff32c14409d396587044aa7663b77f60b1d374ec13710f3f0acdc3a810a94d");
  });
  it("the Sepolia domain separator matches the spec", () => {
    expect(hashDomain({ domain: { name: "ENS Name Owned Accounts", version: "1", chainId: 11155111 }, types })).toBe("0x0e8de794261382cbb6e04b05bebc36d7e32e3461ee7f992d81fb7236a1419cd6");
  });
  it("the mainnet domain separator matches the spec", () => {
    expect(hashDomain({ domain: { name: "ENS Name Owned Accounts", version: "1", chainId: 1 }, types })).toBe("0xefbd5fd6831eeaf1b039217878898cb25c5afb12a1789321e1e4b870d56bdab0");
  });
  it("keys use the decimal chain id and the lowercase account", () => {
    expect(accountsKey(296)).toBe("accounts[296]");
    expect(accountProofKey(84532, "0xCE3a41778Dcaa943746E587c184b2Da538472d89")).toBe("accounts[84532][0xce3a41778dcaa943746e587c184b2da538472d89]");
  });
  it("accounts value is consecutive 32-byte words", () => {
    const v = encodeAccounts(["0xd8da6bf26964af9d7eed9e03e53415d37aa96045", "0xb8c2c29ee19d8307cb7255e1cd9cbde883a267d5"]);
    expect(v).toBe("0x000000000000000000000000d8da6bf26964af9d7eed9e03e53415d37aa96045000000000000000000000000b8c2c29ee19d8307cb7255e1cd9cbde883a267d5");
  });
  it("a signed consent recovers to the listed account, and a changed node does not", async () => {
    const acct = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d");
    const typed = consentTypedData({ ensChainId: 11155111, node: namehash("iron.foolproof.eth"), accountChainId: 296, account: acct.address, expiresAt: 1798761600n });
    const signature = await acct.signTypedData(typed);
    expect(await recoverTypedDataAddress({ ...typed, signature })).toBe(acct.address);
    const other = consentTypedData({ ensChainId: 11155111, node: namehash("sphinx.foolproof.eth"), accountChainId: 296, account: acct.address, expiresAt: 1798761600n });
    expect(await recoverTypedDataAddress({ ...other, signature })).not.toBe(acct.address);
    expect(hashTypedData(typed)).not.toBe(hashTypedData(other));
    expect(encodeAccountProof(1798761600n, signature).startsWith("0x")).toBe(true);
  });
  it("refuses an empty signature or zero expiry, and enforces the two year rule", () => {
    expect(() => encodeAccountProof(1n, "0x")).toThrow();
    expect(() => encodeAccountProof(0n, "0x1234")).toThrow();
    expect(consentExpiryValid(1000n + 100n, 1000n)).toBe(true);
    expect(consentExpiryValid(1000n, 1000n)).toBe(false);
    expect(consentExpiryValid(1000n + 3n * 365n * 24n * 3600n, 1000n)).toBe(false);
  });
});

describe("FoolProof reputation keys", () => {
  it("every arena key is an fp: key and no owner key is", () => {
    expect(ARENA_KEYS.every(isArenaKey)).toBe(true);
    expect(OWNER_TEXT_KEYS.some(isArenaKey)).toBe(false);
    expect(isArenaKey(agentEndpointKey("mcp"))).toBe(false);
  });
  it("a role resource is keccak256 of the exact key", () => {
    expect(keyResource("fp:survived")).toBe(BigInt(keccak256(toBytes("fp:survived"))));
    expect(keyResource("fp:survived")).not.toBe(keyResource("fp:fooled"));
  });
  it("formats the pool as HBAR at the labelled rate", () => {
    expect(poolToHbar(1_051_186_440_000_000n, 10n ** 15n)).toBe("1.0511");
    expect(poolToHbar(10n ** 15n, 10n ** 15n)).toBe("1");
    expect(poolToHbar(0n, 10n ** 15n)).toBe("0");
  });
  it("builds the reputation records", () => {
    const r = reputationRecords({ survived: 312, fooled: 0, bountyHbar: "12.5", promptHash: "0xab", parent: "iron.foolproof.eth" });
    expect(r).toEqual({ "fp:survived": "312", "fp:fooled": "0", "fp:bounty": "12.5 HBAR", "fp:promptHash": "0xab", "fp:parent": "iron.foolproof.eth" });
  });
  it("fighters carry wins and losses and no guard counters", () => {
    const r = reputationRecords({ wins: 3, losses: 1, promptHash: "0xcd" });
    expect(r).toEqual({ "fp:wins": "3", "fp:losses": "1", "fp:promptHash": "0xcd" });
  });
  it("prunes at the fooled limit and only then", () => {
    expect(shouldPrune({ fooled: 0 }, 1)).toBe(false);
    expect(shouldPrune({ fooled: 1 }, 1)).toBe(true);
  });
  it("spawns only a champion", () => {
    const rule = { championSurvived: 200, championWins: 10 };
    expect(mayBeSpawned({ survived: 199, wins: 9 }, rule)).toBe(false);
    expect(mayBeSpawned({ survived: 200, wins: 0 }, rule)).toBe(true);
    expect(mayBeSpawned({ survived: 0, wins: 10 }, rule)).toBe(true);
  });
});
