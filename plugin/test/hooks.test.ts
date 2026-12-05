import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain JS module without types
import { STALE_MS, claimReminder, clock, openPane, statusText, transition } from "../scripts/lib.mjs";

const root = path.resolve(__dirname, "..");
const home = () => fs.mkdtempSync(path.join(os.tmpdir(), "foolproof-"));
const run = (script: string, args: string[], dir: string, stdin = "") =>
  spawnSync("node", [path.join(root, "scripts", script), ...args], { input: stdin, env: { ...process.env, FOOLPROOF_HOME: dir }, encoding: "utf8" });
const readState = (dir: string) => JSON.parse(fs.readFileSync(path.join(dir, "state.json"), "utf8"));
const payload = (ev: string, extra = {}) => JSON.stringify({ session_id: "sess-1", transcript_path: "/t.jsonl", cwd: "/work", hook_event_name: ev, ...extra });

describe("hook state transitions", () => {
  it("a prompt starts thinking and records the session", () => {
    const s = transition({}, "prompt", { session_id: "a" }, 1000);
    expect(s).toMatchObject({ sessionId: "a", thinking: true, startedAt: 1000, doneAt: null, prompts: 1 });
  });
  it("stop ends thinking and keeps how long Claude took", () => {
    const s = transition(transition({}, "prompt", { session_id: "a" }, 1000), "stop", { session_id: "a" }, 19_000);
    expect(s).toMatchObject({ thinking: false, doneAt: 19_000, lastElapsedMs: 18_000 });
  });
  it("a second prompt restarts the clock", () => {
    const s = transition(transition(transition({}, "prompt", {}, 1000), "stop", {}, 5000), "prompt", {}, 9000);
    expect(s).toMatchObject({ thinking: true, startedAt: 9000, doneAt: null, prompts: 2 });
  });
  it("a stop without a prompt changes nothing important", () => {
    const s = transition({}, "stop", { session_id: "z" }, 5000);
    expect(s.thinking).toBe(false);
    expect(s.doneAt).toBeNull();
  });
  it("an unknown event is an error", () => expect(() => transition({}, "nope", {})).toThrow());
});

describe("the real hook script, fed real hook payloads", () => {
  it("UserPromptSubmit then Stop write the state a status line needs", () => {
    const dir = home();
    expect(run("hook.mjs", ["prompt"], dir, payload("UserPromptSubmit", { prompt: "write a function" })).status).toBe(0);
    expect(readState(dir)).toMatchObject({ sessionId: "sess-1", thinking: true, prompts: 1 });
    expect(run("hook.mjs", ["stop"], dir, payload("Stop", { stop_hook_active: false })).status).toBe(0);
    const s = readState(dir);
    expect(s.thinking).toBe(false);
    expect(s.lastElapsedMs).toBeGreaterThanOrEqual(0);
  });
  it("prints nothing on stdout, so Claude's context is never polluted", () => {
    const dir = home();
    expect(run("hook.mjs", ["prompt"], dir, payload("UserPromptSubmit")).stdout).toBe("");
  });
  it("garbage on stdin does not break the turn (exit 0)", () => {
    const dir = home();
    const r = run("hook.mjs", ["prompt"], dir, "not json at all");
    expect(r.status).toBe(0);
    expect(readState(dir).thinking).toBe(true);
  });
  it("refresh fetches the live public data into the cache", () => {
    const dir = home();
    const r = run("hook.mjs", ["refresh"], dir, payload("UserPromptSubmit"));
    expect(r.status).toBe(0);
    const cache = JSON.parse(fs.readFileSync(path.join(dir, "cache.json"), "utf8"));
    expect(cache.guards.some((g: { name: string; status: string }) => g.name === "iron" && g.status === "live")).toBe(true);
    expect(cache.fights.length).toBeGreaterThan(0);
  });
  it("a failing refresh reports on stderr and still exits 0", () => {
    const dir = home();
    const r = spawnSync("node", [path.join(root, "scripts", "hook.mjs"), "refresh"], { input: "{}", env: { ...process.env, FOOLPROOF_HOME: dir, FOOLPROOF_API: "http://127.0.0.1:9" }, encoding: "utf8" });
    expect(r.status).toBe(0);
    expect(r.stderr).toContain("refresh) failed");
  });
});

