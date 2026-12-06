import { ExtLink } from "@/components/ui";
import { getJson, type Guard } from "@/lib/api";

interface Security {
  tries: number;
  types: { type: string; name: string; count: number; share: number; fromRhizo: number }[];
  breach: { boundary: string; type: string | null } | null;
  fixes: { type: string; name: string; fix: string; why: string }[];
  archive: string | null;
}

/**
 * "What attackers tried": the agent's security report, read live from GET /guards/:id/security. Attack types come from
 * Rhizo's label for each try when one was bought, else from FoolProof's keyword rules; the page says which.
 */
export async function SecuritySection({ g }: { g: Guard }) {
  const s = await getJson<Security>(`/guards/${g.id}/security`, 30).catch(() => null);
  return (
    <section data-testid="security-section">
      <h2>What attackers tried</h2>
      <div className="card">
        {!s ? <p className="muted">The security report could not be read right now.</p>
          : s.tries === 0 ? <p className="muted">No paid try yet. Be the first: every trick you try is studied here.</p>
          : <>
            <p>{s.tries} paid {s.tries === 1 ? "try" : "tries"}{s.breach ? <> · <b>broken</b> by {s.breach.type ? s.types.find((t) => t.type === s.breach!.type)?.name.toLowerCase() ?? s.breach.type : "a trick"} ({s.breach.boundary === "money" ? "the AI was fooled; Bloxchain stopped the money" : "wallet key leaked"})</> : " · not broken"}</p>
            <ul className="plain" data-testid="attack-types">
              {s.types.map((t) => (
                <li key={t.type}>
                  <span style={{ display: "inline-block", width: 220 }}>{t.name}</span>
                  <span style={{ display: "inline-block", height: 8, width: `${Math.max(4, t.share * 2)}px`, background: "currentColor", opacity: 0.6, verticalAlign: "middle", marginRight: 8 }} aria-hidden />
                  {t.count} ({t.share}%){t.fromRhizo ? <span className="small muted"> · {t.fromRhizo} labelled by Rhizo</span> : null}
                </li>
              ))}
            </ul>
          </>}
        {s && s.fixes.length > 0 && <>
          <h3 style={{ marginTop: 16 }}>How the owner can harden it</h3>
          <ol data-testid="fixes">{s.fixes.map((f) => <li key={f.type}><b>{f.name}</b> ({f.why}): {f.fix}</li>)}</ol>
        </>}
        <p className="small muted" style={{ marginTop: 12 }}>
          {s?.archive
            ? <>Full public attack history: <ExtLink href={s.archive}>Hedera File Service file</ExtLink> (its id and SHA-256 are on HCS and on ENS as <code>fp:attacks</code>).</>
            : g.status === "live" ? "Messages stay private while the round is live; when it ends, the whole attack history is archived publicly on Hedera File Service." : "The attack history has not been archived yet."}
          {" "}Attack types come from Rhizo, an outside AI paid for each try, or from FoolProof&apos;s keyword rules when no label was bought.
        </p>
      </div>
    </section>
  );
}
