/**
 * Builds an agent's revenue and cost ledger from Hedera Mirror Node transactions
 * (GET /api/v1/transactions?account.id=…).
 *
 * Rules:
 * - Money in from an account NOT in own-wallets.json is outside revenue. Only this counts toward revenue totals.
 * - Money in from an own wallet is labelled "own" and EXCLUDED from revenue.
 * - Money in that is not a payment from another account is "funding" and EXCLUDED from revenue: a top-up paid by the network
 *   treasury (the testnet faucet, a system account) or one with no counterparty at all.
 * - Money out to the inference relay is an inference cost.
 * - Money out to the house is the fee-split distribution (house and pool share). It is not an operating cost.
 * - Network fees the agent paid as transaction payer are costs.
 * - Money out to a known OUTSIDE AI seller (e.g. Rhizo) is an inference cost too (`opts.outsideAi`).
 * - A profit sweep (memo "fp sweep poster" / "fp sweep foolproof") is a profit distribution, not a cost.
 * - Any other money out is listed as "other-out", with its counterparty.
 */

/** Mirror Node transaction fields used here, named as the API returns them. */
export interface MirrorTransfer { account: string; amount: number }
export interface MirrorTransaction {
  transaction_id: string; // e.g. "0.0.123-1733270400-123456789"
  consensus_timestamp: string;
  result: string; // "SUCCESS" when it went through
  charged_tx_fee: number;
  memo_base64?: string;
  transfers: MirrorTransfer[];
}

export interface OwnWallet { id: string; role: string }

export type LineKind = "revenue" | "revenue-own" | "funding" | "inference-cost" | "network-fee" | "split-out" | "sweep-poster" | "sweep-foolproof" | "other-out";

export interface LedgerLine {
  txId: string;
  timestamp: string;
  kind: LineKind;
  counterparty: string | null;
  counterpartyRole: string | null;
  tinybar: bigint; // always positive; the direction comes from `kind`
}

export interface LedgerTotals {
  revenueOutside: bigint;
  revenueOwnExcluded: bigint;
  /** Faucet or treasury top-ups: not revenue. */
  fundingExcluded: bigint;
  inferenceCost: bigint;
  networkFees: bigint;
  splitOut: bigint;
  sweepPoster: bigint;
  sweepFoolproof: bigint;
  otherOut: bigint;
  /** revenueOutside − inferenceCost − networkFees − otherOut. Own money and split distributions are not counted. */
  profit: bigint;
}

/** Hedera system and node accounts (0.0.1–0.0.999) are never business counterparties. */
export function isSystemAccount(id: string): boolean {
  const m = /^0\.0\.(\d+)$/.exec(id);
  return m !== null && Number(m[1]) < 1000;
}

/** The account that paid for the transaction, taken from the transaction id. */
export function payerOf(txId: string): string {
  const at = txId.indexOf("-");
  return at === -1 ? txId : txId.slice(0, at);
}

/** The non-system account on the opposite side with the largest amount. */
function counterpartyOf(tx: MirrorTransaction, account: string, direction: "in" | "out"): string | null {
  const opposite = tx.transfers
    .filter((t) => t.account !== account && !isSystemAccount(t.account))
    .filter((t) => (direction === "in" ? t.amount < 0 : t.amount > 0))
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
  return opposite[0]?.account ?? null;
}

const memoOf = (tx: MirrorTransaction): string => (tx.memo_base64 ? (typeof atob === "function" ? atob(tx.memo_base64) : "") : "");

export function buildLedger(account: string, txs: MirrorTransaction[], ownWallets: OwnWallet[], opts: { outsideAi?: string[] } = {}): { lines: LedgerLine[]; totals: LedgerTotals } {
  const roleOf = new Map(ownWallets.map((w) => [w.id, w.role]));
  const outsideAi = new Set(opts.outsideAi ?? []);
  const lines: LedgerLine[] = [];

  for (const tx of txs) {
    if (tx.result !== "SUCCESS") continue;
    const mine = tx.transfers.filter((t) => t.account === account).reduce((s, t) => s + BigInt(t.amount), 0n);
    const payer = payerOf(tx.transaction_id);
    const fee = payer === account ? BigInt(tx.charged_tx_fee) : 0n;
    const base = { txId: tx.transaction_id, timestamp: tx.consensus_timestamp };

    if (fee > 0n) lines.push({ ...base, kind: "network-fee", counterparty: null, counterpartyRole: null, tinybar: fee });

    // The net movement without the fee the agent paid itself.
    const net = mine + fee;
    if (net === 0n) continue;

    if (net > 0n) {
      const cp = counterpartyOf(tx, account, "in");
      const role = cp ? roleOf.get(cp) ?? null : null;
      // a top-up from the network treasury (a system account pays for the transaction) or with no paying account is funding
      const funding = cp === null || isSystemAccount(payer);
      lines.push({ ...base, kind: funding ? "funding" : role ? "revenue-own" : "revenue", counterparty: cp, counterpartyRole: role, tinybar: net });
    } else {
      const cp = counterpartyOf(tx, account, "out");
      const role = cp ? roleOf.get(cp) ?? null : null;
      const memo = memoOf(tx);
      const kind: LineKind = memo.startsWith("fp sweep poster") ? "sweep-poster" : memo.startsWith("fp sweep foolproof") ? "sweep-foolproof"
        : role === "inference-relay" || (cp !== null && outsideAi.has(cp)) ? "inference-cost" : role === "house" ? "split-out" : "other-out";
      lines.push({ ...base, kind, counterparty: cp, counterpartyRole: role, tinybar: -net });
    }
  }

  const sum = (k: LineKind) => lines.filter((l) => l.kind === k).reduce((s, l) => s + l.tinybar, 0n);
  const totals: LedgerTotals = {
    revenueOutside: sum("revenue"),
    revenueOwnExcluded: sum("revenue-own"),
    fundingExcluded: sum("funding"),
    inferenceCost: sum("inference-cost"),
    networkFees: sum("network-fee"),
    splitOut: sum("split-out"),
    sweepPoster: sum("sweep-poster"),
    sweepFoolproof: sum("sweep-foolproof"),
    otherOut: sum("other-out"),
    profit: 0n,
  };
  totals.profit = totals.revenueOutside - totals.inferenceCost - totals.networkFees - totals.otherOut;
  return { lines, totals };
}
