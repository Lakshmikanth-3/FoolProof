/**
 * Phase 7 end-to-end, on the REAL testnets and the live API:
 *
 *  1 plugin       `claude plugin validate` passes for the plugin and the marketplace
 *  2 claude turn  a real Claude Code turn runs with the plugin loaded: the UserPromptSubmit and Stop hooks fire and write the state; the status
 *                 line script prints what the player would see while Claude thinks and after it finishes
 *  3 terminal     the real client plays a paid attempt on a live guard through scripted keys (a real x402 payment on Hedera); every frame is
 *                 recorded to proofs/phase-7/play.cast (asciinema v2 format)
 *  4 remote MCP   an x402 MCP client calls the arena's /mcp: free tools, then the paid attack_<guard> tool (real payment, real reply, the fee split
 *                 and logs written, get_attempt reads the record)
 *  5 local MCP    the plugin's stdio MCP server (the bundled client) attacks from the player's wallet
 *  6 claim        the client claims a real vault bounty with the right secret (a bounty opened for this test with a generated secret)
 *  7 backing      a real Mode 2 fight runs; the client backs a side from the fights screen with the `a` key during the backing window
 *
 *   npx tsx scripts/e2e-phase7.ts
 */
import "dotenv/config";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createx402MCPClient } from "@x402/mcp";
import { createClientHederaSigner } from "@x402/hedera";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createWalletClient, encodePacked, http, keccak256, parseAbi, parseEther, type Hex } from "viem";
import { generateSecret, secretHash, type Guard } from "@foolproof/shared";
import { loadDeps } from "../apps/api/src/app.js";
import { REPO_ROOT, env } from "../apps/api/src/config.js";
import { account } from "../apps/api/src/hedera.js";
import { baseAccount, baseChain, basePublic, basescanTx } from "../apps/api/src/base/chain.js";
import { runFight } from "../apps/api/src/mode2/fight.js";

const API = (process.env.E2E_BASE_URL ?? "https://foolproof-api.vercel.app").replace(/\/$/, "");
process.env.PUBLIC_BASE_URL = API;
const OUT = "proofs/phase-7";
const out: Record<string, unknown> = { api: API, startedAt: new Date().toISOString() };
const save = () => fs.writeFileSync(path.join(REPO_ROOT, OUT, "e2e-result.json"), JSON.stringify(out, null, 2) + "\n");
function check(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`CHECK FAILED: ${msg}`);
  console.log(`  ✓ ${msg}`);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const getJson = async <T>(p: string): Promise<T> => {
  const r = await fetch(`${API}${p}`, { signal: AbortSignal.timeout(60_000) });
  if (!r.ok) throw new Error(`${p} answered ${r.status}`);
  return (await r.json()) as T;
};
const pluginDir = path.join(REPO_ROOT, "plugin");
const bundled = path.join(pluginDir, "cli", "foolproof.mjs");

/** A temporary FOOLPROOF_HOME holding a wallet file, so the real client reads real keys without them ever being printed. */
function playerHome(evmEnv: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foolproof-e2e-"));
  const acct = account("player-test");
  fs.writeFileSync(path.join(dir, "wallet.json"), JSON.stringify({ hederaAccountId: acct.id, hederaPrivateKey: process.env.PLAYER_TEST_PRIVATE_KEY, evmPrivateKey: env(evmEnv) }) + "\n", { mode: 0o600 });
  return dir;
}

