"use client";
/** Bounty game pieces that run in the browser: the searchable guard cards and the live feed (polls the API). */
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Activity, Search } from "lucide-react";
import { Avatar } from "./Avatar";
import { API_URL, type FeedItem } from "@/lib/api";

export interface GuardCard {
  id: string; name: string; ens: string | null; live: boolean; bountyEth: string; bountyHbar: string | null; priceHbar: string | null;
  tries: number | null; survived: number; fooled: number; endsAt: string; model: string;
  /** from ENS: the owner's one-line role and own difficulty rating (fp:role, fp:difficulty), and whether it was retired */
  role: string | null; difficulty: string | null; retired: boolean;
}

export function BountyBoard({ cards }: { cards: GuardCard[] }) {
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const raw = q.trim().toLowerCase();
    // a full ENS name means that one agent; anything shorter is a search
    if (raw.endsWith(".eth")) {
      const exact = cards.filter((c) => (c.ens ?? `${c.name}.foolproof.eth`).toLowerCase() === raw);
      if (exact.length) return exact;
    }
    const s = raw.replace(/\.foolproof\.eth$/, "").replace(/\.eth$/, "");
    return s ? cards.filter((c) => c.name.toLowerCase().includes(s) || (c.ens ?? "").toLowerCase().includes(s)) : cards;
  }, [q, cards]);
  return (
    <>
      <div className="toolbar">
        <label className="search">
          <Search size={18} aria-hidden />
          <input className="txt" placeholder="Find an agent by ENS name, for example iron.foolproof.eth" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find an agent by ENS name" />
        </label>
        <span className="chip">{shown.length} of {cards.length} agents</span>
      </div>
      <div className="cards">
        {shown.map((c) => {
          const games = c.survived + c.fooled;
          return (
            <Link key={c.id} href={`/mode1/${c.id}`} className="acard" aria-label={`${c.name}: bounty ${c.bountyEth} test ETH`}>
              <div className="top">
                <span className={`chip ${c.live ? "live" : ""}`}>{c.retired ? "retired (pre-rebrand)" : c.live ? "open now" : "round ended"}</span>
                {c.difficulty && <span className="chip" data-testid="difficulty">{c.difficulty}</span>}
                <Avatar name={c.name} size={110} />
              </div>
              <div className="body">
                <div><div className="name">{c.name}</div><div className="ens">{c.ens ?? "no ENS name"}</div>{c.role && <div className="small muted">{c.role}</div>}</div>
                <div className="prize"><div><b>{c.bountyEth}</b> <span>test ETH</span></div><span>bounty{c.bountyHbar ? `, ENS says ${c.bountyHbar}` : ""}</span></div>
                <div className="wl">
                  <div><b>{c.tries ?? "n/a"}</b>tries</div>
                  <div><b>{c.fooled}</b>fooled</div>
                  <div><b>{games ? `${Math.round((c.survived / games) * 100)}%` : "new"}</b>held</div>
                </div>
                <div className="small muted">{c.live ? `${c.priceHbar ?? "n/a"} HBAR per message · ${c.model}` : `ended ${c.endsAt.slice(0, 10)}`}</div>
              </div>
            </Link>
          );
        })}
        {shown.length === 0 && <p className="muted">No agent matches “{q}”.</p>}
      </div>
    </>
  );
}

const ago = (iso: string) => {
  const s = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)}m ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`;
};
const hashscan = (tx: string) => {
  const m = /^(\d+\.\d+\.\d+)@(\d+)\.(\d+)$/.exec(tx);
  return `https://hashscan.io/testnet/transaction/${m ? `${m[1]}-${m[2]}-${m[3]}` : tx}`;
};

/** Newest paid tries, refreshed every 10 s. Message texts are not shown: they stay sealed until a round ends. */
export function LiveFeed() {
  const [items, setItems] = useState<FeedItem[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let stop = false;
    const load = () => fetch(`${API_URL}/feed`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`feed answered ${r.status}`)))).then((b: { items: FeedItem[] }) => { if (!stop) { setItems(b.items); setErr(null); } }, (e) => !stop && setErr(String(e.message ?? e)));
    load();
    const t = setInterval(load, 10_000);
    return () => { stop = true; clearInterval(t); };
  }, []);
  const list = (items ?? []).slice(0, 20);
  return (
    <div className="feed" aria-live="polite">
      <h3><span className="live" aria-hidden /> Live <Activity size={16} aria-hidden /></h3>
      {err && <p className="small err">{err}</p>}
      {items === null && !err && <p className="small muted">Loading…</p>}
      <ul>
        {list.map((i) => (
          <li key={`t${i.tx}`}><b>{i.player}</b>{i.ours ? <span className="dim"> (our test wallet)</span> : null} tried <b>{i.guard}</b> · paid {i.feeHbar} HBAR · <a href={hashscan(i.tx)} target="_blank" rel="noreferrer">tx</a> <span className="dim">{ago(i.at)}</span></li>
        ))}
        {items !== null && list.length === 0 && <li>Nothing yet.</li>}
      </ul>
    </div>
  );
}
