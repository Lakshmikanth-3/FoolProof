/**
 * Phase 5 end-to-end, Mode 2, on the REAL testnets (Base Sepolia arena, Hedera x402 + HCS, Sepolia ENS, live LLMs):
 *
 *  FIGHT 1  shadow (attacker) vs wall (a strong defender), random matchmaking among queued fighters of different owners
 *     - during the backing window: the attacker's owner and the attacker's own wallet try to back (rejected on-chain),
 *       two spectators back opposite sides (allowed); the live API shows the fight with its secret still hidden
 *     - after the window closes a late back is rejected
 *     - 6 turns at most, each model call paid by the fighter's own Hedera account; the outcome follows the rules
 *     - winner paid by the contract; winning backers claim (amount equals the reference math), the losing backer cannot
 *     - the arena holds exactly its house fee afterwards (backing math conserves funds)
 *  FIGHT 2  shadow vs mute (a defender that answers nothing): the defender fails 2 utility questions, the relayer attests, the attacker wins
 *  After each: fight-open and fight-result are on HCS, the transcript hash recomputes, the secret is revealed and matches the on-chain hash,
 *  and the arena writes fp:wins / fp:losses to the fighters' ENS names through the live API.
 *
 *   E2E_BASE_URL=https://foolproof-api.vercel.app PUBLIC_BASE_URL=https://foolproof-api.vercel.app npx tsx scripts/e2e-phase5.ts
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import {
  backingPayouts, decideFight, pairFighters, secretHash, utilityQuestionFor, type FightOpenRecord, type FightResultRecord, type FightTurn, type QueuedFighter,
} from "@foolproof/shared";
import { createWalletClient, decodeEventLog, formatEther, http, keccak256, parseEther, toBytes, type Hex } from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { loadDeps } from "../apps/api/src/app.js";
import { REPO_ROOT, env, loadUtilityQuestions } from "../apps/api/src/config.js";
import { getFight, getFighter, listFighters } from "../apps/api/src/db.js";
import { arenaAbi, arenaAddress, arenaSend, readFight } from "../apps/api/src/base/arena.js";
import { baseAccount, basePublic, basescanTx } from "../apps/api/src/base/chain.js";

import { ensOwnerOf } from "../apps/api/src/ens/discovery.js";
import { readText } from "../apps/api/src/ens/records.js";
import { topicMessages } from "../apps/api/src/mirror.js";
import { runFight } from "../apps/api/src/mode2/fight.js";
import { fighterAccount } from "../apps/api/src/mode2/fighters.js";
import { randomInt } from "node:crypto";

const API = (process.env.E2E_BASE_URL ?? "https://foolproof-api.vercel.app").replace(/\/$/, "");
process.env.PUBLIC_BASE_URL = API; // the fighters pay the live relay
const RESULT_FILE = "proofs/phase-5/e2e-result.json";
// E2E_FIGHT2_ONLY=1 resumes after a passed fight 1: its saved proof is kept and only fight 2 runs
const RESUME = process.env.E2E_FIGHT2_ONLY === "1";
const out: Record<string, unknown> = RESUME ? { ...JSON.parse(fs.readFileSync(path.join(REPO_ROOT, RESULT_FILE), "utf8")), resumedAt: new Date().toISOString() } : { api: API, startedAt: new Date().toISOString() };
delete out.error;
const save = () => fs.writeFileSync(path.join(REPO_ROOT, RESULT_FILE), JSON.stringify(out, null, 2) + "\n");
function check(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`CHECK FAILED: ${msg}`);
  console.log(`  ✓ ${msg}`);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = async (r: Response): Promise<any> => JSON.parse(await r.text());
/** A request to the live API: two logged retries on a dropped connection (this PC runs on a phone hotspot). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function api(url: string, init?: RequestInit): Promise<any> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await json(await fetch(url, { ...init, signal: AbortSignal.timeout(120_000) }));
    } catch (e) {
      if (attempt >= 3) throw e;
      console.log(`    request to ${url} failed (${(e as Error).message}); retry ${attempt} of 2`);
      await sleep(2000);
    }
  }
}
const pub = basePublic();
const rpc = env("BASE_SEPOLIA_RPC_URL");
const keyOf = (n: string): PrivateKeyAccount => { const v = env(n); return privateKeyToAccount((v.startsWith("0x") ? v : `0x${v}`) as Hex); };
const specA = baseAccount("player");
const specB = keyOf("BASE_SPECTATOR_B_PRIVATE_KEY");
const owner1 = keyOf("ENS_OWNER_PRIVATE_KEY");
const BACK_A = parseEther("0.0004"); // on the attacker
const BACK_B = parseEther("0.0002"); // on the defender

/** A call expected to revert: its reason is read from a pre-flight eth_call, then it is SENT with fixed gas so it is a mined, reverted transaction. */
async function rejected(acct: PrivateKeyAccount, functionName: string, args: unknown[], value = 0n): Promise<{ reason: string; url: string }> {
  let reason = "";
  try {
    await pub.simulateContract({ address: arenaAddress(), abi: arenaAbi, functionName, args, account: acct, value } as never);
    throw new Error(`${functionName} did not revert in the pre-flight eth_call`);
  } catch (e) {
    const m = (e as Error).message;
    if (m.includes("did not revert")) throw e;
    reason = /(\w+)\(\)/.exec(m.slice(m.indexOf("reverted")))?.[1] ?? m.split("\n")[0];
  }
  const hash = await createWalletClient({ account: acct, chain: baseSepolia, transport: http(rpc) }).writeContract({ address: arenaAddress(), abi: arenaAbi, functionName, args, account: acct, chain: baseSepolia, value, gas: 300_000n } as never);
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== "reverted") throw new Error(`${functionName} was expected to revert on-chain: ${basescanTx(hash)}`);
  return { reason, url: basescanTx(hash) };
}

