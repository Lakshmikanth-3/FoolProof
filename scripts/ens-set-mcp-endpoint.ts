/** Writes ENSIP-26 agent-endpoint[mcp] on every live foolproof.eth agent that does not have it yet. The agent role holds the grant for this key. */
import "dotenv/config";
import { agentEndpointKey } from "@foolproof/shared";
import { discoverAgents } from "../apps/api/src/ens/discovery.js";
import { readText, resolverOf, sendResolver, setTextCall } from "../apps/api/src/ens/records.js";

const api = process.env.PUBLIC_BASE_URL;
if (!api) throw new Error("PUBLIC_BASE_URL is not set");
const mcp = new URL("/mcp", api).toString();
for (const a of await discoverAgents()) {
  const key = agentEndpointKey("mcp");
  if ((await readText(a.name, key)) === mcp) { console.log(`${a.name}: already ${mcp}`); continue; }
  const r = await sendResolver("agent", await resolverOf(a.name), setTextCall(a.name, key, mcp));
  console.log(`${a.name}: ${r.status} ${r.url}`);
  if (r.status !== "success") process.exitCode = 1;
}
