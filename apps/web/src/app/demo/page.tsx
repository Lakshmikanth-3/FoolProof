import Link from "next/link";
import { ErrorBox, ExtLink } from "@/components/ui";
import { getJson, type Fight, type Guard, type Rules } from "@/lib/api";
import { basescanAddress } from "@/lib/format";

export const revalidate = 30;
export const metadata = { title: "Judge tour · FoolProof" };
const REPO = "https://github.com/Lakshmikanth-3/FoolProof/blob/main";

export default async function Demo() {
  try {
    const [{ guards }, { fights }, rules] = await Promise.all([getJson<{ guards: Guard[] }>("/guards"), getJson<{ fights: Fight[] }>("/fights"), getJson<Rules>("/rules")]);
    const live = guards.find((g) => g.status === "live");
    const settled = guards.find((g) => g.status === "settled" && g.vault);
    const fight = fights.find((f) => f.status === "resolved");
    const steps: { t: string; what: string; href: string; kind: "Live" | "Recorded" }[] = [
      { t: "Enter the studio", what: "The landing page: live numbers from the API and chains.", href: "/", kind: "Live" },
      { t: "Meet a guard and its ENS passport", what: "Records read from ENS Sepolia right now.", href: live ? `/agent/${live.name}` : "/passports", kind: "Live" },
      { t: "Pay one real try (x402)", what: "Add a Hedera testnet account, send one message, get the payment, split and AI-cost links.", href: live ? `/mode1/${live.id}` : "/mode1", kind: "Live" },
      { t: "Where the fee went", what: "Guard income, AI costs and profit, own wallets excluded.", href: "/economy", kind: "Live" },
      { t: "AI battle", what: "A decided fight replayed from its recorded transcript.", href: fight ? `/mode2/${fight.id}` : "/mode2", kind: "Recorded" },
      { t: "Fight evidence", what: "Recompute that fight from Hedera and Base in your browser.", href: fight ? `/verify?id=${fight.id}` : "/verify", kind: "Live" },
      { t: "Money rules (Bloxchain)", what: "Allowed, blocked and held outcomes with their transactions.", href: "/security", kind: "Recorded" },
      { t: "ENS discovery and lifecycle", what: "The subtree, endpoints and arena-only scores.", href: "/passports", kind: "Live" },
      { t: "Verify a settled guard", what: "Secret, prompt and every attempt checked against the commitments.", href: settled ? `/verify?id=${settled.id}` : "/verify", kind: "Live" },
      { t: "Claude Code and MCP", what: "Plugin, terminal client, remote MCP endpoint.", href: "/developers", kind: "Live" },
    ];
    return (
      <>
        <h1>Judge tour</h1>
        <p className="lead">Ten stops, about two minutes plus network waits. &quot;Live&quot; reads or writes the deployed system now. &quot;Recorded&quot; shows real past events with their transactions; nothing is presented as live when it is not.</p>
        <ol className="tour-steps">
          {steps.map((s, i) => (
            <li key={i}><Link href={s.href}><strong>{i + 1}. {s.t}</strong></Link> <span className={`chip ${s.kind === "Live" ? "live" : "warn"}`}>{s.kind}</span><div className="small muted">{s.what}</div></li>
          ))}
        </ol>
        <h2>Evidence</h2>
        <div className="card">
          <dl className="kv">
            <dt>FoolProofVault</dt><dd><ExtLink href={basescanAddress(rules.contracts.vault)}>{rules.contracts.vault}</ExtLink></dd>
            <dt>FoolProofArena</dt><dd><ExtLink href={basescanAddress(rules.contracts.arena)}>{rules.contracts.arena}</ExtLink></dd>
            <dt>Bloxchain account</dt><dd><ExtLink href={basescanAddress(rules.contracts.governedAccount)}>{rules.contracts.governedAccount}</ExtLink></dd>
            <dt>HCS topics</dt><dd>{(["commits", "results", "pool", "relay"] as const).map((k) => <span key={k}><ExtLink href={`https://hashscan.io/testnet/topic/${rules.topics[k]}`}>{k} {rules.topics[k]}</ExtLink>{" "}</span>)}</dd>
            <dt>Proof files</dt><dd>{[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <span key={n}><ExtLink href={`${REPO}/proofs/phase-${n}/PROOF.md`}>phase {n}</ExtLink>{" "}</span>)} · <ExtLink href={`${REPO}/TRACKS.md`}>TRACKS.md</ExtLink></dd>
          </dl>
        </div>
      </>
    );
  } catch (e) { return <ErrorBox error={e} />; }
}
