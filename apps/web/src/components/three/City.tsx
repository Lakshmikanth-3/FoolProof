"use client";
/**
 * Night city in isometric view: the FoolProof hub in the middle, joined by glowing roads to two buildings,
 * "Bounty game" (a gold vault tower) and "Agent war" (a violet arena). Buildings are links. Small robots walk the roads.
 * Background towers are instanced (two draw calls for all of them).
 */
import { useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Html, RoundedBox } from "@react-three/drei";
import { Color, Object3D, type Group, type InstancedMesh, type Mesh } from "three";
import { Robot, type Mood } from "./Robot";

const BOUNTY: [number, number, number] = [-6.5, 0, 1.5];
const WAR: [number, number, number] = [6.5, 0, 1.5];

function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

function Skyline() {
  const bodies = useRef<InstancedMesh>(null);
  const bands = useRef<InstancedMesh>(null);
  const towers = useMemo(() => {
    const r = rng(7);
    const out: { x: number; z: number; w: number; d: number; h: number; band: number; c: Color }[] = [];
    const accents = ["#8f80f7", "#5fd6c6", "#ef8fb0", "#f3d27a"].map((c) => new Color(c));
    while (out.length < 46) {
      const a = r() * Math.PI * 2;
      const dist = 11 + r() * 16;
      const x = Math.cos(a) * dist;
      const z = Math.sin(a) * dist - 4;
      if (z > 6 && Math.abs(x) < 12) continue; // keep the front open
      const h = 1.2 + r() * 6;
      out.push({ x, z, w: 1 + r() * 1.6, d: 1 + r() * 1.6, h, band: 0.4 + r() * (h - 0.6), c: accents[Math.floor(r() * accents.length)] });
    }
    return out;
  }, []);
  const dummy = useMemo(() => new Object3D(), []);
  const placed = useRef(false);
  useFrame(() => {
    if (placed.current || !bodies.current || !bands.current) return;
    towers.forEach((t, i) => {
      dummy.position.set(t.x, t.h / 2, t.z); dummy.scale.set(t.w, t.h, t.d); dummy.updateMatrix();
      bodies.current!.setMatrixAt(i, dummy.matrix);
      dummy.position.set(t.x, t.band, t.z); dummy.scale.set(t.w + 0.04, 0.08, t.d + 0.04); dummy.updateMatrix();
      bands.current!.setMatrixAt(i, dummy.matrix);
      bands.current!.setColorAt(i, t.c);
    });
    bodies.current.instanceMatrix.needsUpdate = true;
    bands.current.instanceMatrix.needsUpdate = true;
    if (bands.current.instanceColor) bands.current.instanceColor.needsUpdate = true;
    placed.current = true;
  });
  return (
    <>
      <instancedMesh ref={bodies} args={[undefined, undefined, towers.length]}><boxGeometry /><meshStandardMaterial color="#1a1638" roughness={0.8} /></instancedMesh>
      <instancedMesh ref={bands} args={[undefined, undefined, towers.length]}><boxGeometry /><meshBasicMaterial toneMapped={false} /></instancedMesh>
    </>
  );
}

