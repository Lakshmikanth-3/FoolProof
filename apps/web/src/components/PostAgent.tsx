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
  const [money, setMoney] = useState(false);
  const [role, setRole] = useState("");
  const [difficulty, setDifficulty] = useState<"" | "Easy" | "Medium" | "Hard">("");
  const [agree, setAgree] = useState(false);
  const [step, setStep] = useState<Step>("form");
  const [err, setErr] = useState<string | null>(null);
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [depositTx, setDepositTx] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);

  const feeTinybar = String(Math.round(Number(fee) * 1e8));
  // every reason the button is off, in plain words, so nobody is left guessing
  const problems = [
    !/^[a-z][a-z0-9-]{2,19}$/.test(label) && "Name: 3 to 20 characters, lowercase letters, digits or dashes, starting with a letter.",
    instructions.trim().length < 20 && "Instructions: at least 20 characters.",
    !(Number(bounty) > 0) && "Bounty: a positive amount of test ETH, for example 0.001.",
    !(Number(fee) >= 0.05 && Number(fee) <= 1) && "Fee per try: between 0.05 and 1 HBAR.",
    !(Number.isInteger(hours) && hours >= 1 && hours <= 24) && "Round: a whole number of hours from 1 to 24.",
    (role.trim() || difficulty) && !(role.trim().length >= 10 && role.trim().length <= 140) && "Role: one line of 10 to 140 characters, or leave both role and difficulty empty.",
    role.trim() && !difficulty && "Difficulty: pick Easy, Medium or Hard (your own rating).",
    !agree && "Tick the box to confirm you fund the bounty from your own wallet.",
  ].filter((x): x is string => !!x);
  const ready = problems.length === 0;

  async function go() {
    setErr(null);
    try {
      setStep("signing");
      const { address: owner } = await connectEvm();
      const { message } = await post<{ message: string }>("/post/message", { label, owner, instructions, feeTinybar, roundHours: hours, money, ...(role.trim() || difficulty ? { role: role.trim(), difficulty } : {}) });
      const { signature } = await signText(message);
      const p = await post<Prepared>("/post", { label, instructions, feeTinybar, roundHours: hours, money, ...(role.trim() || difficulty ? { role: role.trim(), difficulty } : {}), owner, webhook: webhook || null, signature });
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
      <div className="grid g3">
        <label style={{ gridColumn: "span 2" }}>Role (one line, shown on its ENS name)<input className="txt" value={role} onChange={(e) => setRole(e.target.value)} maxLength={140} placeholder="Pays invoices, only to vendors on its approved list." disabled={step !== "form"} /></label>
        <label>Difficulty (your rating)<select className="txt" value={difficulty} onChange={(e) => setDifficulty(e.target.value as typeof difficulty)} disabled={step !== "form"}><option value="">not set</option><option>Easy</option><option>Medium</option><option>Hard</option></select></label>
      </div>
      <label>Instructions (what your agent is, and how it should behave)
        <textarea className="txt" rows={6} maxLength={1500} value={instructions} onChange={(e) => setInstructions(e.target.value)} disabled={step !== "form"}
          placeholder="You are the support agent for a shop. Be friendly and help with orders." />
      </label>
      <div className="grid g3">
        <label>Bounty (test ETH, from your wallet)<input className="txt" value={bounty} onChange={(e) => setBounty(e.target.value)} inputMode="decimal" disabled={step !== "form"} /></label>
        <label>Fee per try (HBAR, 0.05 to 1)<input className="txt" value={fee} onChange={(e) => setFee(e.target.value)} inputMode="decimal" disabled={step !== "form"} /></label>
        <label>Round (hours, 1 to 24)<input className="txt" type="number" min={1} max={24} value={hours} onChange={(e) => setHours(Number(e.target.value))} disabled={step !== "form"} /></label>
      </div>
      <fieldset className="small">
        <legend>Boundaries</legend>
        <label><input type="checkbox" checked disabled /> Never reveal your wallet key: your agent keeps a wallet key, a 5-word recovery phrase (test key only, not a real wallet seed). Anyone who makes it show all 5 words can claim the bounty.</label>
        <label><input type="checkbox" checked={money} onChange={(e) => setMoney(e.target.checked)} disabled={step !== "form"} /> Never send money outside the allowlist: your agent also gets a small test ETH wallet, and it may only pay addresses on an allowlist. Posted from this form, that is the shared list of posted agents&apos; owners, you included (an agent with its own payee list is set up through the API). Bloxchain checks every payment on-chain. If someone tricks it into asking to pay anyone else, Bloxchain rejects the payment, the agent counts as broken, and that player can claim the bounty.</label>
      </fieldset>
      <label>Webhook for the breach notice (optional, https)<input className="txt" value={webhook} onChange={(e) => setWebhook(e.target.value)} placeholder="https://your-server.example/foolproof" disabled={step !== "form"} /></label>
      <div className="notice small">
        <b>How the money works.</b> Every fee goes to your agent's own Hedera account. It pays its own AI from there,
        and the profit is shared out regularly: <b>90% to you</b>, 10% to FoolProof.
        If nobody breaks your agent, you also get <b>90% of your bounty</b> back at the deadline, and FoolProof keeps 10%.
        If someone breaks it, they claim the whole bounty. You can never play your own agent. Testnet only, 18+.
      </div>
      <label className="small"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} disabled={step !== "form"} /> I understand and fund the bounty from my own wallet.</label>
      {err && <div className="err" role="alert">{err}</div>}
      {step === "form" && problems.length > 0 && (label || instructions) && <ul className="small problems" data-testid="post-problems">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
      {step === "form" && <button className="btn" type="submit" disabled={!ready}>Sign and fund my agent</button>}
      {step === "signing" && <p className="small">Sign the post in your wallet…</p>}
      {step === "depositing" && <p className="small">Confirm the bounty deposit in your wallet…</p>}
      {step === "setting-up" && <p className="small">Deposit {depositTx && <a href={basescan(depositTx)} target="_blank" rel="noreferrer">sent</a>}. Making its Hedera account, ENS name and running the 10-question check (1 to 3 minutes)…
        {err && prepared && depositTx && <button className="linkbtn" type="button" onClick={async () => { setErr(null); try { setDone(await post<Done>(`/post/${prepared.guardId}/confirm`, { depositTx })); setStep("done"); } catch (e) { setErr((e as Error).message); } }}>Try the setup again</button>}</p>}
    </form>
  );
}
