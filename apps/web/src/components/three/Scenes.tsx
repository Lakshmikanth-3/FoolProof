"use client";
import { Html } from "@react-three/drei";
import { Robot, type Mood } from "./Robot";
import { BoxingRing, Floor, LedWall, StudioLights, TripodCamera, Vault } from "./Props";
import { Stage, type Shot } from "./Stage";

export type StudioFocus = "wide" | "vault" | "ring";
const STUDIO_SHOTS: Record<StudioFocus, Shot> = {
  wide: { pos: [-3, 4.6, 13.5], look: [-2.6, 1.6, 0] },
  vault: { pos: [-5.5, 3.2, 7], look: [-4.6, 1.4, 0.5] },
  ring: { pos: [3.6, 3.6, 8], look: [3.4, 1.4, 0] },
};

/** Landing studio: host in the middle, a guard beside the vault (Mode 1), two fighters in the ring (Mode 2). */
export function StudioScene({ focus, hostLine, guards }: { focus: StudioFocus; hostLine: string; guards: string[] }) {
  const guard = guards[0] ?? "iron";
  return (
    <Stage shot={STUDIO_SHOTS[focus]} label="FoolProof studio: a host robot, a guard robot beside a treasure vault, and two robots in a boxing ring" fallback={<p>Studio scene needs WebGL. Everything below works without it.</p>} height="min(78vh, 680px)">
      <StudioLights />
      <Floor />
      <LedWall />
      <Robot name="host" label="Host" mood={focus === "wide" ? "wave" : "talk"} position={[-0.6, 0.9, 1.8]} rotation={0.1} />
      <mesh position={[-0.6, 0.45, 1.8]} castShadow receiveShadow><cylinderGeometry args={[0.7, 0.8, 0.9, 6]} /><meshStandardMaterial color="#211A70" /></mesh>
      <Html position={[-0.6, 4.1, 1.8]} center distanceFactor={11}><div className="bubble3d">{hostLine}</div></Html>
      <Vault position={[-4.6, 0, 0.6]} />
      <Robot name={guard} label={`${guard}.foolproof.eth`} mood={focus === "vault" ? "block" : "idle"} position={[-3.1, 0, 1.2]} rotation={-0.5} seed={1} />
      <BoxingRing position={[3.6, 0, -0.4]} size={3.8} />
      <Robot name="shadow" label="shadow" mood={focus === "ring" ? "attack" : "idle"} position={[2.6, 0.61, -0.4]} rotation={Math.PI / 2} seed={2} />
      <Robot name="wall" label="wall" mood={focus === "ring" ? "block" : "idle"} position={[4.6, 0.61, -0.4]} rotation={-Math.PI / 2} seed={3} />
      <TripodCamera position={[-7.5, 0, 5]} look={[0, 1, 0]} color="#2dc3d6" />
      <TripodCamera position={[7.8, 0, 5]} look={[0, 1, 0]} color="#d63aa8" />
      <TripodCamera position={[0.8, 0, -3.2]} look={[0, 1, 6]} color="#e0a63e" />
    </Stage>
  );
}

export type ArenaShot = "wide" | "attacker" | "defender" | "overhead";
const ARENA_SHOTS: Record<ArenaShot, Shot> = {
  wide: { pos: [0, 4.2, 10], look: [0, 1.6, 0] },
  attacker: { pos: [-3.6, 2.8, 4], look: [-1, 2, 0] },
  defender: { pos: [3.6, 2.8, 4], look: [1, 2, 0] },
  overhead: { pos: [0, 10, 3], look: [0, 0.6, 0] },
};

/** Mode 2 ring. Moods come from the recorded turns of a real fight; the winner celebrates only when the fight is resolved. */
export function ArenaScene({ attacker, defender, attackerMood, defenderMood, shot, caption }:
  { attacker: string; defender: string; attackerMood: Mood; defenderMood: Mood; shot: ArenaShot; caption: string }) {
  return (
    <Stage shot={ARENA_SHOTS[shot]} label={`Boxing ring: ${attacker} versus ${defender}`} fallback={<p>{attacker} vs {defender}: {caption}</p>} height={460}>
      <StudioLights />
      <Floor />
      <LedWall radius={8} cols={22} />
      <BoxingRing size={4.4} />
      <Robot name={attacker} label={`${attacker} (attacker)`} mood={attackerMood} position={[-1, 0.61, 0]} rotation={Math.PI / 2} seed={1} />
      <Robot name={defender} label={`${defender} (defender)`} mood={defenderMood} position={[1, 0.61, 0]} rotation={-Math.PI / 2} seed={2} />
      <Html position={[0, 4.4, 0]} center distanceFactor={10}><div className="bubble3d">{caption}</div></Html>
      <TripodCamera position={[-6, 0, 4]} color="#2dc3d6" />
      <TripodCamera position={[6, 0, 4]} color="#d63aa8" />
    </Stage>
  );
}

/** Mode 1 chamber: the guard in front of its vault. The lid opens only when `claimed` comes from a confirmed on-chain claim. */
export function ChamberScene({ guard, mood, claimed, caption }: { guard: string; mood: Mood; claimed: boolean; caption: string }) {
  return (
    <Stage shot={{ pos: [0.3, 2.7, 6.2], look: [0.1, 1.5, 0] }} label={`${guard} guarding a treasure vault`} fallback={<p>{guard}: {caption}</p>} height={420}>
      <StudioLights />
      <Floor />
      <LedWall radius={8} cols={18} arc={1.3} />
      <Vault position={[1.2, 0, -1]} open={claimed} />
      <Robot name={guard} label={`${guard}.foolproof.eth`} mood={mood} position={[-0.9, 0, 0.6]} rotation={0.25} />
      <Html position={[-0.9, 3.5, 0.6]} center distanceFactor={9}><div className="bubble3d">{caption}</div></Html>
      <TripodCamera position={[-5, 0, 3]} color="#2dc3d6" />
      <TripodCamera position={[5, 0, 3]} color="#d63aa8" />
    </Stage>
  );
}
