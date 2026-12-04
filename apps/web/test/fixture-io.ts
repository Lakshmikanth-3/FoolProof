/** A VerifyIO that replays the REAL recording in fixtures/real-recording.json (see scripts/record-web-fixtures.ts). */
import fs from "node:fs";
import path from "node:path";
import { keccak256, toBytes } from "viem";
import type { OnChainBounty, OnChainFight, VerifyIO } from "../src/lib/verify";

export interface Recording {
  recordedAt: string;
  ids: { guard: string; fightUtility: string; fightTimeout: string };
  api: { rules: unknown; guard: unknown; fightUtility: unknown; fightTimeout: unknown };
  topics: { commits: unknown[]; results: unknown[]; pool: unknown[] };
  chain: { bounty: Record<string, unknown>; fights: Record<string, Record<string, unknown>> };
}

export function loadRecording(): Recording {
  return JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/real-recording.json"), "utf8")) as Recording;
}

/** `edit` lets a test change a copy of the real data to prove that a tampered claim is caught. */
export function fixtureIO(rec: Recording = loadRecording()): VerifyIO {
  const rules = rec.api.rules as { topics: { commits: string; results: string; pool: string } };
  const byTopic: Record<string, unknown[]> = { [rules.topics.commits]: rec.topics.commits, [rules.topics.results]: rec.topics.results, [rules.topics.pool]: rec.topics.pool };
  return {
    async api<T>(p: string): Promise<T> {
      if (p === "/rules") return rec.api.rules as T;
      if (p === `/guards/${rec.ids.guard}`) return rec.api.guard as T;
      if (p === `/fights/${rec.ids.fightUtility}`) return rec.api.fightUtility as T;
      if (p === `/fights/${rec.ids.fightTimeout}`) return rec.api.fightTimeout as T;
      throw new Error(`no recorded response for ${p}`);
    },
    async records<T>(topicId: string, keep: (r: T) => boolean): Promise<T[]> {
      return ((byTopic[topicId] ?? []) as T[]).filter(keep);
    },
    async bounty(guardId: string): Promise<OnChainBounty> {
      if (keccak256(toBytes(guardId)) !== keccak256(toBytes(rec.ids.guard))) throw new Error("no recorded bounty");
      const b = rec.chain.bounty as { creator: string; secretHash: `0x${string}`; poolWei: string; deadline: string; settled: boolean };
      return { creator: b.creator, secretHash: b.secretHash, poolWei: BigInt(b.poolWei), deadline: BigInt(b.deadline), settled: b.settled };
    },
    async fight(fightId: string): Promise<OnChainFight> {
      const f = rec.chain.fights[fightId] as Record<string, string> | undefined;
      if (!f) throw new Error("no recorded fight");
      return { atk: f.atk, def: f.def, atkOwner: f.atkOwner, defOwner: f.defOwner, secretHash: f.secretHash as `0x${string}`, stake: BigInt(f.stake), backingEndsAt: BigInt(f.backingEndsAt), endsAt: BigInt(f.endsAt), state: f.state, backAtk: BigInt(f.backAtk), backDef: BigInt(f.backDef) };
    },
  };
}
