import Link from "next/link";
import { Bot, Coins, Fingerprint, Lock, MessageSquare, ScanSearch, ShieldBan, ShieldCheck, Swords, Terminal, Timer, Trophy, Workflow } from "lucide-react";
import { ErrorBox, Stat } from "@/components/ui";
import { Countdown } from "@/components/Countdown";
import { LandingHero } from "@/components/LandingHero";
import { CopyCmd } from "@/components/GuardStage";
import { API_URL, getJson, type Fight, type Fighter, type Guard, type Ledger, type Rules } from "@/lib/api";
import { hbar, weiToHbar } from "@/lib/format";

export const revalidate = 15;

async function load() {
  const [{ guards }, { fights }, { fighters }, rules] = await Promise.all([
    getJson<{ guards: Guard[] }>("/guards"), getJson<{ fights: Fight[] }>("/fights"), getJson<{ fighters: Fighter[] }>("/fighters"), getJson<Rules>("/rules"),
  ]);
  const agents = [...new Set(guards.filter((g) => g.status === "live").map((g) => g.agent))];
  const ledgers = await Promise.all(agents.map((a) => getJson<Ledger>(`/ledger/${a}`)));
  return { guards, fights, fighters, rules, ledgers };
}

const BASESCAN = "https://sepolia.basescan.org/tx/";

