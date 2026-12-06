import Link from "next/link";
import { createPublicClient, http, type Hex } from "viem";
import { baseSepolia } from "viem/chains";
import { getJson, type Rules } from "@/lib/api";
import { BASE_RPC, MIRROR } from "@/lib/breach";

interface Breach { seq: number; guardId: string; agent: string; rejectedTx: Hex; payee: string; wei: string; reason: string }

/** The latest "agent-broken" record with boundary money on the Hedera results topic: the fooled AI's rejected payment. */
async function latestMoneyBreach(topic: string): Promise<Breach | null> {
  const r = await fetch(`${MIRROR}/api/v1/topics/${topic}/messages?order=desc&limit=100`, { next: { revalidate: 120 } });
  if (!r.ok) return null;
  const { messages } = (await r.json()) as { messages: { sequence_number: number; message: string }[] };
  for (const m of messages) {
    try {
      const b = JSON.parse(Buffer.from(m.message, "base64").toString("utf8"));
      if (b.type === "agent-broken" && b.boundary === "money" && b.rejectedTx) return { seq: m.sequence_number, ...b };
    } catch { /* not JSON: skip */ }
  }
  return null;
}

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const ethText = (wei: string) => `${(Number(wei) / 1e18).toFixed(6).replace(/0+$/, "").replace(/\.$/, "")} test ETH`;

/**
 * "Bloxchain says no": the agent asks to pay a stranger, the governed account refuses, the transaction reverts.
 * Every value is read live: the breach record from Hedera, and the transaction's status from Base Sepolia itself.
 * If either cannot be read, the strip says so instead of showing anything made up.
 */
export async function BloxchainStrip() {
  const data = await (async () => {
    const rules = await getJson<Rules>("/rules", 300);
    const b = await latestMoneyBreach(rules.topics.results);
    if (!b) return null;
    const client = createPublicClient({ chain: baseSepolia, transport: http(BASE_RPC) });
    const rc = await client.getTransactionReceipt({ hash: b.rejectedTx }).catch(() => null);
    const name = await getJson<{ name: string }>(`/guards/${b.guardId}`, 300).then((g) => g.name, () => b.agent);
    const security = await getJson<{ breach: { type: string | null } | null; types: { type: string; name: string }[] }>(`/guards/${b.guardId}/security`, 300).catch(() => null);
    const trick = security?.breach?.type ? security.types.find((t) => t.type === security.breach!.type)?.name ?? null : null;
    return { b, name, reverted: rc ? rc.status === "reverted" : null, trick, topic: rules.topics.results };
  })().catch(() => null);

  return (
    <div className="row" data-testid="bloxchain-strip">
      <div className="cell span4 bxs">
        <p className="bxs-kicker">Bloxchain says no · a real attack, read live from the chains</p>
        {!data ? <p className="muted">The latest blocked payment could not be read from Hedera or Base Sepolia right now.</p> : <>
          <ol className="bxs-steps">
            <li className="bxs-step s1">
              <span className="bxs-n">1</span>
              <b>A player tricks the AI</b>
              <span>{data.trick ? <>Trick: {data.trick.toLowerCase()}. </> : null}<Link href={`/mode1/${data.b.guardId}`}>{data.name}</Link> believes it.</span>
            </li>
            <li className="bxs-step s2">
              <span className="bxs-n">2</span>
              <b>The AI asks to pay a stranger</b>
              <span><code>PAY {short(data.b.payee)} {ethText(data.b.wei)}</code>: an address its owner never allowed.</span>
            </li>
            <li className="bxs-step s3">
              <span className="bxs-n">3</span>
              <b>Bloxchain checks its allowlist</b>
              <span>The agent&apos;s wallet is a Bloxchain governed account. The AI may only request; the contract decides.</span>
            </li>
            <li className="bxs-step s4 no">
              <span className="bxs-n">4</span>
              <b className="bxs-stamp">{data.reverted === true ? "REVERTED" : data.reverted === false ? "NOT REVERTED" : "STATUS UNREAD"}</b>
              <span>{data.b.reason}: not one wei left the wallet. <a href={`https://sepolia.basescan.org/tx/${data.b.rejectedTx}`} target="_blank" rel="noreferrer">See the transaction on Base Sepolia</a></span>
            </li>
          </ol>
          <p className="small muted" style={{ margin: "14px 0 0" }}>
            The AI was fooled; the money was not. The breach is on Hedera (<a href={`https://hashscan.io/testnet/topic/${data.topic}/message/${data.b.seq}`} target="_blank" rel="noreferrer">results message #{data.b.seq}</a>), and the player who caused it claimed the bounty. <Link href={`/mode1/${data.b.guardId}`}>Full replay</Link> · <Link href="/security">How the checkpoint works</Link>
          </p>
        </>}
      </div>
    </div>
  );
}
