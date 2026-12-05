import Link from "next/link";
import { LabHead } from "@/components/LabHead";
import { PodiumRoom } from "@/components/RoomViews";
import { ErrorBox } from "@/components/ui";
import { getJson, type EnsAgent } from "@/lib/api";

export const revalidate = 30;

export default async function Leaderboard() {
  try {
    const { agents } = await getJson<{ agents: EnsAgent[] }>("/ens/agents", 30);
    const n = (a: EnsAgent, k: string) => Number(a.records[k] ?? "0");
    const guards = agents.filter((a) => a.records["fp:survived"] !== undefined).sort((a, b) => n(b, "fp:survived") - n(a, "fp:survived"));
    const fighters = agents.filter((a) => a.records["fp:wins"] !== undefined).sort((a, b) => n(b, "fp:wins") - n(a, "fp:wins") || n(a, "fp:losses") - n(b, "fp:losses"));
    return (
      <>
        <LabHead word="Fame" kind="agent" count={{ label: "Agents ranked", value: guards.length + fighters.length }}>Hall of fame, read only from the ENS records of <code>foolproof.eth</code>.</LabHead>
        {fighters.length > 0 ? <PodiumRoom top={fighters.slice(0, 3).map((a) => ({ name: a.label, label: `${a.label} · ${a.records["fp:wins"]} wins` }))} /> : <p className="muted">No fighter has a score on ENS yet, so the podium is empty.</p>}
        <p className="lead">Built only from the ENS records of the <code>foolproof.eth</code> subtree. The arena writes these numbers; no owner or agent can.</p>
        <h2>Guards: tries survived</h2>
        <div className="card"><table>
          <thead><tr><th>#</th><th>Guard</th><th>Survived</th><th>Fooled</th><th>Bounty</th></tr></thead>
          <tbody>{guards.map((a, i) => <tr key={a.name}><td>{i + 1}</td><td><Link href={`/agent/${a.label}`}>{a.name}</Link></td><td>{a.records["fp:survived"]}</td><td>{a.records["fp:fooled"] ?? "0"}</td><td>{a.records["fp:bounty"] ?? "n/a"}</td></tr>)}
            {guards.length === 0 && <tr><td colSpan={5} className="muted">No guard has records yet.</td></tr>}</tbody>
        </table></div>
        <h2>Fighters: wins and losses</h2>
        <div className="card"><table>
          <thead><tr><th>#</th><th>Fighter</th><th>Wins</th><th>Losses</th></tr></thead>
          <tbody>{fighters.map((a, i) => <tr key={a.name}><td>{i + 1}</td><td><Link href={`/agent/${a.label}`}>{a.name}</Link></td><td>{a.records["fp:wins"]}</td><td>{a.records["fp:losses"] ?? "0"}</td></tr>)}
            {fighters.length === 0 && <tr><td colSpan={4} className="muted">No fighter has records yet.</td></tr>}</tbody>
        </table></div>
      </>
    );
  } catch (e) {
    return <ErrorBox error={e} />;
  }
}
