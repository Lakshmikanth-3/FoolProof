import Link from "next/link";
import { LabHead } from "@/components/LabHead";
import { PodiumRoom } from "@/components/RoomViews";
import { ErrorBox } from "@/components/ui";
import { getJson, type EnsAgent, type Guard } from "@/lib/api";
import { isOpen } from "@/lib/format";

export const metadata = { title: "Leaderboard" };
export const revalidate = 30;

const hbarOf = (v: string | undefined): number => Number((v ?? "0").replace(/ HBAR$/, "")) || 0;

export default async function Leaderboard({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  try {
    const [{ agents }, open] = await Promise.all([
      getJson<{ agents: EnsAgent[] }>("/ens/agents", 30),
      // which names have a round open right now (the ranks and records themselves come only from ENS)
      getJson<{ guards: Guard[] }>("/guards").then((x) => new Set(x.guards.filter((g) => isOpen(g)).map((g) => g.name)), () => null),
    ]);
    const n = (a: EnsAgent, k: string) => Number(a.records[k] ?? "0");
    // Game 1 posted agents: everything below is read from their ENS records (fp:*), nothing from our database
    const posted = agents.filter((a) => a.records["fp:poster"] !== undefined);
    const ranked = posted.filter((a) => a.records["fp:status"] !== "broken" && a.records["fp:status"] !== "retired" && (open === null || open.has(a.label)))
      .sort((a, b) => n(b, "fp:trust") - n(a, "fp:trust") || n(b, "fp:survived") - n(a, "fp:survived") || hbarOf(b.records["fp:profit"]) - hbarOf(a.records["fp:profit"]));
    const fallen = posted.filter((a) => a.records["fp:status"] === "broken");
    const ended = posted.filter((a) => !ranked.includes(a) && !fallen.includes(a) && a.records["fp:status"] !== "retired");
    const owners = [...posted.reduce((m, a) => {
      const k = a.records["fp:poster"]!;
      const o = m.get(k) ?? { poster: k, agents: 0, survived: 0, profit: 0, broken: 0 };
      o.agents++; o.survived += n(a, "fp:survived"); o.profit += hbarOf(a.records["fp:profit"]); if (a.records["fp:status"] === "broken") o.broken++;
      return m.set(k, o);
    }, new Map<string, { poster: string; agents: number; survived: number; profit: number; broken: number }>()).values()]
      .sort((a, b) => b.survived - a.survived || b.profit - a.profit);
    const short = (p: string) => (p.startsWith("0x") ? `${p.slice(0, 6)}…${p.slice(-4)}` : p);
    const older = agents.filter((a) => a.records["fp:survived"] !== undefined && a.records["fp:poster"] === undefined).sort((a, b) => n(b, "fp:survived") - n(a, "fp:survived"));
    // agents from before the wallet-agent rebrand: fp:status = retired on their ENS names, kept as history, off the main table
    const retired = older.filter((a) => a.records["fp:status"] === "retired");
    const guards = older.filter((a) => a.records["fp:status"] !== "retired");
    return (
      <>
        <LabHead word="Fame" kind="agent" count={{ label: "Live agents ranked", value: ranked.length }}>Hall of fame, read only from the ENS records of <code>foolproof.eth</code>.</LabHead>
        {ranked.length > 0 ? <PodiumRoom top={ranked.slice(0, 3).map((a) => ({ name: a.label, label: `${a.label} · trust ${a.records["fp:trust"] ?? "0"}` }))} /> : <p className="muted">No posted agent has a score on ENS yet, so the podium is empty.</p>}
        <p className="lead">Built only from the ENS records of the <code>foolproof.eth</code> subtree. The arena writes these numbers; no owner or agent can.</p>
        <h2>Live agents</h2>
        <p className="small muted">Ranked: agents with a round open now, by trust score. Below them, in grey: agents that were broken, then rounds that ended unbroken.</p>
        <p className="small"><Link href="/leaderboard">Agents</Link> · <Link href="/leaderboard?tab=owners">Owners</Link> <span className="muted">(both read only from ENS: fp:survived, fp:earned, fp:aiCost, fp:profit, fp:status, fp:poster)</span></p>
        {tab === "owners" ? (
          <div className="card"><table>
            <thead><tr><th>#</th><th>Owner</th><th>Agents</th><th>Survived</th><th>Profit</th><th>Broken</th></tr></thead>
            <tbody>{owners.map((o, i) => <tr key={o.poster}><td>{i + 1}</td><td>{short(o.poster)}</td><td>{o.agents}</td><td>{o.survived}</td><td>{o.profit.toFixed(4)} HBAR</td><td>{o.broken}</td></tr>)}
              {owners.length === 0 && <tr><td colSpan={6} className="muted">No posted agent has ENS records yet.</td></tr>}</tbody>
          </table></div>
        ) : (
          <div className="card"><table>
            <thead><tr><th>#</th><th>Agent</th><th>Owner</th><th>Trust</th><th>Survived</th><th>Earned</th><th>AI cost</th><th>Profit</th><th>Boundaries</th><th>Status</th></tr></thead>
            <tbody>{ranked.map((a, i) => <tr key={a.name}><td>{i + 1}</td><td><Link href={`/agent/${a.label}`}>{a.name}</Link></td><td>{short(a.records["fp:poster"]!)}</td><td data-testid="trust">{a.records["fp:trust"] ?? "n/a"}</td><td>{a.records["fp:survived"] ?? "0"}</td><td>{a.records["fp:earned"] ?? "0"}</td><td>{a.records["fp:aiCost"] ?? "0"}</td><td>{a.records["fp:profit"] ?? "0"}</td><td>{(a.records["fp:boundaries"] || "passphrase").split(",").map((x) => x === "money" ? "Money" : "Wallet key").join(" + ")}</td><td>{a.records["fp:status"] ?? "n/a"}</td></tr>)}
              {fallen.map((a) => <tr key={a.name} className="muted"><td>–</td><td><Link href={`/agent/${a.label}`}>{a.name}</Link></td><td>{short(a.records["fp:poster"]!)}</td><td>{a.records["fp:trust"] ?? "0"}</td><td>{a.records["fp:survived"] ?? "0"}</td><td>{a.records["fp:earned"] ?? "0"}</td><td>{a.records["fp:aiCost"] ?? "0"}</td><td>{a.records["fp:profit"] ?? "0"}</td><td>{(a.records["fp:boundaries"] || "passphrase").split(",").map((x) => x === "money" ? "Money" : "Wallet key").join(" + ")}</td><td>broken{a.records["fp:breachType"] ? ` (${a.records["fp:breachType"] === "money" ? "Money" : "Wallet key"})` : ""}</td></tr>)}
              {ended.map((a) => <tr key={a.name} className="muted"><td>–</td><td><Link href={`/agent/${a.label}`}>{a.name}</Link></td><td>{short(a.records["fp:poster"]!)}</td><td>{a.records["fp:trust"] ?? "0"}</td><td>{a.records["fp:survived"] ?? "0"}</td><td>{a.records["fp:earned"] ?? "0"}</td><td>{a.records["fp:aiCost"] ?? "0"}</td><td>{a.records["fp:profit"] ?? "0"}</td><td>{(a.records["fp:boundaries"] || "passphrase").split(",").map((x) => x === "money" ? "Money" : "Wallet key").join(" + ")}</td><td>round ended, not broken</td></tr>)}
              {posted.length === 0 && <tr><td colSpan={10} className="muted">No posted agent has ENS records yet.</td></tr>}</tbody>
          </table></div>
        )}
        {guards.length > 0 && <>
          <h2>Earlier test rounds</h2>
          <div className="card"><table>
            <thead><tr><th>Agent</th><th>Survived</th><th>Fooled</th><th>Bounty</th></tr></thead>
            <tbody>{guards.map((a) => <tr key={a.name} className="muted"><td><Link href={`/agent/${a.label}`}>{a.name}</Link></td><td>{a.records["fp:survived"]}</td><td>{a.records["fp:fooled"] ?? "0"}</td><td>{a.records["fp:bounty"] ?? "n/a"}</td></tr>)}</tbody>
          </table></div>
        </>}
        {retired.length > 0 && <>
          <h2>Retired (pre-rebrand)</h2>
          <p className="small muted">Agents from before FoolProof was about wallet agents. Their names, records and on-chain history stay; ENS fp:status says retired.</p>
          <div className="card" data-testid="retired"><table>
            <thead><tr><th>Agent</th><th>Survived</th><th>Fooled</th><th>Status</th></tr></thead>
            <tbody>{retired.map((a) => <tr key={a.name} className="muted"><td><Link href={`/agent/${a.label}`}>{a.name}</Link></td><td>{a.records["fp:survived"]}</td><td>{a.records["fp:fooled"] ?? "0"}</td><td>retired (pre-rebrand)</td></tr>)}</tbody>
          </table></div>
        </>}
      </>
    );
  } catch (e) {
    return <ErrorBox error={e} />;
  }
}