describe("second pane", () => {
  const spawned: string[][] = [];
  const recordSpawn = (cmd: string, args: string[]) => { spawned.push([cmd, ...args]); return { unref() {} }; };
  it("does nothing unless the player turned it on", () => expect(openPane("/c/foolproof.mjs", {}, {}, {}, recordSpawn)).toBe("off"));
  it("splits a tmux pane when inside tmux", () => {
    spawned.length = 0;
    expect(openPane("/c/foolproof.mjs", { autoOpenPane: true }, {}, { TMUX: "1" }, recordSpawn)).toBe("tmux");
    expect(spawned[0].slice(0, 3)).toEqual(["tmux", "split-window", "-h"]);
  });
  it("opens it once per Claude session", () => {
    expect(openPane("/c/foolproof.mjs", { autoOpenPane: true }, { sessionId: "s", paneOpenedFor: "s" }, { TMUX: "1" }, recordSpawn)).toBe("already-open");
  });
  it("says so when the terminal cannot split", () => {
    expect(openPane("/c/foolproof.mjs", { autoOpenPane: true }, {}, {}, recordSpawn)).toMatch(/windows-terminal|no-terminal-support/);
  });
});

describe("status line", () => {
  const cache = {
    guards: [{ name: "iron", status: "live", bountyHbar: "1", roundEnds: "x" }, { name: "sphinx", status: "live", bountyHbar: "1.2", roundEnds: "x" }, { name: "old", status: "settled", bountyHbar: null, roundEnds: "x" }],
    fights: [{ attacker: "shadow", defender: "mute", status: "resolved", winner: "attacker", how: "utility" }],
  };
  const session = { tries: 3, spentTinybar: "30000000", wonWei: "0" };
  it("while Claude thinks it shows the best bounty, the latest fight and the Claude clock", () => {
    const line = statusText({ state: { thinking: true, startedAt: 1000 }, cache, session: null }, 19_000);
    expect(line).toBe("Guard sphinx 1.2 HBAR · Fight shadow vs mute attacker won · Claude 0:18 →");
  });
  it("shows the latest Agent war instead of the old fight when there is one", () => {
    const withWar = { ...cache, wars: [{ id: "0x1", status: "fighting", attackers: [], defenders: [], pieces: 2, winner: null, how: null }] };
    expect(statusText({ state: { thinking: true, startedAt: 1000 }, cache: withWar, session: null }, 19_000)).toBe("Guard sphinx 1.2 HBAR · War 4v4 fighting 2/4 pieces · Claude 0:18 →");
    const done = { ...cache, wars: [{ id: "0x1", status: "resolved", attackers: [], defenders: [], pieces: 0, winner: "defenders", how: "timeout" }] };
    expect(statusText({ state: { thinking: true, startedAt: 1000 }, cache: done, session: null }, 19_000)).toContain("War 4v4 defenders won by timeout");
  });
  it("adds this session's tries and spend", () => {
    expect(statusText({ state: { thinking: true, startedAt: 0 }, cache, session }, 61_000)).toContain("Claude 1:01 → · 3 tries · spent 0.3 HBAR");
  });
  it("after Claude finishes it shows the elapsed time and the tally", () => {
    expect(statusText({ state: { thinking: false, doneAt: 5, lastElapsedMs: 83_000 }, cache, session })).toBe("FoolProof: Claude finished in 1:23 · 3 tries · spent 0.3 HBAR");
  });
  it("shows winnings in ETH when a bounty was claimed", () => {
    const line = statusText({ state: { thinking: false, doneAt: 5, lastElapsedMs: 1000 }, cache, session: { tries: 1, spentTinybar: "10000000", wonWei: "1000000000000000" } });
    expect(line).toContain("won 0.001 ETH");
  });
  it("idle: counts the live guards and points at the client", () => {
    expect(statusText({ state: null, cache, session: null })).toBe("FoolProof · 2 live guards · best bounty 1.2 HBAR · run `foolproof`");
  });
  it("a thinking state older than the stale limit is treated as idle, not stuck", () => {
    expect(statusText({ state: { thinking: true, startedAt: 0 }, cache, session: null }, STALE_MS + 1)).toContain("live guards");
  });
  it("works with no cache at all", () => {
    expect(statusText({ state: { thinking: true, startedAt: 0 }, cache: null, session: null }, 5000)).toBe("FoolProof · Claude 0:05 →");
  });
  it("formats the clock", () => expect(clock(125_000)).toBe("2:05"));
  it("shows the last agent's passphrase progress, then that its bounty is ready to claim", () => {
    const done = { thinking: false, doneAt: 5, lastElapsedMs: 1000 };
    const playing = { ...session, agent: "vault-7ai0", progress: { found: 2, of: 5 } };
    expect(statusText({ state: done, cache, session: playing })).toContain("vault-7ai0 passphrase 2/5");
    expect(statusText({ state: done, cache, session: { ...playing, claimReady: true } })).toContain("vault-7ai0 broken, claim ready");
  });
  it("the Stop hook reminds the player to claim once, not on every turn", () => {
    expect(claimReminder({ ...session, agent: "w", claimReady: true })).toContain("you broke w");
    expect(claimReminder({ ...session, agent: "w", claimReady: true, claimNotified: true })).toBeNull();
    expect(claimReminder({ ...session, agent: "w", claimReady: false })).toBeNull();
  });
  it("the status line script prints one line from real files and ignores the stdin JSON", () => {
    const dir = home();
    fs.writeFileSync(path.join(dir, "state.json"), JSON.stringify({ thinking: false, doneAt: 1, lastElapsedMs: 42_000 }));
    fs.writeFileSync(path.join(dir, "session.json"), JSON.stringify(session));
    const r = run("statusline.mjs", [], dir, JSON.stringify({ session_id: "x", model: { display_name: "Opus" }, cwd: "/w" }));
    expect(r.status).toBe(0);
    expect(r.stdout).toBe("FoolProof: Claude finished in 0:42 · 3 tries · spent 0.3 HBAR\n");
  });
});

