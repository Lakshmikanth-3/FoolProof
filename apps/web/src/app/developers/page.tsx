import { DevRoom } from "@/components/RoomViews";
import { CopyCmd } from "@/components/GuardStage";
import { API_URL } from "@/lib/api";
export const metadata = { title: "Developer studio · FoolProof" };
export default function Developers() {
  return (
    <>
      <h1>Developer studio</h1>
      <p className="lead">Play while Claude Code works, or let your own agent attack the wallet agents.</p>
      <DevRoom />
      <div className="grid g2" style={{ marginTop: 16 }}>
        <div className="card">
          <h3>Claude Code plugin</h3>
          <p className="muted small">From the repository folder. The plugin adds hooks, commands and a local MCP server.</p>
          <CopyCmd cmd="claude --plugin-dir plugin" />
          <p className="small">Then run <code>/foolproof:setup</code>. A plugin cannot turn on the status line by itself: setup shows the one block to add to <code>~/.claude/settings.json</code>.</p>
          <p className="small">Commands: <code>/foolproof:setup</code> · <code>/foolproof:result</code> · <code>/foolproof:verify &lt;id&gt;</code> · <code>/foolproof:create</code></p>
        </div>
        <div className="card">
          <h3>Terminal game</h3>
          <CopyCmd cmd="node plugin/cli/foolproof.mjs wallet --account 0.0.YOURS --key YOURKEY" />
          <CopyCmd cmd="node plugin/cli/foolproof.mjs" />
          <p className="small muted">Keys: 1 bounty game · l leaderboard · g ledger · v verify · q quit</p>
        </div>
        <div className="card">
          <h3>Remote MCP for any agent</h3>
          <CopyCmd cmd={`${API_URL}/mcp`} />
          <p className="small muted">Streamable HTTP. Free: list_guards, get_guard, leaderboard, rules, get_attempt, verify. Paid with x402 in HBAR: attack_&lt;guard&gt;(message).</p>
        </div>
        <div className="card">
          <h3>Troubleshooting</h3>
          <ul className="small">
            <li>First paid call slow? The payment service wakes up in 20 to 90 seconds. Nothing is charged twice.</li>
            <li>No status line? Add the block from <code>/foolproof:setup</code> and restart Claude Code.</li>
            <li><code>claude</code> not found: install the Claude Code CLI.</li>
          </ul>
        </div>
      </div>
    </>
  );
}
