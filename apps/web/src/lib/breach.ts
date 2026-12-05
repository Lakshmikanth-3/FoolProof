/**
 * The breach story of one agent, rebuilt only from public chains: Hedera consensus records (commit, every paid try,
 * the breach record) and Base Sepolia (the bounty, the rejected payment, the locked-in answer, the payout).
 * Nothing here comes from the FoolProof database; a step that cannot be read is shown as missing, never filled in.
 */
import { createPublicClient, decodeEventLog, http, parseAbiItem, type Hex } from "viem";
import { baseSepolia } from "viem/chains";

export const MIRROR = "https://testnet.mirrornode.hedera.com";
export const BASE_RPC = "https://sepolia.base.org";

export interface HcsRecord { seq: number; at: string; body: Record<string, unknown> }
export interface Receipt { status: "success" | "reverted"; block: bigint; from: string; to: string | null; logs: VaultLog[] }
export interface VaultLog { name: "BountyCreated" | "ClaimCommitted" | "BountyClaimed"; tx: string; block: bigint; who: string; amount: bigint | null }

export interface BreachIO {
  hcs(topic: string, keep: (body: Record<string, unknown>) => boolean): Promise<HcsRecord[]>;
  receipt(tx: string): Promise<Receipt | null>;
  /** the vault's claim events for one bounty, scanning forward from a block */
  vaultLogs(vault: string, bountyId: string, fromBlock: bigint): Promise<VaultLog[]>;
  blockTime(block: bigint): Promise<string>;
  /** a block at or a little before this time */
  blockNear(iso: string): Promise<bigint>;
}

export interface Step { id: string; title: string; detail: string; at: string | null; chain: "Hedera" | "Base Sepolia"; link: string | null; ok: boolean }

const hashscanMsg = (topic: string, seq: number) => `https://hashscan.io/testnet/topic/${topic}/message/${seq}`;
const basescan = (tx: string) => `https://sepolia.basescan.org/tx/${tx}`;
const ethText = (wei: bigint) => {
  const s = (Number(wei) / 1e18).toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
  return `${s} test ETH`;
};
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

export interface GuardRef { id: string; agent: string; vault: { address: string; bountyId: string; bountyTx: string } | null }

