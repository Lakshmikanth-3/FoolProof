import { PlayerHq } from "@/components/RoomViews";
export const metadata = { title: "Treasure room · FoolProof" };
export default function WalletPage() {
  return (
    <>
      <h1>Treasure room</h1>
      <p className="lead">Your two testnet wallets, kept apart: Hedera for fees, Base Sepolia for claims and backing. Nothing is signed on this page.</p>
      <PlayerHq />
    </>
  );
}
