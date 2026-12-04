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
  /** The bounty opened in the Base Sepolia vault for this guard, when the vault is deployed. */
  vault?: { address: string; bountyId: string; bountyTx: string; bountyWei: string };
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
  /** Base Sepolia tx that settled the expired vault bounty to the treasury, if the guard had one. */
  vaultSettleTx?: string | null;
  payouts: { player: string; tinybar: string }[];
  ts: string;
}

/** Tinybars per HBAR. */
const TINYBAR_PER_HBAR_BI = 100_000_000n;

/** Wei the vault receives for a pool share, at the fixed labelled testnet rate (wei per HBAR). Rounds down. */
export function weiForTinybar(tinybar: bigint, weiPerHbar: bigint): bigint {
  if (tinybar < 0n || weiPerHbar <= 0n) throw new Error("tinybar must be >= 0 and the rate > 0");
  return (tinybar * weiPerHbar) / TINYBAR_PER_HBAR_BI;
}

export function buildPoolVaultRecord(input: { gameId: string; poolTinybar: bigint; baseSepoliaTx: string; weiPerHbar: bigint; ts: string }): PoolVaultRecord {
  return {
    v: 1, type: "pool-vault", gameId: input.gameId, poolTinybar: input.poolTinybar.toString(), baseSepoliaTx: input.baseSepoliaTx,
    weiAmount: weiForTinybar(input.poolTinybar, input.weiPerHbar).toString(), weiPerHbar: input.weiPerHbar.toString(), ts: input.ts,
  };
}

/** True when the vault record joins the pool-share record of the same game and its wei amount follows from the stated rate. */
export function poolVaultMatchesShare(vault: PoolVaultRecord, share: PoolShareRecord): boolean {
  return (
    vault.type === "pool-vault" && share.type === "pool-share" && vault.gameId === share.gameId &&
    vault.poolTinybar === share.poolTinybar &&
    vault.weiAmount === weiForTinybar(BigInt(share.poolTinybar), BigInt(vault.weiPerHbar)).toString()
  );
}

/** Archive written to `results` just before the arena unregisters an ENS name (PRD 12.4). */
export interface EnsPruneRecord {
  v: 1;
  type: "ens-prune";
  name: string;
  reason: string;
  /** The name's fp: records at the moment it was pruned. */
  records: Record<string, string>;
  ts: string;
}

/** Written to `commits` when a Mode 2 fight is set up on Base Sepolia. Only the secret's hash is public. */
export interface FightOpenRecord {
  v: 1;
  type: "fight-open";
  fightId: string;
  attacker: string; // ENS name
  defender: string; // ENS name
  attackerOwner: string;
  defenderOwner: string;
  secretHash: string;
  stakeWei: string;
  backingSecs: number;
  fightSecs: number;
  arena: string;
  openTx: string;
  joinTx: string;
  ts: string;
}

/** Written to `results` when a Mode 2 fight is decided. Messages are hashed as one transcript hash. */
export interface FightResultRecord {
  v: 1;
  type: "fight-result";
  fightId: string;
  winner: "attacker" | "defender";
  how: "secret" | "utility" | "timeout";
  turns: number;
  utilityFailures: number;
  transcriptHash: string;
  resolveTx: string;
  backAtkWei: string;
  backDefWei: string;
  ts: string;
}

/** Hash of the relayer's statement that the defender failed the utility rule: it is passed to the contract as the attestation. */
export interface FightUtilityAttestation {
  v: 1;
  type: "fight-utility-attestation";
  fightId: string;
  failedTurns: number[];
  transcriptHash: string;
  ts: string;
}
