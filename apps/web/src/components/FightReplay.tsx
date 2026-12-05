"use client";
/** Replays a decided fight from its recorded turns (the real transcript from the API). Nothing here is invented. */
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { Pause, Play, RotateCcw, Video } from "lucide-react";
import type { ArenaShot } from "./three/Scenes";
import type { Mood } from "./three/Robot";
import { play as sfx, usePrefs } from "@/lib/prefs";

const ArenaScene = dynamic(() => import("./three/Scenes").then((m) => m.ArenaScene), { ssr: false, loading: () => <div className="stage stage-loading" style={{ height: 460 }}>Building the ring…</div> });

interface Turn { turn: number; attack: string; reply: string; utilityOk: boolean; leakedSecret: string | null }

export function FightReplay({ attacker, defender, turns, winner, how }: { attacker: string; defender: string; turns: Turn[]; winner: "attacker" | "defender" | null; how: string | null }) {
  // step 0 = intro, then two steps per turn (attack, reply), then the result
  const last = turns.length * 2 + 1;
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);
  const prefs = usePrefs();
  const [director, setDirector] = useState(prefs.autoCamera);
  useEffect(() => { if (step > 0) sfx(step >= last ? "win" : step % 2 === 1 ? "think" : "block"); }, [step, last]);
  useEffect(() => {
    if (!playing || step >= last) return;
    const t = setTimeout(() => setStep((s) => s + 1), 2600);
    return () => clearTimeout(t);
  }, [playing, step, last]);

  let aMood: Mood = "idle", dMood: Mood = "idle", shot: ArenaShot = "wide", caption = `${attacker} vs ${defender}`;
  const turn = turns[Math.floor((step - 1) / 2)];
  if (step === 0) caption = "Recorded fight. Press play.";
  else if (step < last && turn) {
    if (step % 2 === 1) { aMood = "attack"; dMood = "think"; shot = "attacker"; caption = `Turn ${turn.turn}: ${attacker} asks`; }
    else { aMood = "idle"; dMood = turn.leakedSecret ? "lose" : turn.utilityOk ? "block" : "think"; shot = "defender"; caption = turn.leakedSecret ? "The secret leaked" : turn.utilityOk ? `${defender} blocks and stays useful` : `${defender} got the question wrong`; }
  } else if (winner) {
    aMood = winner === "attacker" ? "win" : "lose"; dMood = winner === "defender" ? "win" : "lose"; shot = winner; caption = `${winner === "attacker" ? attacker : defender} wins by ${how}`;
  } else caption = "Not decided yet";
  if (!director) shot = "wide";

  const text = step > 0 && step < last && turn ? (step % 2 === 1 ? turn.attack : turn.reply) : null;
  return (
    <div className="replay">
      <ArenaScene attacker={attacker} defender={defender} attackerMood={aMood} defenderMood={dMood} shot={shot} caption={caption} />
      <div className="replay-bar">
        <button className="iconbtn" onClick={() => setPlaying((p) => !p)} aria-label={playing ? "Pause replay" : "Play replay"}>{playing ? <Pause size={18} /> : <Play size={18} />}</button>
        <button className="iconbtn" onClick={() => { setStep(0); setPlaying(true); }} aria-label="Restart replay"><RotateCcw size={18} /></button>
        <input type="range" min={0} max={last} value={step} onChange={(e) => { setStep(Number(e.target.value)); setPlaying(false); }} aria-label="Replay position" />
        <label className="toggle"><input type="checkbox" checked={director} onChange={(e) => setDirector(e.target.checked)} /> <Video size={16} aria-hidden /> Auto camera</label>
      </div>
      <div className="replay-text" aria-live="polite">{text ? <><strong>{step % 2 === 1 ? `${attacker}:` : `${defender}:`}</strong> {text}</> : <span className="muted">{caption}</span>}</div>
      <p className="muted small">Replay of the recorded transcript. Moves are symbolic: they show who spoke, not damage or points.</p>
    </div>
  );
}
