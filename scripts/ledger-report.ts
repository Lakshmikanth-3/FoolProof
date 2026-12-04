/**
 * Economics report from live Hedera data only: revenue by counterparty (our own wallets labelled and EXCLUDED), costs, profit and
 * runway per agent, the list of outside wallets with HashScan links, and the HCS ledger topics.
 *   npx tsx scripts/ledger-report.ts            -> writes proofs/phase-8/LEDGER.md and ledger.json
 */
import "dotenv/config";
import { mkdirSync, writeFileSync } from "node:fs";
import { buildLedger, hbar } from "@foolproof/shared";
import { loadEconomics, loadOwnWallets, loadTopics } from "../apps/api/src/config.js";
import { accountBalance, accountTransactions, topicMessages } from "../apps/api/src/mirror.js";
import { hashscanTx } from "../apps/api/src/hedera.js";

const HASHSCAN = "https://hashscan.io/testnet";
const own = loadOwnWallets();
const topics = loadTopics();
const price = loadEconomics().relay.priceTinybar;
const roleOf = new Map(own.map((w) => [w.id, w.role]));
const agents = [...own.filter((w) => w.role === "agent1" || w.role === "agent2").map((w) => w.id)];

const out: string[] = [];
const json: Record<string, unknown> = { generatedAt: new Date().toISOString(), agents: {} };
const outsideWallets = new Map<string, { tinybar: bigint; txs: string[] }>();
let totalOutside = 0n, totalProfit = 0n;
out.push("# Economics report (Phase 8)", "", `Generated ${new Date().toISOString()} from the Hedera testnet Mirror Node and HCS. Nothing here is typed in by hand.`, "",
  "Rules: money in from a wallet in `config/own-wallets.json` is **own** and EXCLUDED; money from the faucet/treasury is **funding** and EXCLUDED; only payments from other wallets are outside revenue. Profit = outside revenue − inference cost − network fees − other costs (the fee split to the house and pool is a distribution, not a cost).", "");

for (const a of agents) {
  const { lines, totals } = buildLedger(a, await accountTransactions(a), own);
  const balance = await accountBalance(a);
  totalOutside += totals.revenueOutside; totalProfit += totals.profit;
  for (const l of lines.filter((x) => x.kind === "revenue" && x.counterparty)) {
    const e = outsideWallets.get(l.counterparty as string) ?? { tinybar: 0n, txs: [] };
    e.tinybar += l.tinybar; e.txs.push(l.txId); outsideWallets.set(l.counterparty as string, e);
  }
  const byCp = new Map<string, bigint>();
  for (const l of lines.filter((x) => x.kind === "revenue-own")) byCp.set(`${l.counterparty} (${l.counterpartyRole})`, (byCp.get(`${l.counterparty} (${l.counterpartyRole})`) ?? 0n) + l.tinybar);
  const ledgerTopic = topics.ledger[a];
  const msgs = ledgerTopic ? await topicMessages<unknown>(ledgerTopic) : [];
  out.push(`## ${roleOf.get(a)} · [${a}](${HASHSCAN}/account/${a})`, "",
    "| | HBAR |", "|---|---:|",
    `| Outside revenue | ${hbar(totals.revenueOutside)} |`,
    `| Own wallets (excluded) | ${hbar(totals.revenueOwnExcluded)} |`,
    `| Faucet / funding (excluded) | ${hbar(totals.fundingExcluded)} |`,
    `| Inference cost (paid to the relay) | ${hbar(totals.inferenceCost)} |`,
    `| Network fees | ${hbar(totals.networkFees)} |`,
    `| Split to house and pool (distribution) | ${hbar(totals.splitOut)} |`,
    `| **Profit** | **${hbar(totals.profit)}** |`,
    `| Balance now | ${hbar(balance)} |`,
    `| Runway (relay replies it can still pay) | ${(balance / price).toString()} |`, "",
    byCp.size ? `Own-wallet payments by counterparty: ${[...byCp].map(([k, v]) => `${k} ${hbar(v)}`).join(" · ")}` : "No own-wallet payments.", "",
    ledgerTopic ? `HCS ledger topic: [${ledgerTopic}](${HASHSCAN}/topic/${ledgerTopic}) · ${msgs.length} messages` : "", "");
  (json.agents as Record<string, unknown>)[a] = { role: roleOf.get(a), balance: balance.toString(), totals: Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, v.toString()])), ledgerTopic: ledgerTopic ?? null, ledgerMessages: msgs.length };
}

out.push("## Outside wallets", "");
if (outsideWallets.size === 0) out.push("**None yet.** Every payment so far came from our own test wallet, which is labelled and excluded. Outside revenue is 0 HBAR until another team plays; see `docs/ONBOARDING.md`.", "");
else {
  out.push("| Wallet | Paid (HBAR) | Payments |", "|---|---:|---|");
  for (const [w, e] of outsideWallets) out.push(`| [${w}](${HASHSCAN}/account/${w}) | ${hbar(e.tinybar)} | ${e.txs.map((t) => `[tx](${hashscanTx(t)})`).join(" ")} |`);
  out.push("");
}
out.push("## Total", "", `Outside revenue ${hbar(totalOutside)} HBAR · profit ${hbar(totalProfit)} HBAR across ${agents.length} guard agents.`, "");
json.totalOutsideTinybar = totalOutside.toString(); json.totalProfitTinybar = totalProfit.toString(); json.outsideWallets = [...outsideWallets.keys()];
mkdirSync("proofs/phase-8", { recursive: true });
writeFileSync("proofs/phase-8/LEDGER.md", out.join("\n"));
writeFileSync("proofs/phase-8/ledger.json", JSON.stringify(json, null, 2));
console.log(out.join("\n"));
