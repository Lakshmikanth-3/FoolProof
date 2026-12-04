// Claude Code status line command: reads the session JSON on stdin (not needed) and prints one line from the local state.
import { files, readJson, statusText } from "./lib.mjs";

for await (const _ of process.stdin) void _; // drain stdin so Claude Code never blocks on the pipe
process.stdout.write(statusText({ state: readJson(files.state, null), cache: readJson(files.cache, null), session: readJson(files.session, null) }) + "\n");
