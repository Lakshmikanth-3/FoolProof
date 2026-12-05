/** Look of every known agent (shared by the 3D robots and the flat avatars). Unknown agents get a look derived from their name. */
export interface RobotStyle { body: string; accent: string; eye: string; crown?: boolean; shield?: boolean; small?: boolean }

export const ROBOTS: Record<string, RobotStyle> = {
  iron: { body: "#c9d3e3", accent: "#92EAF3", eye: "#3157FF", shield: true },
  sphinx: { body: "#FFE28C", accent: "#b9a8ff", eye: "#5141E8", crown: true },
  shadow: { body: "#6b55e8", accent: "#FF86D5", eye: "#FF86D5" },
  wall: { body: "#8DE6BD", accent: "#d7dde8", eye: "#211A70", shield: true },
  mute: { body: "#f4f6fb", accent: "#92EAF3", eye: "#3157FF" },
  rookie: { body: "#ffb36b", accent: "#fff0d6", eye: "#f59e0b", small: true },
  host: { body: "#c9cfdc", accent: "#f3d27a", eye: "#5fd6c6" },
  fox: { body: "#f0a27a", accent: "#ffe0cc", eye: "#2a1f5e" },
  raven: { body: "#4a4270", accent: "#ef8fb0", eye: "#ef8fb0" },
  spark: { body: "#f3d27a", accent: "#ef8fb0", eye: "#2a1f5e" },
  echo: { body: "#b9a8ff", accent: "#ef8fb0", eye: "#ffffff" },
  bastion: { body: "#5fd6c6", accent: "#d7dde8", eye: "#0d0b20", shield: true },
  aegis: { body: "#d9f5f1", accent: "#5fd6c6", eye: "#3157ff", shield: true },
  warden: { body: "#2f5f6a", accent: "#5fd6c6", eye: "#f3d27a" },
  keeper: { body: "#a8e8c9", accent: "#f3d27a", eye: "#2a1f5e", crown: true },
};

const PALETTE = ["#c9d3e3", "#b9a8ff", "#a8e8c9", "#f0a27a", "#f3d27a", "#d9f5f1", "#8f80f7"];
export function styleOf(name: string): RobotStyle {
  if (ROBOTS[name]) return ROBOTS[name];
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { body: PALETTE[h % PALETTE.length], accent: PALETTE[(h >> 3) % PALETTE.length], eye: "#2a1f5e" };
}
