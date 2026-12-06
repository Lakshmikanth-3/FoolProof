/**
 * ENSv2 Enhanced Access Control, delegated to the agent itself: the arena (the resolver's admin) grants each wallet
 * agent's own wallet the setter role for ONE record on its name, `agent-status`. The agent then publishes its live
 * terms there: its current fee per try (from /price) and its runway (from its own Hedera books, /ledger). Nothing is
 * typed in: both values are read live and re-written each run.
 * The same agent wallet is then refused on-chain when it tries to write a record it was not delegated (fp:trust,
 * which only the arena may write).
 *   NODE_OPTIONS=--dns-result-order=ipv4first npx tsx scripts/ens-agent-delegation.ts tradebot paybot treasurybot tipbot
 */
import "dotenv/config";
import fs from "node:fs";
import { encodeFunctionData, formatUnits, parseEther } from "viem";
import { getPostedByLabel } from "../apps/api/src/db.js";
import { ensAccount, ensName, ensPublic, ensWallet, etherscanTx, resolverAbi } from "../apps/api/src/ens/chain.js";
import { readText, resolverOf, sendResolver, setTextCall } from "../apps/api/src/ens/records.js";

const API = process.env.API_URL ?? "https://foolproof-api.vercel.app";
const KEY = "agent-status";
const DIR = "proofs/ens-delegation";
fs.mkdirSync(DIR, { recursive: true });
const log = (s: string) => { console.log(s); fs.appendFileSync(`${DIR}/run.log`, s + "\n"); };
const get = async <T,>(path: string): Promise<T> => {
  const r = await fetch(`${API}${path}`);
  if (!r.ok) throw new Error(`${path} answered ${r.status}`);
  return (await r.json()) as T;
};
const hbar = (t: string) => formatUnits(BigInt(t), 8);

log(`# Agent-delegated ENS record ${new Date().toISOString()}`);
const agent = ensAccount("agent");
const pub = ensPublic();
log(`agent wallet ${agent.address}`);
if ((await pub.getBalance({ address: agent.address })) < parseEther("0.0001")) {
  const h = await ensWallet("owner2").sendTransaction({ to: agent.address, value: parseEther("0.0003") } as never);
  await pub.waitForTransactionReceipt({ hash: h });
  log(`test ETH for the agent's gas: ${etherscanTx(h)}`);
}

const labels = process.argv.slice(2);
for (const [i, label] of labels.entries()) {
  const p = await getPostedByLabel(label);
  if (!p?.hedera_account) throw new Error(`${label} is not a posted agent with a Hedera account`);
  const name = ensName(label);
  const resolver = await resolverOf(name);
  log(`\n== ${name}`);

  // 1. the arena delegates exactly this one record to the agent's wallet
  const g = await sendResolver("arena", resolver, encodeFunctionData({ abi: resolverAbi, functionName: "grantSetterRoles", args: [setTextCall(name, KEY, ""), agent.address] }));
  log(`  arena grants the agent wallet the ${KEY} record only: ${g.url}`);

  // 2. the agent publishes its live terms, signed by its own wallet
  const [price, book] = await Promise.all([
    get<{ feeTinybar: string }>(`/price/${p.hedera_account}`),
    get<{ runwayReplies: string; balanceTinybar: string }>(`/ledger/${p.hedera_account}`),
  ]);
  const value = `fee ${hbar(price.feeTinybar)} HBAR per try; runway ${book.runwayReplies} replies; balance ${hbar(book.balanceTinybar)} HBAR; hedera ${p.hedera_account}; updated ${new Date().toISOString().slice(0, 16)}Z`;
  const w = await sendResolver("agent", resolver, setTextCall(name, KEY, value));
  log(`  agent writes ${KEY} = "${value}": ${w.url}`);
  log(`  resolves to: "${await readText(name, KEY)}"`);

  // 3. once: the agent may not write a record it was not delegated
  if (i === 0) {
    const bad = await sendResolver("agent", resolver, setTextCall(name, "fp:trust", "100"), true);
    log(`  agent tries to set fp:trust = 100 on its own name: REJECTED on-chain (${bad.status}): ${bad.url}`);
    log(`  fp:trust still resolves to "${await readText(name, "fp:trust")}" (written by the arena)`);
  }
}
process.exit(0);
