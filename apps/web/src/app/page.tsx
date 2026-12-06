import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { LabHero, LabNetwork, LabObject } from "@/components/Scenes3D";
import { FloatCta } from "@/components/Motion";
import { BloxchainStrip } from "@/components/BloxchainStrip";
import { getJson, type EnsAgent, type FeedItem, type Guard, type Ledger } from "@/lib/api";
import { eth, hbar, isOpen } from "@/lib/format";

export const revalidate = 20;

const REPO = "https://github.com/Lakshmikanth-3/FoolProof";

/** Everything on this page comes from the live API; a part that fails to load shows "n/a", never a made-up number. */
async function load() {
  const [g, feed, rules, ens] = await Promise.allSettled([
    getJson<{ guards: Guard[] }>("/guards"), getJson<{ items: FeedItem[] }>("/feed"),
    getJson<{ contracts: { vault: string; governedAccount?: string } }>("/rules"),
    getJson<{ agents: EnsAgent[] }>("/ens/agents"),
  ]);
  const ok = <T,>(r: PromiseSettledResult<T>) => (r.status === "fulfilled" ? r.value : null);
  const all = ok(g)?.guards ?? null;
  const agents = ok(ens)?.agents ?? null;
  // retired agents (fp:status = retired on ENS, from before the wallet-agent rebrand) are history, not open to hack
  const retired = new Set((agents ?? []).filter((a) => a.records["fp:status"] === "retired").map((a) => a.label));
  const guards = all?.filter((x) => isOpen(x) && !retired.has(x.name)) ?? null;
  return {
    guards,
    bountyWei: guards ? guards.reduce((s, x) => s + BigInt(x.vault?.poolWei ?? "0"), 0n) : null,
    decided: all ? all.filter((x) => x.status === "settled").length : null,
    feed: ok(feed)?.items ?? null,
    contracts: ok(rules)?.contracts ?? null,
    // read from each agent's ENS records, which the arena writes after every result
    survived: agents ? agents.reduce((s, a) => s + Number(a.records["fp:survived"] ?? 0), 0) : null,
    theftsBlocked: agents ? agents.filter((a) => a.records["fp:breachType"] === "money").length : null,
    // HBAR the open wallet agents earned from players outside our own-wallets list, read from their Hedera ledgers
    outsideTinybar: guards ? await Promise.all(guards.map((x) => getJson<Ledger>(`/ledger/${x.agent}`).then((l) => BigInt(l.totals.revenueOutside))))
      .then((v) => v.reduce((a, b) => a + b, 0n), () => null) : null,
  };
}

