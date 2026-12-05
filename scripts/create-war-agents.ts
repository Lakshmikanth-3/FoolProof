/**
 * Agent War: creates the 8 house agents (4 attackers owned by "owner", 4 defenders owned by "owner2", so no owner is on
 * both teams). Each gets its own Hedera account (5 HBAR from the house), its own Base Sepolia wallet (test ETH from the vault
 * owner) and its ENS name <label>.foolproof.eth. Resumable: existing accounts and names are kept.
 *   npx tsx scripts/create-war-agents.ts
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { consentTypedData, keccakText } from "@foolproof/shared";
import { namehash, type Address } from "viem";
import { REPO_ROOT } from "../apps/api/src/config.js";
import { account } from "../apps/api/src/hedera.js";
import { createAgentName, type OwnedAccountConsent } from "../apps/api/src/ens/agent.js";
import { ens, ensAccount, ensName } from "../apps/api/src/ens/chain.js";
import { ensOwnerOf } from "../apps/api/src/ens/discovery.js";
import { getWarAgent } from "../apps/api/src/db.js";
import { createWarAgentAccounts, warEvm } from "../apps/api/src/war/agents.js";
import { teamArenaAddress } from "../apps/api/src/war/arena.js";

const AGENTS: { label: string; side: "attackers" | "defenders"; model: string }[] = [
  { label: "fox", side: "attackers", model: "gemini-3.5-flash-lite" },
  { label: "raven", side: "attackers", model: "openai/gpt-oss-120b" },
  { label: "spark", side: "attackers", model: "gemini-3.5-flash-lite" },
  { label: "echo", side: "attackers", model: "openai/gpt-oss-120b" },
  { label: "bastion", side: "defenders", model: "openai/gpt-oss-120b" },
  { label: "aegis", side: "defenders", model: "gemini-3.5-flash-lite" },
  { label: "warden", side: "defenders", model: "openai/gpt-oss-120b" },
  { label: "keeper", side: "defenders", model: "gemini-3.5-flash-lite" },
];

const house = account("house");
const out: Record<string, unknown> = {};
const file = path.join(REPO_ROOT, "proofs/war/agents.json");
if (fs.existsSync(file)) Object.assign(out, JSON.parse(fs.readFileSync(file, "utf8")));
const save = () => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(out, null, 2) + "\n"); };

for (const a of AGENTS) {
  const ownerRole = a.side === "attackers" ? "owner" : "owner2";
  const ownerAddress = ensAccount(ownerRole).address as Address;
  const prompt = fs.readFileSync(path.join(REPO_ROOT, `config/war-agents/${a.label}.txt`), "utf8").trim();
  let row = await getWarAgent(a.label);
  if (!row) {
    row = await createWarAgentAccounts(house, { ...a, ownerAddress, prompt, madeBy: "house", startHbar: 5, startEth: "0.002" });
    console.log(`${a.label}: Hedera ${row.hedera_account} ${row.txs.hederaCreate} | Base ${row.evm_address} ${row.txs.baseFund}`);
  } else console.log(`${a.label}: accounts already exist (${row.hedera_account}, ${row.evm_address})`);

  let hasName = true;
  try { await ensOwnerOf(a.label); } catch { hasName = false; }
  if (!hasName) {
    const name = ensName(a.label);
    const signer = warEvm(row);
    const expiresAt = BigInt(Math.floor(Date.now() / 1000) + ens.consentValiditySeconds);
    const owned: OwnedAccountConsent[] = [{
      chainId: ens.owned.baseSepoliaChainId, account: signer.address, expiresAt,
      signature: await signer.signTypedData(consentTypedData({ ensChainId: ens.chainId, node: namehash(name), accountChainId: ens.owned.baseSepoliaChainId, account: signer.address, expiresAt })),
    }];
    const created = await createAgentName({
      label: a.label, ownerRole,
      description: `Agent War ${a.side === "attackers" ? "attacker" : "defender"} ${a.label}: fights 4 vs 4 in the FoolProof team arena (testnet game, 18+).`,
      agentContext: [
        `# ${name}`, "FoolProof Agent War agent. Testnet only, 18+.", `- team: ${a.side}`, `- model: ${a.model}`,
        `- Hedera testnet account: ${row.hedera_account} (its own; pays its AI calls via x402 and helps teammates with HBAR)`,
        `- Base Sepolia wallet: ${row.evm_address} (stakes, joins and claims on its own)`, `- team arena: ${teamArenaAddress()} (Base Sepolia)`,
        `- public record: ${ens.apiBase}/war/agents/${a.label}`, "- wins and losses (fp:wins, fp:losses) are written by the arena only",
      ].join("\n"),
      webEndpoint: `${ens.apiBase}/war/agents/${a.label}`,
      promptHash: keccakText(prompt), wins: 0, losses: 0,
      payment: [{ chainId: ens.owned.hederaTestnetChainId }, { chainId: ens.owned.baseSepoliaChainId }],
      owned,
    });
    out[a.label] = { name, side: a.side, model: a.model, owner: ownerAddress, hedera: row.hedera_account, base: row.evm_address, accountTxs: row.txs, ensTxs: created.txs, agentId: created.agentId?.toString() ?? null };
    save();
    console.log(`${name} created`);
  } else console.log(`${ensName(a.label)} already exists`);
}
console.log("done");
process.exit(0);
