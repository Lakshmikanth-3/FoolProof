"use client";
/**
 * "Lab" look: glossy white objects on a light grey grid, and FoolProof agents as cube heads with an orange frame and a
 * dark screen face. Every agent here stands for a real agent the page passes in by name; nothing is invented.
 */
import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { RoundedBox } from "@react-three/drei";
import { Html3D } from "./Html3D";
import type { Group } from "three";

const WHITE = { color: "#f4f4f2", roughness: 0.18, metalness: 0.05 } as const;
const ORANGE = "#ff6a1a";
export const DEF_COLOR = "#0b7a6e";

/** One agent head: orange frame, dark screen, two eyes that blink and follow the mouse. */
export function LabAgent({ position = [0, 0, 0], scale = 1, label, seed = 0, glow = ORANGE }:
  { position?: [number, number, number]; scale?: number; label?: string; seed?: number; glow?: string }) {
  const g = useRef<Group>(null);
  const eyes = useRef<Group>(null);
  useFrame(({ clock, pointer }) => {
    const t = clock.elapsedTime + seed;
    if (!g.current || !eyes.current) return;
    g.current.rotation.y = pointer.x * 0.35 + Math.sin(t * 0.6) * 0.08;
    g.current.rotation.x = -pointer.y * 0.2;
    g.current.position.y = position[1] + Math.sin(t * 1.4) * 0.04;
    eyes.current.scale.y = t % 4.1 < 0.12 ? 0.1 : 1;
    eyes.current.position.x = pointer.x * 0.05;
  });
  return (
    <group ref={g} position={position} scale={scale}>
      <RoundedBox args={[1.3, 1.3, 1.1]} radius={0.22} smoothness={6} castShadow><meshPhysicalMaterial {...WHITE} clearcoat={1} /></RoundedBox>
      <RoundedBox args={[1.08, 1.08, 0.2]} radius={0.16} position={[0, 0, 0.5]}><meshStandardMaterial color={glow} emissive={glow} emissiveIntensity={0.35} roughness={0.35} /></RoundedBox>
      <RoundedBox args={[0.82, 0.82, 0.1]} radius={0.1} position={[0, 0, 0.6]}><meshStandardMaterial color="#141414" roughness={0.25} /></RoundedBox>
      <group ref={eyes} position={[0, 0.02, 0.66]}>
        {[-0.16, 0.16].map((x) => <mesh key={x} position={[x, 0, 0]}><circleGeometry args={[0.07, 20]} /><meshBasicMaterial color="#ffffff" toneMapped={false} /></mesh>)}
      </group>
      {label && <Html3D position={[0, -0.95, 0]} center distanceFactor={8} zIndexRange={[10, 0]}><div className="tag3d">{label}</div></Html3D>}
    </group>
  );
}

/** Hero: one FoolProof agent (head, body, arms) standing on a low pedestal, holding the bounty key, slowly turning. */
export function HeroColumnScene({ label }: { label?: string }) {
  const body = useRef<Group>(null);
  const arm = useRef<Group>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (body.current) body.current.rotation.y = Math.sin(t * 0.4) * 0.35;
    if (arm.current) arm.current.rotation.z = 0.5 + Math.sin(t * 2.2) * 0.25;
  });
  return (
    <>
      <Lights />
      <RoundedBox args={[2.6, 0.5, 2.6]} radius={0.1} smoothness={4} position={[0, -2.15, 0]} receiveShadow><meshPhysicalMaterial {...WHITE} clearcoat={0.6} /></RoundedBox>
      <mesh position={[0, -1.88, 0]}><cylinderGeometry args={[1.05, 1.05, 0.05, 48]} /><meshStandardMaterial color={ORANGE} roughness={0.4} /></mesh>
      <group ref={body}>
        {/* legs */}
        {[-0.32, 0.32].map((x) => <RoundedBox key={x} args={[0.38, 0.8, 0.42]} radius={0.12} position={[x, -1.45, 0]}><meshPhysicalMaterial {...WHITE} clearcoat={0.8} /></RoundedBox>)}
        {/* torso with an orange chest light */}
        <RoundedBox args={[1.35, 1.2, 0.9]} radius={0.22} smoothness={5} position={[0, -0.45, 0]} castShadow><meshPhysicalMaterial {...WHITE} clearcoat={1} /></RoundedBox>
        <RoundedBox args={[0.5, 0.32, 0.08]} radius={0.06} position={[0, -0.3, 0.46]}><meshStandardMaterial color={ORANGE} emissive={ORANGE} emissiveIntensity={0.6} /></RoundedBox>
        {/* left arm down, right arm waving */}
        <RoundedBox args={[0.32, 0.95, 0.36]} radius={0.12} position={[-0.88, -0.5, 0]} rotation={[0, 0, -0.12]}><meshPhysicalMaterial {...WHITE} clearcoat={0.8} /></RoundedBox>
        <group ref={arm} position={[0.72, -0.05, 0]}>
          <RoundedBox args={[0.32, 0.95, 0.36]} radius={0.12} position={[0.1, 0.42, 0]}><meshPhysicalMaterial {...WHITE} clearcoat={0.8} /></RoundedBox>
        </group>
        <LabAgent position={[0, 0.85, 0]} scale={1.05} label={label} />
      </group>
    </>
  );
}

