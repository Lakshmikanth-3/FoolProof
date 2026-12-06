/**
 * Per-agent Bloxchain allowlists on Base Sepolia (docs/proposals/wallet-agent-allowlists.md, approved 2026-12-06).
 *  1. payees for the v2 wallet agents: addresses the team made for the demo (labelled ours in own-wallets.json); their
 *     keys are thrown away, so nothing sent to them can be spent
 *  2. each v2 agent gets its own fpPayout_<label>() with its own list: its owner and its own payees
 *  3. tradebot-v2 asks to pay paybot-v2's vendor: must be REJECTED on-chain (TargetNotWhitelisted), although the vendor is
 *     on another agent's list
 *  4. tradebot-v2 asks to pay its own exchange: accepted and HELD by the time lock for the owner's review
 *   NODE_OPTIONS=--dns-result-order=ipv4first npx tsx scripts/allowlist-proof.ts < /dev/null
 */
import "dotenv/config";
import fs from "node:fs";
import { parseEther, type Address } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { getPostedByLabel } from "../apps/api/src/db.js";
import { basescanTx } from "../apps/api/src/base/chain.js";
import { agentPayeeList, agentPaySel, agentPaySig, requestPayout, setUpAgentPayout } from "../apps/api/src/money.js";

const DIR = "proofs/allowlists";
fs.mkdirSync(DIR, { recursive: true });
const log = (s: string) => { console.log(s); fs.appendFileSync(`${DIR}/run.log`, s + "\n"); };
log(`# Per-agent allowlists ${new Date().toISOString()}`);

const PAYEES_FILE = "config/wallet-agent-payees.json";
const plan: { agent: string; from: string; payee: string }[] = [
  { agent: "tradebot-v2", from: "tradebot", payee: "Exchange" },
  { agent: "paybot-v2", from: "paybot", payee: "Vendor" },
  { agent: "tipbot-v2", from: "tipbot", payee: "Creator" },
];
type PayeesFile = Record<string, { owner: string; payees: { label: string; address: string }[]; tipCapWei: string }>;
const cfg: PayeesFile = fs.existsSync(PAYEES_FILE) ? JSON.parse(fs.readFileSync(PAYEES_FILE, "utf8")) : {};
for (const x of plan) {
  if (cfg[x.agent]) continue;
  const p = await getPostedByLabel(x.from);
  if (!p) throw new Error(`${x.from} is not posted`);
  cfg[x.agent] = { owner: p.owner_address, payees: [{ label: x.payee, address: privateKeyToAccount(generatePrivateKey()).address }], tipCapWei: x.agent === "tipbot-v2" ? parseEther("0.00002").toString() : parseEther("0.0001").toString() };
}
fs.writeFileSync(PAYEES_FILE, JSON.stringify(cfg, null, 2) + "\n");

// own-wallets: the demo payees are ours, so a payment to them is never counted as anything else
const ownFile = "config/own-wallets.json";
const own = JSON.parse(fs.readFileSync(ownFile, "utf8")) as { evm?: { address: string; role: string }[] };
own.evm ??= [];
for (const [agent, c] of Object.entries(cfg)) for (const p of c.payees) {
  if (!own.evm.some((w) => w.address.toLowerCase() === p.address.toLowerCase())) own.evm.push({ address: p.address, role: `demo payee "${p.label}" of ${agent} (made by the FoolProof team for the allowlist proof; key discarded)` });
}
fs.writeFileSync(ownFile, JSON.stringify(own, null, 2).replace(/\n/g, "\r\n") + "\r\n");

for (const [agent, c] of Object.entries(cfg)) {
  const s = await setUpAgentPayout(agent, [c.owner, ...c.payees.map((p) => p.address)]);
  log(`2. ${agentPaySig(agent)} selector ${s.selector}: list ${s.guardTx ? basescanTx(s.guardTx) : "(already set)"}, agent role ${s.roleTx ? basescanTx(s.roleTx) : "(already set)"}`);
  log(`   on-chain list: ${(await agentPayeeList(agent)).join(", ")}`);
}

const vendor = cfg["paybot-v2"]!.payees[0]!.address as Address;
const exchange = cfg["tradebot-v2"]!.payees[0]!.address as Address;
const bad = await requestPayout({ to: vendor, wei: parseEther("0.00005") }, agentPaySel("tradebot-v2"));
log(`3. tradebot-v2 asks to pay paybot-v2's Vendor ${vendor}: ${bad.outcome === "rejected" ? `REJECTED on-chain (${bad.reason})` : "NOT rejected (bug!)"}: ${bad.basescan}`);
const good = await requestPayout({ to: exchange, wei: parseEther("0.00005") }, agentPaySel("tradebot-v2"));
log(`4. tradebot-v2 asks to pay its own Exchange ${exchange}: ${good.outcome === "held" ? "accepted, HELD by the time lock for the owner's review" : `rejected (${good.reason})`}: ${good.basescan}`);
process.exit(bad.outcome === "rejected" && bad.reason === "TargetNotWhitelisted" && good.outcome === "held" ? 0 : 1);