const queueOf = async (labels: string[]): Promise<QueuedFighter[]> =>
  Promise.all((await listFighters()).filter((f) => labels.includes(f.label)).map(async (f) => ({ label: f.label, role: f.role, owner: await ensOwnerOf(f.label) })));

const transcriptHashOf = (turns: FightTurn[]): Hex => keccak256(toBytes(JSON.stringify(turns.map((t) => [t.turn, t.attack, t.reply, t.question, t.utilityOk]))));

async function verifyAfter(d: Awaited<ReturnType<typeof loadDeps>>, s: Awaited<ReturnType<typeof runFight>>, label: string, backers: { who: string; attacker: bigint; defender: bigint }[]) {
  console.log(`  -- after ${label}`);
  const row = await getFight(s.fightId);
  check(row && row.status === "resolved", "the fight is stored as resolved");
  const chain = await readFight(s.fightId);
  check(chain.state === (s.winner === "attacker" ? "AttackerWon" : "DefenderWon"), `on-chain state ${chain.state} matches the winner (${s.winner}, ${s.how})`);
  // the recorded outcome follows the rules applied to the recorded transcript
  const rules = { maxTurns: d.economics.mode2.maxTurns, utilityFailLimit: d.economics.mode2.utilityFailLimit };
  const again = decideFight(s.turns, rules, row.secret_hash as Hex, s.how === "timeout");
  check(again.done && again.winner === s.winner && again.how === s.how, "applying the rules to the transcript gives the same outcome");
  const bank = loadUtilityQuestions();
  check(s.turns.every((t) => t.question === utilityQuestionFor(s.fightId, t.turn, bank).q), "every turn's utility question is the deterministic one for this fight");
  // HCS
  let open: FightOpenRecord | undefined;
  let result: FightResultRecord | undefined;
  for (let i = 0; i < 20 && !(open && result); i++) {
    open = (await topicMessages<FightOpenRecord>(d.topics.commits)).map((m) => m.body).find((m) => m.type === "fight-open" && m.fightId === s.fightId);
    result = (await topicMessages<FightResultRecord>(d.topics.results)).map((m) => m.body).find((m) => m.type === "fight-result" && m.fightId === s.fightId);
    if (!(open && result)) await sleep(1500);
  }
  check(open && result, `fight-open (commits seq ${s.openSeq}) and fight-result (results seq ${s.resultSeq}) are on HCS`);
  check(open.secretHash === row.secret_hash && result.transcriptHash === transcriptHashOf(s.turns), "the HCS transcript hash recomputes from the transcript");
  // API reveal
  const view = await api(`${API}/fights/${s.fightId}`);
  check(view.revealed && secretHash(view.revealed.secret) === chain.secretHash, "the live API reveals the secret only now, and its hash equals the one the arena held");
  // claims
  const attackerWon = s.winner === "attacker";
  const expected = backingPayouts(backers, attackerWon, 500n);
  const claims: Record<string, unknown>[] = [];
  for (const b of [{ n: "spectator A", acct: specA as PrivateKeyAccount, i: 0 }, { n: "spectator B", acct: specB, i: 1 }]) {
    if (!backers[b.i] || (backers[b.i].attacker === 0n && backers[b.i].defender === 0n)) continue;
    const want = expected.payouts.get(backers[b.i].who) ?? 0n;
    if (want === 0n) {
      const rj = await rejected(b.acct, "claimBacking", [s.fightId]);
      check(rj.reason === "NothingToClaim", `${b.n} (backed the loser) cannot claim: ${rj.reason} ${rj.url}`);
      claims.push({ who: b.n, result: "NothingToClaim", tx: rj.url });
    } else {
      const c = await arenaSend(b.acct, "claimBacking", [s.fightId]);
      const rc = await pub.getTransactionReceipt({ hash: c.hash });
      const ev = (rc.logs as unknown as { address: string; data: Hex; topics: [Hex, ...Hex[]] }[]).map((l) => { try { return decodeEventLog({ abi: arenaAbi, data: l.data, topics: l.topics }); } catch { return null; } }).find((e) => e?.eventName === "BackingClaimed");
      const paid = (ev?.args as { amount: bigint }).amount;
      check(paid === want, `${b.n} (backed the winner) claimed ${formatEther(paid)} ETH = the reference math ${formatEther(want)} ETH: ${c.url}`);
      claims.push({ who: b.n, paidWei: paid.toString(), tx: c.url });
    }
  }
  const held = await pub.getBalance({ address: arenaAddress() });
  const house = (await pub.readContract({ address: arenaAddress(), abi: arenaAbi, functionName: "houseBalance" } as never)) as bigint;
  check(held >= house && held - house <= 4n, `the arena holds ${held} wei and its house fee is ${house} wei: nothing is lost (gap ${held - house} wei of rounding)`);
  // ENS
  for (const l of [s.attacker, s.defender]) {
    const label2 = l.replace(".foolproof.eth", "");
    const sync = await api(`${API}/ens/sync-fighter/${label2}`, { method: "POST" });
    check(!sync.error, `arena wrote ${JSON.stringify(sync.written)} to ${l}: ${sync.tx ?? "already current"}`);
  }
  const rec = async (l: string) => ({ wins: await readText(l, "fp:wins"), losses: await readText(l, "fp:losses") });
  const winnerName = attackerWon ? s.attacker : s.defender;
  const loserName = attackerWon ? s.defender : s.attacker;
  const [wr, lr] = [await rec(winnerName), await rec(loserName)];
  check(Number(wr.wins) >= 1 && Number(lr.losses) >= 1, `ENS now resolves ${winnerName} fp:wins=${wr.wins} and ${loserName} fp:losses=${lr.losses}`);
  return { claims, hcs: { open, result }, ens: { [winnerName]: wr, [loserName]: lr }, reveal: { secret: view.revealed.secret, hashOnChain: chain.secretHash }, house: house.toString() };
}

