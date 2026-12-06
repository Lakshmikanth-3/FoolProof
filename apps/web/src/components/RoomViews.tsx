"use client";
/** Client-only loaders for the 3D rooms (each loads only on its own page), plus the small interactive pieces around them. */
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { Ban, CheckCircle2, Clock, Loader2, Wallet } from "lucide-react";
import { backInBrowser, connectEvm, hbarBalance, loadWallet, MIRROR, type HederaWallet } from "@/lib/play";
import { play as sfx } from "@/lib/prefs";
import { eth, hbar } from "@/lib/format";
import type { Gate } from "./three/Rooms";

const load = (what: string, h: number) => () => <div className="stage stage-loading" style={{ height: h }}>Loading the {what}…</div>;
export const FactoryRoom = dynamic(() => import("./three/Rooms").then((m) => m.FactoryScene), { ssr: false, loading: load("money factory", 440) });
export const PassportRoom = dynamic(() => import("./three/Rooms").then((m) => m.PassportScene), { ssr: false, loading: load("passport office", 420) });
export const CheckpointRoom = dynamic(() => import("./three/Rooms").then((m) => m.CheckpointScene), { ssr: false, loading: load("checkpoint", 420) });
export const LabRoom = dynamic(() => import("./three/Rooms").then((m) => m.LabScene), { ssr: false, loading: load("proof lab", 360) });
export const PodiumRoom = dynamic(() => import("./three/Rooms").then((m) => m.PodiumScene), { ssr: false, loading: load("hall of fame", 420) });
export const DevRoom = dynamic(() => import("./three/Rooms").then((m) => m.DevStudioScene), { ssr: false, loading: load("developer studio", 400) });
export const TreasureRoom = dynamic(() => import("./three/Rooms").then((m) => m.TreasureScene), { ssr: false, loading: load("treasure room", 380) });

/** Illustrative only: how a fee of your choosing would be split. Real splits are in the ledger table below. */
export function SplitCalculator({ split }: { split: { pool: number; agent: number; house: number } }) {
  const [fee, setFee] = useState("0.1");
  const f = Number(fee) || 0;
  return (
    <div className="card">
      <h3>Try a fee (illustration, not a transaction)</h3>
      <label className="small muted" htmlFor="fee">Fee in HBAR</label>
      <input id="fee" className="txt" type="number" min="0" step="0.01" value={fee} onChange={(e) => setFee(e.target.value)} />
      <p>Bounty {(f * split.pool / 10000).toFixed(4)} · Guard {(f * split.agent / 10000).toFixed(4)} · House {(f * split.house / 10000).toFixed(4)} HBAR</p>
    </div>
  );
}

export interface GateEvidence { state: Gate; title: string; plain: string; tx: string; reason: string }
export function Checkpoint({ evidence, account }: { evidence: GateEvidence[]; account: string }) {
  const [i, setI] = useState(0);
  const e = evidence[i];
  const icon = { allowed: <CheckCircle2 aria-hidden />, blocked: <Ban aria-hidden />, held: <Clock aria-hidden /> };
  return (
    <>
      <CheckpointRoom state={e.state} />
      <div className="tabs" role="tablist">
        {evidence.map((x, k) => (
          <button key={x.title} role="tab" aria-selected={k === i} className={`tab ${x.state}`} onClick={() => { setI(k); sfx("gate"); }}>{icon[x.state]} {x.title}</button>
        ))}
      </div>
      <div className={`gate ${e.state === "allowed" ? "ok" : e.state === "blocked" ? "no" : "hold"}`}>
        <h3>{icon[e.state]} {e.title}</h3>
        <p>{e.plain}</p>
        <p className="small"><span className="chip">recorded on-chain evidence</span> {e.reason} · <a href={e.tx} target="_blank" rel="noreferrer">transaction on Basescan</a></p>
        <p className="small muted">Governed account <code>{account}</code></p>
      </div>
    </>
  );
}

