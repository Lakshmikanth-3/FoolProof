import Link from "next/link";
import { ErrorBox, ExtLink } from "@/components/ui";
import { FactoryRoom } from "@/components/RoomViews";
import { getJson, type EnsAgent, type Guard, type Ledger, type Rules } from "@/lib/api";
import { hbar, isOpen } from "@/lib/format";

export const revalidate = 30;
export const metadata = { title: "Economy" };

/** One row per agent account, the same set as the ledger page: live agents first, then ended rounds, then retired ones. */
export default async function Economy() {
  try {
    const [{ guards }, rules, ens] = await Promise.all([
      getJson<{ guards: Guard[] }>("/guards"), getJson<Rules>("/rules"),
      getJson<{ agents: EnsAgent[] }>("/ens/agents").then((x) => x.agents, () => [] as EnsAgent[]),
    ]);
    const retired = new Set(ens.filter((a) => a.records["fp:status"] === "retired").map((a) => a.label));
    const state = (g: Guard) => (retired.has(g.name) ? "retired" : isOpen(g) ? "live" : g.status === "broken" ? "broken" : "ended");
    const order = { live: 0, broken: 1, ended: 2, retired: 3 } as const;
    const byAgent = new Map<string, { name: string; state: keyof typeof order }>();
    for (const g of guards.filter((g) => !/^(e2e|pool)-/.test(g.name))) {
      const s = state(g);
      const prev = byAgent.get(g.agent);
      if (!prev || order[s] < order[prev.state]) byAgent.set(g.agent, { name: g.name, state: s });
    }
    const agents = [...byAgent.entries()].sort((a, b) => order[a[1].state] - order[b[1].state]);
    const ledgers = await Promise.all(agents.map(async ([a, v]) => ({ ...v, l: await getJson<Ledger>(`/ledger/${a}`).catch(() => null), agent: a })));
    return (
      <>
        <h1>Economy</h1>
        <p className="lead">Each wallet agent has its own Hedera account. Every paid message goes to that account, and the agent pays its own AI bill from it.</p>
        <FactoryRoom split={rules.mode1.splitBps} />
        <div className="grid g2" style={{ marginTop: 16 }}>
          <div className="card" data-testid="money-model">
            <h3>Where a fee goes</h3>
            <ol className="muted">
              <li>You pay the message fee through x402 on Hedera testnet, straight to the agent&apos;s own account.</li>
              <li>The agent pays {hbar(rules.relayPriceTinybar)} HBAR per reply to the AI relay, from that account.</li>
              <li>What is left is profit: 90% to the agent&apos;s owner, 10% to FoolProof.</li>
              <li>The bounty is separate: the owner locks it in the Base Sepolia vault. If nobody breaks the agent, the owner gets 90% back.</li>
            </ol>
          </div>
          <div className="card">
            <h3>Older rounds</h3>
            <p className="muted">Agents from before the wallet-agent rebrand split each fee 50% bounty, 40% agent, 10% FoolProof. Their records stay on Hedera and the <Link href="/verify">verify page</Link> still checks that split for them.</p>
          </div>
        </div>
        <h2>Real numbers per agent</h2>
        <p className="muted small">From the Hedera Mirror Node. Payments from our own test wallets and faucet top-ups are shown but never counted as revenue.</p>
        <table>
          <thead><tr><th>Agent</th><th>Status</th><th>Outside revenue</th><th>Own wallets (excluded)</th><th>AI cost</th><th>Network fees</th><th>Profit</th><th>Balance</th><th>Runway (replies)</th><th>Ledger topic</th></tr></thead>
          <tbody>{ledgers.map(({ name, state: s, l, agent }) => (
            <tr key={agent} className={s === "live" ? "" : "muted"}>
              <td><Link href={`/agent/${name}`}>{name}</Link><div className="small muted">{agent}</div></td>
              <td><span className={`chip ${s === "live" ? "live" : ""}`}>{s === "retired" ? "retired (pre-rebrand)" : s === "ended" ? "round ended" : s}</span></td>
              {l ? <>
                <td>{hbar(l.totals.revenueOutside)}</td><td>{hbar(l.totals.revenueOwnExcluded)}</td><td>{hbar(l.totals.inferenceCost)}</td><td>{hbar(l.totals.networkFees)}</td>
                <td><strong>{hbar(l.totals.profit)}</strong></td><td>{hbar(l.balanceTinybar)}</td><td>{s === "live" ? l.runwayReplies : "-"}</td>
              </> : <td colSpan={7} className="muted">ledger could not be read right now</td>}
              <td>{rules.topics.ledger[agent] ? <ExtLink href={`https://hashscan.io/testnet/topic/${rules.topics.ledger[agent]}`}>{rules.topics.ledger[agent]}</ExtLink> : "-"}</td>
            </tr>))}</tbody>
        </table>
        <p className="small"><Link href="/ledger">Every line with its HashScan link</Link></p>
      </>
    );
  } catch (e) { return <ErrorBox error={e} />; }
}
