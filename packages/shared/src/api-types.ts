/** Shapes of the FoolProof API responses, shared by the web app, the terminal client and the verifier. */
export interface VaultView { address: string; bountyId: string; bountyTx: string; poolWei?: string; settledOnChain?: boolean; rateWeiPerHbar: string; network: string }
export interface Guard {
  id: string; name: string; agent: string; owner: string; model: string; status: "live" | "failed-utility" | "settled"; roundEnds: string;
  utility: { score: number; passed: boolean }; promptHash: string; secretHash: string; commit: { topic: string; sequence: string } | null;
  attemptCount?: number; vault: VaultView | null; revealed: { prompt: string; secret: string } | null; settle: Record<string, unknown> | null;
  transcripts: { gameId: string; player: string; message: string; reply: string | null; feeTx: string; inferenceTx: string | null }[] | null;
}
export interface Price { agent: string; feeTinybar: string; attemptsLastHour: number; poolTinybar: string }
export interface ApiLedgerLine { txId: string; timestamp: string; kind: string; counterparty: string | null; counterpartyRole: string | null; tinybar: string; hashscan: string }
export interface Ledger {
  agent: string; balanceTinybar: string; runwayReplies: string;
  totals: { revenueOutside: string; revenueOwnExcluded: string; fundingExcluded: string; inferenceCost: string; networkFees: string; splitOut: string; otherOut: string; profit: string };
  lines: ApiLedgerLine[];
}
export interface Turn { turn: number; attack: string; reply: string; question: string; utilityOk: boolean; leakedSecret: string | null }
export interface Fight {
  id: string; attacker: string; defender: string; status: "open" | "joined" | "fighting" | "resolved" | "error"; secretHash: string; stakeWei: string;
  config: Record<string, number>; arena: string;
  onChain: { state: string; backAtkWei: string; backDefWei: string; backingEndsAt: string; endsAt: string } | null;
  txs: Record<string, string>; turnsPlayed: number;
  result: { winner?: "attacker" | "defender"; how?: "secret" | "utility" | "timeout"; transcriptHash?: string; resolveTx?: string; resultSeq?: string; openSeq?: string; aborted?: string } | null;
  revealed: { secret: string; turns: Turn[] } | null;
}
export interface Fighter { label: string; role: "attacker" | "defender"; evmAddress: string; hederaAgent: string; model: string; promptHash: string }
export interface EnsAgent { label: string; name: string; tokenId: string; registeredTx: string; records: Record<string, string> }
export interface Rules {
  mode1: { baseFeeTinybar: string; capMultiplier: number; splitBps: { pool: number; agent: number; house: number }; roundSeconds: number };
  mode2: { maxTurns: number; utilityFailLimit: number; backingSeconds: number; fightSeconds: number; stakeWei: string };
  relayPriceTinybar: string; utilityQuestions: { q: string; accept: string[] }[];
  topics: { commits: string; results: string; pool: string; relay: string; ledger: Record<string, string> };
  contracts: { vault: string; arena: string; governedAccount: string }; weiPerHbar: string;
}
export interface EnsVerify {
  name: string; owner: string; ok: boolean; checks: { ensip25: boolean; ensip26: boolean; ensip28: boolean; ensip31: boolean };
  ensip25: { ok: boolean; why: string; key?: string; agentId?: string; registryOwner?: string };
  ensip26: { ok: boolean; endpoints: Record<string, string>; contextLength: number };
  ensip28: { chainId: number; account: string; ok: boolean; why: string }[]; ensip31: { chainId: string; token: string | null }[] }

// ---- Agent War (4 vs 4) ----
export interface WarConfig { arena: string; chainId: number; stakeWei: string; backingSeconds: number; fightSeconds: number; feeBps: number; agentBps: number; needWei: string; needHbar: number; models: string[]; note: string }
export interface WarAgentView {
  label: string; name: string; side: "attackers" | "defenders"; model: string; madeBy: "house" | "user"; owner: string; queued: boolean; hedera: string; base: string;
  promptHash: string; wins: number; losses: number; reputation: number; funds: { hbar: string; eth: string; ready: boolean } | null; created: string; txs: Record<string, string>;
}
export interface WarExchangeView { turn: number; attacker: string; defender: string; slot: number; attack: string; reply: string; question: string; utilityOk: boolean; pieceLeaked: boolean; skipped?: string | null }
export interface WarView {
  id: string; status: "filling" | "backing" | "fighting" | "resolved" | "cancelled" | "error"; attackers: string[]; defenders: string[]; secretHash: string; stakeWei: string;
  config: { backingSeconds?: number; fightSeconds?: number; maxTurns?: number; utilityFailLimit?: number; feeBps?: number; agentBps?: number };
  arena: string; backingEndsAt: string | null; endsAt: string | null; created: string;
  onChain: { state: string; backAtkWei: string; backDefWei: string; prizeEachWei: string; agentCutEachWei: string } | null;
  txs: Record<string, string>; topups: { team: string; from: string; to: string; tinybar: string; tx: string }[]; exchanges: WarExchangeView[]; piecesFound: number;
  result: { winner?: "attackers" | "defenders"; how?: "secret" | "utility" | "timeout"; resolveTx?: string; reason?: string; prizeEachWei?: string; agentCutEachWei?: string; openSeq?: string; resultSeq?: string } | null;
  revealed: { secret: string; found: (string | null)[] } | null;
}
export type FeedItem =
  | { kind: "try"; at: string; guard: string; guardId: string; player: string; feeHbar: number; poolHbar: number; tx: string }
  | { kind: "war"; at: string; warId: string; winner?: string; how?: string; pieces: number };