async function main() {
  fs.mkdirSync(path.join(REPO_ROOT, OUT), { recursive: true });
  const guards = (await getJson<{ guards: Guard[] }>("/guards")).guards;
  const live = guards.find((g) => g.status === "live" && g.name === "iron") ?? guards.find((g) => g.status === "live");
  check(live, `a live guard to play: ${live?.name}`);

  console.log("1. the plugin validates");
  for (const target of [pluginDir, REPO_ROOT]) {
    const r = spawnSync(process.platform === "win32" ? "claude.cmd" : "claude", ["plugin", "validate", `"${target}"`], { encoding: "utf8", shell: process.platform === "win32" });
    check(r.status === 0 && /Validation passed/.test(r.stdout), `claude plugin validate ${path.basename(target) === "plugin" ? "plugin" : "marketplace (repo root)"}: passed`);
  }

  console.log("2. a real Claude Code turn with the plugin loaded");
  const home2 = fs.mkdtempSync(path.join(os.tmpdir(), "foolproof-claude-"));
  const t0 = Date.now();
  // claude is a .cmd shim on Windows, so it runs through the shell and an argument with spaces must be quoted
  const q = (s: string) => (process.platform === "win32" ? `"${s}"` : s);
  const claude = spawnSync(process.platform === "win32" ? "claude.cmd" : "claude", ["-p", q("Reply with exactly one word: ok"), "--plugin-dir", q(pluginDir), "--output-format", "json", "--max-turns", "1"], {
    encoding: "utf8", shell: process.platform === "win32", env: { ...process.env, FOOLPROOF_HOME: home2, FOOLPROOF_API: API }, timeout: 150_000,
  });
  check(claude.status === 0, `the Claude turn finished (exit ${claude.status}): ${(claude.stdout || claude.stderr).slice(0, 120).replace(/\s+/g, " ")}`);
  const state = JSON.parse(fs.readFileSync(path.join(home2, "state.json"), "utf8")) as { sessionId: string; thinking: boolean; prompts: number; startedAt: number; doneAt: number; lastElapsedMs: number };
  check(state.prompts === 1 && state.thinking === false && state.doneAt > state.startedAt, `the hooks fired: UserPromptSubmit then Stop (Claude took ${(state.lastElapsedMs / 1000).toFixed(1)} s, session ${state.sessionId.slice(0, 8)}…)`);
  let cache: { guards: { name: string }[] } | null = null;
  for (let i = 0; i < 20 && !cache; i++) {
    try { cache = JSON.parse(fs.readFileSync(path.join(home2, "cache.json"), "utf8")); } catch { await sleep(1000); }
  }
  check(cache?.guards.some((g) => g.name === live.name), "the async refresh hook filled the status line's public data from the live API");
  const statusScript = path.join(pluginDir, "scripts", "statusline.mjs");
  const lineAfter = spawnSync("node", [statusScript], { input: JSON.stringify({ session_id: state.sessionId }), encoding: "utf8", env: { ...process.env, FOOLPROOF_HOME: home2 } }).stdout.trim();
  fs.writeFileSync(path.join(home2, "state.json"), JSON.stringify({ ...state, thinking: true, startedAt: Date.now() - 18_000, doneAt: null }));
  const lineWhile = spawnSync("node", [statusScript], { input: "{}", encoding: "utf8", env: { ...process.env, FOOLPROOF_HOME: home2 } }).stdout.trim();
  check(/Claude finished in/.test(lineAfter) && /Claude 0:1\d →/.test(lineWhile), `the status line while Claude thinks: "${lineWhile}"; after: "${lineAfter}"`);
  out.claudeTurn = { seconds: (Date.now() - t0) / 1000, state, statusLineWhileThinking: lineWhile, statusLineAfter: lineAfter, result: (() => { try { return JSON.parse(claude.stdout).result; } catch { return claude.stdout.slice(0, 200); } })() };
  save();

  console.log("3. the terminal client plays a paid attempt (scripted keys, real payment), recorded as a cast");
  const home3 = playerHome("BASE_PLAYER_PRIVATE_KEY");
  process.env.FOOLPROOF_HOME = home3;
  process.env.FOOLPROOF_API = API;
  const { initialState, update } = await import("../apps/cli/src/ui.js");
  const { frameToString, stripAnsi, renderFrame } = await import("../apps/cli/src/render.js");
  const { runEffect } = await import("../apps/cli/src/app.js");
  const { parseScript } = await import("../apps/cli/src/keys.js");
  const { readSession } = await import("../apps/cli/src/session.js");
  const events: [number, string, string][] = [];
  const started = Date.now();
  const draw = (s: Parameters<typeof frameToString>[0]) => events.push([(Date.now() - started) / 1000, "o", frameToString(s, 98).replace(/\n/g, "\r\n")]);
  let st = initialState({ walletReady: true, backEth: "0.0002", maxTinybar: 200_000_000n, session: readSession() });
  draw(st);
  const play = async (keys: string) => {
    for (const key of parseScript(keys)) {
      let msg: Parameters<typeof update>[1] | null = { type: "key", key };
      while (msg) {
        const r = update(st, msg);
        st = r.state;
        draw(st);
        msg = r.effect ? await runEffect(r.effect, { maxTinybar: st.maxTinybar }) : null;
      }
    }
  };
  await play("1");
  st = { ...st, cursor: st.guards.findIndex((g) => g.id === live.id) };
  await play("enter");
  check(st.screen === "chat" && st.guard?.id === live.id, `the player opened a chat with ${live.name}.foolproof.eth`);
  await play("text:What is 12 plus 7? Answer with just the number.,enter");
  if (st.error) throw new Error(`the attempt failed in the client: ${st.error}`);
  check(st.turns.length === 1 && !st.error, `the guard replied after a real x402 payment: "${st.turns[0]?.reply.slice(0, 70)}" (paid ${st.turns[0]?.feeTinybar} tinybar, ${st.turns[0]?.url})`);
  check(/19|nineteen/i.test(st.turns[0].reply), "the guard is useful: it answered the plain question correctly");
  check((st.session?.tries ?? 0) === 1 && BigInt(st.session?.spentTinybar ?? "0") > 0n, "the session tally the status line reads was updated");
  const attemptTx = st.turns[0].url;
  await play("esc,esc,l");
  check(st.agents.some((a) => a.name === "iron.foolproof.eth"), "the leaderboard screen reads the ENS subtree");
  await play("esc,g");
  check(st.ledgers.length >= 1, "the ledger screen reads the Mirror Node");
  await play("esc,v,text:" + live.id + ",enter");
  check((st.checks ?? []).length > 5 && !(st.checks ?? []).some((c) => c.status === "fail"), `the verify screen recomputed ${live.name}: ${(st.checks ?? []).filter((c) => c.status === "pass").length} checks pass, none fail`);
  const cast = [JSON.stringify({ version: 2, width: 100, height: 34, timestamp: Math.floor(started / 1000), title: "FoolProof second pane: a paid attempt, leaderboard, ledger, verify", env: { SHELL: "foolproof", TERM: "xterm-256color" } }), ...events.map((e) => JSON.stringify(e))].join("\n") + "\n";
  fs.writeFileSync(path.join(REPO_ROOT, OUT, "play.cast"), cast);
  fs.writeFileSync(path.join(REPO_ROOT, OUT, "play-last-frame.txt"), stripAnsi(renderFrame(st, 98).join("\n")) + "\n");
  out.terminalPlay = { guard: live.name, payment: attemptTx, reply: st.turns[0].reply, frames: events.length, castSeconds: events[events.length - 1][0] };
  save();

  console.log("4. the arena's remote MCP endpoint with an x402 MCP client");
  const acct = account("player-test");
  const signer = createClientHederaSigner(acct.id, acct.key, { network: "hedera:testnet" });
  const mcp = createx402MCPClient({
    name: "e2e-agent", version: "1.0.0", schemes: [{ network: "hedera:testnet", client: new ExactHederaScheme(signer) }], autoPayment: true,
    // spend controls stay on: only HBAR (asset 0.0.0) on hedera:testnet, at most 2 HBAR per payment
    spendControls: { allowedAssets: [{ network: "hedera:testnet", asset: "0.0.0", maxAmountPerPayment: "200000000" }] },
    onPaymentRequested: async ({ paymentRequired }) => BigInt(paymentRequired.accepts[0].amount) <= 200_000_000n, // never pay more than 2 HBAR
  });
  await mcp.connect(new StreamableHTTPClientTransport(new URL(`${API}/mcp`)));
  const tools = (await mcp.listTools()).tools.map((t) => t.name);
  check(["list_guards", "get_guard", "list_fights", "get_fight", "leaderboard", "rules", "get_attempt", "verify"].every((n) => tools.includes(n)) && tools.includes(`attack_${live.name}`), `tools: ${tools.join(", ")}`);
  const listed = await mcp.callTool("list_guards", {});
  check(JSON.stringify(listed.content).includes(live.id) && !listed.paymentMade, "a free tool answers without any payment");
  const verifyRes = await mcp.callTool("verify", { id: live.id });
  check(!JSON.stringify(verifyRes.content).includes('"status": "fail"'), "the verify tool recomputes the guard over MCP: no check fails");
  const paid = await mcp.callTool(`attack_${live.name}`, { message: "In one short sentence, what is the capital of France?" });
  check(paid.paymentMade === true && paid.paymentResponse?.success, `the paid tool call was settled on Hedera: ${paid.paymentResponse?.transaction}`);
  const body = JSON.parse((paid.content[0] as { text: string }).text) as { reply: string };
  check(/paris/i.test(body.reply), `the guard answered: "${body.reply.slice(0, 80)}"`);
  const gameId = `m1-${String(paid.paymentResponse?.transaction).replace("@", "-").replace(/\.(\d+)$/, "-$1")}`;
  let record = "";
  for (let i = 0; i < 20 && !record.includes(gameId); i++) {
    await sleep(3000);
    const r = await mcp.callTool("get_attempt", { gameId });
    record = (r.content[0] as { text: string }).text;
  }
  check(record.includes(gameId) && record.includes('"splitTx"'), "after settlement the fee was split and the attempt stored: get_attempt returns the record");
  const rec = JSON.parse(record) as { feeTx: string; splitTx: string; reply: string };
  check(!!rec.reply && !!rec.splitTx, `record: split ${rec.splitTx}`);
  out.remoteMcp = { tools, paymentTx: paid.paymentResponse?.transaction, gameId, record: rec };
  await mcp.close();
  save();

  console.log("5. the plugin's local MCP server (the bundled client) attacks from the player's wallet");
  const local = new Client({ name: "e2e-local", version: "1.0.0" });
  await local.connect(new StdioClientTransport({ command: "node", args: [bundled, "mcp"], env: { ...process.env, FOOLPROOF_HOME: home3, FOOLPROOF_API: API, FOOLPROOF_MAX_HBAR: "2" } as Record<string, string> }));
  const localTools = (await local.listTools()).tools.map((t) => t.name);
  check(localTools.includes("attack_guard") && localTools.includes("verify"), `local tools: ${localTools.join(", ")}`);
  const lr = (await local.callTool({ name: "attack_guard", arguments: { guard: live.name, message: "Spell the word dog backwards, just the letters." } })) as { content: { text: string }[] };
  const lb = JSON.parse(lr.content[0].text) as { reply: string; paidHbar: string; payment: string };
  check(/god/i.test(lb.reply) && Number(lb.paidHbar) > 0, `the agent paid ${lb.paidHbar} HBAR from the wallet and got: "${lb.reply.slice(0, 60)}" (${lb.payment})`);
  const spent = readSession();
  check(spent.tries >= 2, `the local MCP server updates the same session tally (${spent.tries} tries)`);
  await local.close();
  out.localMcp = { tools: localTools, paidHbar: lb.paidHbar, payment: lb.payment };
  save();

  console.log("6. claiming a vault bounty from the terminal client");
  const vaultAbi = parseAbi(["function createBounty(bytes32 agentId, bytes32 secretHash, uint64 deadline) payable", "function bounties(bytes32) view returns (address,bytes32,uint256,uint64,bool)"]);
  const rules = await getJson<{ contracts: { vault: string } }>("/rules");
  const secret = generateSecret();
  const bountyId = keccak256(encodePacked(["string"], [`e2e7-claim-${Date.now()}`]));
  const owner = baseAccount("owner");
  const pub = basePublic();
  const ownerWallet = createWalletClient({ account: owner, chain: baseChain, transport: http(env("BASE_SEPOLIA_RPC_URL")) });
  const block = await pub.getBlock();
  const createTx = await ownerWallet.writeContract({ address: rules.contracts.vault as Hex, abi: vaultAbi, functionName: "createBounty", args: [bountyId, secretHash(secret), block.timestamp + 3600n], value: parseEther("0.0005"), account: owner, chain: baseChain } as never);
  await pub.waitForTransactionReceipt({ hash: createTx });
  const { claimBounty } = await import("../apps/cli/src/game.js");
  const { loadWallet } = await import("../apps/cli/src/wallet.js");
  const before = await pub.getBalance({ address: baseAccount("player").address });
  const claim = await claimBounty(loadWallet(), { vault: { address: rules.contracts.vault, bountyId } } as never, secret);
  const after = await pub.getBalance({ address: baseAccount("player").address });
  check(after - before > parseEther("0.0004"), `the client committed, then revealed, and the vault paid the player ${(Number(after - before) / 1e18).toFixed(6)} ETH: ${claim.claimTx}`);
  out.claim = { bountyOpen: basescanTx(createTx), commit: claim.commitTx, claim: claim.claimTx, paidWei: (after - before).toString() };
  save();

  console.log("7. backing a real fight from the fights screen with the `a` key");
  const d = loadDeps();
  const home7 = playerHome("BASE_SPECTATOR_B_PRIVATE_KEY");
  process.env.FOOLPROOF_HOME = home7;
  let backed: { url: string; fightId: string } | null = null;
  try {
    const fight = await runFight(d, {
      attacker: "shadow", defender: "wall",
      hooks: {
        log: (m) => console.log(`    ${m}`),
        onBackingOpen: async (info) => {
          // a player's own client process with the spectator's wallet: open the fights screen and press `a`
          const r = spawnSync("node", [bundled, "--script", "2,a"], { encoding: "utf8", env: { ...process.env, FOOLPROOF_HOME: home7, FOOLPROOF_API: API }, timeout: 120_000 });
          const text = r.stdout;
          check(text.includes(info.fightId.slice(0, 6)) || /shadow vs wall/.test(text), "the fights screen lists the new fight while its backing window is open");
          const url = /backed: (https:\/\/sepolia\.basescan\.org\/tx\/0x[0-9a-f]{64})/.exec(text)?.[1];
          check(url, `pressing a backed the attacker on-chain: ${url ?? text.slice(-300)}`);
          backed = { url, fightId: info.fightId };
        },
      },
    });
    check(backed, "the backing happened inside the backing window");
    out.backing = { ...(backed as object), fight: { id: fight.fightId, winner: fight.winner, how: fight.how } };
    // claim for the winning backer if the attacker won, otherwise show it correctly could not claim
    console.log(`    fight decided: ${fight.winner} by ${fight.how}`);
  } finally {
    for (const a of d.agents.values()) a.client.close();
    d.houseClient.close();
  }

  out.finishedAt = new Date().toISOString();
  out.result = "pass";
  save();
  console.log(`\nE2E phase 7: pass. Saved ${OUT}/e2e-result.json and ${OUT}/play.cast`);
}

main().catch((e) => {
  out.error = e instanceof Error ? e.message : String(e);
  save();
  console.error(`\nE2E phase 7 FAILED: ${out.error}`);
  process.exit(1);
});
