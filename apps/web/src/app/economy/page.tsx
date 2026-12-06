import Link from "next/link";
import { ErrorBox, ExtLink } from "@/components/ui";
import { FactoryRoom, SplitCalculator } from "@/components/RoomViews";
import { getJson, type Guard, type Ledger, type Rules } from "@/lib/api";
import { hbar } from "@/lib/format";

export const revalidate = 30;
export const metadata = { title: "Money factory · FoolProof" };

export default async function Economy() {
  try {
    const [{ guards }, rules] = await Promise.all([getJson<{ guards: Guard[] }>("/guards"), getJson<Rules>("/rules")]);
    const agents = [...new Map(guards.filter((g) => g.status === "live").map((g) => [g.agent, g.name])).entries()];
    const ledgers = await Promise.all(agents.map(async ([a, name]) => ({ name, l: await getJson<Ledger>(`/ledger/${a}`) })));
    return (
      <>
        <h1>Money factory</h1>
        <p className="lead">Each wallet agent has its own Hedera account. It earns from every failed try and pays for its own AI from those earnings.</p>
        <FactoryRoom split={rules.mode1.splitBps} />
        <div className="grid g2" style={{ marginTop: 16 }}>
          <SplitCalculator split={rules.mode1.splitBps} />
          <div className="card"><h3>How a try is paid</h3><p className="muted">You pay through x402 on Hedera testnet. The split is sent on Hedera, the bounty share is added to the Base Sepolia vault (labelled rate {rules.weiPerHbar} wei per HBAR). Each AI reply costs the guard {hbar(rules.relayPriceTinybar)} HBAR, paid to the AI relay.</p></div>
        </div>
        <h2>Real numbers per agent</h2>
        <p className="muted small">From the Hedera Mirror Node. Payments from our own test wallets and faucet top-ups are shown but never counted as revenue.</p>
        <table>
          <thead><tr><th>Agent</th><th>Outside revenue</th><th>Own wallets (excluded)</th><th>AI cost</th><th>Network fees</th><th>Profit</th><th>Balance</th><th>Runway (replies)</th><th>Ledger topic</th></tr></thead>
          <tbody>{ledgers.map(({ name, l }) => (
            <tr key={l.agent}>
              <td><Link href={`/agent/${name}`}>{name}</Link><div className="small muted">{l.agent}</div></td>
              <td>{hbar(l.totals.revenueOutside)}</td><td>{hbar(l.totals.revenueOwnExcluded)}</td><td>{hbar(l.totals.inferenceCost)}</td><td>{hbar(l.totals.networkFees)}</td>
              <td><strong>{hbar(l.totals.profit)}</strong></td><td>{hbar(l.balanceTinybar)}</td><td>{l.runwayReplies}</td>
              <td>{rules.topics.ledger[l.agent] ? <ExtLink href={`https://hashscan.io/testnet/topic/${rules.topics.ledger[l.agent]}`}>{rules.topics.ledger[l.agent]}</ExtLink> : "-"}</td>
            </tr>))}</tbody>
        </table>
        <p className="small"><Link href="/ledger">Every line with its HashScan link</Link></p>
      </>
    );
  } catch (e) { return <ErrorBox error={e} />; }
}
