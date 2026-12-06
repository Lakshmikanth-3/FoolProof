"use client";
/** The other rooms of the FoolProof universe. Each has its own layout, camera, props and motion. Values shown come from props the page reads live. */
import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { RoundedBox } from "@react-three/drei";
import { Html3D } from "./Html3D";
import type { Group, Mesh } from "three";
import { Robot } from "./Robot";
import { Floor, LedWall, StudioLights, TripodCamera, Vault } from "./Props";
import { Stage } from "./Stage";

const Label = ({ p, children }: { p: [number, number, number]; children: React.ReactNode }) => (
  <Html3D position={p} center distanceFactor={10} zIndexRange={[10, 0]}><div className="tag3d">{children}</div></Html3D>
);

/* ---------- Money factory: a coin rides a belt and splits into three bins (illustrative), the guard pays the AI relay ---------- */
function Coin({ path, speed, offset }: { path: [number, number, number][]; speed: number; offset: number }) {
  const m = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    if (!m.current) return;
    const u = ((clock.elapsedTime * speed + offset) % 1) * (path.length - 1);
    const i = Math.floor(u), f = u - i, a = path[i], b = path[Math.min(i + 1, path.length - 1)];
    m.current.position.set(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f);
    m.current.rotation.y = clock.elapsedTime * 4;
  });
  return <mesh ref={m} castShadow><cylinderGeometry args={[0.18, 0.18, 0.06, 20]} /><meshStandardMaterial color="#FFE28C" metalness={0.25} roughness={0.35} emissive="#c99a2e" emissiveIntensity={0.25} /></mesh>;
}
function Bin({ x, color, label, h }: { x: number; color: string; label: string; h: number }) {
  return (
    <group position={[x, 0, -1]}>
      <RoundedBox args={[1.4, 1.2, 1.4]} radius={0.1} position={[0, 0.6, 0]} castShadow><meshStandardMaterial color={color} /></RoundedBox>
      <mesh position={[0, 1.2 + h / 2, 0]}><cylinderGeometry args={[0.45, 0.45, h, 24]} /><meshStandardMaterial color="#FFE28C" metalness={0.25} roughness={0.35} emissive="#c99a2e" emissiveIntensity={0.25} /></mesh>
      <Label p={[0, 2.6 + h, 0]}>{label}</Label>
    </group>
  );
}
export function FactoryScene({ split }: { split: { pool: number; agent: number; house: number } }) {
  const start: [number, number, number] = [-6, 1.4, 2.5];
  const hub: [number, number, number] = [0, 1.4, 1.5];
  return (
    <Stage shot={{ pos: [0, 5.5, 11], look: [0, 1, 0] }} label="Money factory: a fee splits into bounty, agent and house bins" fallback={<p>Fee split: bounty {split.pool / 100}%, guard {split.agent / 100}%, house {split.house / 100}%.</p>} height={440}>
      <StudioLights /><Floor />
      <mesh position={[-3, 0.6, 2]} rotation={[0, 0.15, 0]} receiveShadow><boxGeometry args={[6.4, 0.25, 0.9]} /><meshStandardMaterial color="#211A70" /></mesh>
      <Bin x={-3.2} color="#FFE28C" label={`Bounty ${split.pool / 100}%`} h={split.pool / 4000} />
      <Bin x={0} color="#92EAF3" label={`Agent ${split.agent / 100}%`} h={split.agent / 4000} />
      <Bin x={3.2} color="#FF86D5" label={`House ${split.house / 100}%`} h={split.house / 4000} />
      {[0, 0.33, 0.66].map((o) => <Coin key={o} path={[start, hub, [-3.2, 1.4, -1]]} speed={0.25} offset={o} />)}
      {[0.1, 0.45].map((o) => <Coin key={o} path={[start, hub, [0, 1.4, -1]]} speed={0.25} offset={o} />)}
      <Coin path={[start, hub, [3.2, 1.4, -1]]} speed={0.25} offset={0.8} />
      {/* the guard pays the AI relay from its own bin */}
      <Coin path={[[0, 1.6, -1], [3.5, 1.6, 2.5], [6, 1.4, 2.5]]} speed={0.18} offset={0.2} />
      <Robot name="iron" label="agent pays its own AI" mood="talk" position={[4.2, 0, 3.6]} rotation={-0.6} />
      <RoundedBox args={[1.2, 1.6, 1]} radius={0.1} position={[6.2, 0.8, 2.5]} castShadow><meshStandardMaterial color="#8DE6BD" /></RoundedBox>
      <Label p={[6.2, 2.1, 2.5]}>AI relay (x402)</Label>
      <Robot name="host" label="fee in" mood="wave" position={[-6.4, 0, 3.6]} rotation={0.6} seed={2} />
    </Stage>
  );
}

