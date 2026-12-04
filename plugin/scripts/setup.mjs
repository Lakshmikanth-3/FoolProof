// /foolproof:setup helper: reports what is ready and prints the exact status line setting to add.
import path from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import { files, readJson, writeJson } from "./lib.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const pluginRoot = path.resolve(here, "..");
const arg = process.argv[2];
const cfg = readJson(files.config, {});
if (arg === "auto-pane-on" || arg === "auto-pane-off") {
  writeJson(files.config, { ...cfg, autoOpenPane: arg === "auto-pane-on" });
  console.log(`second pane on prompt: ${arg === "auto-pane-on" ? "ON (tmux or Windows Terminal)" : "off"}`);
  process.exit(0);
}
const settingsFile = path.join(process.env.HOME ?? process.env.USERPROFILE ?? "", ".claude", "settings.json");
const settings = readJson(settingsFile, {});
const statusCmd = `node "${pluginRoot.replace(/\\/g, "/")}/scripts/statusline.mjs"`;
console.log("FoolProof setup check");
console.log(`- wallet: ${fs.existsSync(files.wallet) ? "found" : "none yet. Create a Hedera testnet account at https://portal.hedera.com, then run: node \"" + pluginRoot.replace(/\\/g, "/") + "/cli/foolproof.mjs\" wallet --account 0.0.x --key <hex> [--evm <hex>]"}`);
console.log(`- status line: ${settings.statusLine ? "already set in " + settingsFile + " (" + JSON.stringify(settings.statusLine) + ")" : "not set"}`);
console.log(`- second pane on every prompt: ${cfg.autoOpenPane ? "on" : "off (turn on with: node \"" + pluginRoot.replace(/\\/g, "/") + "/scripts/setup.mjs\" auto-pane-on)"}`);
console.log("\nTo show FoolProof in the status line, add this to ~/.claude/settings.json (a plugin cannot set it for you):");
console.log(JSON.stringify({ statusLine: { type: "command", command: statusCmd, refreshInterval: 5 } }, null, 2));
console.log(`\nPlay: open a second terminal pane and run: node "${pluginRoot.replace(/\\/g, "/")}/cli/foolproof.mjs"`);
