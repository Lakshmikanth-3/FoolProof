"use client";
/**
 * Agent War arena (lab look). Attackers stand on the left, defenders on the right, face to face in duel lanes. In a live
 * turn each attacker fires bolts at the defender it is talking to and that defender raises its shield. Every defender
 * carries its piece of the secret above its head; a piece the war record marks as found flies over to the attackers'
 * vault. Moods and pieces only mirror the real war record passed in: nothing here is invented.
 */
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Html, RoundedBox } from "@react-three/drei";
import { Vector3, type Group, type Mesh } from "three";
import { DEF_COLOR } from "./Lab";

const ATK_COLOR = "#ff6a1a";
const WHITE = { color: "#f4f4f2", roughness: 0.2, metalness: 0.05 } as const;
const LANE = (i: number) => -2.85 + i * 1.9;
const ATK = (i: number) => new Vector3(-3.3, 0, LANE(i));
const DEF = (i: number) => new Vector3(3.3, 0, LANE(i));

type Mood = "idle" | "attack" | "block" | "win" | "lose";

/** A full lab agent: white body, cube head with team-coloured frame and screen face, two arms. */
function Fighter({ pos, facing, color, mood, seed, label, hit }: { pos: Vector3; facing: number; color: string; mood: Mood; seed: number; label: string; hit?: boolean }) {
  const root = useRef<Group>(null);
  const armF = useRef<Group>(null);
  const armB = useRef<Group>(null);
  const eyes = useRef<Group>(null);
  const shield = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime + seed;
    if (!root.current || !armF.current || !armB.current || !eyes.current) return;
    root.current.position.y = mood === "win" ? Math.abs(Math.sin(t * 5)) * 0.45 : Math.sin(t * 2) * 0.03;
    root.current.rotation.z = mood === "lose" ? 0.12 : 0;
    eyes.current.scale.y = mood === "lose" ? 0.25 : t % 3.9 < 0.12 ? 0.1 : 1;
    // arms: punch forward when attacking, guard up when blocking, cheer when winning
    const punch = mood === "attack" ? Math.max(0, Math.sin(t * 6)) : 0;
    armF.current.rotation.set(mood === "block" ? -1.45 : mood === "win" ? 0 : -0.25 - punch * 1.25, 0, mood === "win" ? 2.6 : 0.15);
    armB.current.rotation.set(mood === "block" ? -1.45 : -0.15, 0, mood === "win" ? -2.6 : -0.15);
    if (shield.current) {
      const on = mood === "block" ? 1 : 0;
      const flash = hit ? 1 + Math.max(0, Math.sin(t * 6 - 1.2)) * 0.25 : 1;
      shield.current.scale.setScalar(Math.max(0.001, on * flash));
    }
  });
  return (
    <group position={pos} rotation={[0, facing, 0]}>
      <group ref={root}>
        {/* legs and body */}
        {[-0.24, 0.24].map((x) => <mesh key={x} position={[x, 0.4, 0]} castShadow><cylinderGeometry args={[0.11, 0.11, 0.8, 16]} /><meshStandardMaterial color="#cfcfcb" /></mesh>)}
        <RoundedBox args={[1, 1, 0.7]} radius={0.16} smoothness={4} position={[0, 1.3, 0]} castShadow><meshPhysicalMaterial {...WHITE} clearcoat={1} /></RoundedBox>
        <mesh position={[0, 1.35, 0.36]}><circleGeometry args={[0.13, 24]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.6} /></mesh>
        {/* arms: F is the right arm (towards the camera side), B the left */}
        {([[0.64, armF], [-0.64, armB]] as const).map(([x, ref]) => (
          <group key={x} ref={ref} position={[x, 1.7, 0]}>
            <mesh position={[0, -0.34, 0]} castShadow><cylinderGeometry args={[0.1, 0.1, 0.62, 14]} /><meshStandardMaterial color="#cfcfcb" /></mesh>
            <mesh position={[0, -0.7, 0]} castShadow><sphereGeometry args={[0.17, 20, 20]} /><meshStandardMaterial color={color} roughness={0.3} /></mesh>
          </group>
        ))}
        {/* head */}
        <group position={[0, 2.35, 0]}>
          <RoundedBox args={[1.05, 1.05, 0.9]} radius={0.18} smoothness={4} castShadow><meshPhysicalMaterial {...WHITE} clearcoat={1} /></RoundedBox>
          <RoundedBox args={[0.86, 0.86, 0.16]} radius={0.12} position={[0, 0, 0.41]}><meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.3} /></RoundedBox>
          <RoundedBox args={[0.66, 0.66, 0.08]} radius={0.08} position={[0, 0, 0.49]}><meshStandardMaterial color="#141414" roughness={0.25} /></RoundedBox>
          <group ref={eyes} position={[0, 0.02, 0.54]}>
            {[-0.13, 0.13].map((x) => <mesh key={x} position={[x, 0, 0]}><circleGeometry args={[0.06, 18]} /><meshBasicMaterial color="#ffffff" toneMapped={false} /></mesh>)}
          </group>
        </group>
        {/* defender shield (a glass hexagon in front) */}
        <mesh ref={shield} position={[0, 1.5, 0.9]} scale={0.001}>
          <cylinderGeometry args={[0.95, 0.95, 0.06, 6]} />
          <meshPhysicalMaterial color="#9fe3d8" transmission={0.5} roughness={0.1} thickness={0.3} transparent opacity={0.85} />
        </mesh>
      </group>
      <Html position={[0, 3.25, 0]} center distanceFactor={14} zIndexRange={[10, 0]}><div className="tag3d">{label}</div></Html>
    </group>
  );
}