/* ---------- Passport office: a robot at a desk, its ENS passport floats above ---------- */
export function PassportScene({ name, lines }: { name: string; lines: string[] }) {
  return (
    <Stage shot={{ pos: [0.5, 3.4, 8], look: [0, 1.8, 0] }} label={`Passport office: ${name}`} fallback={<p>{name}</p>} height={420}>
      <StudioLights /><Floor />
      <LedWall radius={8} cols={16} arc={1.1} />
      <RoundedBox args={[3.4, 1.1, 1.2]} radius={0.1} position={[1.4, 0.55, -0.4]} castShadow><meshStandardMaterial color="#F1EDFF" /></RoundedBox>
      <RoundedBox args={[1, 0.7, 0.08]} radius={0.04} position={[2.3, 1.5, -0.6]} rotation={[-0.2, -0.3, 0]}><meshStandardMaterial color="#211A70" /></RoundedBox>
      <Robot name="host" label="registrar" mood="talk" position={[2.4, 0, -1.6]} rotation={-0.3} seed={3} />
      <Robot name={name} label={`${name}.foolproof.eth`} mood="wave" position={[-1.8, 0, 1]} rotation={0.4} />
      <PassportCard lines={[`${name}.foolproof.eth`, ...lines]} />
      <TripodCamera position={[-5.5, 0, 2]} color="#2dc3d6" />
    </Stage>
  );
}
function PassportCard({ lines }: { lines: string[] }) {
  const groupRef = useRef<Group>(null);
  useFrame(({ clock }) => { if (groupRef.current) { groupRef.current.position.y = 3 + Math.sin(clock.elapsedTime * 1.5) * 0.1; groupRef.current.rotation.y = Math.sin(clock.elapsedTime * 0.6) * 0.25; } });
  return (
    <group ref={groupRef} position={[0, 3, 0.6]}>
      <RoundedBox args={[2.2, 1.4, 0.06]} radius={0.06}><meshStandardMaterial color="#5141E8" /></RoundedBox>
      <Html3D position={[0, 0, 0.05]} transform distanceFactor={2.6} zIndexRange={[10, 0]}>
        <div className="passport">{lines.slice(0, 5).map((l, i) => <div key={i} className={i === 0 ? "pp-name" : "pp-line"}>{l}</div>)}</div>
      </Html3D>
    </group>
  );
}

/* ---------- Security checkpoint: a barrier with three states, from recorded on-chain outcomes ---------- */
export type Gate = "allowed" | "blocked" | "held";
function Barrier({ state, color }: { state: Gate; color: string }) {
  const bar = useRef<Group>(null);
  useFrame(() => {
    if (!bar.current) return;
    const target = state === "allowed" ? -1.3 : 0;
    bar.current.rotation.z += (target - bar.current.rotation.z) * 0.08;
  });
  return (
    <group ref={bar} position={[-0.8, 1.6, 0]}>
      <mesh position={[1.8, 0, 0]} rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[0.1, 0.1, 3.6, 12]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.4} /></mesh>
    </group>
  );
}
export function CheckpointScene({ state }: { state: Gate }) {
  const color = state === "allowed" ? "#22c55e" : state === "blocked" ? "#E55069" : "#f5b942";
  return (
    <Stage shot={{ pos: [1.5, 3.5, 9], look: [0.5, 1.4, 0] }} label={`Security checkpoint: ${state}`} fallback={<p>Checkpoint state: {state}</p>} height={420}>
      <StudioLights /><Floor />
      <Vault position={[4.2, 0, -1.6]} />
      <RoundedBox args={[0.6, 2.2, 0.6]} radius={0.08} position={[-0.8, 1.1, 0]} castShadow><meshStandardMaterial color="#e6e3f2" /></RoundedBox>
      <Barrier state={state} color={color} />
      <mesh position={[-0.8, 2.45, 0]}><sphereGeometry args={[0.22, 20, 20]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.2} /></mesh>
      {state === "held" && <mesh position={[1.1, 2.4, 0]}><torusGeometry args={[0.28, 0.08, 10, 30, Math.PI]} /><meshStandardMaterial color="#f5b942" metalness={0.8} /></mesh>}
      <Robot name="wall" label="security robot" mood={state === "blocked" ? "block" : state === "allowed" ? "wave" : "think"} position={[-2.4, 0, 0.6]} rotation={0.5} />
      <Robot name="shadow" label="AI agent request" mood={state === "blocked" ? "lose" : state === "allowed" ? "win" : "idle"} position={[1.4, 0, 2.2]} rotation={-2.6} seed={2} />
    </Stage>
  );
}

