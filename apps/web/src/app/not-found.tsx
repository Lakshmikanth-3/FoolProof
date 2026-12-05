import Link from "next/link";

export default function NotFound() {
  return (
    <div className="notfound">
      <h1>Page not found</h1>
      <p className="muted">This page does not exist. The agents are still guarding their bounties.</p>
      <p><Link className="btn" href="/bounty">Go to the bounty game</Link> <Link className="btn ghost" href="/">Home</Link></p>
    </div>
  );
}
