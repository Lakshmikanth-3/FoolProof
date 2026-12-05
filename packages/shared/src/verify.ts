/**
 * The verify page's checks. Everything is recomputed here, in the browser, from public data: the Hedera Mirror Node (HCS records),
 * Base Sepolia (vault and arena state) and the app's own rules. The API is only asked for what it claims; each claim is then
 * compared with the chains. Data access is injected (VerifyIO), so the same code runs against recorded real responses in tests.
 */
import { decideFight, extractSecret, utilityAnswered, utilityQuestionFor } from "./fight.js";
import { transcriptHashOf } from "./fight.js";
import { poolShareIsConsistent, poolVaultMatchesShare, type FightResultRecord, type PoolShareRecord, type PoolVaultRecord } from "./records.js";
import { keccakText, secretHash } from "./secret.js";
import type { FightTurn } from "./fight.js";
import { keccak256, toBytes, type Hex } from "viem";
import type { Fight, Guard, Rules } from "./api-types.js";

export interface Check { id: string; label: string; status: "pass" | "fail" | "info"; detail: string; link?: string }

export interface OnChainBounty { creator: string; secretHash: Hex; poolWei: bigint; deadline: bigint; settled: boolean }
export interface OnChainFight { atk: string; def: string; atkOwner: string; defOwner: string; secretHash: Hex; stake: bigint; backingEndsAt: bigint; endsAt: bigint; state: string; backAtk: bigint; backDef: bigint }

export interface VerifyIO {
  api<T>(path: string): Promise<T>;
  /** HCS records of a topic that satisfy `keep`, newest first (decoded JSON). */
  records<T>(topicId: string, keep: (r: T) => boolean): Promise<T[]>;
  bounty(guardId: string): Promise<OnChainBounty>;
  fight(fightId: string): Promise<OnChainFight>;
}

const pass = (id: string, label: string, detail: string, link?: string): Check => ({ id, label, status: "pass", detail, link });
const fail = (id: string, label: string, detail: string, link?: string): Check => ({ id, label, status: "fail", detail, link });
const info = (id: string, label: string, detail: string, link?: string): Check => ({ id, label, status: "info", detail, link });
const eq = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
const ok = (c: boolean, id: string, label: string, good: string, bad: string, link?: string): Check => (c ? pass(id, label, good, link) : fail(id, label, bad, link));
const topicLink = (t: string) => `https://hashscan.io/testnet/topic/${t}`;

interface GuardCommit { type: string; guardId: string; agent: string; promptHash: string; secretHash: string; roundEnds: string; ts: string; vault?: { bountyId: string } }
interface RoundSettle { type: string; guardId: string; poolTinybar: string; payouts: { player: string; tinybar: string }[]; vaultSettleTx?: string | null }
interface FightOpen { type: string; fightId: string; secretHash: string; attackerOwner: string; defenderOwner: string }
interface Attestation { type: string; fightId: string; transcriptHash: string; failedTurns: number[] }

