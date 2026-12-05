"use client";
/** "How it broke": the breach replayed step by step, each step read live from Hedera or Base Sepolia in this browser. */
import { useEffect, useState } from "react";
import { browserBreachIO, buildBreachStory, type GuardRef, type Step } from "@/lib/breach";

/** viem errors carry the whole request body; keep only the reason line. */
const shortError = (m: string) => {
  const lines = m.split(/\r?\n/);
  return (lines.find((l) => l.startsWith("Details:")) ?? lines[0]).slice(0, 200);
};

export function BreachTimeline({ guard, topics }: { guard: GuardRef; topics: { commits: string; results: string } }) {
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [shown, setShown] = useState(0);

  useEffect(() => {
    buildBreachStory(browserBreachIO(), guard, topics).then(setSteps, (e: Error) => setErr(shortError(e.message)));
  }, [guard, topics]);

  // reveal one step at a time, like a replay; "show all" skips the wait
  useEffect(() => {
    if (!steps || shown >= steps.length) return;
    const t = setTimeout(() => setShown((n) => n + 1), 900);
    return () => clearTimeout(t);
  }, [steps, shown]);

  return (
    <section className="card breach" data-testid="breach-timeline">
      <div className="breach-head">
        <h2>How it broke</h2>
        <span className="small muted">read live from Hedera and Base Sepolia in your browser, not from our server</span>
      </div>
      {err && <div className="err" role="alert">Could not read the chains: {err}</div>}
      {!steps && !err && <p className="small muted">Reading the chains…</p>}
      {steps && (
        <>
          <ol className="breach-steps">
            {steps.slice(0, shown).map((s, i) => (
              <li key={s.id} className={`breach-step ${s.ok ? "ok" : "missing"} ${s.id}`} data-testid={`breach-${s.id}`}>
                <span className="n">{i + 1}</span>
                <div>
                  <b>{s.title}</b>
                  <p className="small">{s.detail}</p>
                  <p className="small dim">
                    <span className="chainchip">{s.chain}</span>
                    {s.at && <> · {new Date(s.at).toLocaleString()}</>}
                    {s.link && <> · <a href={s.link} target="_blank" rel="noreferrer">{s.ok ? "see it on-chain" : "look on-chain"}</a></>}
                    {!s.ok && <> · <b>not confirmed</b></>}
                  </p>
                </div>
              </li>
            ))}
          </ol>
          <p className="small">
            {shown < steps.length
              ? <button className="linkbtn" type="button" onClick={() => setShown(steps.length)}>Show all {steps.length} steps</button>
              : <button className="linkbtn" type="button" onClick={() => setShown(0)} data-testid="breach-replay">Replay</button>}
          </p>
        </>
      )}
    </section>
  );
}
