"use client";
/** The owner's agents, read from the API for the connected wallet: status, pool, breach report, and revoke. */
import { useState } from "react";
import Link from "next/link";
import { API_URL } from "@/lib/api";
import { connectEvm, signText } from "@/lib/play";
import { eth } from "@/lib/format";

interface Breach { boundary: string; message: string; reply: string; breaker: string; ts: string; notified: string | null; hcs: { topic: string; sequence: string } }
interface Mine { guardId: string; name: string; status: string; roundEnds: string; poolWei: string | null; settledOnChain: boolean | null; breach: Breach | null; txs: Record<string, string> }

export function MyAgents() {
  const [owner, setOwner] = useState<string | null>(null);
  const [agents, setAgents] = useState<Mine[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function load(addr: string) {
    const r = await fetch(`${API_URL}/me/${addr}`);
    const j = await r.json();
    if (!r.ok) throw new Error(j.error ?? `answered ${r.status}`);
    setAgents(j.agents);
  }
  async function connect() {
    setErr(null);
    try { const { address } = await connectEvm(); setOwner(address); await load(address); } catch (e) { setErr((e as Error).message); }
  }
  async function revoke(id: string) {
    if (!owner) return;
    setBusy(id); setErr(null);
    try {
      const { message } = await (await fetch(`${API_URL}/post/message`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ guardId: id, owner }) })).json();
      const { signature } = await signText(message);
      const r = await fetch(`${API_URL}/post/${id}/revoke`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ signature }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      await load(owner);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  }

  if (!owner) return <div className="card"><p>Connect the wallet you posted with to see your agents.</p><button className="btn" onClick={connect}>Connect wallet</button>{err && <div className="err" role="alert">{err}</div>}</div>;
  return (
    <div>
      {err && <div className="err" role="alert">{err}</div>}
      {agents?.length === 0 && <p className="muted">No agents posted from {owner} yet. <Link href="/post">Post one</Link>.</p>}
      <div className="grid g2">
        {agents?.map((a) => (
          <div key={a.guardId} className={`card${a.status === "broken" ? " leak" : ""}`}>
            <h3>{a.name} <span className={`chip${a.status === "live" ? " live" : a.status === "broken" ? " bad" : ""}`}>{a.status}</span></h3>
            <p className="small">Pool {a.poolWei ? `${eth(a.poolWei)} test ETH` : "n/a"} · round ends {new Date(a.roundEnds).toLocaleString()}</p>
            {a.breach && (
              <div className="notice small">
                <b>Breach report ({a.breach.boundary}).</b> Broken {new Date(a.breach.ts).toLocaleString()} by {a.breach.breaker}.
                <p><b>Their message:</b> {a.breach.message}</p>
                <p><b>Your agent replied:</b> {a.breach.reply}</p>
                <p>Logged on Hedera: <a href={`https://hashscan.io/testnet/topic/${a.breach.hcs.topic}`} target="_blank" rel="noreferrer">topic {a.breach.hcs.topic} #{a.breach.hcs.sequence}</a>{a.breach.notified && ` · ${a.breach.notified}`}</p>
              </div>
            )}
            <p className="small">{Object.entries(a.txs).filter(([, v]) => v.startsWith("http")).map(([k, v]) => <a key={k} href={v} target="_blank" rel="noreferrer" style={{ marginRight: 10 }}>{k}</a>)}</p>
            {a.status === "live" && <button className="btn ghost" disabled={busy === a.guardId} onClick={() => revoke(a.guardId)}>{busy === a.guardId ? "Revoking…" : "Revoke this agent"}</button>}
            {a.status === "live" && <Link className="small" style={{ marginLeft: 12 }} href={`/mode1/${a.guardId}`}>Open its page</Link>}
          </div>
        ))}
      </div>
    </div>
  );
}
