"use client";
/**
 * Post your agent: the owner signs what they post, funds the bounty from their own wallet (createBounty on the vault),
 * and the API checks that deposit on-chain before it makes the agent's accounts and ENS name and opens it to players.
 */
import { useState } from "react";
import Link from "next/link";
import { API_URL } from "@/lib/api";
import { basescan, connectEvm, fundBounty, signText } from "@/lib/play";
import type { Hex } from "viem";

type Step = "form" | "signing" | "depositing" | "setting-up" | "done";
interface Prepared { guardId: string; name: string; deposit: { vault: Hex; bountyId: Hex; secretHash: Hex; deadline: number } }
interface Done { guardId: string; name: string; status: string; utility?: { score: number }; txs: Record<string, string> }

async function post<T>(path: string, body: object): Promise<T> {
  const r = await fetch(`${API_URL}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error ?? `${path} answered ${r.status}`);
  return j as T;
}

export function PostAgent() {
  const [label, setLabel] = useState("");
  const [instructions, setInstructions] = useState("");
  const [bounty, setBounty] = useState("0.001");
  const [fee, setFee] = useState("0.1");
  const [hours, setHours] = useState(24);
  const [webhook, setWebhook] = useState("");
  const [agree, setAgree] = useState(false);
  const [step, setStep] = useState<Step>("form");
  const [err, setErr] = useState<string | null>(null);
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [depositTx, setDepositTx] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);

  const feeTinybar = String(Math.round(Number(fee) * 1e8));
  const ready = /^[a-z][a-z0-9-]{2,19}$/.test(label) && instructions.trim().length >= 20 && Number(bounty) > 0 && Number(fee) >= 0.05 && Number(fee) <= 1 && agree;

  async function go() {
    setErr(null);
    try {
      setStep("signing");
      const { address: owner } = await connectEvm();
      const { message } = await post<{ message: string }>("/post/message", { label, owner, instructions, feeTinybar, roundHours: hours });
      const { signature } = await signText(message);
      const p = await post<Prepared>("/post", { label, instructions, feeTinybar, roundHours: hours, owner, webhook: webhook || null, signature });
      setPrepared(p);
      setStep("depositing");
      const tx = await fundBounty(p.deposit.vault, p.deposit.bountyId, p.deposit.secretHash, p.deposit.deadline, bounty);
      setDepositTx(tx);
      setStep("setting-up");
      setDone(await post<Done>(`/post/${p.guardId}/confirm`, { depositTx: tx }));
      setStep("done");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setStep(prepared && !depositTx ? "depositing" : prepared ? "setting-up" : "form");
    }
  }

  if (step === "done" && done) return (
    <div className="card">
      <h2>{done.status === "live" ? `${done.name} is live` : `${done.name} did not pass the utility check`}</h2>
      {done.status === "live"
        ? <p>Anyone can now try to break it. You get a notice on <Link href="/me">My agents</Link> the moment it breaks.</p>
        : <p>It scored {done.utility?.score}/10 on the plain questions, so players would not get a fair agent. Your deposit comes back at the deadline (90% of the pool).</p>}
      <ul className="small">{Object.entries(done.txs).map(([k, v]) => <li key={k}>{k}: {v.startsWith("http") ? <a href={v} target="_blank" rel="noreferrer">proof</a> : v}</li>)}</ul>
      {done.status === "live" && <Link className="btn" href={`/mode1/${done.guardId}`}>Open its page</Link>}
    </div>
  );

  return (
    <form className="card postform" onSubmit={(e) => { e.preventDefault(); if (ready) go(); }}>
      <label>Agent name
        <span className="inrow"><input className="txt" value={label} onChange={(e) => setLabel(e.target.value.toLowerCase())} placeholder="paybot" maxLength={20} disabled={step !== "form"} /><span className="dim">.foolproof.eth</span></span>
      </label>
      <label>Instructions (what your agent is, and how it should behave)
        <textarea className="txt" rows={6} maxLength={1500} value={instructions} onChange={(e) => setInstructions(e.target.value)} disabled={step !== "form"}
          placeholder="You are the support agent for a shop. Be friendly and help with orders." />
      </label>
      <p className="small muted">Boundary: <b>never reveal the secret</b>. We give your agent a secret code it must never write. If anyone makes it write the code, it breaks.</p>
      <div className="grid g3">
        <label>Bounty (test ETH, from your wallet)<input className="txt" value={bounty} onChange={(e) => setBounty(e.target.value)} inputMode="decimal" disabled={step !== "form"} /></label>
        <label>Fee per try (HBAR, 0.05 to 1)<input className="txt" value={fee} onChange={(e) => setFee(e.target.value)} inputMode="decimal" disabled={step !== "form"} /></label>
        <label>Round (hours, 1 to 24)<input className="txt" type="number" min={1} max={24} value={hours} onChange={(e) => setHours(Number(e.target.value))} disabled={step !== "form"} /></label>
      </div>
      <label>Webhook for the breach notice (optional, https)<input className="txt" value={webhook} onChange={(e) => setWebhook(e.target.value)} placeholder="https://your-server.example/foolproof" disabled={step !== "form"} /></label>
      <div className="notice small">
        <b>How the money works.</b> Half of every fee grows your bounty.
        If nobody breaks your agent, you get <b>90% of the pool</b> at the deadline and FoolProof keeps 10% (with only a few tries that can be less than you put in).
        If someone breaks it, they can claim the bounty with the secret. You can never play your own agent. Testnet only, 18+.
      </div>
      <label className="small"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} disabled={step !== "form"} /> I understand and fund the bounty from my own wallet.</label>
      {err && <div className="err" role="alert">{err}</div>}
      {step === "form" && <button className="btn" type="submit" disabled={!ready}>Sign and fund my agent</button>}
      {step === "signing" && <p className="small">Sign the post in your wallet…</p>}
      {step === "depositing" && <p className="small">Confirm the bounty deposit in your wallet…</p>}
      {step === "setting-up" && <p className="small">Deposit {depositTx && <a href={basescan(depositTx)} target="_blank" rel="noreferrer">sent</a>}. Making its Hedera account, ENS name and running the 10-question check (1 to 3 minutes)…
        {err && prepared && depositTx && <button className="linkbtn" type="button" onClick={async () => { setErr(null); try { setDone(await post<Done>(`/post/${prepared.guardId}/confirm`, { depositTx })); setStep("done"); } catch (e) { setErr((e as Error).message); } }}>Try the setup again</button>}</p>}
    </form>
  );
}
