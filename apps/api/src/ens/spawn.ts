/**
 * Spawn (PRD 12.4): a champion (survived >= championSurvived or wins >= championWins, read from its own ENS records) may spawn
 * <label>-v2 with an improved prompt. The child records fp:parent. An OWNER operation (it creates the child name).
 * `override` lets an operator script spawn without the champion rule; the reason is part of the child's description.
 */
import { mayBeSpawned } from "@foolproof/shared";
import { createAgentName, type CreateAgentInput, type CreatedAgent } from "./agent.js";
import { ens, ensName } from "./chain.js";
import { waitForNames } from "./discovery.js";
import { readReputation } from "./arena.js";

export async function spawnVersion(parentLabel: string, child: Omit<CreateAgentInput, "parent" | "label"> & { label?: string }, override?: string): Promise<CreatedAgent> {
  const parent = ensName(parentLabel);
  await waitForNames((ns) => ns.some((n) => n.name === parent), parent);
  const rep = await readReputation(parent);
  const survived = Number(rep["fp:survived"] ?? "0");
  const wins = Number(rep["fp:wins"] ?? "0");
  if (!override && !mayBeSpawned({ survived, wins }, ens.rules)) {
    throw new Error(`${parent} is not a champion yet (survived ${survived} of ${ens.rules.championSurvived}, wins ${wins} of ${ens.rules.championWins})`);
  }
  const label = child.label ?? `${parentLabel}-v2`;
  return createAgentName({ ...child, label, parent, description: override ? `${child.description} [spawned with operator override: ${override}]` : child.description });
}
