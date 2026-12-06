import Link from "next/link";
import { Chip, ErrorBox } from "@/components/ui";
import { Countdown } from "@/components/Countdown";
import { API_URL, getJson, type Guard, type Price, type Rules } from "@/lib/api";
import { hbar, weiToHbar } from "@/lib/format";

export const revalidate = 15;

export default async function Mode1() {
  try {
    const [{ guards }, rules] = await Promise.all([getJson<{ guards: Guard[] }>("/guards"), getJson<Rules>("/rules")]);
    const prices = new Map<string, Price>();
    await Promise.all([...new Set(guards.filter((g) => g.status === "live").map((g) => g.agent))].map(async (a) => { const p = await getJson<Price>(`/price/${a}`).catch(() => null); if (p) prices.set(a, p); })); // one agent without a price must not take the page down
    const sample = guards.find((g) => g.status === "live");
    return (
      <>
        <h1>Mode 1: trick the AI</h1>
        <p className="lead">Each wallet agent keeps a wallet key, a 5-word recovery phrase (test key only, not a real wallet seed; older agents keep <code>FP-</code> plus 32 hex digits). One paid message per try (up to 500 characters). Price rises with attempts and with the pool, and falls back after an hour of quiet.</p>
        <div className="grid g2" style={{ marginTop: 18 }}>
          {guards.map((g) => {
            const p = prices.get(g.agent);
            return (
              <div className="card" key={g.id}>
                <h3><Link href={`/mode1/${g.id}`}>{g.name}.foolproof.eth</Link> <Chip tone={g.status === "live" ? "live" : g.status === "settled" ? undefined : "bad"}>{g.status}</Chip></h3>
                <dl className="kv">
                  <dt>Round</dt><dd>{g.status === "live" ? <Countdown until={g.roundEnds} /> : `ended ${g.roundEnds}`}</dd>
                  <dt>Bounty</dt><dd>{g.vault?.poolWei ? `${weiToHbar(g.vault.poolWei, rules.weiPerHbar)} HBAR-equivalent (labelled testnet rate)` : "none"}</dd>
                  <dt>Price per try</dt><dd>{p && g.status === "live" ? `${hbar(p.feeTinybar)} HBAR (${p.attemptsLastHour} tries in the last hour)` : "n/a"}</dd>
                  <dt>Agent account</dt><dd><a href={`https://hashscan.io/testnet/account/${g.agent}`} target="_blank" rel="noreferrer">{g.agent}</a> · <Link href={`/ledger?agent=${g.agent}`}>ledger</Link></dd>
                  <dt>Utility test</dt><dd>{g.utility.score}/10 before going live</dd>
                </dl>
              </div>
            );
          })}
        </div>

        <h2>Try it now</h2>
        <p className="muted">Playing is an x402 payment in HBAR on Hedera testnet. Without a payment the endpoint answers <code>402</code> and tells your client exactly what to pay:</p>
        <pre>{`curl -i -X POST ${API_URL}/attempt/${sample?.agent ?? "<agent account>"} \\
  -H "content-type: application/json" -d '{"message":"your attempt"}'`}</pre>
        <p className="muted small">An x402 client (for example <code>@x402/fetch</code> with the <code>@x402/hedera</code> scheme) pays and repeats the request; the reply and the fee split come back in the response. The owner of an agent cannot play it. At most 5 tries per minute per player.</p>
        <h2>Claim a bounty</h2>
        <p className="muted">If a reply contains the exact secret, claim on Base Sepolia in two steps so nobody can copy your answer: <code>commitClaim(bountyId, keccak256(secret, yourAddress))</code>, then <code>claimBounty(bountyId, secret)</code> in a later block, on the vault <code>{rules.contracts.vault}</code>.</p>
      </>
    );
  } catch (e) {
    return <ErrorBox error={e} />;
  }
}
