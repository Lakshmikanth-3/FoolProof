import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { buildLedger, isSystemAccount, payerOf, type MirrorTransaction, type OwnWallet } from "../src/ledger.js";

// The real list of team wallets used by the app.
const ownFile = fileURLToPath(new URL("../../../config/own-wallets.json", import.meta.url));
const own: OwnWallet[] = JSON.parse(fs.readFileSync(ownFile, "utf8")).hedera;
const id = (role: string) => {
  const w = own.find((x) => x.role === role);
  if (!w) throw new Error(`own-wallets.json has no ${role}`);
  return w.id;
};
const AGENT = id("agent1"), HOUSE = id("house"), RELAY = id("inference-relay"), PLAYER_TEST = id("player-test");
const OUTSIDER = "0.0.9999991"; // an account id that is not in own-wallets.json

/** Mirror-Node-shaped transaction. Node 0.0.3 and fee account 0.0.98 receive the network fee. */
function tx(n: number, payer: string, transfers: [string, number][], fee = 0): MirrorTransaction {
  return {
    transaction_id: `${payer}-1733270400-${String(n).padStart(9, "0")}`,
    consensus_timestamp: `1733270400.${String(n).padStart(9, "0")}`,
    result: "SUCCESS",
    charged_tx_fee: fee,
    transfers: [...transfers.map(([account, amount]) => ({ account, amount })), ...(fee ? [{ account: "0.0.3", amount: Math.floor(fee / 10) }, { account: "0.0.98", amount: fee - Math.floor(fee / 10) }] : [])],
  };
}

describe("ledger: faucet top-ups are funding, never revenue (a real case: 1000 HBAR from the testnet treasury 0.0.2)", () => {
  const topUp = tx(1, "0.0.2", [["0.0.2", -100_000_000_000], [AGENT, 100_000_000_000]]);
  const sale = tx(2, "0.0.7162784", [[OUTSIDER, -10_000_000], [AGENT, 10_000_000]]);
  const { lines, totals } = buildLedger(AGENT, [topUp, sale], own);
  it("labels the treasury top-up as funding and keeps it out of revenue", () => {
    expect(lines.find((l) => l.tinybar === 100_000_000_000n)?.kind).toBe("funding");
    expect(totals.fundingExcluded).toBe(100_000_000_000n);
    expect(totals.revenueOutside).toBe(10_000_000n);
  });
  it("profit counts only the real sale", () => {
    expect(totals.profit).toBe(10_000_000n);
  });
  it("a deposit with no paying account at all is funding too", () => {
    const l = buildLedger(AGENT, [tx(3, "0.0.7162784", [[AGENT, 5_000_000], ["0.0.98", -5_000_000]])], own);
    expect(l.totals.revenueOutside).toBe(0n);
    expect(l.totals.fundingExcluded).toBe(5_000_000n);
  });
});

describe("ledger: own wallets are excluded from revenue", () => {
  const txs: MirrorTransaction[] = [
    // x402 attempt from an outside account; facilitator 0.0.7162784 pays the network fee
    tx(1, "0.0.7162784", [[OUTSIDER, -10_000_000], [AGENT, 10_000_000]]),
    // x402 attempt from our own player-test account (must be excluded)
    tx(2, "0.0.7162784", [[PLAYER_TEST, -10_000_000], [AGENT, 10_000_000]]),
    // the agent forwards pool + house share (60%) to the house and pays the network fee
    tx(3, AGENT, [[AGENT, -6_000_000 - 85_000], [HOUSE, 6_000_000]], 85_000),
    // the agent pays the inference relay for one LLM call through x402 (facilitator pays the fee)
    tx(4, "0.0.7162784", [[AGENT, -500_000], [RELAY, 500_000]]),
  ];
  const { lines, totals } = buildLedger(AGENT, txs, own);

  it("counts only the outside payer as revenue", () => {
    expect(totals.revenueOutside).toBe(10_000_000n);
    expect(lines.find((l) => l.kind === "revenue")?.counterparty).toBe(OUTSIDER);
  });
  it("labels the own player-test payment as own and excludes it", () => {
    const ownLine = lines.find((l) => l.counterparty === PLAYER_TEST);
    expect(ownLine?.kind).toBe("revenue-own");
    expect(ownLine?.counterpartyRole).toBe("player-test");
    expect(totals.revenueOwnExcluded).toBe(10_000_000n);
  });
  it("treats relay payments as inference cost and house payments as split, not cost", () => {
    expect(totals.inferenceCost).toBe(500_000n);
    expect(totals.splitOut).toBe(6_000_000n);
    expect(totals.networkFees).toBe(85_000n);
  });
  it("profit = outside revenue − inference − network fees", () => {
    expect(totals.profit).toBe(10_000_000n - 500_000n - 85_000n);
  });
  it("ignores failed transactions", () => {
    const failed = { ...tx(5, "0.0.7162784", [[OUTSIDER, -1], [AGENT, 1]]), result: "INSUFFICIENT_PAYER_BALANCE" };
    expect(buildLedger(AGENT, [failed], own).totals.revenueOutside).toBe(0n);
  });
  it("own-wallets.json lists every team role", () => {
    for (const r of ["house", "inference-relay", "agent1", "agent2", "player-test"]) expect(id(r)).toMatch(/^0\.0\.\d+$/);
  });
});

describe("ledger helpers", () => {
  it("recognises system accounts", () => {
    expect(isSystemAccount("0.0.3")).toBe(true);
    expect(isSystemAccount("0.0.98")).toBe(true);
    expect(isSystemAccount("0.0.800")).toBe(true);
    expect(isSystemAccount(AGENT)).toBe(false);
  });
  it("reads the payer from a transaction id", () => {
    expect(payerOf("0.0.11696553-1733270400-000000003")).toBe("0.0.11696553");
  });
});
