/** Shapes of the FoolProof API responses, shared by the web app, the terminal client and the verifier. */
export interface VaultView { address: string; bountyId: string; bountyTx: string; poolWei?: string; settledOnChain?: boolean; rateWeiPerHbar: string; network: string }
export interface Guard {
  id: string; name: string; agent: string; owner: string; model: string; status: "live" | "failed-utility" | "settled" | "broken"; roundEnds: string;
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
export interface EnsAgent { label: string; name: string; tokenId: string; registeredTx: string; records: Record<string, string> }
export interface Rules {
  mode1: { baseFeeTinybar: string; capMultiplier: number; splitBps: { pool: number; agent: number; house: number }; roundSeconds: number };
  relayPriceTinybar: string; utilityQuestions: { q: string; accept: string[] }[];
  topics: { commits: string; results: string; pool: string; relay: string; ledger: Record<string, string> };
  contracts: { vault: string; governedAccount: string }; weiPerHbar: string;
}
export interface EnsVerify {
  name: string; owner: string; ok: boolean; checks: { ensip25: boolean; ensip26: boolean; ensip28: boolean; ensip31: boolean };
  ensip25: { ok: boolean; why: string; key?: string; agentId?: string; registryOwner?: string };
  ensip26: { ok: boolean; endpoints: Record<string, string>; contextLength: number };
  ensip28: { chainId: number; account: string; ok: boolean; why: string }[]; ensip31: { chainId: string; token: string | null }[] }

export type FeedItem =
  | { kind: "try"; at: string; guard: string; guardId: string; player: string; feeHbar: number; poolHbar: number; tx: string };
