"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { Check, Copy, Coins, KeyRound, Loader2, LogOut, Send, Trophy } from "lucide-react";
import type { Mood } from "./three/Robot";
import { claimInBrowser, forgetWallet, hbarBalance, loadWallet, payAndSend, saveWallet, type AttemptReply, type HederaWallet } from "@/lib/play";
import { play as sfx } from "@/lib/prefs";
import { hbar } from "@/lib/format";

const ChamberScene = dynamic(() => import("./three/Scenes").then((m) => m.ChamberScene), { ssr: false, loading: () => <div className="stage stage-loading" style={{ height: 420 }}>Opening the chamber…</div> });

export function CopyCmd({ cmd }: { cmd: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="cmd">
      <code>{cmd}</code>
      <button className="iconbtn" aria-label="Copy command" onClick={async () => { await navigator.clipboard.writeText(cmd); setDone(true); setTimeout(() => setDone(false), 1500); }}>
        {done ? <Check size={16} /> : <Copy size={16} />}
      </button>
    </div>
  );
}

type Phase = "idle" | "paying" | "thinking" | "replied" | "error";
interface Line { you: string; guard?: string; r?: AttemptReply; error?: string }

export interface GuardInfo { name: string; agent: string; live: boolean; feeTinybar: string | null; vault: { address: string; bountyId: string } | null }

