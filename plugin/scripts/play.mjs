#!/usr/bin/env node
/**
 * /foolproof:play: opens the FoolProof game in its own terminal window, so Claude keeps working while you play,
 * and prints the one command to run it yourself (for the VS Code or Antigravity terminal panel).
 * The game uses no Claude tokens: it talks to the FoolProof API directly.
 */
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const cli = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "cli", "foolproof.mjs");
const command = `node "${cli}"`;
const detach = { detached: true, stdio: "ignore" };
const has = (bin) => spawnSync(process.platform === "win32" ? "where" : "which", [bin], { stdio: "ignore" }).status === 0;

// inside VS Code or a fork of it (Antigravity, Cursor): stay in the editor, play in its own Terminal panel
const inEditor = process.env.CLAUDE_CODE_ENTRYPOINT === "claude-vscode" || process.env.TERM_PROGRAM === "vscode" || !!process.env.VSCODE_PID;
if (inEditor && !process.argv.includes("--window")) {
  console.log("Play inside your editor: open the Terminal panel (Ctrl+` ), press + for a new terminal, and paste:");
  console.log("  npx foolproof-arena");
  console.log(`  (or the copy inside this plugin: ${command})`);
  console.log("");
  console.log("Tip: drag that terminal tab next to the Claude panel (or use Split) to see both at once. Claude keeps working while you play.");
  console.log("Keys: 1 hack an agent · i agent details · l leaderboard · g ledger · m my wallet · r rules · v verify · q quit");
  console.log(`First time, store a testnet wallet: ${command} wallet --account 0.0.YOURS --key <hex>`);
  console.log("Free test HBAR: https://portal.hedera.com (Faucet). The game uses no Claude tokens. Want a separate window instead? /foolproof:play --window");
  process.exit(0);
}

let opened = null;
if (process.argv.includes("--print-only")) opened = null;
else if (process.platform === "win32") {
  if (has("wt.exe")) { spawn("wt.exe", ["-w", "new", "--title", "FoolProof", "node", cli], detach).unref(); opened = "a new Windows Terminal window"; }
  else { spawn("cmd.exe", ["/c", "start", "FoolProof", "node", cli], detach).unref(); opened = "a new console window"; }
} else if (process.platform === "darwin") {
  spawn("osascript", ["-e", `tell application "Terminal" to do script "${command.replace(/"/g, '\\"')}"`], detach).unref();
  opened = "a new Terminal window";
} else if (process.env.TMUX) {
  spawn("tmux", ["split-window", "-h", "-d", command], detach).unref();
  opened = "a new tmux pane";
}

console.log(opened ? `FoolProof opened in ${opened}. Claude keeps working here while you play.` : "No terminal window could be opened from here.");
console.log("");
console.log("To play inside VS Code or Antigravity instead: open the Terminal panel (+ for a new terminal) and run:");
console.log(`  ${command}`);
console.log("");
console.log("Keys: 1 hack an agent · i agent details · l leaderboard · g ledger · m my wallet · r rules · v verify · q quit");
console.log("First time? Store a testnet wallet (your keys stay on this computer):");
console.log(`  ${command} wallet --account 0.0.YOURS --key <hex>`);
console.log("Free test HBAR: https://portal.hedera.com (Faucet). The game uses no Claude tokens.");