/* ---------- Proof lab: a detective robot at a holo screen; the stamp appears only if every check passed ---------- */
function Stamp({ status, c }: { status: "pass" | "fail"; c: string }) {
  const stamp = useRef<Group>(null);
  useFrame(({ clock }) => { if (stamp.current) stamp.current.rotation.y = Math.sin(clock.elapsedTime) * 0.3; });
  return (
    <group ref={stamp} position={[0.8, 2.2, -0.8]}>
      <mesh><torusGeometry args={[0.6, 0.09, 12, 40]} /><meshStandardMaterial color={c} emissive={c} emissiveIntensity={0.8} /></mesh>
      <Html3D center distanceFactor={8}><div className="stamp" style={{ color: c, borderColor: c }}>{status === "pass" ? "VERIFIED" : "CHECK FAILED"}</div></Html3D>
    </group>
  );
}
export function LabScene({ status }: { status: "idle" | "checking" | "pass" | "fail" }) {
  const c = status === "pass" ? "#22c55e" : status === "fail" ? "#E55069" : "#92EAF3";
  return (
    <Stage shot={{ pos: [0, 3.2, 8], look: [0, 1.8, 0] }} label={`Proof lab: ${status}`} fallback={<p>Verification: {status}</p>} height={360}>
      <StudioLights /><Floor />
      <RoundedBox args={[4, 2.2, 0.1]} radius={0.06} position={[0.8, 2.2, -1]}><meshStandardMaterial color="#92EAF3" transparent opacity={0.35} emissive="#92EAF3" emissiveIntensity={0.3} /></RoundedBox>
      <RoundedBox args={[2.6, 0.9, 1.1]} radius={0.08} position={[0.8, 0.45, 0]} castShadow><meshStandardMaterial color="#211A70" /></RoundedBox>
      <Robot name="mute" label="detective" mood={status === "checking" ? "think" : status === "pass" ? "win" : status === "fail" ? "lose" : "idle"} position={[-1.8, 0, 0.8]} rotation={0.4} />
      {(status === "pass" || status === "fail") && <Stamp status={status} c={c} />}
    </Stage>
  );
}

/* ---------- Hall of fame: up to three real leaders on podiums ---------- */
export function PodiumScene({ top }: { top: { name: string; label: string }[] }) {
  const spots: [number, number, string][] = [[0, 1.2, "#FFE28C"], [-2.2, 0.8, "#d9dde8"], [2.2, 0.5, "#e0a37a"]];
  return (
    <Stage shot={{ pos: [0, 3.6, 9], look: [0, 1.8, 0] }} label={`Hall of fame: ${top.map((t) => t.name).join(", ")}`} fallback={<p>{top.map((t) => t.name).join(", ")}</p>} height={420}>
      <StudioLights /><Floor /><LedWall radius={8} cols={20} arc={1.3} />
      {top.slice(0, 3).map((t, i) => (
        <group key={t.name}>
          <RoundedBox args={[1.8, spots[i][1], 1.6]} radius={0.08} position={[spots[i][0], spots[i][1] / 2, 0]} castShadow receiveShadow><meshStandardMaterial color={spots[i][2]} metalness={0.4} roughness={0.35} /></RoundedBox>
          <Robot name={t.name} label={t.label} mood={i === 0 ? "win" : "wave"} position={[spots[i][0], spots[i][1], 0]} seed={i} />
        </group>
      ))}
    </Stage>
  );
}

/* ---------- Developer studio: a robot at a desk, Claude Code on one screen, FoolProof on the other ---------- */
export function DevStudioScene() {
  return (
    <Stage shot={{ pos: [2.5, 3.4, 7], look: [0, 1.6, 0] }} label="Developer studio: Claude Code on one screen, FoolProof on the other" fallback={<p>Claude Code and FoolProof side by side.</p>} height={400}>
      <StudioLights /><Floor />
      <RoundedBox args={[4, 0.15, 1.6]} radius={0.04} position={[0, 1.1, -0.6]} castShadow><meshStandardMaterial color="#F1EDFF" /></RoundedBox>
      {[-1, 1].map((x) => <mesh key={x} position={[x * 1.7, 0.55, -0.6]}><boxGeometry args={[0.12, 1.1, 1.4]} /><meshStandardMaterial color="#d0cbe6" /></mesh>)}
      {([[-0.95, "#14112e", "Claude Code: working…"], [0.95, "#5141E8", "FoolProof: your turn"]] as const).map(([x, c, t]) => (
        <group key={x} position={[x, 1.85, -1]} rotation={[0, -x * 0.25, 0]}>
          <RoundedBox args={[1.7, 1.05, 0.08]} radius={0.04}><meshStandardMaterial color={c} emissive={c} emissiveIntensity={0.25} /></RoundedBox>
          <Html3D position={[0, 0, 0.06]} transform distanceFactor={2.4}><div className="screen3d">{t}</div></Html3D>
        </group>
      ))}
      <Robot name="host" label="you" mood="think" position={[0, 0, 0.9]} rotation={Math.PI} />
    </Stage>
  );
}

/* ---------- Treasure room: one chest per network, kept apart ---------- */
export function TreasureScene({ hedera, base }: { hedera: string; base: string }) {
  return (
    <Stage shot={{ pos: [0, 3.4, 8.5], look: [0, 1.4, 0] }} label={`Treasure room: Hedera ${hedera}, Base Sepolia ${base}`} fallback={<p>Hedera {hedera} · Base Sepolia {base}</p>} height={380}>
      <StudioLights /><Floor />
      <Vault position={[-2.4, 0, 0]} />
      <Vault position={[2.4, 0, 0]} />
      <Label p={[-2.4, 2.5, 0]}>Hedera testnet · {hedera}</Label>
      <Label p={[2.4, 2.5, 0]}>Base Sepolia · {base}</Label>
      <Robot name="host" label="your helper" mood="wave" position={[0, 0, 1.4]} />
    </Stage>
  );
}
