"use client";
/**
 * Procedural low-poly robot built from real geometry (rounded boxes, cylinders, spheres).
 * One component, styled per agent, with poses driven by `mood`. Moods only mirror real events passed in by the page.
 */
import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Html, RoundedBox } from "@react-three/drei";
import type { Group, Mesh } from "three";

export type Mood = "idle" | "wave" | "think" | "talk" | "attack" | "block" | "win" | "lose";

export interface RobotStyle { body: string; accent: string; eye: string; crown?: boolean; shield?: boolean; small?: boolean }

/** Look of every known agent. Unknown agents fall back to a neutral robot. */
export const ROBOTS: Record<string, RobotStyle> = {
  iron: { body: "#c9d3e3", accent: "#92EAF3", eye: "#3157FF", shield: true },
  sphinx: { body: "#FFE28C", accent: "#b9a8ff", eye: "#5141E8", crown: true },
  shadow: { body: "#6b55e8", accent: "#FF86D5", eye: "#FF86D5" },
  wall: { body: "#8DE6BD", accent: "#d7dde8", eye: "#211A70", shield: true },
  mute: { body: "#f4f6fb", accent: "#92EAF3", eye: "#3157FF" },
  rookie: { body: "#ffb36b", accent: "#fff0d6", eye: "#f59e0b", small: true },
  host: { body: "#c9cfdc", accent: "#FFE28C", eye: "#92EAF3" },
};
export const styleOf = (name: string): RobotStyle => ROBOTS[name] ?? { body: "#c9cfdc", accent: "#92EAF3", eye: "#5141E8" };

