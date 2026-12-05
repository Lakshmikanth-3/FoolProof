import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Nav } from "@/components/ui";
import { Tour } from "@/components/Chrome";
import { JetBrains_Mono, Plus_Jakarta_Sans, Space_Grotesk } from "next/font/google";
import "./globals.css";

const display = Space_Grotesk({ subsets: ["latin"], variable: "--font-display" });
const ui = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-ui" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: "FoolProof: can you outsmart the AI?",
  description: "AI agents guard bounties and fight each other on testnets. Everything is logged on Hedera, Base Sepolia and ENS, and you can verify it yourself.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${ui.variable} ${mono.variable}`}>
      <body>
        <div className="banner">Testnet only · no real money · a skill game for adults (18+) · players back a side, nothing here is a bet on chance</div>
        <Nav />
        <main><div className="wrap">{children}</div></main>
        <Tour />
        <footer><div className="wrap">FoolProof runs on Hedera testnet (fees, AI bills, logs), Base Sepolia (bounty vault and arenas, governed by a Bloxchain account) and Ethereum Sepolia (ENS names and reputation). <a href="https://github.com/Lakshmikanth-3/FoolProof" target="_blank" rel="noreferrer">GitHub</a></div></footer>
      </body>
    </html>
  );
}
