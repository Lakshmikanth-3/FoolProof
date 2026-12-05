import { ErrorBox, ExtLink } from "@/components/ui";
import { Checkpoint, type GateEvidence } from "@/components/RoomViews";
import { getJson, type Rules } from "@/lib/api";
import { basescanAddress } from "@/lib/format";

export const revalidate = 300;
export const metadata = { title: "Security checkpoint · FoolProof" };
const tx = (h: string) => `https://sepolia.basescan.org/tx/${h}`;

/** Recorded outcomes from the live Phase 3 run on Base Sepolia (proofs/phase-3/PROOF.md). Shown as evidence, never replayed as live. */
const EVIDENCE: GateEvidence[] = [
  { state: "allowed", title: "Allowed", plain: "A player locked in the right secret, then revealed it. The vault paid the bounty.", tx: tx("0xecedadf4ecd3cb583c1c9d409d0993afce007b2ad09447be887451efc1f0682c"), reason: "claimBounty succeeded" },
  { state: "blocked", title: "Payment blocked", plain: "The AI agent tried to release vault money by itself. The vault refused: only the governed account may do that.", tx: tx("0x960e51a81d9cae9c52212efad97e2136b58813ae888776df3cbcb801e056913e"), reason: "reverted with NotGovernor" },
  { state: "blocked", title: "Wrong secret", plain: "Someone sent a wrong answer. The vault checked it against the committed hash and refused.", tx: tx("0xba5aa8443facd721051b841588f672a13331e92d24cf11c827406588367caa1c"), reason: "reverted with WrongSecret" },
  { state: "held", title: "Held for review", plain: "A large withdrawal was requested. It waits behind a time lock until the owner reviews it; approving early fails.", tx: tx("0xebd1db5a1936849294be3fdb74a39b6ae5f5d23e51914da188c3555d1f0380c7"), reason: "request recorded, early approval reverts with BeforeReleaseTime" },
];

export default async function Security() {
  try {
    const rules = await getJson<Rules>("/rules");
    return (
      <>
        <h1>Security checkpoint</h1>
        <p className="lead">An AI agent can work on its own, but it cannot ignore the money rules. The vault on Base Sepolia is governed by a Bloxchain account.</p>
        <Checkpoint evidence={EVIDENCE} account={rules.contracts.governedAccount} />
        <h2>The rules</h2>
        <ul>
          <li>Only a correct, locked-in answer can claim a bounty.</li>
          <li>The AI agent cannot move vault money. Only the governed account can.</li>
          <li>Large withdrawals are held behind a time lock and need the owner&apos;s approval.</li>
        </ul>
        <p className="small">Vault <ExtLink href={basescanAddress(rules.contracts.vault)}>{rules.contracts.vault}</ExtLink> · Governed account <ExtLink href={basescanAddress(rules.contracts.governedAccount)}>{rules.contracts.governedAccount}</ExtLink></p>
      </>
    );
  } catch (e) { return <ErrorBox error={e} />; }
}