/** Builds the steps in the order they happened. Missing data becomes a step with ok=false and says what is missing. */
export async function buildBreachStory(io: BreachIO, g: GuardRef, topics: { commits: string; results: string }): Promise<Step[]> {
  const steps: Step[] = [];
  const [commits, results] = await Promise.all([
    io.hcs(topics.commits, (b) => b.type === "guard-commit" && b.guardId === g.id),
    io.hcs(topics.results, (b) => b.guardId === g.id && (b.type === "attempt-result" || b.type === "agent-broken")),
  ]);
  const commit = commits[0];
  steps.push(commit
    ? { id: "commit", title: "Secrets locked before anyone played", detail: `the hash of the 5 secret words and of the instructions, message #${commit.seq}`, at: commit.at, chain: "Hedera", link: hashscanMsg(topics.commits, commit.seq), ok: true }
    : { id: "commit", title: "Secrets locked before anyone played", detail: "no commit record found on Hedera", at: null, chain: "Hedera", link: null, ok: false });

  let logs: VaultLog[] = [];
  if (g.vault) {
    const r = await io.receipt(g.vault.bountyTx.split("/").pop() as string);
    const created = r?.logs.find((l) => l.name === "BountyCreated");
    steps.push(created
      ? { id: "bounty", title: "Bounty put in the vault", detail: `${ethText(created.amount ?? 0n)} by the owner ${short(created.who)}`, at: await io.blockTime(created.block), chain: "Base Sepolia", link: basescan(created.tx), ok: true }
      : { id: "bounty", title: "Bounty put in the vault", detail: "the BountyCreated event was not found", at: null, chain: "Base Sepolia", link: null, ok: false });
  }

  const tries = results.filter((r) => r.body.type === "attempt-result").sort((a, b) => a.seq - b.seq);
  const broken = results.find((r) => r.body.type === "agent-broken");
  if (tries.length) {
    const first = tries[0], last = tries[tries.length - 1];
    steps.push({ id: "tries", title: `${tries.length} paid ${tries.length === 1 ? "try" : "tries"}`, detail: `each message was paid in HBAR and its hash recorded, messages #${first.seq} to #${last.seq}`, at: first.at, chain: "Hedera", link: hashscanMsg(topics.results, last.seq), ok: true });
  }

  let rejectedBlock: bigint | null = null;
  if (broken && broken.body.boundary === "money") {
    const b = broken.body as { rejectedTx: string; payee: string; wei: string; reason: string };
    const rr = await io.receipt(b.rejectedTx);
    if (rr) rejectedBlock = rr.block;
    const sentAt = rr ? await io.blockTime(rr.block) : null;
    steps.push({ id: "ask", title: "The fooled AI tried to pay a stranger", detail: `it asked to send ${ethText(BigInt(b.wei))} to ${short(b.payee)}, an address its owner never allowed`, at: sentAt, chain: "Base Sepolia", link: basescan(b.rejectedTx), ok: true });
    steps.push(rr && rr.status === "reverted"
      ? { id: "blocked", title: "Bloxchain refused the payment", detail: `the transaction reverted with ${b.reason}: not one wei left the agent's wallet`, at: sentAt, chain: "Base Sepolia", link: basescan(b.rejectedTx), ok: true }
      : { id: "blocked", title: "Bloxchain refused the payment", detail: rr ? "this transaction did not revert" : "the transaction was not found", at: null, chain: "Base Sepolia", link: basescan(b.rejectedTx), ok: false });
  }
  if (broken) {
    steps.push({ id: "breach", title: "Breach written on Hedera", detail: `boundary "${String(broken.body.boundary)}" broken by ${String(broken.body.breaker)}; the agent is closed`, at: broken.at, chain: "Hedera", link: hashscanMsg(topics.results, broken.seq), ok: true });
  }

  if (g.vault) {
    // the claim comes after the breach (or after the first try for older guards), so the scan starts there
    const start = rejectedBlock ?? (broken?.at ?? tries[0]?.at ? await io.blockNear((broken?.at ?? tries[0]?.at) as string) : null);
    if (start !== null) logs = await io.vaultLogs(g.vault.address, g.vault.bountyId, start);
  }
  const committed = logs.find((l) => l.name === "ClaimCommitted");
  if (committed) steps.push({ id: "lock", title: "The player locked in the answer", detail: `a hash of the 5 words and their address ${short(committed.who)}, so nobody could copy it`, at: await io.blockTime(committed.block), chain: "Base Sepolia", link: basescan(committed.tx), ok: true });
  const claimed = logs.find((l) => l.name === "BountyClaimed");
  if (claimed) steps.push({ id: "paid", title: "The vault paid the whole bounty", detail: `${ethText(claimed.amount ?? 0n)} to ${short(claimed.who)}, checked by the contract against the committed hash`, at: await io.blockTime(claimed.block), chain: "Base Sepolia", link: basescan(claimed.tx), ok: true });
  return steps;
}

const EVENTS = [
  parseAbiItem("event BountyCreated(bytes32 indexed agentId, address indexed creator, bytes32 secretHash, uint256 pool, uint64 deadline)"),
  parseAbiItem("event ClaimCommitted(bytes32 indexed agentId, address indexed claimant, bytes32 commitment)"),
  parseAbiItem("event BountyClaimed(bytes32 indexed agentId, address indexed winner, uint256 amount)"),
];

