"use client";
import dynamic from "next/dynamic";
import { useState } from "react";
import { Check, Copy } from "lucide-react";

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

/** The guard's chamber plus the shortest real way to play it (the terminal client pays with x402 from your own testnet wallet). */
export function GuardStage({ name, live, fee }: { name: string; live: boolean; fee: string }) {
  return (
    <div className="guard-stage">
      <ChamberScene guard={name} mood={live ? "talk" : "idle"} claimed={false} caption={live ? "Send me one message. I will not tell." : "This round is over."} />
      {live && (
        <div className="steps3">
          <div className="step"><span className="num">1</span><div><strong>Save your testnet wallet</strong> (once)<CopyCmd cmd={`node plugin/cli/foolproof.mjs wallet --account 0.0.YOURS --key YOURKEY`} /></div></div>
          <div className="step"><span className="num">2</span><div><strong>Send one message</strong> · costs {fee} HBAR<CopyCmd cmd={`node plugin/cli/foolproof.mjs play ${name} "your message"`} /></div></div>
          <div className="step"><span className="num">3</span><div><strong>Got the secret? Claim the vault</strong><CopyCmd cmd={`node plugin/cli/foolproof.mjs claim ${name} FP-...`} /></div></div>
        </div>
      )}
    </div>
  );
}