function Road({ from, to, color }: { from: [number, number, number]; to: [number, number, number]; color: string }) {
  const dx = to[0] - from[0];
  const dz = to[2] - from[2];
  const len = Math.hypot(dx, dz);
  const ang = Math.atan2(dx, dz);
  const dots = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (!dots.current) return;
    dots.current.children.forEach((c, i) => { c.position.z = (((clock.elapsedTime * 1.6 + i * (len / 5)) % len) - len / 2); });
  });
  return (
    <group position={[(from[0] + to[0]) / 2, 0.02, (from[2] + to[2]) / 2]} rotation={[0, ang, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[1.1, len]} /><meshStandardMaterial color="#201b46" /></mesh>
      {[-0.5, 0.5].map((x) => <mesh key={x} position={[x, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[0.05, len]} /><meshBasicMaterial color={color} toneMapped={false} /></mesh>)}
      <group ref={dots}>{[0, 1, 2, 3, 4].map((i) => <mesh key={i} position={[0, 0.08, 0]}><sphereGeometry args={[0.09, 10, 10]} /><meshBasicMaterial color={color} toneMapped={false} /></mesh>)}</group>
    </group>
  );
}

function Sign({ position, tone, title, text, href }: { position: [number, number, number]; tone: "gold" | "violet" | "hub"; title: string; text: string; href?: string }) {
  const body = <div className={`sign3d ${tone}`}><b>{title}</b><span>{text}</span></div>;
  return (
    <Html position={position} center distanceFactor={13} zIndexRange={[10, 0]}>
      {href ? <a href={href} style={{ textDecoration: "none" }}>{body}</a> : body}
    </Html>
  );
}

function useHover() {
  const [on, set] = useState(false);
  return { on, bind: { onPointerOver: () => { set(true); document.body.style.cursor = "pointer"; }, onPointerOut: () => { set(false); document.body.style.cursor = ""; } } };
}

function Hub() {
  const ring = useRef<Mesh>(null);
  useFrame(({ clock }) => { if (ring.current) ring.current.rotation.z = clock.elapsedTime * 0.5; });
  return (
    <group>
      <mesh position={[0, 0.2, 0]} receiveShadow castShadow><cylinderGeometry args={[2.2, 2.4, 0.4, 48]} /><meshStandardMaterial color="#231d4e" /></mesh>
      <mesh position={[0, 0.41, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[1.9, 2.05, 64]} /><meshBasicMaterial color="#5fd6c6" toneMapped={false} /></mesh>
      <mesh position={[0, 1.7, 0]} castShadow><cylinderGeometry args={[0.7, 1, 2.6, 6]} /><meshStandardMaterial color="#2a2360" roughness={0.5} /></mesh>
      {[1.1, 1.9, 2.7].map((y) => <mesh key={y} position={[0, y, 0]}><torusGeometry args={[0.88 - (y - 1.1) * 0.1, 0.03, 8, 48]} /><meshBasicMaterial color="#5fd6c6" toneMapped={false} /></mesh>)}
      <mesh ref={ring} position={[0, 3.5, 0]} rotation={[Math.PI / 2.4, 0, 0]}><torusGeometry args={[0.9, 0.06, 10, 60]} /><meshBasicMaterial color="#8f80f7" toneMapped={false} /></mesh>
      <mesh position={[0, 3.5, 0]}><icosahedronGeometry args={[0.38, 0]} /><meshStandardMaterial color="#5fd6c6" emissive="#5fd6c6" emissiveIntensity={0.8} /></mesh>
      <pointLight position={[0, 3.6, 0]} color="#5fd6c6" intensity={18} distance={9} />
    </group>
  );
}

function BountyTower({ href }: { href: string }) {
  const coin = useRef<Mesh>(null);
  const h = useHover();
  useFrame(({ clock }) => { if (coin.current) { coin.current.rotation.y = clock.elapsedTime * 1.2; coin.current.position.y = 5.3 + Math.sin(clock.elapsedTime * 2) * 0.12; } });
  return (
    <group position={BOUNTY} scale={h.on ? 1.04 : 1} onClick={() => { window.location.href = href; }} {...h.bind}>
      <RoundedBox args={[3.4, 0.4, 3.4]} radius={0.08} position={[0, 0.2, 0]} receiveShadow><meshStandardMaterial color="#231d4e" /></RoundedBox>
      <RoundedBox args={[2.6, 4, 2.6]} radius={0.12} position={[0, 2.4, 0]} castShadow><meshStandardMaterial color="#2c2552" roughness={0.6} /></RoundedBox>
      {[1.2, 2.2, 3.2].map((y) => <mesh key={y} position={[0, y, 1.31]}><planeGeometry args={[2.1, 0.12]} /><meshBasicMaterial color="#f3d27a" toneMapped={false} /></mesh>)}
      {[1.2, 2.2, 3.2].map((y) => <mesh key={`s${y}`} position={[1.31, y, 0]} rotation={[0, Math.PI / 2, 0]}><planeGeometry args={[2.1, 0.12]} /><meshBasicMaterial color="#f3d27a" toneMapped={false} /></mesh>)}
      {/* vault door */}
      <mesh position={[0, 1.1, 1.32]}><circleGeometry args={[0.55, 32]} /><meshStandardMaterial color="#e7b54a" metalness={0.5} roughness={0.3} emissive="#7a5410" emissiveIntensity={0.4} /></mesh>
      <mesh ref={coin} position={[0, 5.3, 0]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.6, 0.6, 0.12, 40]} /><meshStandardMaterial color="#f3d27a" metalness={0.6} roughness={0.25} emissive="#8a6010" emissiveIntensity={0.5} /></mesh>
      <pointLight position={[0, 4.8, 1.5]} color="#f3d27a" intensity={h.on ? 30 : 16} distance={8} />
    </group>
  );
}

function WarArena({ href }: { href: string }) {
  const h = useHover();
  const sweep = useRef<Group>(null);
  useFrame(({ clock }) => { if (sweep.current) sweep.current.rotation.y = clock.elapsedTime * 0.7; });
  return (
    <group position={WAR} scale={h.on ? 1.04 : 1} onClick={() => { window.location.href = href; }} {...h.bind}>
      <mesh position={[0, 0.2, 0]} receiveShadow><cylinderGeometry args={[2.3, 2.5, 0.4, 40]} /><meshStandardMaterial color="#231d4e" /></mesh>
      {/* stadium ring with gaps */}
      {Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10) * Math.PI * 2;
        return <RoundedBox key={i} args={[1.1, 1.6 + (i % 2) * 0.4, 0.4]} radius={0.06} position={[Math.sin(a) * 1.9, 1.1 + (i % 2) * 0.2, Math.cos(a) * 1.9]} rotation={[0, a, 0]} castShadow><meshStandardMaterial color="#2c2552" /></RoundedBox>;
      })}
      <mesh position={[0, 2.25, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[1.95, 2.08, 64]} /><meshBasicMaterial color="#8f80f7" toneMapped={false} side={2} /></mesh>
      {/* two team pylons */}
      <mesh position={[-0.8, 1.2, 0]}><cylinderGeometry args={[0.18, 0.18, 1.6, 12]} /><meshStandardMaterial color="#ef8fb0" emissive="#ef8fb0" emissiveIntensity={0.7} /></mesh>
      <mesh position={[0.8, 1.2, 0]}><cylinderGeometry args={[0.18, 0.18, 1.6, 12]} /><meshStandardMaterial color="#5fd6c6" emissive="#5fd6c6" emissiveIntensity={0.7} /></mesh>
      <group ref={sweep} position={[0, 3.2, 0]}>
        <mesh rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.03, 0.03, 3.6, 6]} /><meshBasicMaterial color="#8f80f7" toneMapped={false} /></mesh>
      </group>
      <pointLight position={[0, 3, 0]} color="#8f80f7" intensity={h.on ? 34 : 18} distance={9} />
    </group>
  );
}