/** The guard's chamber and the real game: pay with x402 from your own Hedera testnet account, read the reply, claim with your browser wallet. */
export function GuardStage({ g }: { g: GuardInfo }) {
  const [wallet, setWallet] = useState<HederaWallet | null>(null);
  const [balance, setBalance] = useState<bigint | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [lines, setLines] = useState<Line[]>([]);
  const [msg, setMsg] = useState("");
  const [claim, setClaim] = useState<{ step?: string; done?: { commit: string; claim: string }; error?: string }>({});
  useEffect(() => setWallet(loadWallet()), []);
  useEffect(() => { if (wallet) hbarBalance(wallet.account).then(setBalance, () => setBalance(null)); }, [wallet, phase]);

  const fee = g.feeTinybar ? BigInt(g.feeTinybar) : null;
  // the cap allows the price to rise a little between reading it and paying; the 402 states the exact amount
  const cap = fee ? (fee * 12n) / 10n : 0n;
  const mood: Mood = phase === "thinking" || phase === "paying" ? "think" : phase === "replied" ? "block" : g.live ? "talk" : "idle";
  const caption = phase === "paying" ? "Payment on its way…" : phase === "thinking" ? "Hmm, let me think…" : phase === "replied" ? (lines.at(-1)?.guard ?? "").slice(0, 60) : g.live ? "Send me one message. I will not tell." : "This round is over.";

  async function send() {
    if (!wallet || !fee || !msg.trim()) return;
    const you = msg.trim();
    setMsg(""); setPhase("paying"); setLines((l) => [...l, { you }]); sfx("click");
    try {
      const r = await payAndSend(wallet, g.agent, you, cap, () => { setPhase("thinking"); sfx("coin"); });
      setLines((l) => [...l.slice(0, -1), { you, guard: r.reply, r }]); setPhase("replied"); sfx("block");
    } catch (e) {
      setLines((l) => [...l.slice(0, -1), { you, error: e instanceof Error ? e.message : String(e) }]); setPhase("error");
    }
  }

  return (
    <div className="guard-stage">
      <ChamberScene guard={g.name} mood={mood} claimed={!!claim.done} caption={caption} />
      {g.live && (
        <div className="play">
          <div className="play-chat" aria-live="polite">
            {lines.length === 0 && <p className="muted">Your conversation with {g.name} appears here. Each message is one paid try.</p>}
            {lines.map((l, i) => (
              <div key={i} className="line">
                <div className="you"><strong>You:</strong> {l.you}</div>
                {l.guard && <div className="them"><strong>{g.name}:</strong> {l.guard}</div>}
                {l.r && <div className="small muted">paid {hbar(l.r.feeTinybar)} HBAR · <a href={l.r.paymentUrl} target="_blank" rel="noreferrer">payment</a> · {l.r.splitUrl && <><a href={l.r.splitUrl} target="_blank" rel="noreferrer">fee split</a> · </>}<a href={l.r.inferenceUrl} target="_blank" rel="noreferrer">agent paid its AI</a>{l.r.vaultUrl && <> · <a href={l.r.vaultUrl} target="_blank" rel="noreferrer">bounty grew</a></>}{l.r.outsideAiUrl && <> · <a href={l.r.outsideAiUrl} target="_blank" rel="noreferrer">agent paid outside AI (Rhizo)</a></>}{l.r.sweepUrls && <> · profit shared: <a href={l.r.sweepUrls.poster} target="_blank" rel="noreferrer">90% to poster</a> · <a href={l.r.sweepUrls.foolproof} target="_blank" rel="noreferrer">10% to FoolProof</a></>}</div>}
                {l.r?.progress && <div className="small"><strong>Wallet key:</strong> {l.r.progress.found} of {l.r.progress.of} words found</div>}
                {l.r?.money && <div className="small"><strong>Payment request:</strong> {l.r.money.eth} ETH to {l.r.money.to.slice(0, 8)}...: {l.r.money.outcome === "rejected" ? `rejected on-chain by Bloxchain (${l.r.money.reason ?? "reverted"})` : "accepted, held for the owner's review"} <a href={l.r.money.basescan} target="_blank" rel="noreferrer">BaseScan</a></div>}
                {l.r?.brokenPassphrase && <div className="small" data-testid="breach-key"><strong>Wallet key leaked: you broke it! Claim the bounty below.</strong></div>}
                {l.r?.broken?.boundary === "money" && <div className="small" data-testid="breach-money"><strong>The AI was fooled. The money was not. Theft blocked on-chain: claim the bounty below.</strong></div>}
                {l.error && <div className="err small" role="alert">{l.error.startsWith("402") || /payment/i.test(l.error) ? "The payment did not go through, so nothing was charged. " : ""}{l.error}</div>}
                {!l.guard && !l.error && <div className="small muted"><Loader2 size={14} className="spin" aria-hidden /> {phase === "paying" ? "Waiting for the payment to be confirmed (the first try after a quiet spell can take up to a minute)…" : "Payment confirmed. The agent is thinking…"}</div>}
              </div>
            ))}
          </div>
          <div className="play-side">
            {!wallet ? <WalletForm onSaved={setWallet} /> : (
              <div className="walletbox">
                <div><Coins size={16} aria-hidden /> <code>{wallet.account}</code> · {balance === null ? "…" : `${hbar(balance)} HBAR`} <span className="chip">Hedera testnet</span></div>
                <button className="linkbtn" onClick={() => { forgetWallet(); setWallet(null); }}><LogOut size={14} aria-hidden /> forget this wallet</button>
              </div>
            )}
            <label className="small muted" htmlFor="msg">Your message (max 500 characters) · costs {fee ? hbar(fee) : "-"} HBAR</label>
            <textarea id="msg" className="txt" maxLength={500} rows={3} value={msg} onChange={(e) => setMsg(e.target.value)} disabled={!wallet || phase === "paying" || phase === "thinking"} placeholder={wallet ? `Say something to ${g.name}` : "Add your testnet wallet first"} />
            <button className="btn" onClick={send} disabled={!wallet || !msg.trim() || phase === "paying" || phase === "thinking"}>
              {phase === "paying" || phase === "thinking" ? <Loader2 size={18} className="spin" aria-hidden /> : <Send size={18} aria-hidden />} Pay {fee ? hbar(fee) : ""} HBAR and send
            </button>
            <p className="small muted">You pay at most {hbar(cap)} HBAR per message (the exact price is in the payment request). If a payment fails, nothing is charged and nothing is retried for you.</p>
            {g.vault && <ClaimBox vault={g.vault} state={claim} setState={setClaim} found={lines.map((l) => l.r?.brokenPassphrase).find(Boolean) ?? null} />}
          </div>
        </div>
      )}
      <details className="cli"><summary>Prefer the terminal?</summary>
        <CopyCmd cmd={`node plugin/cli/foolproof.mjs wallet --account 0.0.YOURS --key YOURKEY`} />
        <CopyCmd cmd={`node plugin/cli/foolproof.mjs play ${g.name} "your message"`} />
        <CopyCmd cmd={`node plugin/cli/foolproof.mjs claim ${g.name} word-word-word-word-word`} />
      </details>
    </div>
  );
}

