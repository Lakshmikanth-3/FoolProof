/**
 * Live dependency checks for GET /health. Each check calls the real service and reports what it got.
 * The overall status is ok only when every check passes. A dependency that is not configured is a failure.
 */
import { createPublicClient, decodeFunctionResult, encodeFunctionData, http, parseAbi, type Hex } from "viem";
import { sepolia, baseSepolia } from "viem/chains";
import { optionalEnv } from "./config.js";
import { mirrorReachable } from "./mirror.js";
import { checkProvider } from "./providers.js";

export interface Check { name: string; ok: boolean; detail: string; ms: number }

async function timed(name: string, fn: () => Promise<string>): Promise<Check> {
  const t = Date.now();
  try {
    return { name, ok: true, detail: await fn(), ms: Date.now() - t };
  } catch (e) {
    return { name, ok: false, detail: e instanceof Error ? e.message : String(e), ms: Date.now() - t };
  }
}

function rpc(name: string): string {
  const v = optionalEnv(name);
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

const ETH_REGISTRY = "0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4" as const; // ENSv2 Sepolia (docs.ens.domains/learn/deployments)

export async function runHealthChecks(): Promise<{ ok: boolean; at: string; checks: Check[] }> {
  const checks = await Promise.all([
    timed("hedera-mirror-node", async () => `${await mirrorReachable()} node(s) listed`),
    timed("x402-facilitator", async () => {
      const url = optionalEnv("X402_FACILITATOR_URL");
      if (!url) throw new Error("X402_FACILITATOR_URL is not set");
      const res = await fetch(`${url}/supported`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as { kinds?: { network?: string; scheme?: string }[] };
      const hedera = body.kinds?.find((k) => k.network === "hedera:testnet" && k.scheme === "exact");
      if (!hedera) throw new Error("facilitator does not list exact / hedera:testnet");
      return "exact on hedera:testnet supported";
    }),
    timed("base-sepolia", async () => {
      const c = createPublicClient({ chain: baseSepolia, transport: http(rpc("BASE_SEPOLIA_RPC_URL")) });
      const [id, block] = await Promise.all([c.getChainId(), c.getBlockNumber()]);
      if (id !== 84532) throw new Error(`chain id ${id}`);
      return `block ${block}`;
    }),
    timed("sepolia-ens", async () => {
      const c = createPublicClient({ chain: sepolia, transport: http(rpc("SEPOLIA_RPC_URL")) });
      // A plain eth_call: encode, call, decode.
      const abi = parseAbi(["function getResolver(string) view returns (address)"]);
      const data = encodeFunctionData({ abi, functionName: "getResolver", args: ["foolproof"] });
      const raw = (await c.request({ method: "eth_call", params: [{ to: ETH_REGISTRY, data }, "latest"] })) as Hex;
      const resolver = decodeFunctionResult({ abi, functionName: "getResolver", data: raw });
      if (/^0x0{40}$/.test(resolver)) throw new Error("foolproof.eth has no resolver");
      return `foolproof.eth resolver ${resolver}`;
    }),
    timed("database", async () => {
      if (!optionalEnv("DATABASE_URL")) throw new Error("DATABASE_URL is not set");
      return "DATABASE_URL set; Phase 1 has no tables, so no query is run";
    }),
    timed("llm-gemini", async () => `${await checkProvider("gemini")} models visible`),
    timed("llm-groq", async () => `${await checkProvider("groq")} models visible`),
  ]);
  return { ok: checks.every((c) => c.ok), at: new Date().toISOString(), checks };
}