/** Bolts fired from an attacker's hand to its target's shield, looping while the turn is live. */
function Bolts({ from, to }: { from: Vector3; to: Vector3 }) {
  const g = useRef<Group>(null);
  const a = useMemo(() => from.clone().add(new Vector3(0.9, 1.5, 0)), [from]);
  const b = useMemo(() => to.clone().add(new Vector3(-0.9, 1.5, 0)), [to]);
  useFrame(({ clock }) => {
    g.current?.children.forEach((c, i) => {
      const k = (clock.elapsedTime * 0.9 + i / 3) % 1;
      c.position.lerpVectors(a, b, k);
      c.position.y += Math.sin(k * Math.PI) * 0.4;
      c.scale.setScalar(0.6 + Math.sin(k * Math.PI) * 0.6);
    });
  });
  return <group ref={g}>{[0, 1, 2].map((i) => <mesh key={i}><sphereGeometry args={[0.12, 16, 16]} /><meshBasicMaterial color={ATK_COLOR} toneMapped={false} /></mesh>)}</group>;
}

/** A secret piece: hovers above its defender, or sits in the attackers' vault once the record says it was found. */
function Piece({ slot, found }: { slot: number; found: boolean }) {
  const m = useRef<Group>(null);
  const home = useMemo(() => DEF(slot).clone().add(new Vector3(0, 3.95, 0)), [slot]);
  const taken = useMemo(() => new Vector3(-5.6, 1.2 + slot * 0.75, 0), [slot]);
  useFrame(({ clock }, dt) => {
    if (!m.current) return;
    const goal = found ? taken : home;
    m.current.position.lerp(goal, 1 - Math.pow(0.08, dt));
    m.current.rotation.y = clock.elapsedTime * 1.2 + slot;
    if (!found) m.current.position.y = home.y + Math.sin(clock.elapsedTime * 2 + slot) * 0.08;
  });
  return (
    <group ref={m} position={found ? taken : home}>
      <RoundedBox args={[0.42, 0.42, 0.42]} radius={0.06}><meshStandardMaterial color={found ? ATK_COLOR : "#141414"} emissive={found ? ATK_COLOR : "#000"} emissiveIntensity={found ? 0.5 : 0} roughness={0.3} /></RoundedBox>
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
  const live = phase === "fighting" && !winner;
  const moodA = (i: number): Mood => (winner ? (winner === "attackers" ? "win" : "lose") : live && pairs.some((p) => p.a === i) ? "attack" : "idle");
  const moodD = (i: number): Mood => (winner ? (winner === "defenders" ? "win" : "lose") : live && pairs.some((p) => p.d === i) ? "block" : "idle");
  // each attacker turns a little towards the defender it is talking to in this turn
  const aim = (i: number) => {
    const p = pairs.find((x) => x.a === i);
    if (!live || !p) return Math.PI / 2 - 0.45;
    const d = DEF(p.d).sub(ATK(i));
    return Math.atan2(d.x, d.z);
  };
  return (
    <>
      <color attach="background" args={["#e6e6e3"]} />
      <fog attach="fog" args={["#e6e6e3", 22, 40]} />
      <ambientLight intensity={0.85} />
      <hemisphereLight args={["#ffffff", "#bdbdb8", 0.8]} />
      <directionalLight position={[3, 12, 8]} intensity={1.5} castShadow shadow-mapSize={[1024, 1024]} shadow-camera-left={-10} shadow-camera-right={10} shadow-camera-top={10} shadow-camera-bottom={-10} />
      {/* arena floor: white disc, duel lanes, centre line */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><circleGeometry args={[11, 72]} /><meshStandardMaterial color="#f4f4f2" /></mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]}><ringGeometry args={[10.6, 11, 72]} /><meshBasicMaterial color="#121212" /></mesh>
      {[0, 1, 2, 3].map((i) => <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.006, LANE(i)]}><planeGeometry args={[6.6, 1.3]} /><meshBasicMaterial color="#e9e9e6" /></mesh>)}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.008, 0]}><planeGeometry args={[0.06, 9]} /><meshBasicMaterial color={ATK_COLOR} /></mesh>
      {/* team pads */}
      {([[-3.3, ATK_COLOR], [3.3, DEF_COLOR]] as const).map(([x, c]) => <mesh key={x} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.01, 0]}><planeGeometry args={[2, 9]} /><meshBasicMaterial color={c} transparent opacity={0.12} /></mesh>)}
      {/* attackers' vault for captured pieces */}
      <RoundedBox args={[1.1, 3.4, 1.1]} radius={0.1} position={[-5.6, 1.7, 0]} castShadow><meshPhysicalMaterial color="#ffffff" transmission={0.55} roughness={0.08} thickness={0.8} /></RoundedBox>
      <Html position={[-5.6, 3.85, 0]} center distanceFactor={12}><div className="tag3d">{found.filter(Boolean).length} of 4 captured</div></Html>
      {attackers.map((n, i) => <Fighter key={`a${n}`} pos={ATK(i)} facing={aim(i)} color={ATK_COLOR} mood={moodA(i)} seed={i} label={n} />)}
      {defenders.map((n, i) => <Fighter key={`d${n}`} pos={DEF(i)} facing={-Math.PI / 2 + 0.45} color={DEF_COLOR} mood={moodD(i)} seed={i + 4} label={n} hit={live && pairs.some((p) => p.d === i)} />)}
      {found.map((f, i) => <Piece key={i} slot={i} found={f} />)}
      {live && pairs.map((p, k) => <Bolts key={k} from={ATK(p.a)} to={DEF(p.d)} />)}
      {winner && <Html position={[0, 5.2, 0]} center distanceFactor={10}><div className="bubble3d">{winner === "attackers" ? "Attackers win" : "Defenders win"}</div></Html>}
    </>
  );
}