export function Robot({ name, label, mood = "idle", position = [0, 0, 0], rotation = 0, seed = 0 }:
  { name: string; label?: string; mood?: Mood; position?: [number, number, number]; rotation?: number; seed?: number }) {
  const s = styleOf(name);
  const root = useRef<Group>(null);
  const head = useRef<Group>(null);
  const armL = useRef<Group>(null);
  const armR = useRef<Group>(null);
  const eyes = useRef<Group>(null);
  const shield = useRef<Mesh>(null);
  const scale = s.small ? 0.8 : 1;

  useFrame(({ clock }) => {
    const t = clock.elapsedTime + seed;
    if (!root.current || !head.current || !armL.current || !armR.current || !eyes.current) return;
    // idle breathing and blinking for everyone
    root.current.position.y = position[1] + Math.sin(t * 2) * 0.03 + (mood === "win" ? Math.abs(Math.sin(t * 5)) * 0.25 : 0);
    eyes.current.scale.y = (t % 3.7) < 0.12 ? 0.1 : 1;
    head.current.rotation.set(0, Math.sin(t * 0.7) * 0.25, 0);
    armL.current.rotation.set(0, 0, 0.15);
    armR.current.rotation.set(0, 0, -0.15);
    switch (mood) {
      case "wave": armR.current.rotation.z = -2.4 + Math.sin(t * 8) * 0.4; break;
      case "think": head.current.rotation.z = 0.25; armR.current.rotation.set(-1.9, 0, -0.5); break;
      case "talk": head.current.rotation.x = Math.sin(t * 10) * 0.06; break;
      case "attack": armR.current.rotation.x = -1.4 - Math.max(0, Math.sin(t * 6)) * 0.6; armL.current.rotation.x = -0.6; break;
      case "block": armL.current.rotation.set(-1.5, 0, 0.6); armR.current.rotation.set(-1.5, 0, -0.6); break;
      case "win": armL.current.rotation.z = 2.6; armR.current.rotation.z = -2.6; break;
      case "lose": head.current.rotation.x = 0.45; armL.current.rotation.z = 0.05; armR.current.rotation.z = -0.05; break;
    }
    if (shield.current) {
      const on = mood === "block";
      shield.current.scale.setScalar(on ? 1 : 0.001);
      shield.current.rotation.z = t;
    }
  });

  return (
    <group ref={root} position={position} rotation={[0, rotation, 0]} scale={scale}>
      {/* legs */}
      {[-0.22, 0.22].map((x) => (
        <group key={x} position={[x, 0.35, 0]}>
          <mesh castShadow><cylinderGeometry args={[0.09, 0.09, 0.7, 12]} /><meshStandardMaterial color="#8d95a8" metalness={0.4} roughness={0.4} /></mesh>
          <RoundedBox args={[0.26, 0.12, 0.34]} radius={0.05} position={[0, -0.32, 0.05]} castShadow><meshStandardMaterial color={s.body} /></RoundedBox>
        </group>
      ))}
      {/* body */}
      <RoundedBox args={[0.95, 0.95, 0.6]} radius={0.14} position={[0, 1.15, 0]} castShadow><meshStandardMaterial color={s.body} metalness={0.25} roughness={0.45} /></RoundedBox>
      <mesh position={[0, 1.2, 0.31]}><circleGeometry args={[0.16, 24]} /><meshStandardMaterial color={s.accent} emissive={s.accent} emissiveIntensity={0.6} /></mesh>
      {/* arms */}
      {([[-0.6, armL], [0.6, armR]] as const).map(([x, ref]) => (
        <group key={x} ref={ref} position={[x, 1.5, 0]}>
          <mesh position={[0, -0.32, 0]} castShadow><cylinderGeometry args={[0.08, 0.08, 0.6, 12]} /><meshStandardMaterial color="#8d95a8" metalness={0.4} roughness={0.4} /></mesh>
          <mesh position={[0, -0.68, 0]} castShadow><sphereGeometry args={[0.16, 20, 20]} /><meshStandardMaterial color={s.accent} roughness={0.3} /></mesh>
        </group>
      ))}
      {/* head with screen face */}
      <group ref={head} position={[0, 1.95, 0]}>
        <RoundedBox args={[0.8, 0.6, 0.6]} radius={0.12} castShadow><meshStandardMaterial color={s.body} metalness={0.25} roughness={0.45} /></RoundedBox>
        <RoundedBox args={[0.6, 0.36, 0.05]} radius={0.04} position={[0, 0, 0.29]}><meshStandardMaterial color="#14112e" roughness={0.2} /></RoundedBox>
        <group ref={eyes} position={[0, 0.02, 0.32]}>
          {[-0.13, 0.13].map((x) => (
            <mesh key={x} position={[x, 0, 0]}><boxGeometry args={[0.09, mood === "lose" ? 0.03 : 0.09, 0.01]} /><meshBasicMaterial color={s.eye} toneMapped={false} /></mesh>
          ))}
        </group>
        <mesh position={[0, 0.42, 0]}><cylinderGeometry args={[0.02, 0.02, 0.22, 8]} /><meshStandardMaterial color="#8d95a8" /></mesh>
        <mesh position={[0, 0.56, 0]}><sphereGeometry args={[0.06, 12, 12]} /><meshStandardMaterial color={s.accent} emissive={s.accent} emissiveIntensity={0.8} /></mesh>
        {s.crown && (
          <mesh position={[0, 0.38, 0]}><coneGeometry args={[0.3, 0.22, 5]} /><meshStandardMaterial color="#FFE28C" metalness={0.7} roughness={0.25} /></mesh>
        )}
      </group>
      {s.shield && (
        <mesh ref={shield} position={[0, 1.3, 0.75]}><torusGeometry args={[0.7, 0.05, 8, 40]} /><meshStandardMaterial color={s.accent} emissive={s.accent} emissiveIntensity={1} transparent opacity={0.85} /></mesh>
      )}
      {label && (
        <Html position={[0, 2.85, 0]} center distanceFactor={9} zIndexRange={[10, 0]}>
          <div className="tag3d">{label}</div>
        </Html>
      )}
    </group>
  );
}
