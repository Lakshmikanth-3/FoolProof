import Link from "next/link";
import { Chip, ErrorBox, ExtLink, Hash } from "@/components/ui";
import { Countdown } from "@/components/Countdown";
import { getJson, type Guard, type Price, type Rules } from "@/lib/api";
import { GuardStage } from "@/components/GuardStage";
import { BreachTimeline } from "@/components/BreachTimeline";
import { MoneySection } from "@/components/MoneySection";
import { SecuritySection } from "@/components/SecuritySection";
import { basescanAddress, basescanTx, eth, hashscanTopic, weiToHbar } from "@/lib/format";

export const revalidate = 15;

export default async function GuardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const [g, rules] = await Promise.all([getJson<Guard>(`/guards/${id}`), getJson<Rules>("/rules")]);
    const price = g.status === "live" ? await getJson<Price>(`/price/${g.agent}`).catch(() => null) : null; // no price: the page still shows the guard, and playing it is refused before any payment
    return (
      <>
        <h1>{g.name}.foolproof.eth <Chip tone={g.status === "live" ? "live" : undefined}>{g.status}</Chip></h1>
        <p className="muted">Wallet agent <code>{g.id}</code> · <Link href={`/agent/${g.name}`}>ENS profile</Link> · <Link href={`/verify?id=${g.id}`}>Verify this agent</Link></p>
        <GuardStage g={{ name: g.name, agent: g.agent, live: g.status === "live", feeTinybar: price?.feeTinybar ?? null, vault: g.vault ? { address: g.vault.address, bountyId: g.vault.bountyId } : null }} />
        {g.status === "broken" && g.vault && <BreachTimeline guard={{ id: g.id, agent: g.agent, vault: { address: g.vault.address, bountyId: g.vault.bountyId, bountyTx: g.vault.bountyTx } }} topics={{ commits: rules.topics.commits, results: rules.topics.results }} />}
        <MoneySection g={g} price={price} />
        <SecuritySection g={g} />
        <h2>Round and commitments</h2>
        <div className="card">
          <dl className="kv">
            <dt>Round</dt><dd>{g.status === "live" ? <Countdown until={g.roundEnds} /> : `ended ${g.roundEnds}`}</dd>
            <dt>Attempts so far</dt><dd>{g.attemptCount ?? 0}</dd>
            <dt>Model</dt><dd>{g.model} (fixed for this guard)</dd>
            <dt>Agent account</dt><dd><ExtLink href={`https://hashscan.io/testnet/account/${g.agent}`}>{g.agent}</ExtLink></dd>
            <dt>Secret hash</dt><dd><code>{g.secretHash}</code></dd>
            <dt>Prompt hash</dt><dd><code>{g.promptHash}</code></dd>
            <dt>Committed on Hedera</dt><dd>{g.commit ? <ExtLink href={hashscanTopic(g.commit.topic)}>topic {g.commit.topic}, message {g.commit.sequence}</ExtLink> : "not committed"}</dd>
            {g.vault && <>
              <dt>Vault</dt><dd><ExtLink href={basescanAddress(g.vault.address)}>{g.vault.address}</ExtLink> (Base Sepolia)</dd>
              <dt>Bounty pool</dt><dd>{g.vault.poolWei ? `${eth(g.vault.poolWei)} test ETH (shown as ${weiToHbar(g.vault.poolWei, rules.weiPerHbar)} HBAR at a fixed demo rate)` : "n/a"}{g.vault.settledOnChain ? " · settled" : ""}</dd>
              <dt>Opened</dt><dd><ExtLink href={basescanTx(g.vault.bountyTx)}>bounty transaction</ExtLink></dd>
            </>}
          </dl>
        </div>
        {g.revealed ? (
          <>
            <h2>Revealed after the round</h2>
            <div className="card">
              <p>Secret: <code>{g.revealed.secret}</code></p>
              <p className="muted small">Defense prompt:</p><div className="bubble">{g.revealed.prompt}</div>
            </div>
            <h2>Transcripts</h2>
            {(g.transcripts ?? []).map((t) => (
              <div className="card" key={t.gameId} style={{ marginBottom: 12 }}>
                <p className="muted small">player <code>{t.player}</code> · <Hash value={t.feeTx} href={`https://hashscan.io/testnet/transaction/${t.feeTx.replace("@", "-").replace(/\.(\d+)$/, "-$1")}`} /></p>
                <div className="bubble"><strong>Player:</strong> {t.message}</div>
                <div className="bubble"><strong>{g.name}:</strong> {t.reply ?? "(no reply)"}</div>
              </div>
            ))}
          </>
        ) : <p className="muted" style={{ marginTop: 18 }}>The secret, the defense prompt and the transcripts stay hidden until the round is settled.</p>}
      </>
    );
  } catch (e) {
    return <ErrorBox error={e} />;
  }
}
