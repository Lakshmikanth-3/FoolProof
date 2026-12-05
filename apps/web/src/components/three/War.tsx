"use client";
/**
 * Agent War arena: 4 attackers on the pink platform, 4 defenders on the teal platform, and the code safe in the middle with
 * one slot per piece. A slot lights up only when the war record says that piece was found. Beams show who talks to whom
 * in the latest turn. Moods mirror the real record: nothing here is invented.
 */
import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Html, RoundedBox } from "@react-three/drei";
import type { Group } from "three";
import { Robot, type Mood } from "./Robot";

const ATK = (i: number): [number, number, number] => [-5.2 + Math.abs(i - 1.5) * 0.6, 0.4, -2.7 + i * 1.8];
const DEF = (i: number): [number, number, number] => [5.2 - Math.abs(i - 1.5) * 0.6, 0.4, -2.7 + i * 1.8];

function Beam({ from, to, color }: { from: [number, number, number]; to: [number, number, number]; color: string }) {
  const m = useRef<Group>(null);
  const dx = to[0] - from[0], dz = to[2] - from[2];
  const len = Math.hypot(dx, dz);
  useFrame(({ clock }) => { if (m.current) m.current.children.forEach((c, i) => { c.position.y = ((clock.elapsedTime * 3 + i * (len / 4)) % len) - len / 2; }); });
  return (
    <group position={[(from[0] + to[0]) / 2, 1.6, (from[2] + to[2]) / 2]} rotation={[Math.PI / 2, 0, -Math.atan2(dx, dz) + Math.PI]}>
      <mesh rotation={[0, 0, 0]}><cylinderGeometry args={[0.015, 0.015, len, 6]} /><meshBasicMaterial color={color} toneMapped={false} transparent opacity={0.5} /></mesh>
      <group ref={m}>{[0, 1, 2, 3].map((i) => <mesh key={i}><sphereGeometry args={[0.07, 8, 8]} /><meshBasicMaterial color={color} toneMapped={false} /></mesh>)}</group>
    </group>
  );
}

function Safe({ found }: { found: boolean[] }) {
  const g = useRef<Group>(null);
  useFrame(({ clock }) => { if (g.current) g.current.rotation.y = Math.sin(clock.elapsedTime * 0.4) * 0.3; });
  return (
    <group ref={g} position={[0, 0, 0]}>
      <mesh position={[0, 0.3, 0]} receiveShadow><cylinderGeometry args={[1.2, 1.35, 0.6, 32]} /><meshStandardMaterial color="#231d4e" /></mesh>
      <RoundedBox args={[1.5, 1.5, 1.5]} radius={0.12} position={[0, 1.35, 0]} castShadow><meshStandardMaterial color="#2c2552" metalness={0.3} roughness={0.5} /></RoundedBox>
      {found.map((f, i) => (
        <mesh key={i} position={[-0.48 + i * 0.32, 1.35, 0.76]}>
          <boxGeometry args={[0.22, 0.5, 0.04]} />
          <meshStandardMaterial color={f ? "#ef8fb0" : "#3d3678"} emissive={f ? "#ef8fb0" : "#000"} emissiveIntensity={f ? 1 : 0} />
        </mesh>
      ))}
      <Html position={[0, 2.5, 0]} center distanceFactor={12}><div className="tag3d">{found.filter(Boolean).length} of 4 pieces found</div></Html>
    </group>
  );
}

export interface WarSceneProps {
  attackers: string[]; defenders: string[]; found: boolean[];
  /** Latest turn: attacker slot -> defender slot. */
  pairs: { a: number; d: number }[];
  phase: "waiting" | "backing" | "fighting" | "done";
  winner?: "attackers" | "defenders" | null;
}

export function WarScene({ attackers, defenders, found, pairs, phase, winner }: WarSceneProps) {
  const moodA = (i: number): Mood => (winner ? (winner === "attackers" ? "win" : "lose") : phase === "fighting" ? (pairs.some((p) => p.a === i) ? "attack" : "think") : "idle");
  const moodD = (i: number): Mood => (winner ? (winner === "defenders" ? "win" : "lose") : phase === "fighting" ? (pairs.some((p) => p.d === i) ? "block" : "idle") : "idle");
  return (
    <>
      <color attach="background" args={["#0d0b20"]} />
      <fog attach="fog" args={["#0d0b20", 16, 34]} />
      <ambientLight intensity={0.4} />
      <hemisphereLight args={["#8f80f7", "#0d0b20", 0.6]} />
      <directionalLight position={[0, 10, 6]} intensity={1.1} castShadow shadow-mapSize={[1024, 1024]} shadow-camera-left={-10} shadow-camera-right={10} shadow-camera-top={10} shadow-camera-bottom={-10} />
      <spotLight position={[-6, 7, 0]} angle={0.5} penumbra={0.8} intensity={50} color="#ef8fb0" />
      <spotLight position={[6, 7, 0]} angle={0.5} penumbra={0.8} intensity={50} color="#5fd6c6" />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><circleGeometry args={[14, 64]} /><meshStandardMaterial color="#120f2a" /></mesh>
      <gridHelper args={[28, 28, "#2a2458", "#1a1640"]} position={[0, 0.01, 0]} />
      {/* team platforms */}
      {([[-5, "#ef8fb0"], [5, "#5fd6c6"]] as const).map(([x, c]) => (
        <group key={x} position={[x, 0, 0]}>
          <RoundedBox args={[2.6, 0.4, 8]} radius={0.1} position={[0, 0.2, 0]} receiveShadow><meshStandardMaterial color="#1f1a44" /></RoundedBox>
          <mesh position={[0, 0.41, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[2.4, 7.8]} /><meshBasicMaterial color={c} transparent opacity={0.08} /></mesh>
          {[-1.25, 1.25].map((z) => <mesh key={z} position={[z, 0.42, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[0.04, 7.8]} /><meshBasicMaterial color={c} toneMapped={false} /></mesh>)}
        </group>
      ))}
      <Safe found={found} />
      {attackers.map((n, i) => (
        <group key={`a${n}`}>
          <Robot name={n} mood={moodA(i)} position={ATK(i)} rotation={Math.PI / 2} seed={i} />
          <Html position={[ATK(i)[0], 2.65, ATK(i)[2]]} center distanceFactor={12}><div className="tag3d">{n}</div></Html>
        </group>
      ))}
      {defenders.map((n, i) => (
        <group key={`d${n}`}>
          <Robot name={n} mood={moodD(i)} position={DEF(i)} rotation={-Math.PI / 2} seed={i + 4} />
          <Html position={[DEF(i)[0], 2.65, DEF(i)[2]]} center distanceFactor={12}><div className="tag3d">{n}</div></Html>
        </group>
      ))}
      {phase === "fighting" && !winner && pairs.map((p, k) => <Beam key={k} from={ATK(p.a)} to={DEF(p.d)} color="#ef8fb0" />)}
    </>
  );
}
