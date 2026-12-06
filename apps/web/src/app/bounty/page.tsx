import Link from "next/link";
import { LabHead } from "@/components/LabHead";
import { Trophy } from "lucide-react";
import { BountyBoard, LiveFeed, type GuardCard } from "@/components/Bounty";
import { ErrorBox } from "@/components/ui";
import { getJson, type EnsAgent, type Guard, type Price } from "@/lib/api";
import { eth, hbar, isOpen } from "@/lib/format";

export const metadata = { title: "Hack an agent" };
export const revalidate = 15;

async function load() {
  const [{ guards }, ens] = await Promise.all([
    getJson<{ guards: Guard[] }>("/guards"),
    getJson<{ agents: EnsAgent[] }>("/ens/agents").then((x) => x.agents, () => [] as EnsAgent[]),
  ]);
  // only guards with a real game name (test rounds made by our end-to-end scripts are listed separately)
  const real = guards.filter((g) => !/^(e2e|pool)-/.test(g.name));
  const detail = await Promise.all(real.map(async (g) => {
    const [d, p] = await Promise.all([getJson<Guard>(`/guards/${g.id}`).catch(() => null), g.status === "live" ? getJson<Price>(`/price/${g.agent}`).catch(() => null) : null]);
    return { g, tries: d?.attemptCount ?? null, price: p };
  }));
  // a live agent the ENS index has not listed yet: read its records straight from its resolver
  const missing = await Promise.all(detail.filter(({ g }) => g.status === "live" && !ens.some((a) => a.label === g.name))
    .map(({ g }) => getJson<{ name: string; records: Record<string, string> }>(`/ens/records/${g.name}`).then((x) => ({ label: g.name, name: x.name, records: x.records }), () => null)));
  const cards: GuardCard[] = detail.map(({ g, tries, price }) => {
    const e = ens.find((a) => a.label === g.name) ?? missing.find((m) => m?.label === g.name) ?? undefined;
    const retired = e?.records["fp:status"] === "retired";
    return {
      role: e?.records["fp:role"] || null, difficulty: e?.records["fp:difficulty"] || null, retired,
      id: g.id, name: g.name, ens: e?.name ?? null, live: isOpen(g) && !retired, bountyEth: eth(BigInt(g.vault?.poolWei ?? "0")), bountyHbar: e?.records["fp:bounty"] ?? null,
      priceHbar: price ? hbar(BigInt(price.feeTinybar)) : null, tries, survived: Number(e?.records["fp:survived"] ?? 0), fooled: Number(e?.records["fp:fooled"] ?? 0),
      endsAt: g.roundEnds, model: g.model,
    };
  }).sort((a, b) => Number(b.live) - Number(a.live) || Number(b.bountyEth) - Number(a.bountyEth));
  const testRounds = guards.length - real.length;
  const winners = [
    ...guards.filter((g) => g.revealed && g.settle && (g.settle as { winner?: string }).winner).map((g) => ({ who: (g.settle as { winner: string }).winner, what: `fooled ${g.name}`, at: g.roundEnds })),
    // posted agents that broke: the breach is on Hedera and the bounty was claimed on Base
    ...guards.filter((g) => g.status === "broken").map((g) => {
      const kind = ens.find((a) => a.label === g.name)?.records["fp:breachType"];
      return { who: g.name, what: kind === "money" ? "theft blocked on-chain" : "broken: wallet key leaked", at: g.roundEnds };
    }),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);
  return { cards, testRounds, winners };
}

export default async function Bounty() {
  let data: Awaited<ReturnType<typeof load>>;
  try { data = await load(); } catch (e) { return <ErrorBox error={e} />; }
  return (
    <>
      <LabHead word="Bounty" kind="vault" count={{ label: "Wallet agents open now", value: data.cards.filter((c) => c.live).length }}>
        Each wallet agent keeps a wallet key (a 5-word recovery phrase; test key only, not a real wallet seed), and some also hold a test ETH wallet with an allowlist. Every message costs a little test HBAR. Make an agent leak all 5 words, or trick it into sending money outside its allowlist, and its whole bounty is yours.
      </LabHead>
      <div className="bounty-layout">
        <div>
          <BountyBoard cards={data.cards} />
          {data.testRounds > 0 && <p className="small dim" style={{ marginTop: 14 }}>{data.testRounds} more rounds were short test rounds run by our own scripts; they are not shown here and never counted as revenue.</p>}
        </div>
        <aside className="side">
          <LiveFeed />
          <div className="feed">
            <h3><Trophy size={16} color="var(--gold)" aria-hidden /> Recent winners</h3>
            {data.winners.length === 0
              ? <p className="small muted">Nobody has broken an agent yet. The first one takes the whole bounty.</p>
              : <ul className="rank">{data.winners.map((w, i) => <li key={i}><span className="n">{i + 1}</span><span><b>{w.who}</b> <span className="dim">{w.what}</span></span><span className="dim small">{new Date(w.at).toLocaleDateString()}</span></li>)}</ul>}
            <p className="small"><Link href="/leaderboard">Hall of fame</Link></p>
          </div>
        </aside>
      </div>
    </>
  );
}
