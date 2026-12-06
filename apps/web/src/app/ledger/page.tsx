import { Chip, ErrorBox, ExtLink, Stat } from "@/components/ui";
import { getJson, type Guard, type Ledger } from "@/lib/api";
import { hbar, hashscanAccount } from "@/lib/format";

export const metadata = { title: "Ledger" };
export const revalidate = 15;

const KIND: Record<string, string> = {
  revenue: "revenue (outside wallet)", "revenue-own": "own wallet (excluded)", funding: "top-up from the testnet faucet (not revenue)", "inference-cost": "AI inference cost", "network-fee": "network fee", "split-out": "fee split to the house and pool", "other-out": "other payment out",
};

export default async function LedgerPage({ searchParams }: { searchParams: Promise<{ agent?: string }> }) {
  const { agent } = await searchParams;
  try {
    const { guards } = await getJson<{ guards: Guard[] }>("/guards");
    // one name per account (the newest agent on it); the current wallet agents first
    const nameOf = new Map<string, string>();
    for (const g of guards) if (!nameOf.has(g.agent)) nameOf.set(g.agent, g.name);
    const all = [...nameOf.keys()].sort((a, b) => Number(/bot$/.test(nameOf.get(b)!)) - Number(/bot$/.test(nameOf.get(a)!)));
    const accounts = agent ? all.filter((a) => a === agent) : all;
    const ledgers = await Promise.all(accounts.map((a) => getJson<Ledger>(`/ledger/${a}`)));
    const sum = (k: keyof Ledger["totals"]) => ledgers.reduce((t, l) => t + BigInt(l.totals[k]), 0n);
    return (
      <>
        <h1>Ledger</h1>
        <p className="lead">Every line is a Hedera transaction on HashScan, read from the Mirror Node. Money from our own test wallets and faucet top-ups is shown but <strong>excluded from revenue</strong>. Profit counts outside revenue only.</p>
        {!agent && ledgers.length > 1 && <>
          <h2>All agents together</h2>
          <div className="card" data-testid="fleet-books" style={{ overflowX: "auto" }}>
            <table>
              <thead><tr><th>Agent</th><th>Outside revenue</th><th>Own wallets (excluded)</th><th>AI paid</th><th>Profit</th><th>Balance</th><th>Runway</th></tr></thead>
              <tbody>
                {ledgers.map((l) => <tr key={l.agent}><td><a href={`?agent=${l.agent}`}>{nameOf.get(l.agent)}</a> <span className="small muted">{l.agent}</span></td><td>{hbar(l.totals.revenueOutside)}</td><td>{hbar(l.totals.revenueOwnExcluded)}</td><td>{hbar(l.totals.inferenceCost)}</td><td>{hbar(l.totals.profit)}</td><td>{hbar(l.balanceTinybar)}</td><td>{l.runwayReplies}</td></tr>)}
                <tr><td><b>Total</b></td><td><b>{hbar(sum("revenueOutside"))}</b></td><td>{hbar(sum("revenueOwnExcluded"))}</td><td>{hbar(sum("inferenceCost"))}</td><td><b>{hbar(sum("profit"))}</b></td><td /><td /></tr>
              </tbody>
            </table>
            <p className="small muted">All in HBAR. Outside revenue counts only payers that are not in our own-wallets list.</p>
          </div>
        </>}
        {ledgers.map((l) => (
          <section key={l.agent}>
            <h2>{nameOf.get(l.agent)} <span className="muted small">account <ExtLink href={hashscanAccount(l.agent)}>{l.agent}</ExtLink></span></h2>
            <div className="grid g4">
              <Stat value={`${hbar(l.totals.revenueOutside)} HBAR`} label="revenue from outside wallets" />
              <Stat value={`${hbar(l.totals.revenueOwnExcluded)} HBAR`} label="own test wallets (excluded)" />
              <Stat value={`${hbar(l.totals.fundingExcluded)} HBAR`} label="faucet top-ups (not revenue)" />
              <Stat value={`${hbar(l.totals.inferenceCost)} HBAR`} label="AI inference paid (x402)" />
              <Stat value={`${hbar(l.totals.profit)} HBAR`} label="profit (outside revenue minus costs)" />
              <Stat value={`${hbar(l.balanceTinybar)} HBAR`} label="balance" />
              <Stat value={l.runwayReplies} label="runway: replies it can still pay for" />
              <Stat value={`${hbar(l.totals.splitOut)} HBAR`} label="shared out (pool, owner, FoolProof)" />
              <Stat value={`${hbar(l.totals.networkFees)} HBAR`} label="network fees" />
            </div>
            <div className="card" style={{ marginTop: 14, overflowX: "auto" }}>
              <table>
                <thead><tr><th>Time</th><th>What</th><th>With</th><th>HBAR</th><th /></tr></thead>
                <tbody>
                  {l.lines.slice(0, 40).map((x, i) => (
                    <tr key={`${x.txId}${i}`}>
                      <td className="small">{new Date(Number(x.timestamp.split(".")[0]) * 1000).toISOString().replace("T", " ").slice(0, 19)}</td>
                      <td>{x.kind === "revenue-own" || x.kind === "funding" ? <Chip tone="warn">{KIND[x.kind]}</Chip> : KIND[x.kind] ?? x.kind}</td>
                      <td className="small">{x.counterparty ?? ""}{x.counterpartyRole ? ` (${x.counterpartyRole})` : ""}</td>
                      <td>{hbar(x.tinybar, 6)}</td>
                      <td><ExtLink href={x.hashscan}>HashScan</ExtLink></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="muted small">Showing {l.lines.length > 40 ? `the latest 40 of ${l.lines.length}` : `all ${l.lines.length}`} lines.</p>
            </div>
          </section>
        ))}
        {ledgers.length === 0 && <div className="err">No such agent account.</div>}
      </>
    );
  } catch (e) {
    return <ErrorBox error={e} />;
  }
}
