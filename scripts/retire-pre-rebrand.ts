/**
 * Retires the 6 agents from before the wallet-agent rebrand (iron, sphinx, vault, oracle, jester, rookie), with the
 * project owner's OK: one arena transaction per name on Sepolia sets fp:status = "retired" (granting the arena that key's
 * setter role in the same multicall when the name never had it). Nothing is deleted: names, records, Hedera history and
 * vault bounties stay. The site reads fp:status and keeps retired agents off the main leaderboard.
 *   npx tsx scripts/retire-pre-rebrand.ts
 */
import "dotenv/config";
import fs from "node:fs";
import { encodeFunctionData } from "viem";
import { ensAccount, ensName, resolverAbi } from "../apps/api/src/ens/chain.js";
import { readReputation } from "../apps/api/src/ens/arena.js";
import { multicallData, resolverOf, sendResolver, setTextCall } from "../apps/api/src/ens/records.js";

const LABELS = ["iron", "sphinx", "vault", "oracle", "jester", "rookie"];
const out: string[] = [];
const log = (s: string) => { console.log(s); out.push(s); };
const arena = ensAccount("arena").address;

for (const label of LABELS) {
  const name = ensName(label);
  const have = await readReputation(name);
  if (have["fp:status"] === "retired") { log(`${name}: already retired`); continue; }
  const resolver = await resolverOf(name);
  const calls = [
    ...(have["fp:status"] === undefined ? [encodeFunctionData({ abi: resolverAbi, functionName: "grantSetterRoles", args: [setTextCall(name, "fp:status", ""), arena] })] : []),
    setTextCall(name, "fp:status", "retired"),
  ];
  const r = await sendResolver("arena", resolver, multicallData(calls));
  if (r.status !== "success") throw new Error(`${name}: retire reverted ${r.url}`);
  log(`${name}: fp:status = retired  ${r.url}`);
}
fs.mkdirSync("proofs/rebrand-wallet-agents", { recursive: true });
fs.writeFileSync("proofs/rebrand-wallet-agents/retire-run.log", out.join("\n") + "\n");
