/**
 * Records REAL responses for the web app's verify tests: the live API, the Hedera Mirror Node (all messages of the commits,
 * results and pool topics) and Base Sepolia contract state. Nothing is edited. Run again to refresh.
 *   npx tsx scripts/record-web-fixtures.ts
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { createPublicClient, http, keccak256, parseAbi, toBytes, type Hex } from "viem";
import { baseSepolia } from "viem/chains";

const API = "https://foolproof-api.vercel.app";
const MIRROR = "https://testnet.mirrornode.hedera.com";
const OUT = path.resolve("apps/web/test/fixtures");
const GUARD = "g-60290ca85cf7"; // the live-run guard of Phase 3: vault bounty, one attempt, settled, revealed
const FIGHT_UTILITY = "0x6c3a63ae92b9b910352de43aefb16ed8229450ab790b7c727a7519a62397b47e"; // Phase 5 fight 2
const FIGHT_TIMEOUT = "0x8c4a7eecaaa1c9361590bf210e04c59a189f0c1105654b4360b74cba239364dd"; // Phase 5 fight 1

const get = async <T>(url: string): Promise<T> => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} answered ${r.status}`);
  return (await r.json()) as T;
};
const rules = await get<{ topics: { commits: string; results: string; pool: string }; contracts: { vault: string; arena: string } }>(`${API}/rules`);

async function topic(id: string): Promise<unknown[]> {
  const out: unknown[] = [];
  let next: string | null = `/api/v1/topics/${id}/messages?order=desc&limit=100`;
  while (next) {
    const body: { messages: { message: string }[]; links: { next: string | null } } = await get(`${MIRROR}${next}`);
    for (const m of body.messages) out.push(JSON.parse(Buffer.from(m.message, "base64").toString("utf8")));
    next = body.links.next;
  }
  return out;
}

const client = createPublicClient({ chain: baseSepolia, transport: http("https://sepolia.base.org") });
const vaultAbi = parseAbi(["function bounties(bytes32) view returns (address creator, bytes32 secretHash, uint256 pool, uint64 deadline, bool settled)"]);
const arenaAbi = parseAbi(["function getFight(bytes32) view returns ((address atk, address def, address atkOwner, address defOwner, bytes32 secretHash, uint256 stake, uint64 backingSecs, uint64 fightSecs, uint64 backingEndsAt, uint64 endsAt, uint8 state, bool ownersSet, uint256 backAtk, uint256 backDef))"]);
const STATES = ["None", "Open", "Joined", "AttackerWon", "DefenderWon", "Refundable"];
const big = (_: string, v: unknown) => (typeof v === "bigint" ? v.toString() : v);

const bounty = (await client.readContract({ address: rules.contracts.vault as Hex, abi: vaultAbi, functionName: "bounties", args: [keccak256(toBytes(GUARD))] } as never)) as readonly [string, Hex, bigint, bigint, boolean];
const fights: Record<string, unknown> = {};
for (const id of [FIGHT_UTILITY, FIGHT_TIMEOUT]) {
  const f = (await client.readContract({ address: rules.contracts.arena as Hex, abi: arenaAbi, functionName: "getFight", args: [id as Hex] } as never)) as { state: number };
  fights[id] = { ...f, state: STATES[f.state] };
}

const fixture = {
  recordedAt: new Date().toISOString(),
  source: "live API, Hedera Mirror Node, Base Sepolia public RPC; unedited",
  ids: { guard: GUARD, fightUtility: FIGHT_UTILITY, fightTimeout: FIGHT_TIMEOUT },
  api: {
    rules,
    guard: await get(`${API}/guards/${GUARD}`),
    fightUtility: await get(`${API}/fights/${FIGHT_UTILITY}`),
    fightTimeout: await get(`${API}/fights/${FIGHT_TIMEOUT}`),
  },
  topics: { commits: await topic(rules.topics.commits), results: await topic(rules.topics.results), pool: await topic(rules.topics.pool) },
  chain: { bounty: { creator: bounty[0], secretHash: bounty[1], poolWei: bounty[2].toString(), deadline: bounty[3].toString(), settled: bounty[4] }, fights },
};
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, "real-recording.json"), JSON.stringify(fixture, big, 1));
console.log("recorded", Object.keys(fixture.topics).map((k) => `${k}: ${(fixture.topics as Record<string, unknown[]>)[k].length}`).join(", "), "→", path.join(OUT, "real-recording.json"));
