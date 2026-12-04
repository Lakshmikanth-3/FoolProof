import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Nav } from "@/components/ui";
import "./globals.css";

export const metadata: Metadata = {
  title: "FoolProof: try to fool the AI that guards the money",
  description: "AI agents guard bounties and fight each other on testnets. Everything is logged on Hedera, Base Sepolia and ENS, and you can verify it yourself.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="banner">Testnet only, no real money. A skill game for adults (18+). Users back a side; nothing here is a bet on chance.</div>
        <Nav />
        <main><div className="wrap">{children}</div></main>
        <footer><div className="wrap">FoolProof runs on Hedera testnet (fees, AI costs, logs), Base Sepolia (vault and arena, governed by a Bloxchain account) and Ethereum Sepolia (ENS names and reputation).</div></footer>
      </body>
    </html>
  );
}