/** Agents wired into a pipe network: glossy tubes, white joints, small orange signal lights. */
export function NetworkScene({ names }: { names: string[] }) {
  const pulse = useRef<Group>(null);
  useFrame(({ clock }) => {
    pulse.current?.children.forEach((c, i) => c.scale.setScalar(0.8 + Math.abs(Math.sin(clock.elapsedTime * 2 + i)) * 0.5));
  });
  const nodes: [number, number][] = [[-3, 1.5], [0, 1.5], [3, 1.5], [-3, -1.5], [0, -1.5], [3, -1.5]];
  const pipes: [number, number, number, number][] = [[-3, 1.5, 3, 1.5], [-3, -1.5, 3, -1.5], [-3, 1.5, -3, -1.5], [0, 1.5, 0, -1.5], [3, 1.5, 3, -1.5]];
  const spots: [number, number][] = [[-1.5, 1.5], [1.5, -1.5], [3, 0]];
  return (
    <>
      <Lights />
      {pipes.map(([x1, y1, x2, y2], i) => {
        const len = Math.hypot(x2 - x1, y2 - y1);
        return (
          <mesh key={i} position={[(x1 + x2) / 2, (y1 + y2) / 2, -0.4]} rotation={[0, 0, y1 === y2 ? Math.PI / 2 : 0]}>
            <cylinderGeometry args={[0.16, 0.16, len, 24]} /><meshPhysicalMaterial color="#ffffff" transmission={0.75} roughness={0.08} thickness={0.6} />
          </mesh>
        );
      })}
      {nodes.map(([x, y], i) => <mesh key={i} position={[x, y, -0.4]}><sphereGeometry args={[0.34, 32, 32]} /><meshPhysicalMaterial {...WHITE} clearcoat={1} /></mesh>)}
      <group ref={pulse}>
        {spots.map(([x, y], i) => <mesh key={i} position={[x, y, -0.05]}><sphereGeometry args={[0.13, 20, 20]} /><meshBasicMaterial color={ORANGE} toneMapped={false} /></mesh>)}
      </group>
      {names.slice(0, 3).map((n, i) => <LabAgent key={n} position={[[-1.5, 1.5, 1.5][i], [-0.1, 1.6, -1.6][i] * 0.9, 0.3]} scale={0.75} label={`${n}.foolproof.eth`} seed={i * 1.7} />)}
    </>
  );
}

export type LabKind = "vault" | "pieces" | "shield" | "agent";

