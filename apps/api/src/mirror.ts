/** Reads from the public Hedera testnet Mirror Node REST API. Every failure throws with the HTTP status. */
import type { MirrorTransaction } from "@foolproof/shared";
import { MIRROR } from "./hedera.js";

async function getJson<T>(pathAndQuery: string): Promise<T> {
  const res = await fetch(`${MIRROR}${pathAndQuery}`);
  if (!res.ok) throw new Error(`Mirror Node ${res.status} for ${pathAndQuery}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as T;
}

/** All transactions touching an account, newest first; follows the `links.next` pages. */
export async function accountTransactions(accountId: string, maxPages = 20): Promise<MirrorTransaction[]> {
  const out: MirrorTransaction[] = [];
  let next: string | null = `/api/v1/transactions?account.id=${accountId}&order=desc&limit=100`;
  for (let page = 0; next && page < maxPages; page++) {
    const body: { transactions: MirrorTransaction[]; links: { next: string | null } } = await getJson(next);
    out.push(...body.transactions);
    next = body.links.next;
  }
  if (next) throw new Error(`accountTransactions(${accountId}): more than ${maxPages * 100} transactions; raise maxPages`);
  return out;
}

export interface TopicMessage<T> { sequence: number; consensusTimestamp: string; payer: string; body: T }

/** Decoded JSON messages of an HCS topic, oldest first. `sinceSeconds` limits them to recent messages. */
export async function topicMessages<T>(topicId: string, sinceSeconds?: number, maxPages = 50): Promise<TopicMessage<T>[]> {
  type Raw = { sequence_number: number; consensus_timestamp: string; payer_account_id: string; message: string };
  const out: TopicMessage<T>[] = [];
  const since = sinceSeconds === undefined ? "" : `&timestamp=gt:${sinceSeconds}`;
  let next: string | null = `/api/v1/topics/${topicId}/messages?order=asc&limit=100${since}`;
  for (let page = 0; next && page < maxPages; page++) {
    const body: { messages: Raw[]; links: { next: string | null } } = await getJson(next);
    for (const m of body.messages) {
      const text = Buffer.from(m.message, "base64").toString("utf8");
      out.push({ sequence: m.sequence_number, consensusTimestamp: m.consensus_timestamp, payer: m.payer_account_id, body: JSON.parse(text) as T });
    }
    next = body.links.next;
  }
  if (next) throw new Error(`topicMessages(${topicId}): more than ${maxPages * 100} messages; raise maxPages`);
  return out;
}

export async function mirrorReachable(): Promise<number> {
  const body: { nodes: unknown[] } = await getJson("/api/v1/network/nodes?limit=1");
  return body.nodes.length;
}

/** Current HBAR balance of an account, in tinybars. */
export async function accountBalance(accountId: string): Promise<bigint> {
  const body: { balances: { account: string; balance: number }[] } = await getJson(`/api/v1/balances?account.id=${accountId}`);
  const row = body.balances.find((b) => b.account === accountId);
  if (!row) throw new Error(`Mirror Node has no balance for ${accountId}`);
  return BigInt(row.balance);
}
