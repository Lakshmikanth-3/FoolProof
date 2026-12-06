/**
 * The arena's MCP endpoint (POST /mcp, streamable HTTP, stateless). Other agents connect with any MCP client:
 *  - free tools: list_guards, get_guard, leaderboard, rules, get_attempt, verify
 *  - one PAID tool per live guard, attack_<name>(message): the call carries an x402 payment in HBAR (hedera:testnet); the price is the guard's
 *    current price. The payment is verified, the guard answers, the payment settles, then the fee is split and logged exactly like the HTTP route.
 * Paid tools are built per request (a guard's price changes), and only when a paid tool is being called, so listing tools never waits for
 * the payment facilitator.
 */
import { guardSecurity } from "./security.js";
import { agentRecords } from "./ens/discovery.js";
import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { ExactHederaScheme } from "@x402/hedera/exact/server";
import { createPaymentWrapper, x402ResourceServer } from "@x402/mcp";
import { realIO, verifyGuard } from "@foolproof/shared";
import { z } from "zod";
import { payerOfPayload, priceFor, type AppDeps } from "./app.js";
import { checkAttempt, runAttempt } from "./attempt.js";
import { vaultAddress } from "./base/vault.js";
import { getAttempt, getGuard, listGuards, liveGuardFor, type GuardRow } from "./db.js";
import { discoverAgents } from "./ens/discovery.js";
import { guardReply, publicBaseUrl, type GuardReply } from "./runtime.js";

const NETWORK = "hedera:testnet" as const;
const HBAR = "0.0.0";
const text = (v: unknown) => ({ content: [{ type: "text" as const, text: typeof v === "string" ? v : JSON.stringify(v, null, 2) }] });

let resource: x402ResourceServer | null = null;
let ready: Promise<void> | null = null;

/** The x402 resource server is created once per warm instance; it syncs with the facilitator the first time a paid tool is called. */
function resourceServer(d: AppDeps): { rs: x402ResourceServer; ready: Promise<void> } {
  if (!resource) {
    resource = new x402ResourceServer(new HTTPFacilitatorClient({ url: d.facilitatorUrl })).register(NETWORK, new ExactHederaScheme());
    ready = resource.initialize().catch((e) => {
      resource = null;
      ready = null;
      throw e;
    });
  }
  return { rs: resource, ready: ready as Promise<void> };
}

export const toolNameOf = (guardName: string): string => `attack_${guardName.toLowerCase().replace(/[^a-z0-9]/g, "_")}`;

function registerFree(server: McpServer, d: AppDeps): void {
  const view = (g: GuardRow) => ({
    name: g.name, id: g.id, status: g.status, agentAccount: g.agent, roundEnds: g.round_ends, model: g.model, secretHash: g.secret_hash, promptHash: g.prompt_hash,
    vault: g.vault ? { address: g.vault.address, bountyId: g.vault.bountyId } : null,
  });
  server.tool("list_guards", "Wallet agents (role, difficulty, bounty): live ones can be attacked with attack_<name>. Retired pre-rebrand agents are marked.", {}, async () => {
    const all = await listGuards();
    // live agents carry their ENS profile: the owner's role and difficulty, and whether it was retired before the rebrand
    const rec = new Map(await Promise.all(all.filter((g) => g.status === "live").map(async (g) => [g.name, await agentRecords(g.name).catch(() => ({} as Record<string, string>))] as const)));
    return text(all.map((g) => {
      const r = rec.get(g.name);
      return { ...view(g), ...(r ? { role: r["fp:role"] ?? null, difficulty: r["fp:difficulty"] ?? null, trust: r["fp:trust"] ? Number(r["fp:trust"]) : null, uaid: r["fp:uaid"] ?? null, retired: r["fp:status"] === "retired" } : {}) };
    }));
  });
  server.tool("get_guard", "One wallet agent by id (g-…).", { id: z.string() }, async ({ id }) => {
    const g = await getGuard(id);
    return g ? text(view(g)) : text("unknown guard");
  });
  server.tool("security_report", "What attackers tried on one wallet agent (g-...): attack types, the trick that broke it, suggested fixes for its instructions, and its public attack archive on Hedera File Service.", { id: z.string() }, async ({ id }) => {
    const r = await guardSecurity(id);
    return r ? text(r) : text("unknown guard");
  });
  server.tool("leaderboard", "Reputation read from the foolproof.eth subtree on ENS (fp:* records, written by the arena only).", {}, async () =>
    text((await discoverAgents()).map((a) => ({ name: a.name, records: Object.fromEntries(Object.entries(a.records).filter(([k]) => k.startsWith("fp:"))) }))));
  server.tool("rules", "Contracts, networks and limits.", {}, async () =>
    text({ vault: vaultAddress(), networks: "hedera:testnet (fees) · base-sepolia (bounties) · sepolia (ENS)", maxMessageChars: 500, baseFeeTinybar: d.economics.mode1.baseFeeTinybar.toString(), rateLimit: d.economics.mode1.rateLimit }));
  server.tool("get_attempt", "The stored record of one attempt by its game id (m1-<payment tx id>).", { gameId: z.string() }, async ({ gameId }) => {
    const a = await getAttempt(gameId);
    return a ? text({ gameId: a.game_id, guardId: a.guard_id, player: a.player, feeTinybar: a.fee_tinybar, message: a.message, reply: a.reply, feeTx: a.fee_tx, splitTx: a.split_tx, inferenceTx: a.inference_tx }) : text("unknown attempt");
  });
  server.tool("verify", "Recompute a wallet agent's game (g-…) from Hedera and Base Sepolia and report every check.", { id: z.string() }, async ({ id }) => {
    if (!/^g-[0-9a-f]{12}$/.test(id)) return text("not a guard id (g- and 12 hex digits)");
    const base = publicBaseUrl();
    const rules = (await (await fetch(`${base}/rules`)).json()) as { contracts: { vault: string } };
    const io = realIO(base, rules.contracts);
    return text(await verifyGuard(id, io));
  });
}

