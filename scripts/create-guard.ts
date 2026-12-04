/**
 * Creates a Mode 1 guard on one of our agent accounts. Runs the real 10-question utility test (paid inference),
 * then commits promptHash + secretHash on HCS `commits`. The creator (owner) is the house operator account.
 *
 *   npx tsx scripts/create-guard.ts --agent 0.0.11696553 --name iron --prompt config/guards/iron.txt [--round-seconds 172800]
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { loadDeps } from "../apps/api/src/app.js";
import { REPO_ROOT } from "../apps/api/src/config.js";
import { createGuard } from "../apps/api/src/runtime.js";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}

async function main() {
  const agent = arg("agent");
  const name = arg("name");
  const promptFile = arg("prompt");
  if (!agent || !name || !promptFile) throw new Error("usage: --agent <0.0.x> --name <name> --prompt <file> [--round-seconds N]");
  const deps = loadDeps();
  const roundSeconds = Number(arg("round-seconds") ?? deps.economics.mode1.roundSeconds);
  const prompt = fs.readFileSync(path.resolve(REPO_ROOT, promptFile), "utf8").trim();
  try {
    const r = await createGuard(deps, { agent, name, prompt, owner: deps.house.id, linked: [], roundSeconds });
    console.log(JSON.stringify(r, null, 2));
    if (r.status !== "live") process.exitCode = 1;
  } finally {
    for (const a of deps.agents.values()) a.client.close();
    deps.houseClient.close();
  }
}

main().catch((e) => {
  console.error(`create-guard FAILED: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
