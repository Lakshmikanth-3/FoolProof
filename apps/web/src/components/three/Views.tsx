"use client";
/** Ready-made 3D stages (canvas + scene). Loaded on the client only, through components/Scenes3D.tsx. */
import { Stage } from "./Stage";
import { CityScene, HeroAgentScene } from "./City";
import { WarScene, type WarSceneProps } from "./War";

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
    <Stage shot={{ pos: [0, 9, 12.5], look: [0, 0.8, 0] }} label={`Agent war arena: ${p.attackers.join(", ")} attack, ${p.defenders.join(", ")} defend, ${p.found.filter(Boolean).length} of 4 pieces found`} height={p.height ?? 460} fov={38}
      fallback={<p>{p.attackers.join(", ")} vs {p.defenders.join(", ")}</p>}>
      <WarScene {...p} />
    </Stage>
  );
}
