/**
 * Flat agent portrait in the lab look (the same face as the 3D agents): white rounded head, orange frame, dark screen,
 * two eyes. The eyes follow the mood; nothing else changes per agent, so a name never implies a look it did not earn.
 */
export function Avatar({ name, size = 96, mood = "idle" }: { name: string; size?: number; mood?: "idle" | "win" | "lose" }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={`${name} agent`}>
      <ellipse cx="50" cy="94" rx="30" ry="4" fill="#000" opacity="0.12" />
      <rect x="10" y="10" width="80" height="78" rx="18" fill="#f6f6f4" stroke="#d2d2cd" strokeWidth="1.5" />
      <rect x="18" y="17" width="64" height="64" rx="13" fill="#ff6a1a" />
      <rect x="26" y="25" width="48" height="48" rx="8" fill="#141414" />
      {mood === "win"
        ? <><path d="M36 50 q6 -9 12 0" stroke="#fff" strokeWidth="4" fill="none" strokeLinecap="round" /><path d="M52 50 q6 -9 12 0" stroke="#fff" strokeWidth="4" fill="none" strokeLinecap="round" /></>
        : mood === "lose"
          ? <><rect x="36" y="49" width="11" height="3" fill="#fff" /><rect x="53" y="49" width="11" height="3" fill="#fff" /></>
          : <><circle cx="41" cy="49" r="4.5" fill="#fff" /><circle cx="59" cy="49" r="4.5" fill="#fff" /></>}
    </svg>
  );
}