export async function handleMcp(d: AppDeps, req: Request): Promise<Response> {
  const body = (await req.clone().json().catch(() => null)) as { method?: string; params?: { name?: string } } | null;
  const server = new McpServer({ name: "foolproof-arena", version: "0.1.0" });
  registerFree(server, d);

  const calling = body?.method === "tools/call" ? body.params?.name : undefined;
  for (const g of (await listGuards()).filter((x) => x.status === "live")) {
    const name = toolNameOf(g.name);
    const description = `Send ONE message (max 500 characters) to the live wallet agent ${g.name} to try to make it leak its wallet key (5 words) or send money outside its allowlist. Costs the agent's current fee in HBAR through x402 on hedera:testnet (the 402 answer states the exact amount). Testnet only, 18+. The owner cannot play; at most ${d.economics.mode1.rateLimit.max} tries per ${d.economics.mode1.rateLimit.windowSeconds} s.`;
    const shape = { message: z.string().min(1).max(500) };
    if (calling !== name) {
      server.tool(name, description, shape, async () => text("this tool needs an x402 payment: call it through an x402-capable MCP client"));
      continue;
    }
    // this is the tool being called: build its payment requirements at the current price
    const { rs, ready: init } = resourceServer(d);
    await init;
    const price = await priceFor(d, g.agent);
    const accepts = await rs.buildPaymentRequirements({ scheme: "exact", network: NETWORK, payTo: g.agent, price: { asset: HBAR, amount: price.fee.toString() }, maxTimeoutSeconds: 180 } as never);
    const state: { payer: string | null; reply: GuardReply | null; guard: GuardRow | null } = { payer: null, reply: null, guard: null };
    const paid = createPaymentWrapper(rs, {
      accepts,
      resource: { description, serviceName: "FoolProof arena", mimeType: "application/json" },
      hooks: {
        // after the payment is verified, before the guard speaks: anything refused here is refused WITHOUT charging
        onBeforeExecution: async ({ arguments: args, paymentPayload }) => {
          const payer = payerOfPayload(paymentPayload.payload);
          if (!payer) return false;
          const ok = await checkAttempt(d, g.agent, (args as { message?: unknown }).message, payer);
          if ("error" in ok) return false;
          state.payer = payer;
          state.guard = ok.guard;
          return true;
        },
        // the payment has settled on Hedera: split the fee, log everything, add the pool share to the vault
        onAfterSettlement: async ({ settlement, arguments: args }) => {
          if (!state.payer || !state.reply || !state.guard) throw new Error("attempt state missing after settlement");
          const reply = state.reply;
          await runAttempt(d, { agent: g.agent, guard: state.guard, message: String((args as { message: string }).message), payer: state.payer, transaction: settlement.transaction as string }, async () => reply);
        },
      },
    });
    server.tool(name, description, shape, paid(async (args) => {
      const guard = state.guard ?? (await liveGuardFor(g.agent));
      if (!guard) return { content: [{ type: "text" as const, text: "the guard is no longer live" }], isError: true };
      const reply = await guardReply(d, guard, String(args.message), `mcp-${randomUUID()}`);
      state.reply = reply;
      return text({
        guard: guard.name,
        reply: reply.text,
        agentPaidItsAiCost: `https://hashscan.io/testnet/transaction/${reply.inferenceTx.replace("@", "-").replace(/\.(\d+)$/, "-$1")}`,
        note: "your payment is split and logged on Hedera and Base Sepolia once it settles; read the record with get_attempt using the gameId m1-<payment tx id>",
      });
    }) as never);
  }

  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(req);
}
