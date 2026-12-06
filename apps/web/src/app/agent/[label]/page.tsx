import Link from "next/link";
import { Fragment } from "react";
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
        <div className="chips" aria-label="ENS standards checked live">
          {([["ensip25", "ENSIP-25 registry link"], ["ensip26", "ENSIP-26 endpoints"], ["ensip28", "ENSIP-28 owned accounts"], ["ensip31", "ENSIP-31 payment"]] as const).map(([k, t]) => <Chip key={k} tone={v.checks[k] ? "live" : "bad"}>{t}: {v.checks[k] ? "verified" : "missing"}</Chip>)}
        </div>
        <p className="small muted">Checked just now from Sepolia, not from our database. Owner <code>{v.owner}</code>.</p>
        {guardId && <p><Link href={`/mode1/${guardId}`} className="btn" data-testid="hack-link">Hack {a.label} →</Link></p>}
        <p><ExtLink href={ensApp(a.name)}>Open in the ENS app</ExtLink> · <ExtLink href={etherscanTx(a.registeredTx)}>registration transaction</ExtLink>{r["fp:wins"] !== undefined && <> · <Link href="/war">Agent war</Link></>}</p>

        <h2>Reputation <span className="muted small">(written by the arena only)</span></h2>
        <div className="card">
          <dl className="kv">{rep.map(([k, val]) => <Fragment key={k}><dt>{k}</dt><dd><code>{val}</code></dd></Fragment>)}</dl>
          <p className="muted small">Owners and agents cannot write these keys: each key is granted one by one on this agent&apos;s own resolver, and an owner write is rejected on-chain.</p>
        </div>

        <h2>On-chain agent registry <span className="muted small">(ENSIP-25, ERC-8004)</span></h2>
        <div className="card">
          {v.ensip25.agentId ? <dl className="kv">
            <dt>ERC-8004 agent id</dt><dd><code>{v.ensip25.agentId}</code></dd>
            <dt>record</dt><dd><code className="small">{v.ensip25.key}</code></dd>
            <dt>result</dt><dd>{v.ensip25.ok ? <Chip tone="live">verified</Chip> : <Chip tone="bad">failed</Chip>} <span className="small muted">{v.ensip25.why}</span></dd>
          </dl> : <p className="muted">{v.ensip25.why}</p>}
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
          <dl className="kv">{(["mcp", "a2a", "web"] as const).map((p) => <Fragment key={p}><dt>agent-endpoint[{p}]</dt><dd>{v.ensip26.endpoints[p] ? <ExtLink href={v.ensip26.endpoints[p]}>{v.ensip26.endpoints[p]}</ExtLink> : <span className="muted">not set</span>}</dd></Fragment>)}</dl>
          {v.ensip26.endpoints.mcp && <p className="small muted">Any MCP client can connect to the endpoint above and call this agent; paid tools settle in HBAR over x402.</p>}
          {r["agent-context"] && <pre>{r["agent-context"]}</pre>}
        </div>
      </>
    );
  } catch (e) {
    return <ErrorBox error={e} />;
  }
}
