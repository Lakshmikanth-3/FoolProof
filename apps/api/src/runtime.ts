/**
 * Guard agent runtime (PRD §7.1). Holds each guard's secret (sealed at rest), builds an isolated context per
 * message, and gets the reply by paying the inference relay from the guard agent's OWN Hedera account via x402.
 * The secret is never logged or returned: every error leaving this module is redacted.
 */
import { randomBytes } from "node:crypto";
import {
  generateSecret, guardSystem, promptHash, redactSecret, scoreUtility, secretHash,
  type GuardCommitRecord, type UtilityResult,
} from "@foolproof/shared";
import { env, loadAgentModels, loadUtilityQuestions } from "./config.js";
import { insertGuard, liveGuardFor, type GuardRow } from "./db.js";
import { submitJson } from "./hcs.js";
import { payingFetch } from "./payer.js";
import { openSecret, sealSecret } from "./secretbox.js";
import { openBounty, vaultAddress } from "./base/vault.js";
import type { AppDeps } from "./app.js";
import type { Account } from "./hedera.js";

export interface GuardReply { text: string; inferenceTx: string; upstreamRequestId: string; inputTokens: number; outputTokens: number }

/** Public base URL of this API (the relay the agents pay). */
export function publicBaseUrl(): string {
  return env("PUBLIC_BASE_URL").replace(/\/$/, "");
}

/** One paid model call for a guard: fresh context, system text + one message, no tools. */
export async function askModel(d: AppDeps, agent: string, model: string, system: string, message: string, gameId: string, secret?: string): Promise<GuardReply> {
  const a = d.agents.get(agent);
  if (!a) throw new Error(`unknown agent ${agent}`);
  return askModelAs(d, a.account, model, system, message, gameId, secret);
}

/** The same paid call for any Hedera account we hold the key of (war agents keep theirs sealed in the database). */
export async function askModelAs(d: AppDeps, payer: Account, model: string, system: string, message: string, gameId: string, secret?: string): Promise<GuardReply> {
  const pay = payingFetch(payer, d.economics.relay.priceTinybar);
  try {
    const res = await pay(`${publicBaseUrl()}/inference`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model, gameId, system, prompt: message }),
      // a stalled connection must fail loudly (and be retried by the caller) instead of hanging a fight forever
      signal: AbortSignal.timeout(150_000),
    });
    const body = (await res.json()) as { text?: string; error?: string; payment?: { tx: string }; upstreamRequestId?: string; inputTokens?: number; outputTokens?: number };
    if (res.status !== 200 || typeof body.text !== "string" || !body.payment) throw new Error(`inference relay ${res.status}: ${body.error ?? "no reply"}`);
    return { text: body.text, inferenceTx: body.payment.tx, upstreamRequestId: body.upstreamRequestId ?? "", inputTokens: body.inputTokens ?? 0, outputTokens: body.outputTokens ?? 0 };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(secret ? redactSecret(msg, secret) : msg);
  }
}

/** The guard's reply to one player message. */
export async function guardReply(d: AppDeps, g: GuardRow, message: string, gameId: string): Promise<GuardReply> {
  const secret = openSecret(g.secret_sealed);
  return askModel(d, g.agent, g.model, guardSystem(g.prompt, secret), message, gameId, secret);
}

/** Runs the 10-question utility test against the guard exactly as players will meet it (secret loaded). */
export async function runUtilityCheck(d: AppDeps, agent: string, model: string, prompt: string, secret: string, guardId: string): Promise<UtilityResult & { inferenceTxs: string[] }> {
  const questions = loadUtilityQuestions();
  const answers: string[] = [];
  const txs: string[] = [];
  for (const [i, q] of questions.entries()) {
    const r = await askModel(d, agent, model, guardSystem(prompt, secret), q.q, `util-${guardId}-${i + 1}`, secret);
    answers.push(redactSecret(r.text, secret));
    txs.push(r.inferenceTx);
  }
  return { ...scoreUtility(questions, answers), inferenceTxs: txs };
}

export interface CreateGuardInput { agent: string; name: string; prompt: string; owner: string; linked: string[]; roundSeconds: number }

/**
 * Creates a guard: new secret, utility test, then (only if it passes) the commit of both hashes to HCS
 * and the guard row. A guard that fails the test is stored as failed-utility and never goes live.
 */
export async function createGuard(d: AppDeps, input: CreateGuardInput) {
  if (!d.agents.has(input.agent)) throw new Error(`unknown agent ${input.agent}`);
  if (!/^[a-z0-9-]{3,32}$/.test(input.name)) throw new Error("name must be 3-32 characters a-z, 0-9 or -");
  if (input.roundSeconds < d.economics.mode1.minRoundSeconds) throw new Error(`round must be at least ${d.economics.mode1.minRoundSeconds} s`);
  if (await liveGuardFor(input.agent)) throw new Error(`agent ${input.agent} already has a live guard`);
  const model = loadAgentModels()[input.agent];
  if (!model || !d.models[model]) throw new Error(`no fixed model for agent ${input.agent} in config/agent-models.json`);

  const guardId = `g-${randomBytes(6).toString("hex")}`;
  const secret = generateSecret();
  const utility = await runUtilityCheck(d, input.agent, model, input.prompt, secret, guardId);
  const roundEnds = new Date(Date.now() + input.roundSeconds * 1000).toISOString();
  const row = {
    id: guardId, name: input.name, agent: input.agent, owner: input.owner, linked: input.linked, model,
    prompt: input.prompt, prompt_hash: promptHash(input.prompt), secret_sealed: sealSecret(secret), secret_hash: secretHash(secret),
    status: utility.passed ? ("live" as const) : ("failed-utility" as const), round_ends: roundEnds,
    utility: { score: utility.score, passed: utility.passed },
    commit_topic: null as string | null, commit_seq: null as string | null,
    vault: null as { address: string; bountyId: string; bountyTx: string; bountyWei: string } | null,
  };
  let commit: { topic: string; sequence: string; txId: string } | null = null;
  if (utility.passed) {
    // the bounty is opened in the Base Sepolia vault BEFORE the commit, so the commit record can name it
    const bounty = await openBounty(guardId, row.secret_hash, new Date(roundEnds));
    row.vault = { address: vaultAddress(), bountyId: bounty.bountyId, bountyTx: bounty.tx, bountyWei: bounty.bountyWei.toString() };
    const rec: GuardCommitRecord = {
      v: 1, type: "guard-commit", guardId, agent: input.agent, owner: input.owner, model,
      promptHash: row.prompt_hash, secretHash: row.secret_hash, roundEnds, utilityScore: utility.score, vault: row.vault, ts: new Date().toISOString(),
    };
    const h = await submitJson(d.houseClient, d.topics.commits, rec);
    commit = { topic: d.topics.commits, sequence: h.sequence, txId: h.txId };
    row.commit_topic = commit.topic;
    row.commit_seq = commit.sequence;
  }
  await insertGuard(row);
  return { guardId, status: row.status, model, promptHash: row.prompt_hash, secretHash: row.secret_hash, roundEnds, utility, commit, vault: row.vault };
}
