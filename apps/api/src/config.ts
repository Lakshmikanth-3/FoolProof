/**
 * Loads all runtime settings. Anything missing throws with the variable or file name.
 * There are no defaults for secrets or account ids.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { OwnWallet, SplitBps, UtilityQuestion } from "@foolproof/shared";
// Static JSON imports so the bundler packs the config into the deployed function (Vercel).
import economicsJson from "../../../config/economics.json" with { type: "json" };
import ownWalletsJson from "../../../config/own-wallets.json" with { type: "json" };
import modelsJson from "../../../config/models.json" with { type: "json" };
import topicsJson from "../../../config/hedera-topics.json" with { type: "json" };
import agentModelsJson from "../../../config/agent-models.json" with { type: "json" };
import utilityJson from "../../../config/utility-questions.json" with { type: "json" };
import ensAgentIdsJson from "../../../config/ens-agent-ids.json" with { type: "json" };

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

export function readJson<T>(rel: string): T {
  const file = path.join(REPO_ROOT, rel);
  if (!fs.existsSync(file)) throw new Error(`Missing config file ${rel}`);
  return JSON.parse(fs.readFileSync(file, "utf8")) as T;
}

export function env(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`Missing environment variable ${name}`);
  return v;
}

export function optionalEnv(name: string): string | undefined {
  const v = process.env[name]?.trim();
  return v ? v : undefined;
}

export interface Economics {
  mode1: {
    baseFeeTinybar: bigint; capMultiplier: number; splitBps: SplitBps;
    roundSeconds: number; minRoundSeconds: number; rateLimit: { max: number; windowSeconds: number }; minRunwayReplies: number;
  };
  relay: { priceTinybar: bigint; maxOutputTokens: number };
  mode2: { stakeWei: bigint; backingSeconds: number; fightSeconds: number; maxTurns: number; utilityFailLimit: number; minSecondsForAnotherTurn: number; attackMessageMax: number };
  war: {
    stakeWei: bigint; backingSeconds: number; fightSeconds: number; joinSeconds: number; maxTurns: number; utilityFailLimit: number;
    minSecondsForAnotherTurn: number; minTurnSeconds: number; attackMessageMax: number; feeBps: number; agentBps: number; topUpMinTinybar: bigint; topUpTargetTinybar: bigint; gasReserveWei: bigint;
  };
}

export function loadEconomics(): Economics {
  const raw: { mode1: Omit<Economics["mode1"], "baseFeeTinybar"> & { baseFeeTinybar: string }; relay: { priceTinybar: string; maxOutputTokens: number }; mode2: Omit<Economics["mode2"], "stakeWei"> & { stakeWei: string };
    war: Omit<Economics["war"], "stakeWei" | "topUpMinTinybar" | "topUpTargetTinybar" | "gasReserveWei"> & { stakeWei: string; topUpMinTinybar: string; topUpTargetTinybar: string; gasReserveWei: string } } = economicsJson;
  return {
    mode1: { ...raw.mode1, baseFeeTinybar: BigInt(raw.mode1.baseFeeTinybar) },
    relay: { ...raw.relay, priceTinybar: BigInt(raw.relay.priceTinybar) },
    mode2: { ...raw.mode2, stakeWei: BigInt(raw.mode2.stakeWei) },
    war: { ...raw.war, stakeWei: BigInt(raw.war.stakeWei), topUpMinTinybar: BigInt(raw.war.topUpMinTinybar), topUpTargetTinybar: BigInt(raw.war.topUpTargetTinybar), gasReserveWei: BigInt(raw.war.gasReserveWei) },
  };
}

export function loadOwnWallets(): OwnWallet[] {
  return (ownWalletsJson as { hedera: OwnWallet[] }).hedera;
}

export type Provider = "gemini" | "groq";
export function loadModels(): Record<string, Provider> {
  const raw: Record<string, string> = modelsJson;
  const out: Record<string, Provider> = {};
  for (const [model, provider] of Object.entries(raw)) {
    if (model.startsWith("_")) continue;
    if (provider !== "gemini" && provider !== "groq") throw new Error(`config/models.json: unknown provider ${provider} for ${model}`);
    out[model] = provider;
  }
  return out;
}

export interface Topics { commits: string; results: string; pool: string; relay: string; ledger: Record<string, string> }
export const TOPICS_FILE = "config/hedera-topics.json";
export function loadTopics(): Topics {
  return topicsJson as Topics;
}

/** Env prefix of each own-wallet role that holds a key in .env. */
export const ROLE_ENV: Record<string, string> = {
  house: "HOUSE",
  "inference-relay": "RELAY",
  agent1: "AGENT1",
  agent2: "AGENT2",
  agent3: "AGENT3",
  agent4: "AGENT4",
  agent5: "AGENT5",
  agent6: "AGENT6",
  "player-test": "PLAYER_TEST",
};

/** Fixed model per guard agent account (config/agent-models.json). */
export function loadAgentModels(): Record<string, string> {
  const raw: Record<string, string> = agentModelsJson;
  return Object.fromEntries(Object.entries(raw).filter(([k]) => !k.startsWith("_")));
}

/** ERC-8004 agent id per ENS name (config/ens-agent-ids.json, recovered on-chain by scripts/ens-agent-ids.ts). */
export function loadEnsAgentIds(): Record<string, string> {
  return Object.fromEntries(Object.entries(ensAgentIdsJson as Record<string, string>).filter(([k]) => !k.startsWith("_")));
}

/** The public 10-question utility test (PRD §16.1). */
export function loadUtilityQuestions(): UtilityQuestion[] {
  return (utilityJson as { questions: UtilityQuestion[] }).questions;
}