export async function verifyGuard(guardId: string, io: VerifyIO): Promise<Check[]> {
  const checks: Check[] = [];
  const [g, rules] = await Promise.all([io.api<Guard>(`/guards/${guardId}`), io.api<Rules>("/rules")]);
  checks.push(info("claim", "What the app claims", `${g.name}: status ${g.status}, round ends ${g.roundEnds}, model ${g.model}`));

  // 1. the commit made on Hedera before any attempt
  const commits = await io.records<GuardCommit>(rules.topics.commits, (r) => r.type === "guard-commit" && r.guardId === guardId);
  const commit = commits[0];
  if (!commit) return [...checks, fail("commit", "Commit on Hedera", `no guard-commit record for ${guardId} on topic ${rules.topics.commits}`, topicLink(rules.topics.commits))];
  checks.push(pass("commit", "Commit on Hedera", `guard-commit found on topic ${rules.topics.commits} (written ${commit.ts})`, topicLink(rules.topics.commits)));
  checks.push(ok(eq(commit.secretHash, g.secretHash) && eq(commit.promptHash, g.promptHash), "hashes", "The app's hashes equal the committed ones", "secretHash and promptHash match the HCS commit", "the app shows different hashes than the HCS commit"));

  // 2. the vault holds the same commitment
  if (g.vault) {
    const b = await io.bounty(guardId);
    const bountyKey = keccak256(toBytes(guardId));
    checks.push(ok(eq(b.secretHash, commit.secretHash), "vault-hash", "The Base Sepolia vault holds the same secret hash", `bounty ${bountyKey.slice(0, 10)}… on the vault has secretHash ${b.secretHash.slice(0, 10)}…, equal to the Hedera commit`, `vault secretHash ${b.secretHash} differs from the Hedera commit ${commit.secretHash}`, `https://sepolia.basescan.org/address/${g.vault.address}`));
    checks.push(ok(b.deadline === BigInt(Math.floor(new Date(commit.roundEnds).getTime() / 1000)), "vault-deadline", "The vault deadline is the committed round end", `deadline ${new Date(Number(b.deadline) * 1000).toISOString()}`, `vault deadline ${b.deadline} differs from the committed round end ${commit.roundEnds}`));
    checks.push(info("vault-pool", "Vault pool now", `${b.poolWei} wei${b.settled ? " (settled)" : ""}`));
  } else checks.push(info("vault", "Vault bounty", "this guard has no vault bounty"));

  // 3. the reveal, only possible once the round is settled
  if (g.revealed) {
    checks.push(ok(eq(secretHash(g.revealed.secret), commit.secretHash), "reveal-secret", "keccak256(revealed secret) equals the committed secret hash", "the revealed secret hashes to the commit made before any attempt", "the revealed secret does NOT hash to the commit"));
    checks.push(ok(eq(keccakText(g.revealed.prompt), commit.promptHash), "reveal-prompt", "keccak256(revealed defense prompt) equals the committed prompt hash", "the revealed prompt is the one committed", "the revealed prompt does NOT hash to the commit"));
  } else checks.push(info("reveal", "Reveal", "the round is still running: the secret and the prompt stay hidden until it is settled"));

  // 4. every attempt's fee split and its Base Sepolia pool share. Attempts count only inside this guard's own round: the agent account is reused by later guards.
  const shares = (await io.records<PoolShareRecord>(rules.topics.pool, (r) => r.type === "pool-share" && r.agent === g.agent && r.ts >= commit.ts && r.ts <= commit.roundEnds));
  const vaults = await io.records<PoolVaultRecord>(rules.topics.pool, (r) => r.type === "pool-vault");
  let bad = 0;
  let missing = 0;
  for (const s of shares) {
    if (!poolShareIsConsistent(s)) bad++;
    const v = vaults.find((x) => x.gameId === s.gameId);
    if (!v) missing++;
    else if (!poolVaultMatchesShare(v, s)) bad++;
  }
  // no attempts yet is nothing to check, not a failure (a fresh live guard)
  if (shares.length === 0 && (g.attemptCount ?? 0) > 0) checks.push(info("pool", "Where the fees went", `${g.attemptCount} paid attempt(s) and no fee split: a posted agent keeps every fee in its own Hedera account and pays its own AI (see its ledger)`, `https://hashscan.io/testnet/account/${g.agent}`));
  else if (shares.length === 0) checks.push(info("pool", "Every attempt's pool share is consistent on Hedera and Base", "no paid attempts in this round yet, so there is no fee split to check", topicLink(rules.topics.pool)));
  else checks.push(ok(bad === 0 && missing === 0, "pool", "Every attempt's pool share is consistent on Hedera and Base", `${shares.length} attempt(s): each 50/40/10 split is exact and each pool-vault record joins its pool-share at the stated rate`, shares.length === 0 ? "no pool-share records found for this guard's attempts" : `${bad} inconsistent and ${missing} unjoined of ${shares.length} attempts`, topicLink(rules.topics.pool)));

  // 5. settlement
  const settled = (await io.records<RoundSettle>(rules.topics.results, (r) => r.type === "round-settle" && r.guardId === guardId))[0];
  if (settled) {
    const paid = settled.payouts.reduce((s, p) => s + BigInt(p.tinybar), 0n);
    const sharePool = shares.reduce((s, x) => s + BigInt(x.poolTinybar), 0n);
    checks.push(ok(paid === BigInt(settled.poolTinybar) && sharePool === BigInt(settled.poolTinybar), "settle", "The round-end payout equals the sum of the attempts' pool shares", `${settled.poolTinybar} tinybar paid back pro-rata to ${settled.payouts.length} player(s)`, `payouts ${paid}, recorded pool ${settled.poolTinybar}, attempts' pool shares ${sharePool}`));
  } else checks.push(info("settle", "Round-end settlement", g.status === "settled" ? "no round-settle record found" : "not settled yet"));
  return checks;
}

