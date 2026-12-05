import Link from "next/link";
import type { ReactNode } from "react";
import { short } from "@/lib/format";
import { ChevronDown } from "lucide-react";
import { Settings } from "./Chrome";
import { WalletChip } from "./WalletChip";

export function Stat({ value, label }: { value: ReactNode; label: string }) {
  return (
    <div className="card stat">
      <div className="v">{value}</div>
      <div className="l">{label}</div>
    </div>
  );
}

export function Chip({ children, tone }: { children: ReactNode; tone?: "live" | "bad" | "warn" }) {
  return <span className={`chip${tone ? ` ${tone}` : ""}`}>{children}</span>;
}

/** A hash or id shortened for reading, linked to its source when a URL is given. */
export function Hash({ value, href }: { value: string; href?: string }) {
  const el = <code className="mono" title={value}>{short(value)}</code>;
  return href ? <a href={href} target="_blank" rel="noreferrer">{el}</a> : el;
}

export function ExtLink({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} target="_blank" rel="noreferrer">{children}</a>;
}

export function ErrorBox({ error }: { error: unknown }) {
  return (
    <div className="err" role="alert">
      <strong>Could not load live data.</strong>
      <div className="small">{error instanceof Error ? error.message : String(error)}</div>
    </div>
  );
}

export function Nav() {
  const more: [string, string][] = [["/me", "My agents"], ["/passports", "Agent passports (ENS)"], ["/mode2", "Classic duels (1 vs 1)"], ["/economy", "Economy"], ["/security", "Security"], ["/verify", "Verify a game"], ["/developers", "Developers"], ["/demo", "Judge tour"]];
  return (
    <header className="nav">
      <div className="wrap">
        <Link href="/" className="brand"><span className="logo" aria-hidden><i /><i /></span>FoolProof</Link>
        <nav className="navlinks" aria-label="Main">
          <Link href="/bounty" className="link">Bounty game</Link>
          <Link href="/war" className="link">Agent war</Link>
          <Link href="/leaderboard" className="link">Hall of fame</Link>
          <Link href="/post" className="link">Post your agent</Link>
          <details className="more">
            <summary>More <ChevronDown size={14} aria-hidden /></summary>
            <div className="menu">{more.map(([href, label]) => <Link key={href} href={href}>{label}</Link>)}</div>
          </details>
        </nav>
        <div className="navright">
          <WalletChip />
          <Settings />
          <Link href="/play" className="btn navcta">Start game</Link>
        </div>
      </div>
    </header>
  );
}