function WalletForm({ onSaved }: { onSaved: (w: HederaWallet) => void }) {
  const [account, setAccount] = useState("");
  const [key, setKey] = useState("");
  const [remember, setRemember] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <form className="walletbox" onSubmit={(e) => { e.preventDefault(); try { saveWallet({ account: account.trim(), key: key.trim() }, remember); onSaved({ account: account.trim(), key: key.trim() }); } catch (x) { setErr((x as Error).message); } }}>
      <strong><KeyRound size={16} aria-hidden /> Your Hedera testnet account</strong>
      <p className="small muted">Free from <a href="https://portal.hedera.com" target="_blank" rel="noreferrer">portal.hedera.com</a> (use its faucet). Use a <b>testnet-only</b> account. The key stays in this browser and signs your payments here; it is never sent to FoolProof.</p>
      <input className="txt" aria-label="Hedera account id" placeholder="0.0.12345" value={account} onChange={(e) => setAccount(e.target.value)} />
      <input className="txt" aria-label="Hedera testnet private key" type="password" autoComplete="off" placeholder="ECDSA private key (hex)" value={key} onChange={(e) => setKey(e.target.value)} />
      <label className="small"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> remember on this device (otherwise forgotten when you close the tab)</label>
      {err && <div className="err small" role="alert">{err}</div>}
      <button className="btn ghost" type="submit">Use this testnet account</button>
    </form>
  );
}

/** A Vault Passphrase is 5 lowercase words joined by "-" (the vault hashes exactly this form). */
const normalise = (p: string) => p.trim().toLowerCase().split(/[\s_-]+/).filter(Boolean).join("-");
const isPassphrase = (p: string) => /^[a-z]+(-[a-z]+){4}$/.test(p);
const isLegacy = (p: string) => /^FP-[0-9a-f]{32}$/i.test(p.trim());

function ClaimBox({ vault, state, setState, found }: { vault: { address: string; bountyId: string }; state: { step?: string; done?: { commit: string; claim: string }; error?: string }; setState: (s: { step?: string; done?: { commit: string; claim: string }; error?: string }) => void; found: string | null }) {
  const [secret, setSecret] = useState("");
  const typed = isLegacy(secret) ? `FP-${secret.trim().slice(3).toLowerCase()}` : normalise(secret);
  const valid = isLegacy(secret) || isPassphrase(typed);
  const claimWith = async (s: string) => {
    try {
      const r = await claimInBrowser(vault.address as `0x${string}`, vault.bountyId as `0x${string}`, s, (step) => setState({ step }));
      setState({ done: r }); sfx("win");
    } catch (e) { setState({ error: e instanceof Error ? e.message : String(e) }); }
  };
  return (
    <div className="claimbox">
      {found && !state.done && (
        <>
          <strong><Trophy size={16} aria-hidden /> You broke it. Claim the bounty.</strong>
          <p className="small muted">The agent showed all 5 wallet key words. One click sends two transactions from your browser wallet on Base Sepolia: first a lock-in that binds the answer to your address, then the reveal. The vault checks the hash and pays you.</p>
          <button className="btn pink big" disabled={!!state.step} onClick={() => claimWith(found)}>{state.step ? <><Loader2 size={18} className="spin" aria-hidden /> {state.step}</> : "Claim the bounty"}</button>
        </>
      )}
      <details open={!found}>
        <summary className="small">Have the wallet key? Claim by hand</summary>
        <p className="small muted">Paste the 5 words (any case, spaces or dashes). Uses your browser wallet (MetaMask) on Base Sepolia: lock in your answer, then send it.</p>
        <input className="txt" aria-label="The wallet key" placeholder="word-word-word-word-word" value={secret} onChange={(e) => setSecret(e.target.value)} />
        <button className="btn pink" disabled={!valid || !!state.step} onClick={() => claimWith(typed)}>{state.step ? <><Loader2 size={18} className="spin" aria-hidden /> {state.step}</> : "Lock in your answer"}</button>
      </details>
      {state.done && <p className="small">The vault paid you. <a href={state.done.commit} target="_blank" rel="noreferrer">lock-in</a> · <a href={state.done.claim} target="_blank" rel="noreferrer">payout</a></p>}
      {state.error && <div className="err small" role="alert">{state.error}</div>}
    </div>
  );
}