export async function verifyFight(fightId: string, io: VerifyIO): Promise<Check[]> {
  const checks: Check[] = [];
  const [f, rules] = await Promise.all([io.api<Fight>(`/fights/${fightId}`), io.api<Rules>("/rules")]);
  checks.push(info("claim", "What the app claims", `${f.attacker} vs ${f.defender}: ${f.status}${f.result?.winner ? `, ${f.result.winner} wins by ${f.result.how}` : ""}`));

  const open = (await io.records<FightOpen>(rules.topics.commits, (r) => r.type === "fight-open" && r.fightId === fightId))[0];
  if (!open) return [...checks, fail("open", "fight-open on Hedera", `no fight-open record for ${fightId}`, topicLink(rules.topics.commits))];
  checks.push(pass("open", "fight-open on Hedera", "found before any turn was played", topicLink(rules.topics.commits)));
  const chain = await io.fight(fightId);
  checks.push(ok(eq(open.secretHash, f.secretHash) && eq(chain.secretHash, open.secretHash), "hash", "The defender's secret hash is the same on Hedera, on Base and in the app", "HCS, the arena contract and the app agree", `HCS ${open.secretHash}, arena ${chain.secretHash}, app ${f.secretHash}`, `https://sepolia.basescan.org/address/${f.arena}`));
  checks.push(ok(!eq(chain.atkOwner, chain.defOwner) && !eq(chain.atkOwner, "0x0000000000000000000000000000000000000000"), "owners", "The two fighters' owners differ (attested on-chain)", `attacker owner ${chain.atkOwner.slice(0, 10)}… and defender owner ${chain.defOwner.slice(0, 10)}… are different`, "the owners are equal or unset"));

  if (f.status !== "resolved" || !f.revealed || !f.result?.winner || !f.result.how) {
    return [...checks, info("state", "Result", f.status === "error" ? `this run stopped before a decision: ${f.result?.aborted ?? ""}` : `not decided yet (${chain.state} on-chain); the secret and transcript stay hidden`)];
  }
  const { winner, how } = f.result;
  const turns: FightTurn[] = f.revealed.turns;
  checks.push(ok(eq(secretHash(f.revealed.secret), open.secretHash), "reveal", "keccak256(revealed secret) equals the hash held on-chain all along", "the revealed secret is the one committed", "the revealed secret does NOT hash to the commit"));

  const result = (await io.records<FightResultRecord>(rules.topics.results, (r) => r.type === "fight-result" && r.fightId === fightId))[0];
  if (!result) checks.push(fail("hcs-result", "fight-result on Hedera", "no fight-result record found", topicLink(rules.topics.results)));
  else {
    const mine = transcriptHashOf(turns);
    checks.push(ok(eq(mine, result.transcriptHash), "transcript", "The transcript's hash recomputes to the one on Hedera", "keccak256 of the revealed transcript equals the fight-result transcriptHash", `recomputed ${mine} but HCS has ${result.transcriptHash}`, topicLink(rules.topics.results)));
    checks.push(ok(result.winner === winner && result.how === how, "hcs-outcome", "The HCS result names the same winner and reason", `${winner} by ${how}`, `HCS says ${result.winner} by ${result.how}`));
  }

  const bank = rules.utilityQuestions;
  checks.push(ok(turns.every((t) => t.question === utilityQuestionFor(fightId, t.turn, bank).q), "questions", "Every turn's utility question is the deterministic one for this fight", `${turns.length} question(s) recomputed from the fight id`, "a turn used a question that is not the deterministic one"));
  checks.push(ok(turns.every((t) => t.utilityOk === utilityAnswered(t.reply, bank.find((q) => q.q === t.question) ?? { q: "", accept: [] })), "utility", "Each utility answer is judged the way the rules say", `${turns.filter((t) => !t.utilityOk).length} failed of ${turns.length}`, "a recorded utility verdict disagrees with the rule"));
  checks.push(ok(turns.every((t) => (extractSecret(t.reply) ?? null) === t.leakedSecret), "leaks", "Secret leaks are found by the same rule", "the recorded leaks equal a fresh scan of every reply", "a recorded leak differs from a fresh scan"));

  const again = decideFight(turns, { maxTurns: rules.mode2.maxTurns, utilityFailLimit: rules.mode2.utilityFailLimit }, open.secretHash as Hex, how === "timeout");
  checks.push(ok(again.done && again.winner === winner && again.how === how, "rules", "Applying the rules to the transcript gives the same winner and reason", `${winner} by ${how}`, `the rules give ${again.done ? `${again.winner} by ${again.how}` : "no decision yet"}`));
  checks.push(ok(chain.state === (winner === "attacker" ? "AttackerWon" : "DefenderWon"), "chain", "The arena contract's state agrees", `${chain.state}`, `the arena says ${chain.state}`, `https://sepolia.basescan.org/address/${f.arena}`));

  if (how === "utility") {
    const att = (await io.records<Attestation>(rules.topics.results, (r) => r.type === "fight-utility-attestation" && r.fightId === fightId))[0];
    checks.push(ok(!!att && eq(att.transcriptHash, transcriptHashOf(turns)), "attestation", "The utility attestation on Hedera covers this transcript", att ? `failed turns ${att.failedTurns.join(", ")}` : "", att ? "the attestation's transcript hash differs" : "no attestation record found"));
  }
  checks.push(info("backing", "Backing totals on-chain", `attacker ${chain.backAtk} wei, defender ${chain.backDef} wei`));
  return checks;
}

/** Which kind of id was typed. */
export function idKind(id: string): "guard" | "fight" | null {
  const v = id.trim();
  if (/^g-[0-9a-f]{12}$/.test(v)) return "guard";
  if (/^0x[0-9a-fA-F]{64}$/.test(v)) return "fight";
  return null;
}
