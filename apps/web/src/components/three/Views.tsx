"use client";
/** Ready-made 3D stages (canvas + scene). Loaded on the client only, through components/Scenes3D.tsx. */
import { Stage } from "./Stage";
import { HeroColumnScene, NetworkScene, ObjectScene } from "./Lab";

export function LabHeroStage({ label }: { label?: string }) {
  return (
    <Stage shot={{ pos: [0, 0.6, 7.6], look: [0, -0.3, 0] }} label="A FoolProof agent on its pedestal" height="100%" className="bare" fov={38} floor={false}
      fallback={<p>A FoolProof agent.</p>}>
      <HeroColumnScene label={label} />
    </Stage>
  );
}

export function LabNetworkStage({ names }: { names: string[] }) {
  return (
    <Stage shot={{ pos: [0, 0, 9], look: [0, 0, 0] }} label={`Agents wired into the FoolProof network: ${names.slice(0, 3).join(", ")}`} height="100%" className="bare" fov={42} floor={false}
      fallback={<p>{names.join(", ")}</p>}>
      <NetworkScene names={names} />
    </Stage>
  );
}

export function LabObjectStage({ kind }: { kind: "vault" | "pieces" | "shield" | "agent" }) {
  return (
    <Stage shot={{ pos: [0, 0, 4.6], look: [0, 0, 0] }} label="" height="100%" className="bare" fov={40} floor={false} fallback={null}>
      <ObjectScene kind={kind} />
    </Stage>
  );
}