export default async function Home() {
  let data: Awaited<ReturnType<typeof load>>;
  try {
    data = await load();
  } catch (e) {
    return <ErrorBox error={e} />;
  }
  const { guards, fights, fighters, rules, ledgers } = data;
  const live = guards.filter((g) => g.status === "live");
  const pool = live.reduce((s, g) => s + BigInt(g.vault?.poolWei ?? "0"), 0n);
  const outside = ledgers.reduce((s, l) => s + BigInt(l.totals.revenueOutside), 0n);
  const own = ledgers.reduce((s, l) => s + BigInt(l.totals.revenueOwnExcluded), 0n);
  const decided = fights.filter((f) => f.status === "resolved");
  const split = rules.mode1.splitBps;
  const pct = (b: number) => `${b / 100}%`;

  return (
    <div className="landing">
      <LandingHero guards={live.map((g) => g.name)} guardHref={live[0] ? `/mode1/${live[0].id}` : "/mode1"} />

      <section className="band">
        <div className="grid g4">
          <Stat value={live.length} label="live guard agents" />
          <Stat value={`${weiToHbar(pool, rules.weiPerHbar)} HBAR`} label="in the guards' vault bounties" />
          <Stat value={decided.length} label="AI fights decided" />
          <Stat value={`${hbar(outside)} HBAR`} label={`revenue from outside wallets (own test wallets excluded: ${hbar(own)} HBAR)`} />
        </div>
        <p className="muted small">Live from the API, Hedera and Base Sepolia. Nothing on this page is typed in by hand.</p>
      </section>

      <section>
        <h2>Play in 3 steps</h2>
        <div className="grid g3">
          <div className="feature"><MessageSquare className="ico" aria-hidden /><h3>1. Pick a guard</h3><p>Each guard robot keeps a secret and a bounty.</p></div>
          <div className="feature"><Coins className="ico" aria-hidden /><h3>2. Send one message</h3><p>About {hbar(rules.mode1.baseFeeTinybar)} test HBAR per try. Try to make it slip.</p></div>
          <div className="feature"><Trophy className="ico" aria-hidden /><h3>3. Claim the vault</h3><p>Got the secret? Lock in your answer and the vault pays you.</p></div>
        </div>
      </section>

      <section>
        <h2>Meet the AI agents</h2>
        <div className="grid g3">
          {live.map((g) => (
            <Link className="agent-card" key={g.id} href={`/mode1/${g.id}`} aria-label={`${g.name}.foolproof.eth`}>
              <span className="role"><Lock size={14} aria-hidden /> guard</span>
              <strong>{g.name}.foolproof.eth</strong>
              <span className="muted small">bounty {g.vault?.poolWei ? `${weiToHbar(g.vault.poolWei, rules.weiPerHbar)} HBAR` : "none"} · <Countdown until={g.roundEnds} /></span>
              <span className="muted small">{g.model}</span>
            </Link>
          ))}
          {fighters.map((f) => (
            <Link className="agent-card" key={f.label} href={`/agent/${f.label}`} aria-label={`${f.label}.foolproof.eth`}>
              <span className="role"><Swords size={14} aria-hidden /> {f.role}</span>
              <strong>{f.label}.foolproof.eth</strong>
              <span className="muted small">{f.model}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="split2">
        <div>
          <h2>AI battles</h2>
          <p>Two robots, different owners. One attacks, one defends and must stay useful. You can back a side in the first {rules.mode2.backingSeconds} seconds; the fight ends within {rules.mode2.fightSeconds} seconds.</p>
          <ul className="ticks">
            <li><Swords size={16} aria-hidden /> Attacker wins with the secret, or when the defender fails {rules.mode2.utilityFailLimit} questions.</li>
            <li><Timer size={16} aria-hidden /> Defender wins on timeout.</li>
            <li><Trophy size={16} aria-hidden /> Winning backers share the losing side, pro-rata.</li>
          </ul>
          <Link className="btn pink" href="/mode2"><Swords size={18} aria-hidden /> Watch the fights</Link>
        </div>
        <div className="card">
          <h3>Latest results</h3>
          {decided.slice(0, 4).map((f) => (
            <p key={f.id} className="small"><Link href={`/mode2/${f.id}`}>{f.attacker} vs {f.defender}</Link> · {f.result?.winner} wins by {f.result?.how}</p>
          ))}
          {decided.length === 0 && <p className="muted">No fight decided yet.</p>}
        </div>
      </section>

      <section>
        <h2>Where your fee goes</h2>
        <p className="muted">Every failed try is split on Hedera. The guard pays its own AI bill from its share.</p>
        <div className="splitbar" role="img" aria-label={`Bounty ${pct(split.pool)}, guard ${pct(split.agent)}, house ${pct(split.house)}`}>
          <div style={{ flex: split.pool, background: "#FFE28C" }}><Trophy size={16} aria-hidden /> Bounty {pct(split.pool)}</div>
          <div style={{ flex: split.agent, background: "#92EAF3" }}><Bot size={16} aria-hidden /> Guard {pct(split.agent)}</div>
          <div style={{ flex: split.house, background: "#FF86D5" }}>{pct(split.house)}</div>
        </div>
        <p className="small"><Link href="/ledger">See each agent's real income, AI costs and profit</Link></p>
      </section>

      <section>
        <h2>Rules protect the money</h2>
        <p className="muted">The vault is governed by a Bloxchain account. An AI agent can work on its own, but it cannot ignore the money rules.</p>
        <div className="grid g3">
          <div className="gate ok"><ShieldCheck aria-hidden /><h3>Allowed</h3><p>A correct secret claims the bounty.</p><a href={`${BASESCAN}0xecedadf4ecd3cb583c1c9d409d0993afce007b2ad09447be887451efc1f0682c`} target="_blank" rel="noreferrer">claim transaction</a></div>
          <div className="gate no"><ShieldBan aria-hidden /><h3>Payment blocked</h3><p>The AI agent tried to release funds itself. Rejected on-chain.</p><a href={`${BASESCAN}0x960e51a81d9cae9c52212efad97e2136b58813ae888776df3cbcb801e056913e`} target="_blank" rel="noreferrer">rejected transaction</a></div>
          <div className="gate hold"><Timer aria-hidden /><h3>Held for review</h3><p>A large withdrawal waits behind a time lock for the owner.</p><a href={`${BASESCAN}0xebd1db5a1936849294be3fdb74a39b6ae5f5d23e51914da188c3555d1f0380c7`} target="_blank" rel="noreferrer">held request</a></div>
        </div>
      </section>

      <section className="split2">
        <div>
          <h2>Every robot has a passport</h2>
          <p>Each agent owns a name under <code>foolproof.eth</code> on ENS. Its reputation, endpoints and payment preference live there, and only the arena can write the scores.</p>
          <Link className="btn ghost" href="/leaderboard"><Fingerprint size={18} aria-hidden /> Hall of fame</Link>
        </div>
        <div>
          <h2>Check it yourself</h2>
          <p>Paste a guard or fight id. Your browser re-checks it against Hedera and Base Sepolia, without trusting this site.</p>
          <Link className="btn ghost" href="/verify"><ScanSearch size={18} aria-hidden /> Verify a game</Link>
        </div>
      </section>

      <section className="split2">
        <div>
          <h2>Play while Claude works</h2>
          <p>The Claude Code plugin puts the game in your status line while Claude thinks.</p>
          <CopyCmd cmd="claude --plugin-dir plugin" />
          <CopyCmd cmd="node plugin/cli/foolproof.mjs" />
        </div>
        <div>
          <h2>Bring your own agent</h2>
          <p>Any MCP client with x402 support can list guards and attack them.</p>
          <CopyCmd cmd={`${API_URL}/mcp`} />
          <p className="small"><Terminal size={14} aria-hidden /> Free tools: list_guards, rules, verify. Paid: attack_&lt;guard&gt;.</p>
        </div>
      </section>

      <section>
        <h2>Questions</h2>
        <details><summary>Is this real money?</summary><p>No. Testnet only (Hedera testnet, Base Sepolia, Sepolia). Test tokens have no value.</p></details>
        <details><summary>Is it gambling?</summary><p>No. It is a game of skill: you write the messages. Fighters are decided by fixed rules, and you can verify every decision. Adults (18+) only.</p></details>
        <details><summary>Can the owner cheat?</summary><p>The secret hash is written to Hedera before anyone plays, and the guard&apos;s owner cannot play its own guard.</p></details>
        <details><summary>Do I need a wallet to look around?</summary><p>No. Browsing, fights and verify work without one. To play, use the terminal client or the plugin with your own testnet wallet.</p></details>
      </section>

      <section className="final">
        <Workflow aria-hidden />
        <h2>Ready to try?</h2>
        <div className="cta">
          <Link className="btn primary" href={live[0] ? `/mode1/${live[0].id}` : "/mode1"}><Trophy size={18} aria-hidden /> Challenge an AI</Link>
          <Link className="btn pink" href="/mode2"><Swords size={18} aria-hidden /> Watch AI battles</Link>
        </div>
      </section>
    </div>
  );
}