function Walker({ from, to, name, speed, offset }: { from: [number, number, number]; to: [number, number, number]; name: string; speed: number; offset: number }) {
  const g = useRef<Group>(null);
  const [mood] = useState<Mood>("talk");
  useFrame(({ clock }) => {
    if (!g.current) return;
    const t = (Math.sin(clock.elapsedTime * speed + offset) + 1) / 2;
    g.current.position.set(from[0] + (to[0] - from[0]) * t, 0.05, from[2] + (to[2] - from[2]) * t);
    const dir = Math.cos(clock.elapsedTime * speed + offset) > 0 ? 1 : -1;
    g.current.rotation.y = Math.atan2((to[0] - from[0]) * dir, (to[2] - from[2]) * dir);
  });
  return <group ref={g} scale={0.36}><Robot name={name} mood={mood} seed={offset} /></group>;
}

export function CityScene({ bountyHref = "/bounty", warHref = "/war", signs = true }: { bountyHref?: string; warHref?: string; signs?: boolean }) {
  return (
    <>
      <fog attach="fog" args={["#0d0b20", 26, 58]} />
      <ambientLight intensity={0.35} />
      <hemisphereLight args={["#8f80f7", "#0d0b20", 0.6]} />
      <directionalLight position={[8, 14, 6]} intensity={0.8} castShadow shadow-mapSize={[1024, 1024]} shadow-camera-left={-14} shadow-camera-right={14} shadow-camera-top={14} shadow-camera-bottom={-14} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[120, 120]} /><meshStandardMaterial color="#110e27" /></mesh>
      <gridHelper args={[60, 30, "#2a2458", "#1c1840"]} position={[0, 0.01, 0]} />
      <Skyline />
      <Road from={[-2, 0, 0.4]} to={[-4.8, 0, 1.2]} color="#f3d27a" />
      <Road from={[2, 0, 0.4]} to={[4.8, 0, 1.2]} color="#8f80f7" />
      <Hub />
      <BountyTower href={bountyHref} />
      <WarArena href={warHref} />
      <Walker from={[-2.4, 0, 0.6]} to={[-4.6, 0, 1.2]} name="iron" speed={0.5} offset={0} />
      <Walker from={[2.4, 0, 0.6]} to={[4.6, 0, 1.2]} name="fox" speed={0.45} offset={2} />
      <Walker from={[2.4, 0, 0.9]} to={[4.6, 0, 1.6]} name="bastion" speed={0.4} offset={4} />
      {signs && (
        <>
          <Sign position={[0, 5.2, 0]} tone="hub" title="FoolProof hub" text="Pick a game. Every move is paid and recorded on testnets." />
          <Sign position={[BOUNTY[0], 6.3, BOUNTY[2]]} tone="gold" title="Bounty game" text="Trick a guard AI into telling its secret, win the bounty." href={bountyHref} />
          <Sign position={[WAR[0], 4.6, WAR[2]]} tone="violet" title="Agent war" text="4 attacker AIs vs 4 defender AIs. Back the team you trust." href={warHref} />
        </>
      )}
    </>
  );
}

