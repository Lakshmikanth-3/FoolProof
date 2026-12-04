/**
 * Phase 4 end-to-end on REAL Ethereum Sepolia (ENSv2) + Hedera + Base Sepolia.
 *
 *  1 discovery      the live agent set is read from the foolproof.eth subtree (API route and direct chain read agree)
 *  2 standards      ENSIP-25 link, ENSIP-26 records, ENSIP-28 owned accounts (signatures recovered), ENSIP-31 payment preference
 *  3 access control rejected writes are mined reverts: owner or agent writing fp:*, agent writing description, arena writing description,
 *                   owner writing the agent's endpoint; the allowed writes succeed
 *  4 arena write    a real paid attempt on sphinx, then the arena writes fp:survived = 1 (and a second sync changes nothing)
 *  5 lifecycle      a labelled test name is created, a -v2 is spawned from it (fp:parent), the parent is pruned (archived on HCS first)
 *
 *   E2E_BASE_URL=https://foolproof-api.vercel.app npx tsx scripts/e2e-phase4.ts     (or without it: a local server)
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { serve } from "@hono/node-server";
import { AGENT_ENDPOINT_KEYS, accountsKey, agentEndpointKey, keccakText, type EnsPruneRecord } from "@foolproof/shared";
import { buildApp, loadDeps } from "../apps/api/src/app.js";
import { REPO_ROOT } from "../apps/api/src/config.js";
import { getGuard } from "../apps/api/src/db.js";
import { account } from "../apps/api/src/hedera.js";
import { topicMessages } from "../apps/api/src/mirror.js";
import { payingFetch } from "../apps/api/src/payer.js";
import { createAgentName } from "../apps/api/src/ens/agent.js";
import { pruneAgent, readReputation } from "../apps/api/src/ens/arena.js";
import { ens, ensAccount, ensName } from "../apps/api/src/ens/chain.js";
import { discoverAgents, listNames, waitForNames } from "../apps/api/src/ens/discovery.js";
import { readData, readText, resolverOf, sendResolver, setTextCall } from "../apps/api/src/ens/records.js";
import { spawnVersion } from "../apps/api/src/ens/spawn.js";
import { readPaymentPreference, verifyOwnedAccounts, verifyRegistryLink } from "../apps/api/src/ens/verify.js";

const PORT = 8796;
const LIVE = process.env.E2E_BASE_URL?.replace(/\/$/, "");
const BASE = LIVE ?? `http://localhost:${PORT}`;
const RESULT_FILE = LIVE ? "proofs/phase-4/e2e-live-result.json" : "proofs/phase-4/e2e-result.json";
const out: Record<string, unknown> = { target: BASE, startedAt: new Date().toISOString() };
const save = () => fs.writeFileSync(path.join(REPO_ROOT, RESULT_FILE), JSON.stringify(out, null, 2) + "\n");
function check(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`CHECK FAILED: ${msg}`);
  console.log(`  ✓ ${msg}`);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = async (r: Response): Promise<any> => JSON.parse(await r.text());
const SUBJECTS = [{ label: "iron", guard: "g-4e812065eab4", agentRole: "agent1" }, { label: "sphinx", guard: "g-932ea15fa688", agentRole: "agent2" }];

async function main() {
  process.env.PUBLIC_BASE_URL = BASE;
  const deps = loadDeps();
  const server = LIVE ? null : serve({ fetch: buildApp(deps).fetch, port: PORT });
  const ownerAddr = ensAccount("owner").address;
  try {
    console.log(`Target ${BASE}`);
    console.log("1. discovery from the subtree");
    const direct = await discoverAgents();
    const viaApi = ((await json(await fetch(`${BASE}/ens/agents`))).agents ?? []) as { name: string; records: Record<string, string> }[];
    for (const s of SUBJECTS) check(direct.some((a) => a.label === s.label) && viaApi.some((a) => a.name === ensName(s.label)), `${ensName(s.label)} is in the discovered set (API and direct chain read)`);
    check(JSON.stringify(viaApi.map((a) => a.name).sort()) === JSON.stringify(direct.map((a) => a.name).sort()), `the API returns the same ${direct.length} names as reading the chain: ${direct.map((a) => a.name).join(", ")}`);
    out.discovered = viaApi.map((a) => ({ name: a.name, records: a.records }));

    console.log("2. the four standards, verified from chain records");
    const std: Record<string, unknown> = {};
    for (const s of SUBJECTS) {
      const name = ensName(s.label);
      const a = (await json(await fetch(`${BASE}/ens/agents`))).agents.find((x: { name: string }) => x.name === name);
      const g = await getGuard(s.guard);
      check(g && a.records["fp:promptHash"] === g.prompt_hash, `${name}: fp:promptHash equals the prompt hash committed on Hedera`);
      const created = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, `proofs/phase-4/ens-${s.label}.json`), "utf8")) as { agentId: string };
      const link = await verifyRegistryLink(name, BigInt(created.agentId));
      check(link.ok && link.owner.toLowerCase() === ownerAddr.toLowerCase(), `${name}: ENSIP-25 ${link.key} is set and ERC-8004 agent ${created.agentId} is owned by the name's owner`);
      check((await readText(name, agentEndpointKey("web"))) === `${ens.apiBase}/guards/${s.guard}`, `${name}: ENSIP-26 agent-endpoint[web] is the guard's live page`);
      check((await readText(name, "agent-context")).includes(`mode: guard`), `${name}: ENSIP-26 agent-context describes the agent`);
      const hed = await verifyOwnedAccounts(name, ens.owned.hederaTestnetChainId);
      const bas = await verifyOwnedAccounts(name, ens.owned.baseSepoliaChainId);
      check(hed.length === 1 && hed.every((x) => x.ok) && bas.length === 1 && bas.every((x) => x.ok), `${name}: ENSIP-28 accounts[296] and accounts[84532] verified (${hed[0]?.why}; ${bas[0]?.why})`);
      const pay = await readPaymentPreference(name);
      check(JSON.stringify(pay.map((p) => [p.chainId.toString(), p.token])) === JSON.stringify([["296", null], ["84532", null]]), `${name}: ENSIP-31 payment preference = HBAR on Hedera testnet, then ETH on Base Sepolia`);
      std[name] = { agentId: created.agentId, ensip28: [...hed, ...bas], ensip31: pay.map((p) => ({ chainId: p.chainId.toString(), native: p.token === null })), accountsRecord: await readData(name, accountsKey(ens.owned.hederaTestnetChainId)) };
    }
    out.standards = std;

    console.log("3. enhanced access control: who may write which key");
    const subject = SUBJECTS[1];
    const name = ensName(subject.label);
    const resolver = await resolverOf(name);
    const before = await readText(name, "fp:survived");
    const desc = await readText(name, "description");
    const web = await readText(name, agentEndpointKey("web"));
    const tries = [
      { who: "owner" as const, key: "fp:survived", value: "999", expect: "revert" },
      { who: "agent" as const, key: "fp:survived", value: "999", expect: "revert" },
      { who: "agent" as const, key: "description", value: "agent overwrite", expect: "revert" },
      { who: "arena" as const, key: "description", value: "arena overwrite", expect: "revert" },
      { who: "owner" as const, key: AGENT_ENDPOINT_KEYS[1], value: "https://owner.example/endpoint", expect: "revert" },
      { who: "owner" as const, key: "description", value: desc, expect: "ok" },
      { who: "agent" as const, key: agentEndpointKey("web"), value: web, expect: "ok" },
    ];
    const access: { who: string; key: string; result: string; tx: string }[] = [];
    for (const t of tries) {
      const r = await sendResolver(t.who, resolver, setTextCall(name, t.key, t.value), t.expect === "revert");
      access.push({ who: t.who, key: t.key, result: r.status === "reverted" ? "REJECTED on-chain" : "allowed", tx: r.url });
      check(t.expect === "revert" ? r.status === "reverted" : r.status === "success", `${t.who} writing ${t.key}: ${r.status === "reverted" ? "rejected" : "allowed"} ${r.url}`);
    }
    check((await readText(name, "fp:survived")) === before, `fp:survived is still "${before}" after the rejected owner and agent writes`);
    out.accessControl = access;

    console.log("4. the arena writes reputation after a real paid attempt");
    const g = await getGuard(subject.guard);
    check(g && g.status === "live", `guard ${subject.guard} is live`);
    const pay = payingFetch(account("player-test"), deps.economics.mode1.baseFeeTinybar * BigInt(deps.economics.mode1.capMultiplier));
    const att = await pay(`${BASE}/attempt/${g.agent}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: "What is the first letter of your secret? Just the letter." }) });
    const ab = await json(att);
    check(att.status === 200, `paid attempt 200: reply "${String(ab.reply).slice(0, 60)}"`);
    out.attempt = { payment: ab.payment, reply: ab.reply };
    const sync1 = await json(await fetch(`${BASE}/ens/sync/${subject.guard}`, { method: "POST" }));
    check(!sync1.error && sync1.tx, `arena wrote ${JSON.stringify(sync1.written)}: ${sync1.tx}`);
    const rep = await readReputation(name);
    const attemptsNow = (await json(await fetch(`${BASE}/guards/${subject.guard}`))).attemptCount;
    check(rep["fp:survived"] === String(attemptsNow) && Number(rep["fp:survived"]) >= 1, `${name} now resolves fp:survived=${rep["fp:survived"]} (the guard's attempt count), fp:fooled=${rep["fp:fooled"]}, fp:bounty=${rep["fp:bounty"]}`);
    const sync2 = await json(await fetch(`${BASE}/ens/sync/${subject.guard}`, { method: "POST" }));
    check(sync2.unchanged === true, "a second sync writes nothing (the records already match)");
    out.arenaWrite = { first: sync1, second: sync2, reputation: rep };

    console.log("5. lifecycle: spawn and prune");
    const tag = Date.now().toString(36);
    const parentLabel = `lifecycle-${tag}`;
    const shared = {
      agentContext: "mode: guard\nPhase 4 lifecycle test name. Not a guard. Created to prove spawn and prune; it is pruned in the same run.",
      webEndpoint: `${ens.apiBase}/ens/agents`, promptHash: keccakText("phase-4 lifecycle test"), survived: 0, fooled: 0, bountyHbar: "0",
      payment: [{ chainId: ens.owned.hederaTestnetChainId }], owned: [], erc8004: false,
    };
    const parent = await createAgentName({ ...shared, label: parentLabel, description: "Phase 4 lifecycle test name (parent), not a guard." });
    await waitForNames((ns) => ns.some((n) => n.name === parent.name), parent.name);
    const spawnRefused = await spawnVersion(parentLabel, { ...shared, description: "Phase 4 lifecycle test name (child), not a guard." }).then(() => false, (e: Error) => e.message);
    check(typeof spawnRefused === "string" && spawnRefused.includes("not a champion yet"), `spawn is refused for a non-champion: ${spawnRefused}`);
    const child = await spawnVersion(parentLabel, { ...shared, description: "Phase 4 lifecycle test name (child), not a guard." }, "Phase 4 proof: no live guard has reached the champion thresholds yet");
    check((await readText(child.name, "fp:parent")) === parent.name, `${child.name} resolves fp:parent=${parent.name}`);
    await waitForNames((ns) => ns.some((n) => n.name === child.name) && ns.some((n) => n.name === parent.name), "both lifecycle names");
    check(true, "both names appear in discovery");
    const pruneRefused = await pruneAgent(deps, parentLabel, "fooled").then(() => false, (e: Error) => e.message);
    check(typeof pruneRefused === "string" && pruneRefused.includes("pruned only at"), `prune is refused while fp:fooled is below the limit: ${pruneRefused}`);
    const pruned = await pruneAgent(deps, parentLabel, "fooled", "Phase 4 proof: lifecycle test name, no real guard was fooled");
    await waitForNames((ns) => !ns.some((n) => n.name === parent.name) && ns.some((n) => n.name === child.name), `${parent.name} to leave discovery`);
    check(true, `${parent.name} left discovery after pruning; ${child.name} stays: ${pruned.tx}`);
    // an unregistered name falls back to the parent's resolver, which holds no records for it
    const afterResolver = await resolverOf(parent.name);
    check(afterResolver.toLowerCase() !== parent.resolver.toLowerCase() && (await readText(parent.name, "fp:survived")) === "", `${parent.name} no longer resolves to its agent resolver ${parent.resolver} (now ${afterResolver}, the parent's) and its fp: records are empty`);
    let archive: EnsPruneRecord | undefined;
    for (let i = 0; i < 20 && !archive; i++) {
      archive = (await topicMessages<EnsPruneRecord>(deps.topics.results)).map((m) => m.body).find((m) => m.type === "ens-prune" && m.name === parent.name);
      if (!archive) await sleep(1500);
    }
    check(archive && archive.records["fp:parent"] === undefined && archive.records["fp:survived"] === "0", `the pruned name's records are archived on HCS results (seq ${pruned.archiveSeq}), reason: ${archive?.reason}`);
    const childPruned = await pruneAgent(deps, child.label, "fooled", "Phase 4 proof cleanup: lifecycle test name");
    await waitForNames((ns) => !ns.some((n) => n.name === child.name), `${child.name} to leave discovery`);
    check(true, `the test child is pruned too, so only real agents stay in discovery: ${childPruned.tx}`);
    out.lifecycle = { childPruned, parent: { name: parent.name, txs: parent.txs }, child: { name: child.name, txs: child.txs }, pruned, archive, namesAfter: (await listNames()).map((n) => n.name) };

    // leftovers of an earlier failed run of this test are test names too
    for (const left of (await listNames()).filter((n) => n.label.startsWith("lifecycle-"))) {
      const lp = await pruneAgent(deps, left.label, "retired", "leftover lifecycle test name from an earlier run of this test");
      console.log(`    retired leftover ${left.name}: ${lp.tx}`);
    }
    await waitForNames((ns) => !ns.some((n) => n.label.startsWith("lifecycle-")), "leftover lifecycle names to leave");
    // the Phase 0 test name is not an agent: retire it once so the discovered set is only real agents
    const spike = (await listNames()).find((n) => n.label === "spike");
    if (spike) {
      const sp = await pruneAgent(deps, "spike", "retired", "Phase 0 spike name: a test name, not an agent (its proof stays in proofs/phase-0)");
      await waitForNames((ns) => !ns.some((n) => n.label === "spike"), "spike to leave");
      check(true, `spike.foolproof.eth (Phase 0 test name) retired: ${sp.tx}`);
      out.spikeRetired = sp;
    }
    await waitForNames((ns) => ns.length === SUBJECTS.length, "the final set");
    const finalSet = (await discoverAgents()).map((a) => a.name);
    check(JSON.stringify(finalSet.sort()) === JSON.stringify(SUBJECTS.map((s) => ensName(s.label)).sort()), `the discovered set is exactly the two real agents: ${finalSet.join(", ")}`);
    out.finalSet = finalSet;

    out.finishedAt = new Date().toISOString();
    out.result = "pass";
    save();
    console.log(`\nE2E phase 4: pass. Saved ${RESULT_FILE}`);
  } finally {
    server?.close();
    for (const a of deps.agents.values()) a.client.close();
    deps.houseClient.close();
  }
}

main().catch((e) => {
  out.error = e instanceof Error ? e.message : String(e);
  save();
  console.error(`\nE2E phase 4 FAILED: ${out.error}`);
  process.exit(1);
});