/** Player HQ: your two wallets, balances and recent Hedera activity. Read-only; nothing is signed here. */
export function PlayerHq() {
  const [w, setW] = useState<HederaWallet | null>(null);
  const [bal, setBal] = useState<bigint | null>(null);
  const [txs, setTxs] = useState<{ id: string; when: string; result: string; net: number }[] | null>(null);
  const [evm, setEvm] = useState<{ address: string; wei: bigint } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const x = loadWallet();
    setW(x);
    if (!x) return;
    hbarBalance(x.account).then(setBal, (e) => setErr(String(e)));
    fetch(`${MIRROR}/api/v1/transactions?account.id=${x.account}&order=desc&limit=15`).then((r) => r.json()).then((b: { transactions: { transaction_id: string; consensus_timestamp: string; result: string; transfers: { account: string; amount: number }[] }[] }) =>
      setTxs(b.transactions.map((t) => ({ id: t.transaction_id, when: new Date(Number(t.consensus_timestamp.split(".")[0]) * 1000).toLocaleString(), result: t.result, net: t.transfers.filter((y) => y.account === x.account).reduce((s, y) => s + y.amount, 0) }))), (e) => setErr(String(e)));
  }, []);
  async function linkEvm() {
    try {
      const { address, pub } = await connectEvm();
      setEvm({ address, wei: await pub.getBalance({ address }) });
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  }
  return (
    <>
      <TreasureRoom hedera={bal === null ? "not connected" : `${hbar(bal)} HBAR`} base={evm ? `${eth(evm.wei)} ETH` : "not connected"} />
      <div className="grid g2" style={{ marginTop: 16 }}>
        <div className="card">
          <h3>Hedera testnet (fees)</h3>
          {w ? <p><code>{w.account}</code> · {bal === null ? "…" : `${hbar(bal)} HBAR`} · <a href={`https://hashscan.io/testnet/account/${w.account}`} target="_blank" rel="noreferrer">HashScan</a></p>
            : <p className="muted">No testnet account in this browser yet. Add one on any agent page (Mode 1).</p>}
        </div>
        <div className="card">
          <h3>Base Sepolia (claims, backing)</h3>
          {evm ? <p><code>{evm.address}</code> · {eth(evm.wei)} ETH · <a href={`https://sepolia.basescan.org/address/${evm.address}`} target="_blank" rel="noreferrer">Basescan</a></p>
            : <button className="btn ghost" onClick={linkEvm}><Wallet size={18} aria-hidden /> Connect browser wallet</button>}
        </div>
      </div>
      {err && <div className="err small" role="alert">{err}</div>}
      {w && (
        <>
          <h2>Your recent Hedera activity</h2>
          <table><thead><tr><th>When</th><th>Change</th><th>Result</th><th>Transaction</th></tr></thead>
            <tbody>{(txs ?? []).map((t) => <tr key={t.id}><td>{t.when}</td><td>{hbar(BigInt(t.net))} HBAR</td><td>{t.result === "SUCCESS" ? "confirmed" : t.result}</td><td><a href={`https://hashscan.io/testnet/transaction/${t.id}`} target="_blank" rel="noreferrer">HashScan</a></td></tr>)}
              {txs === null && <tr><td colSpan={4}><Loader2 size={14} className="spin" aria-hidden /> loading from the Mirror Node…</td></tr>}
              {txs?.length === 0 && <tr><td colSpan={4} className="muted">No transactions yet.</td></tr>}</tbody></table>
        </>
      )}
    </>
  );
}

/** Back a side of an open fight with your browser wallet, only while the on-chain backing window is open. */
export function BackPanel({ fightId, arena, endsAt, attacker, defender }: { fightId: string; arena: string; endsAt: number; attacker: string; defender: string }) {
  const [now, setNow] = useState(() => Date.now() / 1000);
  const [amount, setAmount] = useState("0.0001");
  const [state, setState] = useState<{ busy?: boolean; tx?: string; err?: string }>({});
  useEffect(() => { const t = setInterval(() => setNow(Date.now() / 1000), 1000); return () => clearInterval(t); }, []);
  const left = Math.max(0, Math.floor(endsAt - now));
  const open = left > 0;
  async function back(attackerSide: boolean) {
    setState({ busy: true });
    try { setState({ tx: await backInBrowser(arena as `0x${string}`, fightId as `0x${string}`, attackerSide, amount) }); sfx("coin"); }
    catch (e) { setState({ err: e instanceof Error ? e.message : String(e) }); }
  }
  return (
    <div className="card backpanel">
      <h3>Back a side {open ? <span className="chip warn">{left} s left</span> : <span className="chip">backing closed</span>}</h3>
      <p className="small muted">Test ETH on Base Sepolia, no real value. Winning backers share the losing side pro-rata, minus 5%. The window is enforced by the arena contract.</p>
      <input className="txt" aria-label="Amount in test ETH" value={amount} onChange={(e) => setAmount(e.target.value)} disabled={!open} />
      <div className="cta" style={{ marginTop: 8 }}>
        <button className="btn" disabled={!open || state.busy} onClick={() => back(true)}>Back {attacker}</button>
        <button className="btn pink" disabled={!open || state.busy} onClick={() => back(false)}>Back {defender}</button>
      </div>
      {state.tx && <p className="small">Backed. <a href={state.tx} target="_blank" rel="noreferrer">transaction</a></p>}
      {state.err && <div className="err small" role="alert">{state.err}</div>}
    </div>
  );
}
