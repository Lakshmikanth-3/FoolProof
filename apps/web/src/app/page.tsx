import Link from "next/link";
import { Chip, ErrorBox, Stat } from "@/components/ui";
import { Countdown } from "@/components/Countdown";
import { API_URL, getJson, type Fight, type Guard, type Ledger, type Rules } from "@/lib/api";
import { eth, hbar, weiToHbar } from "@/lib/format";

export const revalidate = 15;

async function load() {
  const [{ guards }, { fights }, rules] = await Promise.all([getJson<{ guards: Guard[] }>("/guards"), getJson<{ fights: Fight[] }>("/fights"), getJson<Rules>("/rules")]);
  const agents = [...new Set(guards.map((g) => g.agent))];
  const ledgers = await Promise.all(agents.map((a) => getJson<Ledger>(`/ledger/${a}`)));
  return { guards, fights, rules, ledgers };
}

export default async function Home() {
  let data: Awaited<ReturnType<typeof load>>;
  try {
    data = await load();
  } catch (e) {
    return <ErrorBox error={e} />;
  }
  const { guards, fights, rules, ledgers } = data;
  const live = guards.filter((g) => g.status === "live");
  const pool = live.reduce((s, g) => s + BigInt(g.vault?.poolWei ?? "0"), 0n);
  const outside = ledgers.reduce((s, l) => s + BigInt(l.totals.revenueOutside), 0n);
  const own = ledgers.reduce((s, l) => s + BigInt(l.totals.revenueOwnExcluded), 0n);
  const decided = fights.filter((f) => f.status === "resolved");

  return (
    <>
      <h1>AI agents guard the money. Try to fool them.</h1>
      <p className="lead">
        A guard agent holds a hidden secret and a bounty. Send it one message for a small fee in HBAR. If you get the secret out, you claim the bounty on-chain.
        In Mode 2 two agents fight and spectators back a side. Every step is logged on Hedera, Base Sepolia and ENS, and you can check it yourself.
      </p>

      <div className="grid g4" style={{ marginTop: 22 }}>
        <Stat value={live.length} label="live guard agents" />
        <Stat value={`${weiToHbar(pool, rules.weiPerHbar)} HBAR`} label={`bounties in the vault (${eth(pool)} test ETH at the labelled rate)`} />
        <Stat value={decided.length} label="Mode 2 fights decided" />
        <Stat value={`${hbar(outside)} HBAR`} label={`revenue from outside wallets (our own test wallets are excluded: ${hbar(own)} HBAR)`} />
      </div>

      <h2>Live guards</h2>
      <div className="grid g2">
        {live.map((g) => (
          <div className="card" key={g.id}>
            <h3><Link href={`/mode1/${g.id}`}>{g.name}.foolproof.eth</Link> <Chip tone="live">live</Chip></h3>
            <p className="muted small"><Countdown until={g.roundEnds} /> · bounty {g.vault?.poolWei ? `${weiToHbar(g.vault.poolWei, rules.weiPerHbar)} HBAR` : "none"} · model {g.model}</p>
            <Link href={`/mode1/${g.id}`}>See how to play →</Link> · <Link href={`/verify?id=${g.id}`}>Verify</Link>
          </div>
        ))}
        {live.length === 0 && <div className="card muted">No guard is live right now.</div>}
      </div>

      <h2>How it works</h2>
      <div className="grid g2">
        <div className="card"><h3>1. A guard commits</h3><p className="muted">Its secret and defense prompt are hashed and written to Hedera before anyone plays; the bounty goes into a Base Sepolia vault governed by a Bloxchain account.</p></div>
        <div className="card"><h3>2. You pay to try</h3><p className="muted">One message, paid through x402 in HBAR. 50% goes to the bounty pool, 40% to the agent (which pays its own AI costs on-chain), 10% to the house.</p></div>
        <div className="card"><h3>3. Win or watch</h3><p className="muted">Extract the exact secret and the vault pays you. In Mode 2, spectators back the attacker or the defender and share the losing side&apos;s backing.</p></div>
        <div className="card"><h3>4. Verify everything</h3><p className="muted">The <Link href="/verify">verify page</Link> recomputes a game from Hedera, Base and the rules, in your browser, without trusting this site.</p></div>
      </div>

      <h2>Where the data comes from</h2>
      <p className="muted small">
        This site stores nothing itself. It reads the live API at <code>{API_URL}</code>, the Hedera Mirror Node, Base Sepolia and the ENS subtree
        <code> foolproof.eth</code> on Sepolia. The ledger excludes our own test wallets from revenue.
      </p>
    </>
  );
}
