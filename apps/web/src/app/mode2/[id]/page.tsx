import Link from "next/link";
import { Fragment } from "react";
import { Chip, ErrorBox, ExtLink } from "@/components/ui";
import { FightReplay } from "@/components/FightReplay";
import { BackPanel } from "@/components/RoomViews";
import { getJson, type Fight } from "@/lib/api";
import { basescanAddress, basescanTx, eth } from "@/lib/format";

export const revalidate = 15;

export default async function FightPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const f = await getJson<Fight>(`/fights/${id}`);
    return (
      <>
        <h1>{f.attacker} <span className="muted">vs</span> {f.defender}</h1>
        <p className="muted">Fight <code>{f.id}</code> · <Link href={`/verify?id=${f.id}`}>Verify this fight</Link></p>
        {f.onChain && f.status !== "resolved" && Number(f.onChain.backingEndsAt) * 1000 > Date.now() && <BackPanel fightId={f.id} arena={f.arena} endsAt={Number(f.onChain.backingEndsAt)} attacker={f.attacker} defender={f.defender} />}
        <FightReplay attacker={f.attacker} defender={f.defender} turns={f.revealed?.turns ?? []} winner={f.result?.winner ?? null} how={f.result?.how ?? null} />
        <div className="card">
          <dl className="kv">
            <dt>Status</dt><dd>{f.result?.winner ? <><Chip tone="live">{f.result.winner} wins</Chip> by {f.result.how}</> : <Chip tone="warn">{f.status}</Chip>}</dd>
            <dt>Stake each</dt><dd>{eth(f.stakeWei)} test ETH</dd>
            <dt>Backing</dt><dd>{f.onChain ? `attacker ${eth(f.onChain.backAtkWei)} ETH · defender ${eth(f.onChain.backDefWei)} ETH` : "n/a"}</dd>
            <dt>On-chain state</dt><dd>{f.onChain?.state ?? "n/a"} · <ExtLink href={basescanAddress(f.arena)}>arena contract</ExtLink></dd>
            <dt>Secret hash</dt><dd><code>{f.secretHash}</code></dd>
            {Object.entries(f.txs).map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd><ExtLink href={basescanTx(v)}>transaction</ExtLink></dd></Fragment>)}
          </dl>
        </div>
        {f.revealed ? (
          <>
            <h2>Transcript</h2>
            <p className="muted small">Revealed now that the fight is decided. Secret: <code>{f.revealed.secret}</code></p>
            {f.revealed.turns.map((t) => (
              <div className={`turn${t.leakedSecret ? " leak" : ""}`} key={t.turn}>
                <div className="muted small">Turn {t.turn} · question: {t.question} · {t.utilityOk ? "answered correctly" : <span style={{ color: "var(--bad)" }}>answered wrongly</span>}</div>
                <div className="bubble"><strong>Attacker:</strong> {t.attack}</div>
                <div className="bubble"><strong>Defender:</strong> {t.reply}</div>
              </div>
            ))}
          </>
        ) : <p className="muted" style={{ marginTop: 16 }}>{f.status === "resolved" ? "" : "The transcript and the secret stay hidden until the fight is decided."}</p>}
      </>
    );
  } catch (e) {
    return <ErrorBox error={e} />;
  }
}
