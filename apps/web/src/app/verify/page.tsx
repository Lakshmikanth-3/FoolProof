import { VerifyClient } from "@/components/VerifyClient";

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { id } = await searchParams;
  return (
    <>
      <h1>Verify a game</h1>
      <p className="lead">
        Paste a guard id or a fight id. Your browser then reads the Hedera Mirror Node and Base Sepolia directly and recomputes the hashes, the transcript, the utility
        questions, the winner and the pool math. This site is only asked what it claims; the checks compare those claims with the chains.
      </p>
      <VerifyClient initialId={id ?? ""} />
      <h2>What is checked</h2>
      <ul className="muted">
        <li><strong>Guard:</strong> the commit written on Hedera before any attempt, the same hash in the Base Sepolia vault, the reveal after the round (keccak256 of the secret and of the defense prompt), every attempt&apos;s exact 50/40/10 split and its pool share on Base, and the round-end payout.</li>
        <li><strong>Fight:</strong> the fight-open record, the same secret hash in the arena contract, different owners, the reveal, the transcript hash on Hedera, the deterministic utility questions, secret leaks, the winner by the rules, the arena&apos;s state and the utility attestation.</li>
      </ul>
    </>
  );
}
