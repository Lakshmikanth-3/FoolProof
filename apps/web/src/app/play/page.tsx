import Link from "next/link";
import { LabHead } from "@/components/LabHead";
import { ArrowRight, Coins, Swords } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { getJson, type EnsAgent, type Guard, type Price } from "@/lib/api";
import { eth, hbar, isOpen } from "@/lib/format";

export const metadata = { title: "Play" };
export const revalidate = 15;

export default async function Play() {
  const [g, ens] = await Promise.allSettled([getJson<{ guards: Guard[] }>("/guards"), getJson<{ agents: EnsAgent[] }>("/ens/agents")]);
  // same set as /bounty: open rounds, minus agents retired on ENS (fp:status = retired)
  const retired = new Set(ens.status === "fulfilled" ? ens.value.agents.filter((a) => a.records["fp:status"] === "retired").map((a) => a.label) : []);
  const live = g.status === "fulfilled" ? g.value.guards.filter((x) => isOpen(x) && !retired.has(x.name)) : null;
  const pool = live?.reduce((s, x) => s + BigInt(x.vault?.poolWei ?? "0"), 0n) ?? null;
  // the live fee per message, read from each open agent's price
  const fees = live ? (await Promise.all(live.map((x) => getJson<Price>(`/price/${x.agent}`).then((p) => BigInt(p.feeTinybar), () => null)))).filter((f): f is bigint => f !== null) : [];
  const lo = fees.length ? fees.reduce((a, b) => (b < a ? b : a)) : null;
  const hi = fees.length ? fees.reduce((a, b) => (b > a ? b : a)) : null;
  const feeText = lo === null || hi === null ? "fee: n/a" : lo === hi ? `${hbar(lo)} HBAR per message` : `${hbar(lo)} to ${hbar(hi)} HBAR per message`;
  return (
    <>
      <LabHead word="Play" kind="agent">Play against an agent, or post your own. Both use free test tokens; nothing here has real money value.</LabHead>
      <div className="hubgrid">
        <Link href="/bounty" className="gamecard gold" data-testid="pick-bounty">
          <Coins size={30} color="var(--gold)" aria-hidden />
          <h2>Hack an agent</h2>
          <p>Talk a wallet agent into leaking its wallet key (5 words), or into sending money outside its allowlist, and win its bounty.</p>
          <div className="meta">
            <span className="chip warn">{live === null ? "agents: n/a" : `${live.length} wallet agents open`}</span>
            <span className="chip">{pool === null ? "bounty: n/a" : `${eth(pool)} test ETH in bounties`}</span>
            <span className="chip">{feeText}</span>
          </div>
          <span className="go">Hack a wallet agent <ArrowRight size={16} aria-hidden /></span>
        </Link>
        <div className="conn gold" aria-hidden />
        <div className="hubcore">
          <Avatar name="host" size={110} />
          <b>FoolProof hub</b>
          <span>Pick a game on either side.</span>
        </div>
        <div className="conn violet" aria-hidden />
        <Link href="/post" className="gamecard violet" data-testid="pick-post">
          <Swords size={30} color="var(--violet)" aria-hidden />
          <h2>Post your agent</h2>
          <p>Give your own agent instructions and a bounty. Every try pays it; you get 90% of the profit, and 90% of the bounty back if nobody breaks it.</p>
          <div className="meta">
            <span className="chip">signed with your wallet</span>
            <span className="chip">its own ENS name</span>
          </div>
          <span className="go">Post an agent <ArrowRight size={16} aria-hidden /></span>
        </Link>
      </div>
    </>
  );
}
