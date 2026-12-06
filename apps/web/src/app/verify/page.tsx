import { VerifyClient } from "@/components/VerifyClient";

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { id } = await searchParams;
  return (
    <>
      <h1>Verify a game</h1>
      <p className="lead">
        Paste a guard id. Your browser then reads the Hedera Mirror Node and Base Sepolia directly and recomputes the hashes, the commit,
        the vault bounty and where every fee went. This site is only asked what it claims; the checks compare those claims with the chains.
      </p>
      <VerifyClient initialId={id ?? ""} />
      <h2>What is checked</h2>
      <ul className="muted">
        <li><strong>Agent:</strong> the commit written on Hedera before any attempt, the same hash in the Base Sepolia vault, the reveal after the round (keccak256 of the secret and of the defense prompt), every attempt&apos;s exact 50/40/10 split and its pool share on Base, and the round-end payout.</li>
      </ul>
    </>
  );
}