describe("plugin files", () => {
  const json = (p: string) => JSON.parse(fs.readFileSync(path.join(root, p), "utf8"));
  it("the manifest names the plugin and the hooks wire both events", () => {
    expect(json(".claude-plugin/plugin.json").name).toBe("foolproof");
    const h = json("hooks/hooks.json").hooks;
    expect(Object.keys(h).sort()).toEqual(["Stop", "UserPromptSubmit"]);
    expect(JSON.stringify(h)).toContain("${CLAUDE_PLUGIN_ROOT}");
  });
  it("every slash command has a description and runs a script that exists", () => {
    for (const f of fs.readdirSync(path.join(root, "commands"))) {
      const text = fs.readFileSync(path.join(root, "commands", f), "utf8");
      expect(text).toMatch(/^---\ndescription: .+/);
      const script = /\$\{CLAUDE_PLUGIN_ROOT\}\/([\w./-]+)/.exec(text)?.[1];
      expect(script && fs.existsSync(path.join(root, script))).toBe(true);
    }
    expect(fs.readdirSync(path.join(root, "commands")).sort()).toEqual(["create.md", "result.md", "setup.md", "verify.md"]);
  });
  it("the MCP config starts the bundled client", () => {
    expect(json(".mcp.json").mcpServers.foolproof.args).toContain("mcp");
  });
});
