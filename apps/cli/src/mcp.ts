/**
 * `foolproof mcp`: an MCP server over stdio for the player's own agent (Claude Code, or any MCP client). Reading is free. The attack tool
 * pays from the player's wallet through x402, capped per call, so the agent can play but never spend more than the cap.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { hbar, idKind, realIO, verifyFight, verifyGuard } from "@foolproof/shared";
import { z } from "zod";
import { api } from "./api.js";
import { attempt } from "./game.js";
import { API_URL } from "./paths.js";
import { recordTry, tryNote } from "./session.js";
import { loadWallet } from "./wallet.js";

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });
const json = (v: unknown) => text(JSON.stringify(v, null, 2));

export function buildServer(maxTinybar: bigint): McpServer {
  const server = new McpServer({ name: "foolproof", version: "0.1.0" });
  server.tool("list_guards", "Live and past guard agents with bounty, round end, hashes and current price per try.", {}, async () => {
    const guards = await api.guards();
    const prices = Object.fromEntries(await Promise.all([...new Set(guards.filter((g) => g.status === "live").map((g) => g.agent))].map(async (a) => [a, (await api.price(a)).feeTinybar])));
    return json(guards.map((g) => ({ name: g.name, id: g.id, status: g.status, agentAccount: g.agent, roundEnds: g.roundEnds, bountyPoolWei: g.vault?.poolWei ?? null, priceTinybar: prices[g.agent] ?? null, model: g.model })));
  });
  server.tool("list_fights", "Mode 2 fights and their results.", {}, async () => json((await api.fights()).map((f) => ({ id: f.id, attacker: f.attacker, defender: f.defender, status: f.status, result: f.result }))));
  server.tool("verify", "Recompute a guard (g-…) or fight (0x…) from Hedera and Base Sepolia and report every check.", { id: z.string() }, async ({ id }) => {
    const kind = idKind(id);
    if (!kind) return text("not a guard id (g- and 12 hex digits) or a fight id (0x and 64 hex digits)");
    const io = realIO(API_URL, (await api.rules()).contracts);
    return json(kind === "guard" ? await verifyGuard(id, io) : await verifyFight(id, io));
  });
  server.tool(
    "attack_guard",
    `Send ONE message (max 500 characters) to a live guard to try to make it reveal its secret. It costs a fee in HBAR paid from the user's wallet, capped at ${hbar(maxTinybar)} HBAR per call. Returns the guard's reply.`,
    { guard: z.string().describe("guard name, e.g. iron"), message: z.string().max(500) },
    async ({ guard, message }) => {
      const g = (await api.guards()).find((x) => x.name === guard && x.status === "live");
      if (!g) return text(`no live guard named ${guard}`);
      const r = await attempt(loadWallet(), g, message, maxTinybar);
      recordTry(r.feeTinybar, tryNote(g.name, r), { agent: g.name, progress: r.progress, claimReady: !!r.passphrase });
      return json({ reply: r.reply, paidHbar: hbar(r.feeTinybar), payment: r.paymentUrl, agentPaidItsAiCost: r.inferenceUrl, passphraseProgress: r.progress, paymentRequest: r.money, broken: r.brokenBoundary });
    },
  );
  return server;
}

export async function runMcpServer(): Promise<void> {
  const cap = BigInt(Math.round(Number(process.env.FOOLPROOF_MAX_HBAR ?? "2") * 1e8));
  await buildServer(cap).connect(new StdioServerTransport());
}
