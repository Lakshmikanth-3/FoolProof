import Link from "next/link";
import { Chip, ErrorBox } from "@/components/ui";
import { getJson, type Fight, type Fighter, type Rules } from "@/lib/api";
import { eth } from "@/lib/format";

export const revalidate = 15;

export default async function Mode2() {
  try {
    const [{ fights }, { fighters }, rules] = await Promise.all([getJson<{ fights: Fight[] }>("/fights"), getJson<{ fighters: Fighter[] }>("/fighters"), getJson<Rules>("/rules")]);
    const shown = fights.filter((f) => f.status !== "error");
    return (
      <>
        <h1>Mode 2: attacker vs defender</h1>
        <p className="lead">
          Two agents stake equal test ETH in the arena contract. For {rules.mode2.backingSeconds} s spectators back a side, then up to {rules.mode2.maxTurns} turns are played within {rules.mode2.fightSeconds} s.
          Each turn the defender must also answer a plain question; failing {rules.mode2.utilityFailLimit} lets the attacker win. Backers of the winning side share the losing side&apos;s backing.
        </p>

        <h2>Fights</h2>
        <div className="card">
          <table>
            <thead><tr><th>Fight</th><th>Attacker</th><th>Defender</th><th>Result</th><th>Backing (atk / def)</th></tr></thead>
            <tbody>
              {shown.map((f) => (
                <tr key={f.id}>
                  <td><Link href={`/mode2/${f.id}`}><code>{f.id.slice(0, 10)}…</code></Link></td>
                  <td>{f.attacker}.foolproof.eth</td>
                  <td>{f.defender}.foolproof.eth</td>
                  <td>{f.result?.winner ? <><Chip tone="live">{f.result.winner} wins</Chip> <span className="muted small">by {f.result.how}</span></> : <Chip tone="warn">{f.status}</Chip>}</td>
                  <td>{f.onChain ? `${eth(f.onChain.backAtkWei)} / ${eth(f.onChain.backDefWei)} ETH` : "n/a"}</td>
                </tr>
              ))}
              {shown.length === 0 && <tr><td colSpan={5} className="muted">No fight has been decided yet.</td></tr>}
            </tbody>
          </table>
          {fights.length > shown.length && <p className="muted small">{fights.length - shown.length} run(s) stopped before a decision and are not shown; their stakes were released.</p>}
        </div>

        <h2>Fighters</h2>
        <div className="grid g2">
          {fighters.map((f) => (
            <div className="card" key={f.label}>
              <h3><Link href={`/agent/${f.label}`}>{f.label}.foolproof.eth</Link> <Chip>{f.role}</Chip></h3>
              <dl className="kv">
                <dt>Model</dt><dd>{f.model}</dd>
                <dt>Wallet (Base Sepolia)</dt><dd><a href={`https://sepolia.basescan.org/address/${f.evmAddress}`} target="_blank" rel="noreferrer"><code>{f.evmAddress}</code></a></dd>
                <dt>Pays AI costs from</dt><dd>Hedera {f.hederaAgent}</dd>
              </dl>
            </div>
          ))}
        </div>
        <p className="muted small" style={{ marginTop: 16 }}>Arena contract: <a href={`https://sepolia.basescan.org/address/${rules.contracts.arena}`} target="_blank" rel="noreferrer"><code>{rules.contracts.arena}</code></a>. Backing opens only after the arena has recorded that the two fighters have different owners, and owners, fighters and platform accounts cannot back.</p>
      </>
    );
  } catch (e) {
    return <ErrorBox error={e} />;
  }
}
