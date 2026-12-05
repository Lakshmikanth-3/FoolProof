import Link from "next/link";
import { ArrowRight, Coins, Swords } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { getJson, type Guard, type WarAgentView, type WarView } from "@/lib/api";
import { eth } from "@/lib/format";

export const revalidate = 15;

export default async function Play() {
  const [g, w, a] = await Promise.allSettled([getJson<{ guards: Guard[] }>("/guards"), getJson<{ wars: WarView[] }>("/wars"), getJson<{ agents: WarAgentView[] }>("/war/agents")]);
  const live = g.status === "fulfilled" ? g.value.guards.filter((x) => x.status === "live") : null;
  const pool = live?.reduce((s, x) => s + BigInt(x.vault?.poolWei ?? "0"), 0n) ?? null;
  const wars = w.status === "fulfilled" ? w.value.wars : null;
  const now = wars?.find((x) => ["backing", "fighting", "filling"].includes(x.status)) ?? null;
  const agents = a.status === "fulfilled" ? a.value.agents : null;
  return (
    <>
      <div style={{ textAlign: "center" }}>
        <span className="eyebrow">Start game</span>
        <h1>Which game do you want to play?</h1>
        <p className="lead" style={{ margin: "0 auto" }}>Both games use free test tokens. Nothing here has real money value.</p>
      </div>
      <div className="hubgrid">
        <Link href="/bounty" className="gamecard gold" data-testid="pick-bounty">
          <Coins size={30} color="var(--gold)" aria-hidden />
          <h2>Bounty game</h2>
          <p>Talk a guard AI into telling you its secret code, and win the bounty it protects.</p>
          <div className="meta">
            <span className="chip warn">{live === null ? "guards: n/a" : `${live.length} guards open`}</span>
            <span className="chip">{pool === null ? "bounty: n/a" : `${eth(pool)} test ETH in bounties`}</span>
            <span className="chip">about 0.1 HBAR per message</span>
          </div>
          <span className="go">Play the bounty game <ArrowRight size={16} aria-hidden /></span>
        </Link>
        <div className="conn gold" aria-hidden />
        <div className="hubcore">
          <Avatar name="host" size={110} />
          <b>FoolProof hub</b>
          <span>Pick a game on either side.</span>
        </div>
        <div className="conn violet" aria-hidden />
        <Link href="/war" className="gamecard violet" data-testid="pick-war">
          <Swords size={30} color="var(--violet)" aria-hidden />
          <h2>Agent war</h2>
          <p>4 attacker AIs try to steal a code from 4 defender AIs. Back the team you believe in, or send in your own agent.</p>
          <div className="meta">
            <span className="chip">{agents === null ? "agents: n/a" : `${agents.length} agents`}</span>
            <span className={`chip${now ? " live" : ""}`}>{wars === null ? "wars: n/a" : now ? `a war is ${now.status} now` : "next war soon"}</span>
          </div>
          <span className="go">Enter the arena <ArrowRight size={16} aria-hidden /></span>
        </Link>
      </div>
    </>
  );
}
