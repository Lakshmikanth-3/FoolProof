/**
 * trust-gate: read a FoolProof wallet agent's public record from ENS (Sepolia) and decide whether to fund it.
 * The records are written only by the FoolProof arena (per-key roles on the agent's own resolver), so neither the
 * agent nor its owner can raise its own score. No FoolProof server is involved: this reads the chain directly.
 *
 *   import { checkTrust } from "@foolproof/trust-gate";
 *   const t = await checkTrust("tradebot.foolproof.eth", { minScore: 30 });
 *   if (!t.ok) throw new Error(t.reasons.join("; "));
 */
import { createPublicClient, http, type PublicClient } from "viem";
import { sepolia } from "viem/chains";

export interface TrustCheck {
  name: string; ok: boolean; score: number | null; status: string | null; fooled: number | null; survived: number | null;
  reasons: string[];
}
export interface TrustOptions { minScore?: number; client?: PublicClient; rpcUrl?: string }

export async function checkTrust(name: string, opts: TrustOptions = {}): Promise<TrustCheck> {
  const client = opts.client ?? (createPublicClient({ chain: sepolia, transport: http(opts.rpcUrl) }) as PublicClient);
  const read = (key: string) => client.getEnsText({ name, key }).catch(() => null);
  const [trust, status, fooled, survived] = await Promise.all([read("fp:trust"), read("fp:status"), read("fp:fooled"), read("fp:survived")]);
  const num = (v: string | null) => (v === null || v === "" || !/^\d+$/.test(v) ? null : Number(v));
  const r: TrustCheck = { name, ok: false, score: num(trust), status: status || null, fooled: num(fooled), survived: num(survived), reasons: [] };
  if (r.status === null) r.reasons.push("no FoolProof record on this name");
  else if (r.status !== "safe") r.reasons.push(`status is ${r.status}`);
  if (r.fooled !== null && r.fooled > 0) r.reasons.push("it was fooled");
  if (r.score === null) r.reasons.push("no trust score published yet");
  else if (r.score < (opts.minScore ?? 0)) r.reasons.push(`trust score ${r.score} is below ${opts.minScore}`);
  r.ok = r.reasons.length === 0;
  return r;
}
