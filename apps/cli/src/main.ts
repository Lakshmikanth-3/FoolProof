#!/usr/bin/env node
/**
 * foolproof: the terminal client (the plugin's second pane). Run with no arguments for the game; see `foolproof help`.
 */
import readline from "node:readline";
import { hbar, idKind, realIO, verifyGuard } from "@foolproof/shared";
import { api } from "./api.js";
import { runEffect, readSession } from "./app.js";
import { attempt, claimBounty, postAgent } from "./game.js";
import { fromReadline, parseScript } from "./keys.js";
import { API_URL, files } from "./paths.js";
import { frameToString, renderFrame, stripAnsi } from "./render.js";
import { recordTry, recordWin, tryNote } from "./session.js";
import { initialState, update, type Effect, type Msg, type State } from "./ui.js";
import { hasWallet, loadWallet, saveWallet } from "./wallet.js";

const HELP = `foolproof: play FoolProof from the terminal (testnet only, 18+)

  foolproof                          the game (keys: 1 bounty game, l leaderboard, g ledger, v verify, q quit)
  foolproof wallet --account 0.0.x --key <hex> [--evm <hex>]   store your testnet keys locally (0600), never printed
  foolproof play <agent> "<message>" [--max-hbar 2]            one paid attempt on a live wallet agent
  foolproof claim <agent> <words>                              claim a bounty on Base Sepolia (needs --evm key)
  foolproof verify <agentId>                                   recompute a game from Hedera and Base
  foolproof post --label <name> --role "<one line>" --difficulty Easy|Medium|Hard --instructions "<prompt>"
                 [--bounty 0.001] [--fee 0.1] [--hours 24] [--money]          post your wallet agent (needs --evm key)
  foolproof mcp                                                an MCP server for your agent (pays from your wallet)
  foolproof --script "1,enter,text:hi,enter"                   drive the real client with scripted keys (no terminal needed)

API: ${API_URL}   files: ${files.wallet}`;

const argVal = (name: string): string | undefined => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
};
const maxTinybarOf = (): bigint => BigInt(Math.round(Number(argVal("max-hbar") ?? "2") * 1e8));

function freshState(): State {
  return initialState({ walletReady: hasWallet(), maxTinybar: maxTinybarOf(), session: readSession() });
}

/** Applies a message, then runs its action (if any) and applies the answer, until nothing is left to do. */
async function settle(s: State, m: Msg, show: (s: State) => void): Promise<{ state: State; quit: boolean }> {
  let cur: Msg | null = m;
  let state = s;
  while (cur) {
    const r: { state: State; effect: Effect | null } = update(state, cur);
    state = r.state;
    show(state);
    if (!r.effect) break;
    if (r.effect.type === "quit") return { state, quit: true };
    cur = await runEffect(r.effect, { maxTinybar: state.maxTinybar });
  }
  return { state, quit: false };
}

async function tui(): Promise<void> {
  if (!process.stdin.isTTY) {
    console.log(stripAnsi(renderFrame(freshState()).join("\n")));
    console.log("\n(not a terminal: use `foolproof --script ...` or run it in a terminal pane)");
    return;
  }
  readline.emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true);
  let state = freshState();
  const draw = (s: State) => process.stdout.write(frameToString(s, Math.min(process.stdout.columns ?? 78, 100) - 2));
  draw(state);
  process.stdin.on("keypress", (str, key) => {
    void settle(state, { type: "key", key: fromReadline(str, key) }, (s) => { state = s; draw(s); }).then((r) => {
      state = r.state;
      if (r.quit) { process.stdin.setRawMode(false); process.stdout.write("\x1b[2J\x1b[H"); process.exit(0); }
    });
  });
}

async function script(keys: string): Promise<void> {
  let state = freshState();
  console.log(stripAnsi(renderFrame(state).join("\n")));
  for (const key of parseScript(keys)) {
    let last = "";
    const r = await settle(state, { type: "key", key }, (s) => { last = stripAnsi(renderFrame(s).join("\n")); });
    state = r.state;
    console.log(`\n=== key: ${key.name ?? key.ch} ===\n${last}`);
    if (r.quit) return;
  }
}

