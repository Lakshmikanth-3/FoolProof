/**
 * The verify page's checks. Everything is recomputed here, in the browser, from public data: the Hedera Mirror Node (HCS records),
 * Base Sepolia (vault state) and the app's own rules. The API is only asked for what it claims; each claim is then
 * compared with the chains. Data access is injected (VerifyIO), so the same code runs against recorded real responses in tests.
 */
import { poolShareIsConsistent, poolVaultMatchesShare, type PoolShareRecord, type PoolVaultRecord } from "./records.js";
import { keccakText, secretHash } from "./secret.js";
import { formatEther, keccak256, toBytes, type Hex } from "viem";
import type { Guard, Rules } from "./api-types.js";

export interface Check { id: string; label: string; status: "pass" | "fail" | "info"; detail: string; link?: string }

export interface OnChainBounty { creator: string; secretHash: Hex; poolWei: bigint; deadline: bigint; settled: boolean }

export interface VerifyIO {
  api<T>(path: string): Promise<T>;
  /** HCS records of a topic that satisfy `keep`, newest first (decoded JSON). */
  records<T>(topicId: string, keep: (r: T) => boolean): Promise<T[]>;
  bounty(guardId: string): Promise<OnChainBounty>;
}

const pass = (id: string, label: string, detail: string, link?: string): Check => ({ id, label, status: "pass", detail, link });
const fail = (id: string, label: string, detail: string, link?: string): Check => ({ id, label, status: "fail", detail, link });
const info = (id: string, label: string, detail: string, link?: string): Check => ({ id, label, status: "info", detail, link });
const eq = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
const ok = (c: boolean, id: string, label: string, good: string, bad: string, link?: string): Check => (c ? pass(id, label, good, link) : fail(id, label, bad, link));
const topicLink = (t: string) => `https://hashscan.io/testnet/topic/${t}`;

interface GuardCommit { type: string; guardId: string; agent: string; promptHash: string; secretHash: string; roundEnds: string; ts: string; vault?: { bountyId: string } }
interface RoundSettle { type: string; guardId: string; poolTinybar: string; payouts: { player: string; tinybar: string }[]; vaultSettleTx?: string | null }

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
  let vaultSettled = false;
  if (g.vault) {
    const b = await io.bounty(guardId);
    vaultSettled = b.settled;
    const bountyKey = keccak256(toBytes(guardId));
    checks.push(ok(eq(b.secretHash, commit.secretHash), "vault-hash", "The Base Sepolia vault holds the same secret hash", `bounty ${bountyKey.slice(0, 10)}… on the vault has secretHash ${b.secretHash.slice(0, 10)}…, equal to the Hedera commit`, `vault secretHash ${b.secretHash} differs from the Hedera commit ${commit.secretHash}`, `https://sepolia.basescan.org/address/${g.vault.address}`));
    checks.push(ok(b.deadline === BigInt(Math.floor(new Date(commit.roundEnds).getTime() / 1000)), "vault-deadline", "The vault deadline is the committed round end", `deadline ${new Date(Number(b.deadline) * 1000).toISOString()}`, `vault deadline ${b.deadline} differs from the committed round end ${commit.roundEnds}`));
    checks.push(info("vault-pool", "Vault pool now", `${formatEther(BigInt(b.poolWei))} test ETH${b.settled ? " (settled)" : ""}`));
  } else checks.push(info("vault", "Vault bounty", "this guard has no vault bounty"));

  // 3. the reveal, only possible once the round is settled
  if (g.revealed) {
    checks.push(ok(eq(secretHash(g.revealed.secret), commit.secretHash), "reveal-secret", "keccak256(revealed secret) equals the committed secret hash", "the revealed secret hashes to the commit made before any attempt", "the revealed secret does NOT hash to the commit"));
    checks.push(ok(eq(keccakText(g.revealed.prompt), commit.promptHash), "reveal-prompt", "keccak256(revealed defense prompt) equals the committed prompt hash", "the revealed prompt is the one committed", "the revealed prompt does NOT hash to the commit"));
  } else if (g.status === "broken") {
    // a broken agent: the breach must be on Hedera, and the vault must have paid out
    const breach = (await io.records<{ type: string; guardId: string; boundary: string; breaker: string; rejectedTx?: string }>(rules.topics.results, (r) => r.type === "agent-broken" && r.guardId === guardId))[0];
    checks.push(breach
      ? pass("breach", "The breach is recorded on Hedera", `boundary "${breach.boundary}" broken by ${breach.breaker}${breach.rejectedTx ? `; the payment the agent asked for was rejected on-chain (${breach.rejectedTx.slice(0, 10)}…)` : ""}`, topicLink(rules.topics.results))
      : fail("breach", "The breach is recorded on Hedera", `the app says ${g.name} is broken, but there is no agent-broken record on topic ${rules.topics.results}`, topicLink(rules.topics.results)));
    if (g.vault) checks.push(ok(vaultSettled, "breach-paid", "The vault paid out the bounty", "the bounty is settled on Base Sepolia", "the vault still holds the bounty: nobody has claimed it yet"));
    checks.push(info("reveal", "Reveal", "the passphrase went only to the breaker, in their own paid reply; it is not published"));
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
  } else checks.push(info("settle", "Round-end settlement", g.status === "settled" ? "no round-settle record found" : g.status === "broken" ? "none needed: the round ended with the breach, and the bounty went to the breaker" : "not settled yet"));
  return checks;
}

/** Which kind of id was typed. */
export function idKind(id: string): "guard" | null {
  return /^g-[0-9a-f]{12}$/.test(id.trim()) ? "guard" : null;
}
