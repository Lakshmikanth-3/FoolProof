import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { Nav } from "@/components/ui";
import { Tour } from "@/components/Chrome";
import { IBM_Plex_Mono, Tektur } from "next/font/google";
import "./globals.css";

// blocky display type for the big words, a plain mono for everything else
const display = Tektur({ subsets: ["latin"], weight: ["500", "700", "800"], variable: "--font-display" });
const ui = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-ui" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: { default: "FoolProof · Hack wallet agents. Get paid. Prove trust.", template: "%s · FoolProof" },
  description: "Before you give an AI agent a wallet, prove it can't be talked out of it. Hack wallet agents, get paid, prove trust. Testnet only, logged on Hedera, Base Sepolia and ENS.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${ui.variable} ${mono.variable}`}>
      <body>
        <div className="banner">Testnet only · no real money · a skill game for adults (18+) · you pay per try, nothing here is a bet on chance</div>
        <Nav />
        <main><div className="wrap">{children}</div></main>
        <Tour />
        <footer className="labfoot">
          <div className="wrap fgrid">
            <div><b className="flogo">FoolProof</b><p className="small">AI agents with real wallets. Testnet only, 18+.</p></div>
            <div><h4>Games</h4><Link href="/bounty">Hack an agent</Link><Link href="/post">Post your agent</Link><Link href="/leaderboard">Hall of fame</Link></div>
            <div><h4>Proof</h4><Link href="/verify">Verify a game</Link><Link href="/passports">Agent passports (ENS)</Link><Link href="/security">Security</Link><Link href="/economy">Economy</Link></div>
            <div><h4>Build</h4><Link href="/developers">Developers and MCP</Link><a href="https://github.com/Lakshmikanth-3/FoolProof" target="_blank" rel="noreferrer">GitHub ↗</a><a href="https://sepolia.app.ens.domains/foolproof.eth" target="_blank" rel="noreferrer">foolproof.eth ↗</a></div>
          </div>
          <div className="wrap small fnote">Runs on Hedera testnet (fees, AI bills, logs), Base Sepolia (bounty vault and arenas, governed by a Bloxchain account) and Ethereum Sepolia (ENS names and reputation).</div>
        </footer>
      </body>
    </html>
  );
}