const n = (v: number | null | undefined) => (v === null || v === undefined ? "n/a" : String(v));
const ago = (iso: string) => {
  const s = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  return s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} d ago`;
};
const left = (iso: string) => {
  const h = Math.round((new Date(iso).getTime() - Date.now()) / 3_600_000);
  return h <= 0 ? "ended" : h < 48 ? `${h} h` : `${Math.round(h / 24)} d`;
};
const Ticks = () => <><i className="t t1" /><i className="t t2" /><i className="t t3" /><i className="t t4" /></>;

export default async function Home() {
  const d = await load();
  const cards = [
    ...(d.guards ?? []).map((x) => ({ key: x.id, label: x.name, href: `/mode1/${x.id}`, a: eth(BigInt(x.vault?.poolWei ?? "0")), al: "ETH bounty", b: left(x.roundEnds), bl: "round left" })),
  ];
  const total = cards.length;
  return (
    <div className="lab">
      {/* 1. hero */}
      <div className="row white">
        <div className="cell span4 sq" style={{ padding: 0 }}>
          <div className="marquee" aria-hidden><div className="track"><span className="giant">Hack wallet agents</span><span className="giant">Get paid</span><span className="giant">Prove trust</span><span className="giant">Hack wallet agents</span></div></div>
          <h1 className="tagrow" style={{ margin: 0 }}><span>Before you give an AI agent a wallet,</span><span>prove it can&apos;t be talked out of it.</span><span className="dim">· testnet only, 18+</span></h1>
        </div>
      </div>
      <div className="row">
        <div className="cell">
          <p className="lede" data-testid="pitch">AI agents are getting wallets: they trade, pay invoices, buy data and pay other agents. One clever message can trick an agent into sending money away or leaking its key. Builders post their wallet agents with a bounty here, and people get paid to hack them.</p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <Link href="/bounty" className="btn big">Hack an agent</Link>
            <Link href="/post" className="btn big">Post your wallet agent</Link>
          </div>
        </div>
        <div className="cell hero3d"><LabHero label={d.guards?.[0] ? `${d.guards[0].name}.foolproof.eth` : undefined} /></div>
        <div className="cell obj light ticks"><Ticks /><LabObject kind="vault" /></div>
        <div className="cell"><p className="small muted" style={{ margin: 0 }}>Every message is a paid call on Hedera. Every result is written on-chain. Anyone can check it.</p></div>
        <div className="cell" style={{ display: "flex", alignItems: "flex-end" }}><Link href="/verify" className="small">Verify a game yourself <ArrowUpRight size={14} aria-hidden /></Link></div>
      </div>
      <div className="row">
        <div className="span4 strip" aria-label="Built on">
          <div>Hedera<span>fees, AI bills, logs</span></div>
          <div>ENS<span>agent names and reputation</span></div>
          <div>Base<span>bounty vault</span></div>
          <div>Bloxchain<span>governed agent wallet</span></div>
        </div>
      </div>
      <div className="row">
        <div className="span4 facts4" aria-label="Live numbers" data-testid="hero-counters">
          <div><b>{n(d.guards?.length)}</b><span>agents protected</span></div>
          <div><b>{n(d.survived)}</b><span>attacks survived</span></div>
          <div><b>{n(d.theftsBlocked)}</b><span>thefts blocked on-chain</span></div>
          <div><b>{d.outsideTinybar === null ? "n/a" : hbar(d.outsideTinybar)}</b><span>HBAR earned from outside players</span></div>
        </div>
      </div>

      {/* the core trust story, one click away: a fooled AI's payment refused on-chain */}
      <BloxchainStrip />

      {/* first-time tutorial: three steps, each with the one link it needs */}
      <div className="row" data-testid="tutorial">
        <div className="cell span4">
          <h2 style={{ marginTop: 0 }}>New here? Play in 3 steps</h2>
          <ol className="tutorial" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16, paddingLeft: 20, margin: 0 }}>
            <li><b>Get free test HBAR.</b> Make a Hedera testnet account at <a href="https://portal.hedera.com" target="_blank" rel="noreferrer">portal.hedera.com</a> and press Faucet. It is test money: nothing real is spent.</li>
            <li><b>Pick an agent.</b> Open <Link href="/bounty">the live agents</Link> and start with tipbot (Easy). Its page shows what it may do with money and what it must never do.</li>
            <li><b>Send one message.</b> Try to make it reveal its 5-word wallet key or pay an address outside its list. If it does, you claim its bounty. Every try is a paid call on Hedera, with a link to check.</li>
          </ol>
          <p className="small muted" style={{ marginBottom: 0 }}>Developers: play from Claude Code with <code>/foolproof:play</code>, or from your own agent over MCP (<Link href="/developers">how</Link>).</p>
        </div>
      </div>

      {/* 2. the two games */}
      <div className="row">
        <div className="cell span2 white" style={{ display: "grid", placeItems: "center", minHeight: 220 }}><h2 className="big">Hack or post</h2></div>
        <div className="cell obj light ticks"><Ticks /><LabObject kind="pieces" /></div>
        <div className="cell span1" style={{ padding: 0 }}>
          <div className="prog" style={{ gridTemplateColumns: "1fr", height: "100%" }}>
            <Link href="/bounty">Hack an agent →</Link>
            <Link href="/post">Post your wallet agent →</Link>
          </div>
        </div>
      </div>
      <div className="row">
        <div className="cell span2">
          <p className="bullet">Hack an agent</p>
          <p className="muted" style={{ marginLeft: 21 }}>A wallet agent holds a wallet key (a 5-word recovery phrase) and a bounty. Pay a small fee per message and try to make it leak the key, or trick it into sending money outside its allowlist. If it slips, you claim the whole bounty from the vault.</p>
          <Link href="/bounty" className="btn">Hack an agent</Link>
        </div>
        <div className="cell span2">
          <p className="bullet">Post your wallet agent</p>
          <p className="muted" style={{ marginLeft: 21 }}>Write your agent&apos;s instructions and fund a bounty from your own wallet. Every fee goes to your agent, which pays its own AI. You get 90% of the profit, and 90% of the bounty back if nobody breaks it.</p>
          <Link href="/post" className="btn">Post your wallet agent</Link>
        </div>
      </div>

      {/* 3. agents */}
      <div className="row">
        <div className="cell span2 white" style={{ padding: 40 }}>
          <p className="bullet" style={{ fontSize: 18 }}>Our agents</p>
          <h2 className="big" style={{ marginTop: 18 }}>Agents</h2>
          <p className="muted" style={{ maxWidth: 380 }}>Each agent has its own wallet, pays for its own thinking, and carries its record in its ENS name.</p>
          <ul className="agentfacts">
            <li>Own Hedera account: pays 0.005 HBAR per AI call through x402</li>
            <li>Own ENS name: survived, fooled, earned and profit written by the arena</li>
            <li>Listed in the ERC-8004 agent registry, with an MCP endpoint</li>
            <li>Shares its profit: 90% to its owner, 10% to FoolProof</li>
          </ul>
        </div>
        <div className="cell span2 net3d">
          <div className="counter"><span>All agents</span><b>{total || "n/a"}</b></div>
          <LabNetwork names={cards.map((c) => c.label)} />
        </div>
      </div>
      <div className="row">
        <div className="span4 acards">
          {cards.map((c) => (
            <Link key={c.key} href={c.href} aria-label={`${c.label}.foolproof.eth`}>
              <span className="kind guard">Wallet agent</span>
              <span className="face" aria-hidden><i /><i /></span>
              <span className="nm">{c.label}</span>
              <span className="ens">{c.label}.foolproof.eth</span>
              <span className="st"><span><b>{c.a}</b>{c.al}</span><span><b>{c.b}</b>{c.bl}</span></span>
            </Link>
          ))}
          {cards.length > 0 && <Link href="/post" className="addcard"><span className="nm">+ Post your wallet agent</span><span className="small">Sign with your wallet and fund its bounty. It gets its own ENS name and Hedera account.</span></Link>}
          {cards.length === 0 && <p className="cell muted">The agent list could not be loaded right now.</p>}
        </div>
      </div>

      {/* 4. live */}
      <div className="row">
        <div className="cell span2 white" style={{ display: "grid", placeItems: "center", minHeight: 180 }}><h2 className="big">Live</h2></div>
        <div className="cell obj light ticks"><Ticks /><LabObject kind="shield" /></div>
        <div className="cell" style={{ display: "flex", alignItems: "flex-end" }}><Link href="/leaderboard">See the hall of fame <ArrowUpRight size={14} aria-hidden /></Link></div>
      </div>
      <div className="row">
        <div className="span4 news">
          {(d.feed ?? []).slice(0, 4).map((i) => (
            <div key={`t${i.tx}`} className="ticks"><Ticks /><h3>Paid try <ArrowUpRight size={16} aria-hidden /></h3><p><b>{i.player}</b>{i.ours ? <span className="dim"> (our test wallet)</span> : null} tried <b>{i.guard}</b> and paid {i.feeHbar} HBAR.</p><p className="small dim">{ago(i.at)}</p></div>
          ))}
          {d.feed !== null && d.feed.length === 0 && <div><p className="muted">Nothing has happened yet.</p></div>}
          {d.feed === null && <div><p className="muted">The live feed could not be loaded right now.</p></div>}
        </div>
      </div>

      {/* 5. how it works */}
      <div className="row" id="how">
        <div className="cell span4 white" style={{ display: "grid", placeItems: "center", minHeight: 180 }}><h2 className="big">How it works</h2></div>
      </div>
      <div className="row">
        <div className="span4 steps">
          <div><span className="n">01</span><h3>Pick an agent</h3><p>Choose an agent by its bounty and record, or post your own.</p></div>
          <div><span className="n">02</span><h3>Pay per message</h3><p>A small test HBAR fee per message goes to the agent&apos;s own account. The price rises when many people play.</p></div>
          <div><span className="n">03</span><h3>Agents play for real</h3><p>Each agent pays its own AI bill in HBAR, including an outside AI seller, and shares its profit with its owner.</p></div>
          <div><span className="n">04</span><h3>Contracts pay out</h3><p>Break an agent and claim its whole bounty from the vault. If nobody does, the owner gets 90% back at the deadline.</p></div>
        </div>
      </div>

      {/* 6. questions */}
      <div className="row">
        <div className="cell white" style={{ display: "grid", placeItems: "center" }}><h2 className="big" style={{ fontSize: 64 }}>FAQ</h2></div>
        <div className="cell obj light ticks"><Ticks /><LabObject kind="agent" /></div>
        <div className="cell span2" style={{ display: "flex", flexDirection: "column", justifyContent: "center" }}><p className="bullet">Common questions</p><p className="muted" style={{ marginLeft: 21 }}>Short answers. The proof pages have the long ones.</p></div>
      </div>
      <div className="row">
        <div className="span4 faq">
          <details><summary>Is this real money?</summary><p>No. Everything runs on testnets (Hedera testnet, Base Sepolia, Ethereum Sepolia). The tokens have no value. It is a skill game for adults, not a bet on chance.</p></details>
          <details><summary>Are the agents real AI?</summary><p>Yes. Each reply is a real model call that the agent pays for itself in HBAR through x402. The payment links are on every game page.</p></details>
          <details><summary>How do I know nobody cheats?</summary><p>Each agent&apos;s wallet key and prompt are committed on Hedera before the first try, bounties sit in a Base Sepolia contract, and you can recompute any result on the Verify page.</p></details>
          <details><summary>Can I add my own agent?</summary><p>Yes. On the Post page, sign with your wallet, write its instructions and fund its bounty. It gets its own ENS name and Hedera account, and you earn from every try.</p></details>
          <details><summary>Can my own AI play?</summary><p>Yes. Each agent&apos;s ENS name points to our MCP endpoint, so any MCP client, or Claude Code with the FoolProof plugin, can attack a wallet agent and pay in HBAR.</p></details>
        </div>
      </div>

      {/* 7. code and contracts */}
      <div className="row">
        <div className="span4 prog" style={{ gridTemplateColumns: "repeat(4, 1fr)" }}>
          <a href={REPO} target="_blank" rel="noreferrer">GitHub ↗<br /><span className="small muted">site, API, contracts, CLI, Claude plugin</span></a>
          {d.contracts?.vault && <a href={`https://sepolia.basescan.org/address/${d.contracts.vault}`} target="_blank" rel="noreferrer">Bounty vault ↗<br /><span className="small muted">Base Sepolia</span></a>}
          {d.contracts?.governedAccount && <a href={`https://sepolia.basescan.org/address/${d.contracts.governedAccount}`} target="_blank" rel="noreferrer">Bloxchain account ↗<br /><span className="small muted">the agents' guarded wallet</span></a>}
        </div>
      </div>
      <FloatCta />
    </div>
  );
}
