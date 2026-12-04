import Link from "next/link";
import type { ReactNode } from "react";
import { short } from "@/lib/format";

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
  const links: [string, string][] = [["/mode1", "Mode 1"], ["/mode2", "Mode 2"], ["/leaderboard", "Leaderboard"], ["/ledger", "Ledger"], ["/verify", "Verify"]];
  return (
    <header className="nav">
      <div className="wrap">
        <Link href="/" className="brand">FoolProof</Link>
        {links.map(([href, label]) => <Link key={href} href={href} className="link">{label}</Link>)}
      </div>
    </header>
  );
}
