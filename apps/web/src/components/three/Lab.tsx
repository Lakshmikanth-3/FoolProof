"use client";
/**
 * "Lab" look: glossy white objects on a light grey grid, and FoolProof agents as cube heads with an orange frame and a
 * dark screen face. Every agent here stands for a real agent the page passes in by name; nothing is invented.
 */
import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Html, RoundedBox } from "@react-three/drei";
import type { Group } from "three";

const WHITE = { color: "#f4f4f2", roughness: 0.18, metalness: 0.05 } as const;
const ORANGE = "#ff6a1a";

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
      {label && <Html position={[0, -0.95, 0]} center distanceFactor={8} zIndexRange={[10, 0]}><div className="tag3d">{label}</div></Html>}
    </group>
  );
}

/** Hero: an agent on a tall glossy white column, slowly turning. */
export function HeroColumnScene({ label }: { label?: string }) {
  const col = useRef<Group>(null);
  useFrame(({ clock }) => { if (col.current) col.current.rotation.y = clock.elapsedTime * 0.15; });
  return (
    <>
      <Lights />
      <group ref={col}>
        {[0, 1, 2].map((i) => (
          <group key={i} position={[0, -2.6 + i * 1.35, 0]}>
            <RoundedBox args={[1.7, 1.2, 1.7]} radius={0.12} smoothness={4} receiveShadow castShadow><meshPhysicalMaterial {...WHITE} clearcoat={0.6} /></RoundedBox>
            <mesh position={[0, 0.62, 0]}><cylinderGeometry args={[0.6, 0.6, 0.08, 40]} /><meshPhysicalMaterial color="#e8e8e6" transmission={0.6} roughness={0.1} thickness={0.5} /></mesh>
          </group>
        ))}
      </group>
      <LabAgent position={[0, 1.35, 0]} scale={1.05} label={label} />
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

/** Small glossy objects for the grid cells: a jack, three spheres, or a glass orb. */
export function ObjectScene({ kind }: { kind: "jack" | "spheres" | "orb" }) {
  const g = useRef<Group>(null);
  useFrame(({ clock }) => { if (g.current) { g.current.rotation.y = clock.elapsedTime * 0.4; g.current.rotation.x = Math.sin(clock.elapsedTime * 0.3) * 0.3; } });
  return (
    <>
      <Lights />
      <group ref={g}>
        {kind === "jack" && [[0, 0, 0], [0, 0, Math.PI / 2], [Math.PI / 2, 0, 0]].map((r, i) => (
          <group key={i} rotation={r as [number, number, number]}>
            {[-0.75, 0.75].map((y) => (
              <group key={y} position={[0, y, 0]}>
                <mesh><cylinderGeometry args={[0.34, 0.34, 0.9, 32]} /><meshPhysicalMaterial {...WHITE} clearcoat={1} /></mesh>
                <mesh position={[0, y > 0 ? 0.46 : -0.46, 0]}><cylinderGeometry args={[0.16, 0.16, 0.04, 24]} /><meshStandardMaterial color="#c9c9c6" /></mesh>
              </group>
            ))}
          </group>
        ))}
        {kind === "spheres" && ([[-0.55, -0.3, 0], [0.55, -0.3, 0], [0, 0.6, 0]] as const).map((p, i) => <mesh key={i} position={p as unknown as [number, number, number]}><sphereGeometry args={[0.62, 40, 40]} /><meshPhysicalMaterial {...WHITE} clearcoat={1} /></mesh>)}
        {kind === "orb" && <>
          <mesh><sphereGeometry args={[1, 48, 48]} /><meshPhysicalMaterial color="#ffffff" transmission={0.9} roughness={0.05} thickness={1.2} /></mesh>
          <mesh><sphereGeometry args={[0.55, 40, 40]} /><meshPhysicalMaterial {...WHITE} clearcoat={1} /></mesh>
        </>}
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