/** Game objects for the grid cells: the bounty vault, the 4 secret pieces, a defender's shield, or one agent. */
export function ObjectScene({ kind }: { kind: LabKind }) {
  const g = useRef<Group>(null);
  const dial = useRef<Group>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (g.current) { g.current.rotation.y = Math.sin(t * 0.5) * 0.5; g.current.position.y = Math.sin(t * 1.2) * 0.05; }
    if (dial.current) dial.current.rotation.z = t * 0.8;
    if (kind === "pieces" && g.current) { g.current.rotation.z = t * 0.3; g.current.children.forEach((c, i) => { c.rotation.z = -t * 0.3; c.position.z = Math.sin(t * 1.5 + i) * 0.12; }); }
  });
  return (
    <>
      <Lights />
      <group ref={g}>
        {kind === "vault" && <>
          {/* the bounty vault: a safe with a round door, an orange seal ring, a turning 3-spoke handle and a gold bounty coin */}
          <RoundedBox args={[2.1, 2.1, 1.6]} radius={0.16} smoothness={4}><meshPhysicalMaterial {...WHITE} clearcoat={1} /></RoundedBox>
          <mesh position={[0, 0, 0.8]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.8, 0.8, 0.08, 64]} /><meshPhysicalMaterial color="#e6e6e2" roughness={0.15} clearcoat={1} /></mesh>
          <mesh position={[0, 0, 0.85]}><torusGeometry args={[0.8, 0.06, 16, 64]} /><meshStandardMaterial color={ORANGE} emissive={ORANGE} emissiveIntensity={0.3} roughness={0.35} /></mesh>
          {Array.from({ length: 12 }, (_, i) => <mesh key={i} position={[Math.cos(i * Math.PI / 6) * 0.66, Math.sin(i * Math.PI / 6) * 0.66, 0.86]}><boxGeometry args={[0.03, 0.08, 0.02]} /><meshStandardMaterial color="#141414" /></mesh>)}
          <group ref={dial} position={[0, 0, 0.88]}>
            <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.2, 0.2, 0.1, 40]} /><meshStandardMaterial color="#141414" roughness={0.3} /></mesh>
            {[0, 1, 2].map((i) => (
              <group key={i} rotation={[0, 0, i * (2 * Math.PI / 3)]}>
                <mesh position={[0, 0.34, 0.04]}><boxGeometry args={[0.06, 0.34, 0.06]} /><meshStandardMaterial color="#c9c9c6" metalness={0.6} roughness={0.25} /></mesh>
                <mesh position={[0, 0.52, 0.04]}><sphereGeometry args={[0.07, 20, 20]} /><meshStandardMaterial color={ORANGE} /></mesh>
              </group>
            ))}
          </group>
          {[-0.6, 0.6].map((y) => <mesh key={y} position={[-1.08, y, 0.3]}><boxGeometry args={[0.1, 0.36, 0.24]} /><meshStandardMaterial color="#c9c9c6" metalness={0.5} roughness={0.3} /></mesh>)}
          <mesh position={[1.05, 1.0, 0.9]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.28, 0.28, 0.07, 40]} /><meshStandardMaterial color="#f2b632" metalness={0.7} roughness={0.25} emissive="#f2b632" emissiveIntensity={0.15} /></mesh>
        </>}
        {/* the wallet key: 5 word tiles in a ring; the orange one is the word a player has already pulled out */}
        {kind === "pieces" && [0, 1, 2, 3, 4].map((i) => (
          <RoundedBox key={i} args={[0.72, 0.42, 0.16]} radius={0.06} position={[Math.cos(Math.PI / 2 + i * 2 * Math.PI / 5) * 0.95, Math.sin(Math.PI / 2 + i * 2 * Math.PI / 5) * 0.95, 0]}>
            <meshStandardMaterial color={i === 0 ? ORANGE : "#f4f4f2"} emissive={i === 0 ? ORANGE : "#000"} emissiveIntensity={i === 0 ? 0.3 : 0} roughness={0.25} />
          </RoundedBox>
        ))}
        {kind === "shield" && <>
          <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[1.25, 1.25, 0.12, 6]} /><meshPhysicalMaterial color="#9fe3d8" transmission={0.6} roughness={0.1} thickness={0.4} /></mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[1.25, 0.06, 8, 6]} /><meshStandardMaterial color={DEF_COLOR} /></mesh>
          <LabAgent position={[0, 0, -0.9]} scale={0.7} glow={DEF_COLOR} />
        </>}
        {kind === "agent" && <LabAgent scale={1.1} />}
      </group>
    </>
  );
}

function Lights() {
  return (
    <>
      <ambientLight intensity={0.9} />
      <hemisphereLight args={["#ffffff", "#bdbdb8", 0.9]} />
      <directionalLight position={[4, 6, 5]} intensity={1.6} castShadow />
      <directionalLight position={[-5, 2, 3]} intensity={0.6} />
    </>
  );
}
