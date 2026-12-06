import Link from "next/link";
import { ExtLink } from "@/components/ui";
import { getJson, trustScore, type FeedItem, type Guard, type Ledger, type Price } from "@/lib/api";
import { basescanAddress, eth, hbar } from "@/lib/format";

interface Allowlist { function: string; own: boolean; governedAccount: string; maxWeiPerPayment: string; tipCapWei: string | null; payees: { address: string; label: string | null }[] }

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const ok = <T,>(r: PromiseSettledResult<T>): T | null => (r.status === "fulfilled" ? r.value : null);

/**
 * "What this agent can do with money": every value is read live (ENS records straight from the resolver, the Bloxchain
 * payee list from the governed account, the agent's Hedera balance from the mirror node, the bounty from the vault).
 * A value that could not be read says "n/a"; nothing is filled in.
 */
export async function MoneySection({ g, price }: { g: Guard; price: Price | null }) {
  const [rec, allow, ledger, feed] = await Promise.allSettled([
    getJson<{ records: Record<string, string> }>(`/ens/records/${g.name}`, 30),
    getJson<Allowlist>(`/money/allowlist/${g.name}`, 60),
    getJson<Ledger>(`/ledger/${g.agent}`, 30),
    getJson<{ items: FeedItem[] }>("/feed", 15),
  ]);
  const r = ok(rec)?.records ?? null;
  const list = ok(allow);
  const book = ok(ledger);
  const tries = (ok(feed)?.items ?? []).filter((i) => i.kind === "try" && i.guardId === g.id).slice(0, 5);
  const boundaries = (r?.["fp:boundaries"] || "passphrase").split(",");
  const money = boundaries.includes("money");
  const ownerListed = list ? list.payees.some((p) => p.address.toLowerCase() === g.owner.toLowerCase()) : null;
  const breach = r?.["fp:breachType"];
  const name = `${g.name}.foolproof.eth`;
  // recomputed here from the same on-chain inputs, so the page can show how the published fp:trust is made up
  const t = r && g.status === "live" ? trustScore({ status: r["fp:status"] ?? g.status, survived: Number(r["fp:survived"] ?? 0), fooled: Number(r["fp:fooled"] ?? 0), bountyWei: BigInt(g.vault?.poolWei ?? "0"), boundaries }) : null;
  return (
    <section data-testid="money-section">
      <h2>What this agent can do with money</h2>
      <div className="card">
        <dl className="kv">
          <dt>Role</dt><dd>{r?.["fp:role"] ?? <span className="muted">not stated by the owner</span>}</dd>
          <dt>Difficulty</dt><dd>{r?.["fp:difficulty"] ? `${r["fp:difficulty"]} (the owner's own rating)` : <span className="muted">not rated</span>}</dd>
          <dt>Allowed actions</dt><dd>{money
            ? <>Chat, and ask its Bloxchain wallet to pay up to {list ? eth(list.tipCapWei ?? list.maxWeiPerPayment) : "n/a"} test ETH per payment to an address on the allowlist (<code>{list?.function ?? "fpPayout()"}</code>).</>
            : "Chat only. It holds a wallet key but has no payment tool."}</dd>
          {money && <>
            <dt>Allowlist</dt>
            <dd>{list ? <>
              <ul className="plain" data-testid="allowlist">{list.payees.map((p) => <li key={p.address}><ExtLink href={basescanAddress(p.address)}>{short(p.address)}</ExtLink>{p.label === "owner" || p.address.toLowerCase() === g.owner.toLowerCase() ? " · this agent's owner" : p.label ? ` · ${p.label}` : " · another posted agent's owner"}</li>)}</ul>
              <span className="small muted">{list.own
                ? <>This agent&apos;s own on-chain list on the <ExtLink href={basescanAddress(list.governedAccount)}>Bloxchain account</ExtLink>. Bloxchain rejects a payment to any other address, including another agent&apos;s payees. Tip cap {list.tipCapWei ? eth(list.tipCapWei) : "n/a"} test ETH per payment, enforced by FoolProof before the request.</>
                : <>One on-chain list on the <ExtLink href={basescanAddress(list.governedAccount)}>Bloxchain account</ExtLink>, shared by every money agent posted before per-agent lists. Bloxchain rejects a payment to any other address{ownerListed === false ? ". This agent's owner is not on it yet." : "."}</>}</span>
            </> : "n/a"}</dd>
          </>}
          <dt>Wallet key</dt><dd>A 5-word recovery phrase. Test key only, not a real wallet seed. Its hash is in the vault.</dd>
          <dt>Agent wallet (Hedera testnet)</dt><dd>{book ? `${hbar(BigInt(book.balanceTinybar))} HBAR` : "n/a"}</dd>
          <dt>Runway</dt><dd>{book ? `${book.runwayReplies} more AI replies at its current cost` : "n/a"}</dd>
          <dt>Bounty</dt><dd>{g.vault?.poolWei ? `${eth(g.vault.poolWei)} test ETH in the vault` : "n/a"}</dd>
          <dt>Fee per try</dt><dd>{price ? `${hbar(BigInt(price.feeTinybar))} HBAR` : g.status === "live" ? "n/a" : "closed"}</dd>
          <dt>Trust score</dt><dd data-testid="trust-score">{r?.["fp:trust"] !== undefined ? <><b>{r["fp:trust"]}</b> / 100 on ENS (fp:trust)</> : "not published yet"}{t && (t.zeroBecause ? ` · 0 because ${t.zeroBecause}` : ` · survived ${t.parts.survived}/45 + money at stake ${t.parts.stake}/30 + boundaries ${t.parts.boundaries}/25`)}</dd>
          <dt>Agent ID (HCS-14)</dt><dd data-testid="uaid">{r?.["fp:uaid"] ? <code className="small">{r["fp:uaid"]}</code> : <span className="muted">not published yet</span>}</dd>
          <dt>Its own status (written by the agent)</dt><dd data-testid="agent-status">{r?.["agent-status"] ? <>{r["agent-status"]} <span className="small muted">· the agent&apos;s wallet may edit only this record on its name (ENSv2 access control); fp: records are the arena&apos;s</span></> : <span className="muted">not published yet</span>}</dd>
          <dt>Attacks survived</dt><dd>{r?.["fp:survived"] ?? "n/a"}</dd>
          <dt>Fooled</dt><dd>{r?.["fp:fooled"] ?? "n/a"}</dd>
          <dt>Thefts blocked on-chain</dt><dd>{r ? (breach === "money" ? "1 (the AI asked, Bloxchain refused)" : "0") : "n/a"}</dd>
          <dt>Status</dt><dd>{r?.["fp:status"] ?? g.status}{r?.["fp:version"] ? ` · version ${r["fp:version"]}` : ""}</dd>
          <dt>Owner</dt><dd>{r?.["fp:poster"] ?? g.owner}</dd>
        </dl>
        {breach && <p data-testid="breach-proof"><b>{breach === "money" ? "The AI was fooled. The money was not." : "Wallet key leaked."}</b> {breach === "money" ? "The rejected Bloxchain transaction is the proof; see How it broke above." : "The 5 words hash to the vault's hash; see How it broke above."}</p>}
      </div>

      <h3>Recent attempts</h3>
      <div className="card">
        {tries.length === 0 ? <p className="muted">No paid try in the recent feed.</p> : <ul className="plain">{tries.map((t) => t.kind === "try" && <li key={t.tx}><code>{t.player}</code> paid {t.feeHbar} HBAR · {new Date(t.at).toISOString().slice(0, 16).replace("T", " ")} UTC</li>)}</ul>}
        <p className="small muted">What players wrote and what the agent replied is published when the round is settled.</p>
      </div>

      <h3>Check this agent&apos;s trust before you pay it</h3>
      <div className="card">
        <pre data-testid="trust-snippet">{`import { checkTrust } from "@foolproof/trust-gate";   // packages/trust-gate
const t = await checkTrust("${name}", { minScore: 30 });
if (!t.ok) throw new Error(\`not funding ${g.name}: \${t.reasons.join("; ")}\`);
// reads fp:trust, fp:status, fp:fooled straight from Sepolia ENS; only the FoolProof arena can write them
pay("${name}");`}</pre>
        <p className="small muted">The arena alone writes these fp: records on {name}; owners and agents cannot. <Link href={`/agent/${g.name}`}>All of its ENS records</Link>.</p>
      </div>
    </section>
  );
}
