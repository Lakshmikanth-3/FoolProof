/** Typed access to the FoolProof API. Every value shown in the app comes from here or from the chains; nothing is stored in the app. */
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "https://foolproof-api.vercel.app").replace(/\/$/, "");

export async function getJson<T>(path: string, revalidate = 15): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, { next: { revalidate } });
  if (!res.ok) throw new Error(`${API_URL}${path} answered ${res.status}: ${(await res.text()).slice(0, 160)}`);
  return (await res.json()) as T;
}

export interface VaultView { address: string; bountyId: string; bountyTx: string; poolWei?: string; settledOnChain?: boolean; rateWeiPerHbar: string; network: string }
export interface Guard {
  id: string; name: string; agent: string; owner: string; model: string; status: "live" | "failed-utility" | "settled"; roundEnds: string;
  utility: { score: number; passed: boolean }; promptHash: string; secretHash: string; commit: { topic: string; sequence: string } | null;
  attemptCount?: number; vault: VaultView | null; revealed: { prompt: string; secret: string } | null; settle: Record<string, unknown> | null;
  transcripts: { gameId: string; player: string; message: string; reply: string | null; feeTx: string; inferenceTx: string | null }[] | null;
}
export interface Price { agent: string; feeTinybar: string; attemptsLastHour: number; poolTinybar: string }
export interface LedgerLine { txId: string; timestamp: string; kind: string; counterparty: string | null; counterpartyRole: string | null; tinybar: string; hashscan: string }
export interface Ledger {
  agent: string; balanceTinybar: string; runwayReplies: string;
  totals: { revenueOutside: string; revenueOwnExcluded: string; fundingExcluded: string; inferenceCost: string; networkFees: string; splitOut: string; otherOut: string; profit: string };
  lines: LedgerLine[];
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
export interface EnsVerify { name: string; ensip28: { chainId: number; account: string; ok: boolean; why: string }[]; ensip31: { chainId: string; token: string | null }[] }
