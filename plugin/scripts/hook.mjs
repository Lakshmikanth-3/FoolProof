// The Claude Code hooks. Usage: node hook.mjs prompt|stop|refresh   (the hook payload arrives as JSON on stdin)
import path from "node:path";
import { fileURLToPath } from "node:url";
import { claimReminder, files, openPane, readJson, refreshCache, transition, writeJson } from "./lib.mjs";

const event = process.argv[2];
const here = path.dirname(fileURLToPath(import.meta.url));

async function readPayload() {
  let raw = "";
  for await (const chunk of process.stdin) raw += chunk;
  try {
    return raw.trim() ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

try {
  if (event === "prompt" || event === "stop") {
    const payload = await readPayload();
    let state = transition(readJson(files.state, {}), event, payload);
    if (event === "prompt") {
      const how = openPane(path.join(here, "..", "cli", "foolproof.mjs"), readJson(files.config, {}), state);
      if (how === "tmux" || how === "windows-terminal") state = { ...state, paneOpenedFor: state.sessionId };
    }
    writeJson(files.state, state);
    if (event === "stop") {
      const session = readJson(files.session, null);
      const msg = claimReminder(session);
      if (msg) {
        writeJson(files.session, { ...session, claimNotified: true });
        process.stdout.write(JSON.stringify({ systemMessage: msg }) + "\n");
      }
    }
  } else if (event === "refresh") {
    await readPayload();
    writeJson(files.cache, await refreshCache());
  } else {
    console.error(`foolproof hook: unknown event ${event}`);
    process.exitCode = 1;
  }
} catch (e) {
  // a hook must never break the user's Claude turn: report on stderr and exit 0 (a non-blocking error for the other hooks)
  console.error(`foolproof hook (${event}) failed: ${e instanceof Error ? e.message : e}`);
}
