import { Chip, ErrorBox, ExtLink, Stat } from "@/components/ui";
import { getJson, type Fighter, type Guard, type Ledger } from "@/lib/api";
import { hbar, hashscanAccount } from "@/lib/format";

export const revalidate = 15;

const KIND: Record<string, string> = {
  revenue: "revenue (outside wallet)", "revenue-own": "own wallet (excluded)", funding: "top-up from the testnet faucet (not revenue)", "inference-cost": "AI inference cost", "network-fee": "network fee", "split-out": "fee split to the house and pool", "other-out": "other payment out",
};

export default async function LedgerPage({ searchParams }: { searchParams: Promise<{ agent?: string }> }) {
  const { agent } = await searchParams;
  try {
    const [{ guards }, { fighters }] = await Promise.all([getJson<{ guards: Guard[] }>("/guards"), getJson<{ fighters: Fighter[] }>("/fighters")]);
    const all = [...new Set([...guards.map((g) => g.agent), ...fighters.map((f) => f.hederaAgent)])];
    const accounts = agent ? all.filter((a) => a === agent) : all;
    const ledgers = await Promise.all(accounts.map((a) => getJson<Ledger>(`/ledger/${a}`)));
    return (
      <>
        <h1>Ledger</h1>
        <p className="lead">Every line is a Hedera transaction on HashScan, read from the Mirror Node. Money from our own test wallets and faucet top-ups is shown but <strong>excluded from revenue</strong>. Profit counts outside revenue only.</p>
        {ledgers.map((l) => (
          <section key={l.agent}>
            <h2>Agent <ExtLink href={hashscanAccount(l.agent)}>{l.agent}</ExtLink></h2>
            <div className="grid g4">
              <Stat value={`${hbar(l.totals.revenueOutside)} HBAR`} label="revenue from outside wallets" />
              <Stat value={`${hbar(l.totals.revenueOwnExcluded)} HBAR`} label="own test wallets (excluded)" />
              <Stat value={`${hbar(l.totals.fundingExcluded)} HBAR`} label="faucet top-ups (not revenue)" />
              <Stat value={`${hbar(l.totals.inferenceCost)} HBAR`} label="AI inference paid (x402)" />
              <Stat value={`${hbar(l.totals.profit)} HBAR`} label="profit (outside revenue minus costs)" />
              <Stat value={`${hbar(l.balanceTinybar)} HBAR`} label="balance" />
              <Stat value={l.runwayReplies} label="runway: replies it can still pay for" />
              <Stat value={`${hbar(l.totals.splitOut)} HBAR`} label="forwarded to the pool and house" />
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
              <p className="muted small">Showing the latest 40 of {l.lines.length} lines.</p>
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
