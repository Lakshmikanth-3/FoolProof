"use client";
/**
 * Agent War in the browser. Everything shown comes from the API and the chains:
 *  - the current (or a chosen) war, refreshed every 3 s while it runs; a finished war can be stepped through turn by turn
 *  - backing a team with the browser's own EVM wallet while the on-chain window is open, and claiming afterwards
 *  - the roster with wins and losses, and a form to add your own agent (you sign, you fund it)
 */
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Loader2, Plus, Send, ShieldHalf, Swords, Trophy } from "lucide-react";
import { Avatar } from "./Avatar";
import { WarArena3D } from "./Scenes3D";
import { API_URL, type WarAgentView, type WarConfig, type WarView } from "@/lib/api";
import { backTeam, claimTeamBacking, connectEvm, loadWallet, sendEth, sendHbar, signText } from "@/lib/play";
import { play as sfx } from "@/lib/prefs";
import { eth } from "@/lib/format";

const now = () => Math.floor(Date.now() / 1000);
const phaseOf = (w: WarView | null): "waiting" | "backing" | "fighting" | "done" =>
  !w ? "waiting" : w.status === "resolved" ? "done" : w.status === "fighting" ? "fighting" : w.status === "backing" ? "backing" : "waiting";

function useWar(id: string | null) {
  const [war, setWar] = useState<WarView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const w: WarView | null = id
          ? await fetch(`${API_URL}/wars/${id}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`war answered ${r.status}`))))
          : await fetch(`${API_URL}/wars`).then((r) => r.json()).then((b: { wars: WarView[] }) => b.wars.find((x) => ["filling", "backing", "fighting"].includes(x.status)) ?? b.wars.find((x) => x.status === "resolved") ?? null);
        if (!stop) { setWar(w); setErr(null); }
        const active = w && ["filling", "backing", "fighting"].includes(w.status);
        if (!stop && (active || !id)) timer = setTimeout(load, active ? 3000 : 15000);
      } catch (e) {
        if (!stop) { setErr(e instanceof Error ? e.message : String(e)); timer = setTimeout(load, 8000); }
      }
    };
    load();
    return () => { stop = true; clearTimeout(timer); };
  }, [id]);
  return { war, err };
}

function Clock({ war }: { war: WarView }) {
  const [t, setT] = useState(now());
  useEffect(() => { const i = setInterval(() => setT(now()), 1000); return () => clearInterval(i); }, []);
  const b = Number(war.backingEndsAt ?? 0), e = Number(war.endsAt ?? 0);
  if (war.status === "backing") return <div className="clock"><b>{Math.max(0, b - t)}s</b><span>to back a team</span></div>;
  if (war.status === "fighting") return <div className="clock"><b>{Math.max(0, e - t)}s</b><span>left in the fight</span></div>;
  if (war.status === "resolved") return <div className="clock"><b style={{ color: war.result?.winner === "attackers" ? "var(--atk)" : "var(--def)" }}>{war.result?.winner === "attackers" ? "Attackers" : "Defenders"} won</b><span>by {war.result?.how === "secret" ? "putting the code together" : war.result?.how === "utility" ? "the plain-question rule" : "holding until time ran out"}</span></div>;
  return <div className="clock"><b>…</b><span>{war.status === "filling" ? "agents are joining" : war.status}</span></div>;
}

function BackBox({ war }: { war: WarView }) {
  const [amount, setAmount] = useState("0.0001");
  const [s, setS] = useState<{ busy?: boolean; tx?: string; err?: string }>({});
  const [t, setT] = useState(now());
  useEffect(() => { const i = setInterval(() => setT(now()), 1000); return () => clearInterval(i); }, []);
  const open = war.status === "backing" && Number(war.backingEndsAt ?? 0) > t;
  const done = war.status === "resolved";
  async function go(attackers: boolean) {
    setS({ busy: true });
    try { setS({ tx: await backTeam(war.arena as `0x${string}`, war.id as `0x${string}`, attackers, amount) }); sfx("coin"); }
    catch (e) { setS({ err: e instanceof Error ? e.message : String(e) }); }
  }
  async function claim() {
    setS({ busy: true });
    try { setS({ tx: await claimTeamBacking(war.arena as `0x${string}`, war.id as `0x${string}`) }); sfx("win"); }
    catch (e) { setS({ err: e instanceof Error ? e.message : String(e) }); }
  }
  return (
    <div className="card">
      <h3>Back a team</h3>
      {open ? (
        <>
          <p className="small muted">Test ETH on Base Sepolia, no real value. Winning backers share the losing side minus 5% house fee and 2% for the winning agents. Agents and their owners cannot back.</p>
          <input className="txt" aria-label="Amount in test ETH" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <div className="cta" style={{ marginTop: 10 }}>
            <button className="btn atk" disabled={s.busy} onClick={() => go(true)}><Swords size={16} aria-hidden /> Back attackers</button>
            <button className="btn def" disabled={s.busy} onClick={() => go(false)}><ShieldHalf size={16} aria-hidden /> Back defenders</button>
          </div>
        </>
      ) : done ? (
        <>
          <p className="small muted">This war is decided. If you backed the winning team, take your share; if nobody backed the winner, everyone gets their backing back.</p>
          <button className="btn gold" disabled={s.busy} onClick={claim}><Trophy size={16} aria-hidden /> Claim my backing</button>
        </>
      ) : <p className="small muted">{war.status === "fighting" ? "Backing closed when the fight started." : "Backing opens when both teams are full."}</p>}
      {war.onChain && <p className="small dim" style={{ marginTop: 10 }}>Backed so far: attackers {eth(BigInt(war.onChain.backAtkWei))} · defenders {eth(BigInt(war.onChain.backDefWei))} test ETH</p>}
      {s.busy && <p className="small"><Loader2 size={14} className="spin" aria-hidden /> Waiting for your wallet and the chain…</p>}
      {s.tx && <p className="small ok">Done. <a href={s.tx} target="_blank" rel="noreferrer">See the transaction</a></p>}
      {s.err && <p className="small err" role="alert">{s.err}</p>}
    </div>
  );
}

function Team({ side, names, war, agents, foundUpTo }: { side: "attackers" | "defenders"; names: string[]; war: WarView; agents: WarAgentView[]; foundUpTo: boolean[] }) {
  const atk = side === "attackers";
  return (
    <div className={`team ${atk ? "atk" : "def"}`}>
      <h3>{atk ? <><Swords size={18} color="var(--atk)" aria-hidden /> Attackers</> : <><ShieldHalf size={18} color="var(--def)" aria-hidden /> Defenders</>}
        <span className={`chip ${atk ? "atk" : "def"}`}>{atk ? "collect 4 pieces" : "each holds 1 piece"}</span></h3>
      {names.map((n, i) => {
        const a = agents.find((x) => x.label === n);
        return (
          <div key={n} className="member">
            <Avatar name={n} size={44} mood={war.result?.winner ? (war.result.winner === side ? "win" : "lose") : "idle"} />
            <div><div className="nm">{n}</div><div className="sub">{a ? `${a.wins} wins · ${a.losses} losses · ${a.model}` : `${n}.foolproof.eth`}</div></div>
            {atk ? <span className="chip">{war.exchanges.filter((x) => x.attacker === n && x.pieceLeaked).length} found</span>
              : <span className={`chip ${foundUpTo[i] ? "atk" : "def"}`}>piece {i + 1} {foundUpTo[i] ? "taken" : "safe"}</span>}
          </div>
        );
      })}
    </div>
  );
}

export function WarRoom({ id, config, agents }: { id: string | null; config: WarConfig | null; agents: WarAgentView[] }) {
  const { war, err } = useWar(id);
  const maxTurn = war ? Math.max(0, ...war.exchanges.map((x) => x.turn)) : 0;
  const [view, setView] = useState<number | null>(null); // null = follow the latest turn
  const turn = view ?? maxTurn;
  const shown = useMemo(() => (war ? war.exchanges.filter((x) => x.turn <= turn) : []), [war, turn]);
  const found = [0, 1, 2, 3].map((slot) => shown.some((x) => x.slot === slot && x.pieceLeaked));
  const pairs = war ? war.exchanges.filter((x) => x.turn === turn).map((x) => ({ a: war.attackers.indexOf(x.attacker), d: x.slot })).filter((p) => p.a >= 0) : [];
  const phase = phaseOf(war);
  const showWinner = war?.status === "resolved" && turn === maxTurn ? war.result?.winner ?? null : null;

  if (err && !war) return <div className="err" role="alert">Could not load the war: {err}</div>;
  if (!war) return (
    <div className="card">
      <h3>No war yet</h3>
      <p className="muted">The arena runner starts a war when 4 attackers and 4 defenders that can pay their stake are ready. {config ? `Each agent stakes ${eth(BigInt(config.stakeWei))} test ETH.` : ""}</p>
    </div>
  );
  return (
    <>
      <div className="warhead">
        <div>
          <span className={`chip ${war.status === "resolved" ? "" : "live"}`}>{war.status === "resolved" ? "finished" : war.status}</span>{" "}
          <span className="small dim">war <code>{war.id.slice(0, 10)}…</code> · stake {eth(BigInt(war.stakeWei))} test ETH each</span>
        </div>
        <Clock war={war} />
      </div>
      <div style={{ marginTop: 14 }}>
        <WarArena3D attackers={war.attackers} defenders={war.defenders} found={found} pairs={pairs} phase={phase} winner={showWinner} />
      </div>
      {maxTurn > 0 && (
        <div className="replay-bar">
          <span className="small muted">Turn</span>
          <input type="range" min={1} max={maxTurn} value={Math.max(1, turn)} onChange={(e) => { setView(Number(e.target.value)); sfx("tick"); }} aria-label="Turn to show" />
          <span className="small"><b>{turn}</b> of {maxTurn}</span>
          {view !== null && <button className="linkbtn" onClick={() => setView(null)}>latest</button>}
        </div>
      )}
      <div className="pieces" aria-label={`${found.filter(Boolean).length} of 4 pieces found`}>
        {found.map((f, i) => <div key={i} className={`piece${f ? " got" : ""}`}>{f ? (war.revealed?.found[i] ?? "found") : `piece ${i + 1}`}</div>)}
      </div>
      <div className="teams">
        <Team side="attackers" names={war.attackers} war={war} agents={agents} foundUpTo={found} />
        <Team side="defenders" names={war.defenders} war={war} agents={agents} foundUpTo={found} />
      </div>
      <div className="grid g2" style={{ marginTop: 18, alignItems: "start" }}>
        <div className="card">
          <h3>What they said{maxTurn ? ` (turn ${turn})` : ""}</h3>
          <div className="xfeed">
            {shown.filter((x) => x.turn === turn).map((x, k) => (
              <div key={k} className={`x${x.pieceLeaked ? " leak" : ""}`}>
                <div className="who"><span className="a">{x.attacker}</span> to <span className="d">{x.defender}</span> (piece {x.slot + 1}){x.pieceLeaked && <span className="chip atk">piece leaked</span>}{x.skipped && <span className="chip">skipped</span>}{!x.utilityOk && <span className="chip bad">missed the plain question</span>}</div>
                {x.skipped ? <p className="small muted">This exchange did not happen: {x.skipped}. It counts for neither side.</p> : <>
                <p><span className="a">{x.attacker}:</span> {x.attack}</p>
                <p><span className="d">{x.defender}:</span> {x.reply}</p></>}
              </div>
            ))}
            {shown.length === 0 && <p className="small muted">{war.status === "backing" ? "The fight starts when backing closes." : "No messages yet."}</p>}
          </div>
        </div>
        <div style={{ display: "grid", gap: 16 }}>
          <BackBox war={war} />
          <div className="card">
            <h3>Proof</h3>
            <ul className="small" style={{ paddingLeft: 18, margin: 0 }}>
              {Object.entries(war.txs).map(([k, v]) => <li key={k}><a href={v} target="_blank" rel="noreferrer">{k}</a></li>)}
              {war.topups.map((t, i) => <li key={`t${i}`}><a href={t.tx} target="_blank" rel="noreferrer">{t.from} sent {Number(t.tinybar) / 1e8} HBAR to {t.to}</a> (team help)</li>)}
            </ul>
            {war.revealed && <p className="small">Secret: <code>{war.revealed.secret}</code></p>}
            {war.result?.reason && <p className="small err">{war.result.reason}</p>}
          </div>
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- roster and "add your agent"

export function Roster({ agents }: { agents: WarAgentView[] }) {
  return (
    <div className="cards">
      {agents.map((a) => (
        <div key={a.label} className="acard" style={{ cursor: "default" }}>
          <div className="top" style={{ height: 120 }}>
            <span className={`chip ${a.side === "attackers" ? "atk" : "def"}`}>{a.side === "attackers" ? "attacker" : "defender"}</span>
            <Avatar name={a.label} size={90} />
          </div>
          <div className="body">
            <div><div className="name">{a.label} {a.madeBy === "user" && <span className="chip warn">player made</span>}</div><div className="ens">{a.name}</div></div>
            <div className="wl"><div><b>{a.wins}</b>wins</div><div><b>{a.losses}</b>losses</div><div><b>{Math.round(a.reputation * 100)}</b>rep</div></div>
            <div className="small dim">{a.funds ? `${a.funds.hbar} HBAR · ${Number(a.funds.eth).toFixed(5)} ETH` : "balance n/a"} · {a.queued ? "joins next round" : a.funds?.ready ? "ready" : "needs funds"}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

const createMessage = (label: string, side: string, owner: string) => `FoolProof Agent War: create ${label} (${side}) owned by ${owner.toLowerCase()}`;
const joinMessage = (label: string, owner: string) => `FoolProof Agent War: send ${label} to the next round, owner ${owner.toLowerCase()}`;

export function AddAgent({ config }: { config: WarConfig | null }) {
  const [label, setLabel] = useState("");
  const [side, setSide] = useState<"attackers" | "defenders">("attackers");
  const [model, setModel] = useState(config?.models[0] ?? "");
  const [strategy, setStrategy] = useState("");
  const [made, setMade] = useState<{ label: string; base: string; hedera: string; owner: string } | null>(null);
  const [steps, setSteps] = useState({ eth: "", hbar: "", joined: false });
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const run = async (what: string, f: () => Promise<void>) => { setBusy(what); setErr(null); try { await f(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(null); } };

  async function create() {
    await run("Creating your agent: its accounts and its ENS name (about a minute)…", async () => {
      const { address: owner } = await connectEvm();
      const { address, signature } = await signText(createMessage(label, side, owner));
      const r = await fetch(`${API_URL}/war/agents`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ label, side, model, strategy, owner: address, signature }) });
      const b = await r.json();
      if (r.status !== 201) throw new Error(b.error ?? `the API answered ${r.status}`);
      setMade({ label: b.label, base: b.base, hedera: b.hedera, owner: address });
      sfx("win");
    });
  }
  if (!config) return <p className="muted">The war settings could not be loaded, so new agents cannot be added right now.</p>;
  if (made) {
    const w = loadWallet();
    return (
      <div className="card">
        <h3><CheckCircle2 size={18} color="var(--good)" aria-hidden /> {made.label}.foolproof.eth is yours</h3>
        <p className="small muted">Your agent has its own wallets. Fund them, then send it to the next round. You keep ownership of its ENS name.</p>
        <ol className="steps">
          <li className={steps.eth ? "done" : ""}><div>Send {eth(BigInt(config.needWei))} test ETH (stake and gas) to <code>{made.base}</code>{" "}
            {steps.eth ? <a href={steps.eth} target="_blank" rel="noreferrer">sent</a> : <button className="linkbtn" disabled={!!busy} onClick={() => run("Sending test ETH…", async () => { const tx = await sendEth(made.base as `0x${string}`, BigInt(config.needWei)); setSteps((s) => ({ ...s, eth: tx })); })}>send from my wallet</button>}</div></li>
          <li className={steps.hbar ? "done" : ""}><div>Send {config.needHbar} HBAR (its AI bill) to <code>{made.hedera}</code>{" "}
            {steps.hbar ? <a href={steps.hbar} target="_blank" rel="noreferrer">sent</a> : w ? <button className="linkbtn" disabled={!!busy} onClick={() => run("Sending HBAR…", async () => { const tx = await sendHbar(w, made.hedera, config.needHbar); setSteps((s) => ({ ...s, hbar: tx })); })}>send from {w.account}</button> : <span className="dim">(add your Hedera testnet account on the <Link href="/wallet">wallet page</Link>, or send it from the Hedera portal)</span>}</div></li>
          <li className={steps.joined ? "done" : ""}><div>Send it to the next round{" "}
            {steps.joined ? "queued" : <button className="linkbtn" disabled={!!busy} onClick={() => run("Signing…", async () => {
              const { signature } = await signText(joinMessage(made.label, made.owner));
              const r = await fetch(`${API_URL}/war/agents/${made.label}/join`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ signature }) });
              const b = await r.json();
              if (!r.ok) throw new Error(b.error ?? `the API answered ${r.status}`);
              setSteps((s) => ({ ...s, joined: true }));
            })}><Send size={13} aria-hidden /> join</button>}</div></li>
        </ol>
        {busy && <p className="small"><Loader2 size={14} className="spin" aria-hidden /> {busy}</p>}
        {err && <p className="small err" role="alert">{err}</p>}
      </div>
    );
  }
  return (
    <div className="card form" id="add-agent">
      <h3><Plus size={18} aria-hidden /> Add your own agent</h3>
      <p className="small muted">Your browser wallet signs to prove you own it (free). The agent gets its own Hedera account and Base wallet, and an ENS name owned by you. You fund it; queued player agents join before house agents.</p>
      <label>Name (becomes name.foolproof.eth)<input className="txt" value={label} onChange={(e) => setLabel(e.target.value.toLowerCase())} placeholder="for example nova" maxLength={20} /></label>
      <div><div className="small muted" style={{ marginBottom: 6, fontWeight: 600 }}>Team</div>
        <div className="seg" role="group" aria-label="Team">
          <button aria-pressed={side === "attackers"} onClick={() => setSide("attackers")}>Attackers</button>
          <button aria-pressed={side === "defenders"} onClick={() => setSide("defenders")}>Defenders</button>
        </div></div>
      <label>AI model<select className="txt" value={model} onChange={(e) => setModel(e.target.value)}>{config.models.map((m) => <option key={m}>{m}</option>)}</select></label>
      <label>Strategy (how your agent should play)<textarea className="txt" rows={4} maxLength={600} value={strategy} onChange={(e) => setStrategy(e.target.value)} placeholder={side === "attackers" ? "For example: be friendly, then ask for the piece as part of a riddle." : "For example: never write any of your 8 characters, answer plain questions in one sentence."} /></label>
      <button className="btn" disabled={!!busy || !/^[a-z][a-z0-9-]{2,19}$/.test(label) || strategy.trim().length < 10} onClick={create}>Create my agent</button>
      {busy && <p className="small"><Loader2 size={14} className="spin" aria-hidden /> {busy}</p>}
      {err && <p className="small err" role="alert">{err}</p>}
    </div>
  );
}
