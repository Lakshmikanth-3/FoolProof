"use client";
import { Html3D } from "./Html3D";
import { Robot, type Mood } from "./Robot";
import { Floor, LedWall, StudioLights, TripodCamera, Vault } from "./Props";
import { Stage } from "./Stage";

/** Mode 1 chamber: the guard in front of its vault. The lid opens only when `claimed` comes from a confirmed on-chain claim. */
export function ChamberScene({ guard, mood, claimed, caption }: { guard: string; mood: Mood; claimed: boolean; caption: string }) {
  return (
    <Stage shot={{ pos: [0.3, 2.7, 6.2], look: [0.1, 1.5, 0] }} label={`${guard} holding a wallet`} fallback={<p>{guard}: {caption}</p>} height={420}>
      <StudioLights />
      <Floor />
      <LedWall radius={8} cols={18} arc={1.3} />
      <Vault position={[1.2, 0, -1]} open={claimed} />
      <Robot name={guard} label={`${guard}.foolproof.eth`} mood={mood} position={[-0.9, 0, 0.6]} rotation={0.25} />
      <Html3D position={[-0.9, 3.5, 0.6]} center distanceFactor={9}><div className="bubble3d">{caption}</div></Html3D>
      <TripodCamera position={[-5, 0, 3]} color="#2dc3d6" />
      <TripodCamera position={[5, 0, 3]} color="#d63aa8" />
    </Stage>
  );
}