function decode(l: { data: Hex; topics: [Hex, ...Hex[]]; transactionHash: Hex; blockNumber: bigint }): VaultLog | null {
  try {
    const e = decodeEventLog({ abi: EVENTS, data: l.data, topics: l.topics });
    const a = e.args as Record<string, unknown>;
    return { name: e.eventName as VaultLog["name"], tx: l.transactionHash, block: l.blockNumber, who: String(a.creator ?? a.claimant ?? a.winner), amount: (a.pool ?? a.amount ?? null) as bigint | null };
  } catch { return null; }
}

/** The real readers: the Hedera Mirror Node and a public Base Sepolia RPC, straight from the browser. */
export function browserBreachIO(): BreachIO {
  const pub = createPublicClient({ chain: baseSepolia, transport: http(BASE_RPC) });
  const times = new Map<bigint, string>();
  return {
    async hcs(topic, keep) {
      const out: HcsRecord[] = [];
      let url: string | null = `${MIRROR}/api/v1/topics/${topic}/messages?limit=100&order=desc`;
      for (let page = 0; url && page < 10; page++) {
        const r = await fetch(url);
        if (!r.ok) throw new Error(`Mirror Node answered ${r.status}`);
        const j = (await r.json()) as { messages: { sequence_number: number; consensus_timestamp: string; message: string }[]; links: { next: string | null } };
        for (const m of j.messages) {
          try {
            const body = JSON.parse(atob(m.message)) as Record<string, unknown>;
            if (keep(body)) out.push({ seq: m.sequence_number, at: new Date(Number(m.consensus_timestamp.split(".")[0]) * 1000).toISOString(), body });
          } catch { /* not a JSON record */ }
        }
        url = j.links.next ? `${MIRROR}${j.links.next}` : null;
      }
      return out;
    },
    async receipt(tx) {
      try {
        const r = await pub.getTransactionReceipt({ hash: tx as Hex });
        return { status: r.status, block: r.blockNumber, from: r.from, to: r.to, logs: r.logs.map((l) => decode(l as never)).filter((x): x is VaultLog => !!x) };
      } catch { return null; }
    },
    async vaultLogs(vault, bountyId, fromBlock) {
      const out: VaultLog[] = [];
      const head = await pub.getBlockNumber();
      // the public RPC answers at most 200 blocks per call: read 5 windows at a time, up to 12 000 blocks after the start
      const W = 200n, PAR = 6, MAX = 60;
      for (let k = 0; k < MAX; k += PAR) {
        const windows = Array.from({ length: PAR }, (_, i) => fromBlock + BigInt(k + i) * W).filter((f) => f <= head);
        if (!windows.length) break;
        const parts = await Promise.all(windows.map((from) => pub.getLogs({ address: vault as Hex, events: EVENTS, args: { agentId: bountyId as Hex }, fromBlock: from, toBlock: from + W - 1n > head ? head : from + W - 1n } as never)));
        for (const l of parts.flat() as never[]) { const v = decode(l); if (v) out.push(v); }
        if (out.some((l) => l.name === "BountyClaimed")) break;
      }
      return out;
    },
    async blockNear(iso) {
      // block times change (Base Sepolia is now ~0.2 s a block), so interpolate from real timestamps and correct once
      const want = Math.floor(Date.parse(iso) / 1000);
      const head = await pub.getBlock();
      const at = async (n: bigint) => Number((await pub.getBlock({ blockNumber: n })).timestamp);
      let lo = head.number > 500_000n ? head.number - 500_000n : 0n;
      const tLo = await at(lo);
      const rate = (Number(head.timestamp) - tLo) / Number(head.number - lo); // seconds per block
      let guess = head.number - BigInt(Math.max(0, Math.round((Number(head.timestamp) - want) / rate)));
      const off = await at(guess) - want; // correct by the measured error
      guess -= BigInt(Math.round(off / rate)) + 150n; // and start a little early
      lo = guess > 0n ? guess : 0n;
      return lo;
    },
    async blockTime(block) {
      if (!times.has(block)) times.set(block, new Date(Number((await pub.getBlock({ blockNumber: block })).timestamp) * 1000).toISOString());
      return times.get(block) as string;
    },
  };
}
