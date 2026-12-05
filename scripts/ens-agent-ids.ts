/**
 * Recovers the ERC-8004 agent id of every foolproof.eth agent from the identity registry's own Registered events
 * (from the transaction hashes in our proofs), checks the agentURI names that ENS name, and writes config/ens-agent-ids.json.
 * The API reads that file to verify each name's ENSIP-25 link.
 *   npx tsx scripts/ens-agent-ids.ts
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { decodeEventLog, type Hex } from "viem";
import { REPO_ROOT } from "../apps/api/src/config.js";
import { ens, ensPublic, identityRegistryAbi } from "../apps/api/src/ens/chain.js";

const j = (f: string) => path.join(REPO_ROOT, f);
const txOf = (txs: Record<string, string>): Hex | null => {
  const k = Object.keys(txs).find((x) => /registers the agent in ERC-8004/.test(x));
  return k ? (txs[k].split("/tx/")[1] as Hex) : null;
};

// every proof file that lists ENS creation transactions
const sources: { name: string; tx: Hex }[] = [];
for (const f of fs.readdirSync(j("proofs/phase-4")).filter((x) => /^ens-.*\.json$/.test(x))) {
  const d = JSON.parse(fs.readFileSync(j(`proofs/phase-4/${f}`), "utf8"));
  const tx = d.txs ? txOf(d.txs) : null;
  if (tx) sources.push({ name: d.name, tx });
}
const war = JSON.parse(fs.readFileSync(j("proofs/war/agents.json"), "utf8")) as Record<string, { name: string; ensTxs?: Record<string, string> }>;
for (const a of Object.values(war)) { const tx = a.ensTxs ? txOf(a.ensTxs) : null; if (tx) sources.push({ name: a.name, tx }); }

const out: Record<string, string> = {};
for (const s of sources) {
  const receipt = await ensPublic().getTransactionReceipt({ hash: s.tx });
  let id: bigint | null = null;
  for (const l of receipt.logs) {
    if (l.address.toLowerCase() !== ens.agentRegistry.identityRegistry.toLowerCase()) continue;
    try { const ev = decodeEventLog({ abi: identityRegistryAbi, data: l.data, topics: l.topics }); if (ev.eventName === "Registered") id = ev.args.agentId; } catch { /* other event */ }
  }
  if (id === null) { console.log(`${s.name}: no Registered event in ${s.tx}`); continue; }
  const uri = (await ensPublic().readContract({ address: ens.agentRegistry.identityRegistry, abi: identityRegistryAbi, functionName: "tokenURI", args: [id] })) as string;
  const json = uri.startsWith("data:application/json;base64,") ? Buffer.from(uri.split(",")[1], "base64").toString("utf8") : uri;
  if (!json.includes(s.name)) { console.log(`${s.name}: agent ${id} agentURI does not name it; skipped`); continue; }
  out[s.name] = id.toString();
  console.log(`${s.name}: ERC-8004 agent ${id}`);
}
const file = j("config/ens-agent-ids.json");
fs.writeFileSync(file, JSON.stringify({ _note: "ERC-8004 agent id per ENS name, recovered from the registry's Registered events by scripts/ens-agent-ids.ts.", ...Object.fromEntries(Object.entries(out).sort()) }, null, 2) + "\n");
console.log(`wrote ${Object.keys(out).length} ids to config/ens-agent-ids.json`);
