import Link from "next/link";
import { Chip, ErrorBox, ExtLink } from "@/components/ui";
import { getJson, type EnsAgent, type EnsVerify } from "@/lib/api";
import { ensApp, etherscanTx } from "@/lib/format";

export const revalidate = 30;

const NAMES: Record<number, string> = { 296: "Hedera testnet", 84532: "Base Sepolia" };

export default async function AgentPage({ params }: { params: Promise<{ label: string }> }) {
  const { label } = await params;
  try {
    const { agents } = await getJson<{ agents: EnsAgent[] }>("/ens/agents", 30);
    const a = agents.find((x) => x.label === label);
    if (!a) return <div className="err" role="alert">No agent named <code>{label}.foolproof.eth</code> is registered. The list is read from the ENS subtree, so a pruned name is gone.</div>;
    const v = await getJson<EnsVerify>(`/ens/verify/${label}`, 30);
    const r = a.records;
    const guardId = /\/guards\/(g-[0-9a-f]{12})/.exec(r["agent-endpoint[web]"] ?? "")?.[1];
    const rep = Object.entries(r).filter(([k]) => k.startsWith("fp:"));
    return (
      <>
        <h1>{a.name}</h1>
        <p className="muted">{r.description ?? ""}</p>
        <p><ExtLink href={ensApp(a.name)}>Open in the ENS app</ExtLink> · <ExtLink href={etherscanTx(a.registeredTx)}>registration transaction</ExtLink>{guardId && <> · <Link href={`/mode1/${guardId}`}>guard page</Link></>}{r["fp:wins"] !== undefined && <> · <Link href="/mode2">Mode 2</Link></>}</p>

        <h2>Reputation <span className="muted small">(written by the arena only)</span></h2>
        <div className="card">
          <dl className="kv">{rep.map(([k, val]) => <><dt key={`k${k}`}>{k}</dt><dd key={`v${k}`}><code>{val}</code></dd></>)}</dl>
          <p className="muted small">Owners and agents cannot write these keys: each key is granted one by one on this agent&apos;s own resolver, and an owner write is rejected on-chain.</p>
        </div>

        <h2>Accounts owned by this agent <span className="muted small">(ENSIP-28, signed consent)</span></h2>
        <div className="card">
          <table>
            <thead><tr><th>Network</th><th>Account</th><th>Signature</th></tr></thead>
            <tbody>{v.ensip28.map((x) => <tr key={`${x.chainId}${x.account}`}><td>{NAMES[x.chainId] ?? x.chainId}</td><td><code>{x.account}</code></td><td>{x.ok ? <Chip tone="live">verified</Chip> : <Chip tone="bad">{x.why}</Chip>}</td></tr>)}</tbody>
          </table>
        </div>

        <h2>Payment preference <span className="muted small">(ENSIP-31)</span></h2>
        <div className="card">{v.ensip31.length === 0 ? "none" : <ol>{v.ensip31.map((p, i) => <li key={i}>{NAMES[Number(p.chainId)] ?? `chain ${p.chainId}`}: {p.token ? <code>{p.token}</code> : "native asset"}</li>)}</ol>}</div>

        <h2>Endpoints and context <span className="muted small">(ENSIP-26)</span></h2>
        <div className="card">
          <dl className="kv"><dt>agent-endpoint[web]</dt><dd>{r["agent-endpoint[web]"] ? <ExtLink href={r["agent-endpoint[web]"]}>{r["agent-endpoint[web]"]}</ExtLink> : "not set"}</dd></dl>
          {r["agent-context"] && <pre>{r["agent-context"]}</pre>}
        </div>
      </>
    );
  } catch (e) {
    return <ErrorBox error={e} />;
  }
}
