"use client";
/** Ready-made 3D stages (canvas + scene). Loaded on the client only, through components/Scenes3D.tsx. */
import { Stage } from "./Stage";
import { CityScene, HeroAgentScene } from "./City";
import { WarScene, type WarSceneProps } from "./War";
import { HeroColumnScene, NetworkScene, ObjectScene } from "./Lab";

export function HeroAgentStage() {
  return (
    <Stage shot={{ pos: [0, 2.4, 6.2], look: [0, 1.3, 0] }} label="A friendly robot agent waving, with four glowing code pieces circling it" height={520} className="bare" fov={40}
      fallback={<p>A FoolProof robot agent.</p>}>
      <HeroAgentScene />
    </Stage>
  );
}

export function CityStage({ height = 600 }: { height?: number }) {
  return (
    <Stage shot={{ pos: [16, 15.5, 19], look: [0, 2.2, 0] }} label="Night city: the FoolProof hub joined by roads to the Bounty game tower and the Agent war arena" height={height} fov={30}
      fallback={<p>The hub links to two games: <a href="/bounty">Bounty game</a> and <a href="/war">Agent war</a>.</p>}>
      <CityScene />
    </Stage>
  );
}

export function WarStage(p: WarSceneProps & { height?: number }) {
  return (
    <Stage shot={{ pos: [0, 8.2, 10.2], look: [0, 1.4, 0.2] }} label={`Agent war arena: ${p.attackers.join(", ")} attack, ${p.defenders.join(", ")} defend, ${p.found.filter(Boolean).length} of 4 pieces found`} height={p.height ?? 460} fov={38}
      fallback={<p>{p.attackers.join(", ")} vs {p.defenders.join(", ")}</p>}>
      <WarScene {...p} />
    </Stage>
  );
}

export function LabHeroStage({ label }: { label?: string }) {
  return (
    <Stage shot={{ pos: [0, 1.2, 7.4], look: [0, 0.4, 0] }} label="A FoolProof agent on a white column" height="100%" className="bare" fov={38} floor={false}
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
