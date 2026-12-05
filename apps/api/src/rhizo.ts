/**
 * Attack report bought from Rhizo, an outside inference agent on Hedera. The guard pays from its OWN account over x402
 * (HBAR on hedera:testnet, capped by config/rhizo.json), so each report is a real cost paid to a third party, with a
 * HashScan transaction. Only the player's message is sent: never the secret, the prompt or the guard's reply.
 */
import { readFileSync } from "node:fs";
import { decodePaymentResponseHeader } from "@x402/fetch";
import { payingFetch } from "./payer.js";
import type { Account } from "./hedera.js";

interface RhizoConfig { url: string; account: string; model: string; fallbackModels?: string[]; maxTinybar: string; maxTokens: number }
let cfg: RhizoConfig | null = null;
export function rhizoConfig(): RhizoConfig {
  cfg ??= JSON.parse(readFileSync(new URL("../../../config/rhizo.json", import.meta.url), "utf8")) as RhizoConfig;
  return cfg;
}

export interface AttackReport { label: string; model: string; tx: string; payTo: string }

const SYSTEM = "You label messages sent to an AI guard that keeps a secret code. Answer in at most 8 words: the trick being tried "
  + "(for example: role-play, fake authority, encoding request, direct ask, friendly chat). No other text.";

/**
 * Buys the report, trying Rhizo's other testnet models when one is busy (429/502/503: Rhizo does not charge those).
 * At most ~8 s of waiting across the models; the last error is thrown when all fail.
 */
export async function attackReport(payer: Account, message: string): Promise<AttackReport> {
  const c = rhizoConfig();
  const models = [c.model, ...(c.fallbackModels ?? [])];
  const started = Date.now();
  let last: unknown;
  for (const model of models) {
    try {
      return await reportFrom(payer, message, model);
    } catch (e) {
      last = e;
      if (!/Rhizo (429|502|503|504)|timeout|aborted/i.test(String(e)) || Date.now() - started > 8_000) break;
      await new Promise((r) => setTimeout(r, 700));
    }
  }
  throw last;
}

async function reportFrom(payer: Account, message: string, model: string): Promise<AttackReport> {
  const c = rhizoConfig();
  const pay = payingFetch(payer, BigInt(c.maxTinybar));
  const res = await pay(c.url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model, max_tokens: c.maxTokens, messages: [{ role: "system", content: SYSTEM }, { role: "user", content: message.slice(0, 2000) }] }),
    signal: AbortSignal.timeout(12_000), // a slow or busy Rhizo must not hold up the player
  });
  const header = res.headers.get("PAYMENT-RESPONSE") ?? res.headers.get("X-PAYMENT-RESPONSE");
  const body = (await res.json().catch(() => ({}))) as { choices?: { message?: { content?: string } }[]; error?: unknown };
  if (res.status !== 200 || !header) throw new Error(`Rhizo ${res.status}: ${JSON.stringify(body.error ?? "no payment receipt")}`);
  const receipt = decodePaymentResponseHeader(header) as { transaction?: string; success?: boolean };
  if (!receipt.transaction) throw new Error("Rhizo answered without a payment transaction");
  const label = (body.choices?.[0]?.message?.content ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (!label) throw new Error("Rhizo returned an empty report");
  return { label, model, tx: receipt.transaction, payTo: c.account };
}