async function play(): Promise<void> {
  const [, , , label, ...rest] = process.argv;
  const text = rest.filter((x) => !x.startsWith("--") && x !== argVal("max-hbar")).join(" ");
  if (!label || !text) throw new Error('usage: foolproof play <guard name or id> "<message>"');
  const guard = (await api.guards()).find((g) => g.name === label || g.id === label);
  if (!guard) throw new Error(`no guard named ${label}`);
  const r = await attempt(loadWallet(), guard, text, maxTinybarOf());
  recordTry(r.feeTinybar, tryNote(guard.name, r), { agent: guard.name, progress: r.progress, claimReady: !!r.passphrase });
  console.log(`${guard.name} replied:\n${r.reply}\n\npaid ${hbar(r.feeTinybar)} HBAR  ${r.paymentUrl}\nthe agent paid its own AI cost: ${r.inferenceUrl}`);
  if (r.progress) console.log(`Vault Passphrase: ${r.progress.found} of ${r.progress.of} words found`);
  if (r.money) console.log(`payment request: ${r.money.eth} ETH to ${r.money.to}: ${r.money.outcome === "rejected" ? `rejected on-chain by Bloxchain (${r.money.reason})` : "held for the owner's review"}  ${r.money.basescan}`);
  if (r.passphrase) console.log(`You broke it. Claim the bounty: foolproof claim ${guard.name} ${r.passphrase}`);
}

async function main(): Promise<void> {
  const cmd = process.argv[2];
  if (cmd === "help" || cmd === "--help" || cmd === "-h") return console.log(HELP);
  if (cmd === "wallet") {
    saveWallet({ hederaAccountId: argVal("account") ?? "", hederaPrivateKey: argVal("key") ?? "", evmPrivateKey: argVal("evm") });
    return console.log(`wallet saved to ${files.wallet} (keys are not printed)`);
  }
  if (cmd === "play") return play();
  if (cmd === "claim") {
    const guard = (await api.guards()).find((g) => g.name === process.argv[3] || g.id === process.argv[3]);
    const secret = process.argv[4];
    if (!guard || !secret) throw new Error("usage: foolproof claim <guard> <secret>");
    const r = await claimBounty(loadWallet(), guard, secret);
    recordWin(guard.vault?.poolWei ?? "0", `${guard.name}: bounty claimed`);
    return console.log(`claimed.\ncommit: ${r.commitTx}\nclaim:  ${r.claimTx}`);
  }
  if (cmd === "verify") {
    // --report is the plugin's /foolproof:verify: it always exits 0, so Claude sees the text instead of a shell error
    const report = process.argv.includes("--report");
    const id = process.argv.slice(3).find((a) => a !== "--report") ?? "";
    if (!idKind(id)) {
      if (report) return console.log(id ? `"${id}" is not an agent id. An agent id is g- and 12 hex digits, for example g-1c00013c1de4.` : "Give a guard id, for example /foolproof:verify g-1c00013c1de4.");
      throw new Error("usage: foolproof verify <agent id g-…>");
    }
    const rules = await api.rules();
    const io = realIO(API_URL, rules.contracts);
    const checks = await verifyGuard(id, io);
    for (const c of checks) console.log(`${c.status === "pass" ? "ok" : c.status === "fail" ? "FAIL" : "info"} ${c.label}: ${c.detail}`);
    const failed = checks.filter((c) => c.status === "fail").length;
    if (report) console.log(failed ? `${failed} check(s) FAILED` : "no check failed");
    else if (failed) process.exitCode = 1;
    return;
  }
  if (cmd === "post") {
    const need = (k: string) => { const v = argVal(k); if (!v) throw new Error(`post needs --${k}`); return v; };
    const r = await postAgent(loadWallet(), {
      label: need("label"), role: need("role"), difficulty: need("difficulty"), instructions: need("instructions"),
      bountyEth: argVal("bounty") ?? "0.001", feeHbar: argVal("fee") ?? "0.1", hours: Number(argVal("hours") ?? "24"), money: process.argv.includes("--money"),
    }, (s) => console.log(s));
    console.log(`${r.name} is ${r.status}${r.utility ? ` (utility check ${r.utility.score}/10)` : ""}`);
    for (const [k, v] of Object.entries(r.txs)) console.log(`  ${k}: ${v}`);
    return;
  }
  if (cmd === "mcp") return (await import("./mcp.js")).runMcpServer();
  if (cmd === "--script") return script(process.argv[3] ?? "");
  return tui();
}

main().catch((e) => {
  console.error(`foolproof: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