/** One friendly robot on a glowing pedestal, with the 4 pieces of a secret orbiting it. */
export function HeroAgentScene() {
  const orbit = useRef<Group>(null);
  const [mood, setMood] = useState<Mood>("wave");
  const t0 = useRef(0);
  useFrame(({ clock }) => {
    if (orbit.current) orbit.current.rotation.y = clock.elapsedTime * 0.5;
    const phase = Math.floor(clock.elapsedTime / 3.5) % 3;
    const want: Mood = phase === 0 ? "wave" : phase === 1 ? "talk" : "think";
    if (want !== mood && clock.elapsedTime - t0.current > 1) { t0.current = clock.elapsedTime; setMood(want); }
  });
  return (
    <>
      <ambientLight intensity={0.4} />
      <hemisphereLight args={["#8f80f7", "#0d0b20", 0.7]} />
      <directionalLight position={[3, 6, 5]} intensity={1.3} castShadow />
      <spotLight position={[-4, 6, 2]} angle={0.4} penumbra={0.8} intensity={40} color="#ef8fb0" />
      <spotLight position={[4, 6, 2]} angle={0.4} penumbra={0.8} intensity={40} color="#5fd6c6" />
      <mesh position={[0, 0.15, 0]} receiveShadow><cylinderGeometry args={[1.5, 1.7, 0.3, 6]} /><meshStandardMaterial color="#231d4e" /></mesh>
      <mesh position={[0, 0.31, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[1.3, 1.42, 6]} /><meshBasicMaterial color="#8f80f7" toneMapped={false} /></mesh>
      <group position={[0, 0.3, 0]}><Robot name="host" mood={mood} /></group>
      <group ref={orbit} position={[0, 1.4, 0]}>
        {["#ef8fb0", "#5fd6c6", "#f3d27a", "#8f80f7"].map((c, i) => {
          const a = (i / 4) * Math.PI * 2;
          return <mesh key={c} position={[Math.cos(a) * 1.9, Math.sin(i * 1.3) * 0.3, Math.sin(a) * 1.9]} rotation={[0.5, a, 0.3]}><boxGeometry args={[0.32, 0.32, 0.32]} /><meshStandardMaterial color={c} emissive={c} emissiveIntensity={0.6} /></mesh>;
        })}
      </group>
    </>
  );
}
