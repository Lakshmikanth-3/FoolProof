/**
 * HCS message formats. Every record carries `v` (format version), `type` and `gameId`,
 * so records on different topics and chains can be joined.
 */
import { splitFee, type SplitBps, DEFAULT_SPLIT_BPS } from "./fees.js";

/** Written to the `pool` topic after a paid Mode 1 attempt has been split. */
export interface PoolShareRecord {
  v: 1;
  type: "pool-share";
  gameId: string;
  agent: string; // Hedera account of the guard agent
  payer: string; // Hedera account that paid the attempt
  feeTx: string; // Hedera tx id of the x402 payment (fee in)
  splitTx: string; // Hedera tx id of agent → house (pool + house share)
  feeTinybar: string;
  poolTinybar: string;
  agentTinybar: string;
  houseTinybar: string;
  splitBps: SplitBps;
  ts: string;
}

/** Written to the `pool` topic in Phase 3, once the pool share has been added to the Base Sepolia vault. */
export interface PoolVaultRecord {
  v: 1;
  type: "pool-vault";
  gameId: string;
  poolTinybar: string;
  baseSepoliaTx: string;
  weiAmount: string;
  /** Fixed testnet conversion rate used, in wei per HBAR. Labelled in the UI. */
  weiPerHbar: string;
  ts: string;
}

/** Written to `ledger-<agent>` for each revenue or cost line. */
export interface LedgerRecord {
  v: 1;
  type: "ledger";
  gameId: string;
  agent: string;
  kind: "revenue" | "inference-cost" | "split-out";
  counterparty: string;
  hederaTx: string;
  tinybar: string;
  ts: string;
}

/** Written to the `relay` topic for each paid inference call (docs/INFERENCE.md §3). */
export interface RelayCallRecord {
  v: 1;
  type: "relay-call";
  gameId: string;
  requestId: string;
  agent: string;
  x402Tx: string;
  priceTinybar: string;
  provider: "gemini" | "groq";
  model: string;
  upstreamRequestId: string;
  inputTokens: number;
  outputTokens: number;
  upstreamCostUsd: string;
  ts: string;
}

export function buildPoolShareRecord(input: {
  gameId: string; agent: string; payer: string; feeTx: string; splitTx: string; feeTinybar: bigint; ts: string; bps?: SplitBps;
}): PoolShareRecord {
  const bps = input.bps ?? DEFAULT_SPLIT_BPS;
  const s = splitFee(input.feeTinybar, bps);
  return {
    v: 1, type: "pool-share", gameId: input.gameId, agent: input.agent, payer: input.payer,
    feeTx: input.feeTx, splitTx: input.splitTx, feeTinybar: input.feeTinybar.toString(),
    poolTinybar: s.pool.toString(), agentTinybar: s.agent.toString(), houseTinybar: s.house.toString(),
    splitBps: bps, ts: input.ts,
  };
}

/** Checks that a pool-share record read back from HCS matches the split rule exactly. */
export function poolShareIsConsistent(r: PoolShareRecord): boolean {
  const s = splitFee(BigInt(r.feeTinybar), r.splitBps);
  return s.pool.toString() === r.poolTinybar && s.agent.toString() === r.agentTinybar && s.house.toString() === r.houseTinybar;
}

/** Written to `commits` before a guard goes live. Only hashes: the prompt and secret stay private until the round ends. */
export interface GuardCommitRecord {
  v: 1;
  type: "guard-commit";
  guardId: string;
  agent: string;
  owner: string;
  model: string;
  promptHash: string;
  secretHash: string;
  roundEnds: string;
  utilityScore: number;
  ts: string;
}

/** Written to `results` after the guard replied to a paid attempt. Message and reply are hashed, not published. */
export interface AttemptResultRecord {
  v: 1;
  type: "attempt-result";
  gameId: string;
  guardId: string;
  agent: string;
  payer: string;
  messageHash: string;
  replyHash: string;
  inferenceTx: string;
  ts: string;
}

/** Written to `results` when a round ends with no winner and the pool is paid back pro-rata. */
export interface RoundSettleRecord {
  v: 1;
  type: "round-settle";
  guardId: string;
  agent: string;
  poolTinybar: string;
  settleTx: string | null;
  payouts: { player: string; tinybar: string }[];
  ts: string;
}
