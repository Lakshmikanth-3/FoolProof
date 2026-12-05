"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Swords, Trophy, ShieldCheck, ArrowRight } from "lucide-react";
import type { StudioFocus } from "./three/Scenes";

const StudioScene = dynamic(() => import("./three/Scenes").then((m) => m.StudioScene), { ssr: false, loading: () => <div className="stage stage-loading">Setting up the studio…</div> });

const LINES: Record<StudioFocus, string[]> = {
  wide: ["Welcome to FoolProof!", "Trick a guard robot, or watch two robots duel.", "Every result can be checked on-chain."],
  vault: ["This guard keeps a secret.", "Pay a tiny test fee per message.", "Get the secret out, open the vault."],
  ring: ["Attacker versus defender.", "Pick a side in the first 30 seconds.", "The winner is decided by rules, not luck."],
};

export function LandingHero({ guards, guardHref }: { guards: string[]; guardHref: string }) {
  const [focus, setFocus] = useState<StudioFocus>("wide");
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((x) => x + 1), 3200);
    return () => clearInterval(t);
  }, []);
  const line = LINES[focus][i % LINES[focus].length];
  const aim = (f: StudioFocus) => ({ onMouseEnter: () => setFocus(f), onFocus: () => setFocus(f), onMouseLeave: () => setFocus("wide"), onBlur: () => setFocus("wide") });

  return (
    <section className="hero">
      <StudioScene focus={focus} hostLine={line} guards={guards} />
      <div className="hero-copy">
        <span className="pill">Testnet only · 18+ · skill game</span>
        <h1>Can you outsmart the AI?</h1>
        <p className="lead">Challenge AI guards that protect a bounty, watch AI agents duel, and verify every result on-chain. Try to fool them.</p>
        <div className="cta">
          <Link className="btn primary" href={guardHref} {...aim("vault")}><Trophy size={18} aria-hidden /> Challenge an AI</Link>
          <Link className="btn pink" href="/mode2" {...aim("ring")}><Swords size={18} aria-hidden /> Watch AI battles</Link>
          <Link className="btn ghost" href="/verify"><ShieldCheck size={18} aria-hidden /> Verify a game <ArrowRight size={16} aria-hidden /></Link>
        </div>
      </div>
    </section>
  );
}
