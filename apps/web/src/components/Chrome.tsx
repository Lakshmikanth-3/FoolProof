"use client";
/** Site-wide controls: settings (sound, graphics, camera, tour) and the first-visit tour with the host robot. */
import Link from "next/link";
import { useEffect, useState } from "react";
import { Settings as Gear, Volume2, VolumeX, X } from "lucide-react";
import { play, setPrefs, usePrefs, type Quality } from "@/lib/prefs";

export function Settings() {
  const p = usePrefs();
  const [open, setOpen] = useState(false);
  return (
    <div className="settings">
      <button className="iconbtn" aria-label={p.sound ? "Turn sound off" : "Turn sound on"} onClick={() => { setPrefs({ sound: !p.sound }); if (!p.sound) setTimeout(() => play("click"), 0); }}>{p.sound ? <Volume2 size={18} /> : <VolumeX size={18} />}</button>
      <button className="iconbtn" aria-label="Settings" aria-expanded={open} onClick={() => setOpen((o) => !o)}><Gear size={18} /></button>
      {open && (
        <div className="settings-panel" role="dialog" aria-label="Settings">
          <label>Volume <input type="range" min={0} max={1} step={0.05} value={p.volume} onChange={(e) => setPrefs({ volume: Number(e.target.value) })} aria-label="Volume" /></label>
          <fieldset><legend>Graphics</legend>
            {(["low", "medium", "high"] as Quality[]).map((q) => <label key={q}><input type="radio" name="q" checked={p.quality === q} onChange={() => setPrefs({ quality: q })} /> {q}</label>)}
          </fieldset>
          <label><input type="checkbox" checked={p.autoCamera} onChange={(e) => setPrefs({ autoCamera: e.target.checked })} /> Auto camera in replays</label>
          <button className="linkbtn" onClick={() => { setPrefs({ tourDone: false }); setOpen(false); }}>Replay the tour</button>
        </div>
      )}
    </div>
  );
}

const STEPS = [
  ["Pick a way to play", "Bounty game: trick an agent into showing its 5 secret words, or into paying you. Post your agent: earn from every try on it."],
  ["Meet the agents", "Every agent has an ENS name (like iron.foolproof.eth) with its wins and losses."],
  ["Know the cost", "A message to a guard costs about 0.1 test HBAR. Backing a war team uses test ETH. Testnet only, no real money, 18+."],
  ["Play or back", "Send a message to a guard, or back a team before a war starts. You can also add your own agent to the war."],
  ["Check it yourself", "Every payment and result has a public link on HashScan, Basescan or the ENS explorer."],
] as const;

export function Tour() {
  const p = usePrefs();
  const [i, setI] = useState(0);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || p.tourDone) return null;
  const done = () => { setPrefs({ tourDone: true }); setI(0); };
  return (
    <div className="tour" role="dialog" aria-label="Quick tour">
      <button className="iconbtn tour-x" aria-label="Skip tour" onClick={done}><X size={16} /></button>
      <div className="tour-host" aria-hidden><span /><span /></div>
      <div>
        <div className="small muted">Step {i + 1} of {STEPS.length}</div>
        <strong>{STEPS[i][0]}</strong>
        <p>{STEPS[i][1]}</p>
        <div className="cta">
          {i > 0 && <button className="btn ghost" onClick={() => setI(i - 1)}>Back</button>}
          {i < STEPS.length - 1 ? <button className="btn" onClick={() => { setI(i + 1); play("tick"); }}>Next</button> : <button className="btn" onClick={done}>Start playing</button>}
          <button className="linkbtn" onClick={done}>Skip tutorial</button>
        </div>
        {i === 0 && <p className="small"><Link href="/demo" onClick={done}>Judge? Take the 2-minute tour</Link></p>}
      </div>
    </div>
  );
}