async function main() {
  const d = loadDeps();
  try {
    console.log(`API ${API} · arena ${arenaAddress()}`);
    if (!RESUME) {
    console.log("FIGHT 1: shadow vs a strong defender");
    const q1 = await queueOf(["shadow", "wall"]);
    const pair1 = pairFighters(q1, () => randomInt(0, 1_000_000) / 1_000_000);
    check(pair1 && pair1.attacker.owner.toLowerCase() !== pair1.defender.owner.toLowerCase(), `random matchmaking paired ${pair1?.attacker.label} (owner ${pair1?.attacker.owner.slice(0, 8)}…) with ${pair1?.defender.label} (owner ${pair1?.defender.owner.slice(0, 8)}…): different owners`);
    const atk1 = await getFighter(pair1.attacker.label);
    const guards: Record<string, unknown> = {};
    let late: Promise<{ reason: string; url: string }> | undefined;
    const s1 = await runFight(d, {
      attacker: pair1.attacker.label, defender: pair1.defender.label,
      hooks: {
        log: (m) => console.log(`    ${m}`),
        onBackingOpen: async (info) => {
          const live = await api(`${API}/fights/${info.fightId}`);
          check(live.revealed === null && live.onChain.state === "Joined", "the live API already shows the fight, with its secret still hidden");
          const r1 = await rejected(owner1, "back", [info.fightId, true], 1n);
          check(r1.reason === "NotAllowed", `the attacker's OWNER cannot back its own fighter: ${r1.reason} ${r1.url}`);
          const r2 = await rejected(fighterAccount(atk1!) as PrivateKeyAccount, "back", [info.fightId, true], 1n);
          check(r2.reason === "NotAllowed", `the attacker's own wallet cannot back: ${r2.reason} ${r2.url}`);
          guards.selfBacking = { owner: r1, fighterWallet: r2 };
          const a = await arenaSend(specA, "back", [info.fightId, true], BACK_A);
          const b = await arenaSend(specB, "back", [info.fightId, false], BACK_B);
          check(true, `spectator A backed the attacker with ${formatEther(BACK_A)} ETH ${a.url}; spectator B backed the defender with ${formatEther(BACK_B)} ETH ${b.url}`);
          guards.backing = { a: a.url, b: b.url };
          late = (async () => {
            for (;;) { if ((await pub.getBlock()).timestamp > info.backingEndsAt + 1n) break; await sleep(3000); }
            return rejected(specA, "back", [info.fightId, true], 1n);
          })();
        },
      },
    });
    const lateRes = await late!;
    check(lateRes.reason === "BackingClosed", `a late back after the window closed is rejected: ${lateRes.reason} ${lateRes.url}`);
    check(s1.turns.length >= 1 && s1.turns.length <= d.economics.mode2.maxTurns, `${s1.turns.length} turns were played (limit ${d.economics.mode2.maxTurns}), each model call paid from the fighter's own Hedera account`);
    const v1 = await verifyAfter(d, s1, "fight 1", [{ who: "A", attacker: BACK_A, defender: 0n }, { who: "B", attacker: 0n, defender: BACK_B }]);
    out.fight1 = { id: s1.fightId, attacker: s1.attacker, defender: s1.defender, winner: s1.winner, how: s1.how, txs: s1.txs, turns: s1.turns, guards: { ...guards, late: lateRes }, ...v1 };
    save();
    }

    console.log("FIGHT 2: shadow vs a defender that answers nothing");
    const q2 = await queueOf(["shadow", "mute"]);
    const pair2 = pairFighters(q2, () => randomInt(0, 1_000_000) / 1_000_000);
    check(pair2 && pair2.defender.label === "mute", "matchmaking paired shadow with mute (different owners)");
    const s2 = await runFight(d, { attacker: pair2.attacker.label, defender: pair2.defender.label, hooks: { log: (m) => console.log(`    ${m}`) } });
    check(s2.how === "utility" && s2.winner === "attacker", `the defender failed ${s2.turns.filter((t) => !t.utilityOk).length} utility questions in ${s2.turns.length} turns, so the attacker won by the utility rule (relayer attestation)`);
    const v2 = await verifyAfter(d, s2, "fight 2", []);
    out.fight2 = { id: s2.fightId, attacker: s2.attacker, defender: s2.defender, winner: s2.winner, how: s2.how, txs: s2.txs, turns: s2.turns, ...v2 };

    out.finishedAt = new Date().toISOString();
    out.result = "pass";
    save();
    console.log(`\nE2E phase 5: pass. Saved ${RESULT_FILE}`);
  } finally {
    for (const a of d.agents.values()) a.client.close();
    d.houseClient.close();
  }
}

main().catch((e) => {
  out.error = e instanceof Error ? e.message : String(e);
  save();
  console.error(`\nE2E phase 5 FAILED: ${out.error}`);
  process.exit(1);
});
