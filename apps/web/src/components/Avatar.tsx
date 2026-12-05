/** Flat robot portrait drawn from the agent's look (same colours as its 3D robot). Light enough for many cards on one page. */
import { styleOf } from "@/lib/robots";

export function Avatar({ name, size = 96, mood = "idle" }: { name: string; size?: number; mood?: "idle" | "win" | "lose" }) {
  const s = styleOf(name);
  const eyeY = mood === "lose" ? 50 : 46;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={`${name} robot`}>
      <defs>
        <radialGradient id={`g-${name}`} cx="50%" cy="35%" r="70%"><stop offset="0%" stopColor="#ffffff" stopOpacity="0.35" /><stop offset="100%" stopColor="#ffffff" stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse cx="50" cy="93" rx="26" ry="4" fill="#000" opacity="0.35" />
      {/* antenna */}
      <line x1="50" y1="14" x2="50" y2="24" stroke={s.accent} strokeWidth="3" strokeLinecap="round" />
      <circle cx="50" cy="12" r="4" fill={s.accent} />
      {s.crown && <path d="M36 22 L40 14 L45 20 L50 12 L55 20 L60 14 L64 22 Z" fill="#f3d27a" />}
      {/* head */}
      <rect x="24" y="22" width="52" height="40" rx="13" fill={s.body} />
      <rect x="24" y="22" width="52" height="40" rx="13" fill={`url(#g-${name})`} />
      <rect x="31" y="34" width="38" height="18" rx="8" fill="#0d0b20" opacity="0.85" />
      {mood === "win"
        ? <><path d={`M37 ${eyeY + 2} q5 -7 10 0`} stroke={s.accent} strokeWidth="3" fill="none" strokeLinecap="round" /><path d={`M53 ${eyeY + 2} q5 -7 10 0`} stroke={s.accent} strokeWidth="3" fill="none" strokeLinecap="round" /></>
        : <><rect x="38" y={eyeY - 4} width="8" height="7" rx="2" fill={s.accent} /><rect x="54" y={eyeY - 4} width="8" height="7" rx="2" fill={s.accent} /></>}
      {/* body */}
      <rect x="30" y="64" width="40" height="24" rx="9" fill={s.body} />
      <circle cx="50" cy="75" r="5" fill={s.accent} />
      {s.shield && <path d="M74 66 l10 3 v8 c0 6 -5 9 -10 11 c-5 -2 -10 -5 -10 -11 v-8 z" fill="#5fd6c6" stroke="#0d0b20" strokeWidth="1.5" />}
    </svg>
  );
}
