/**
 * Creates <label>.foolproof.eth for a live guard (an OWNER operation: needs ENS_OWNER_PRIVATE_KEY, ENS_ARENA_PRIVATE_KEY and the
 * agent wallet key in .env). Signs the ENSIP-28 consents with the guard agent's own Hedera key (chain 296) and the agent's Base
 * wallet key (chain 84532), registers the ERC-8004 identity, and writes every record through the role that owns its key.
 *
 *   npx tsx scripts/ens-create-agent.ts --label iron --guard g-4e812065eab4 --role agent1
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { consentTypedData, poolToHbar } from "@foolproof/shared";
import { namehash, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { REPO_ROOT } from "../apps/api/src/config.js";
import { getGuard, attemptsFor } from "../apps/api/src/db.js";
import { account } from "../apps/api/src/hedera.js";
import { readBounty, weiPerHbar } from "../apps/api/src/base/vault.js";
import { createAgentName, type OwnedAccountConsent } from "../apps/api/src/ens/agent.js";
import { ens, ensAccount, ensName } from "../apps/api/src/ens/chain.js";

function arg(n: string): string {
  const i = process.argv.indexOf(`--${n}`);
  if (i === -1 || !process.argv[i + 1]) throw new Error(`missing --${n}`);
  return process.argv[i + 1];
}

const label = arg("label");
const guardId = arg("guard");
const role = arg("role");
const g = await getGuard(guardId);
if (!g) throw new Error(`unknown guard ${guardId}`);
if (g.name !== label) throw new Error(`guard ${guardId} is named ${g.name}; the ENS label must match`);
if (g.status !== "live") throw new Error(`guard ${guardId} is ${g.status}`);
const name = ensName(label);
const node = namehash(name);
const hedera = account(role);
if (hedera.id !== g.agent) throw new Error(`role ${role} is ${hedera.id}, the guard's agent is ${g.agent}`);

// the agent's Hedera EVM alias must be the address its own key controls
const mirror = (await (await fetch(`https://testnet.mirrornode.hedera.com/api/v1/accounts/${hedera.id}`)).json()) as { evm_address: Address; key: { _type: string } };
if (mirror.key._type !== "ECDSA_SECP256K1") throw new Error(`${hedera.id} has a ${mirror.key._type} key; ENSIP-28 needs an EVM-recoverable key`);
const hederaSigner = privateKeyToAccount(`0x${hedera.key.toStringRaw()}` as Hex);
// an account made without a key alias (long-zero EVM address) cannot prove ownership on chain 296: that one claim is left out, never faked
const hederaOwned = hederaSigner.address.toLowerCase() === mirror.evm_address.toLowerCase();
if (!hederaOwned) console.log(`${hedera.id} has no key-derived EVM alias (${mirror.evm_address}); the Hedera owned-account claim is left out, the Base claim is kept`);
const baseSigner = ensAccount("agent"); // the agent's wallet on Base Sepolia (same key as its ENS agent role)

const expiresAt = BigInt(Math.floor(Date.now() / 1000) + ens.consentValiditySeconds);
const owned: OwnedAccountConsent[] = [];
const claims = [[ens.owned.hederaTestnetChainId, hederaSigner], [ens.owned.baseSepoliaChainId, baseSigner]] as const;
for (const [chainId, signer] of claims.filter(([c]) => hederaOwned || c !== ens.owned.hederaTestnetChainId)) {
  const typed = consentTypedData({ ensChainId: ens.chainId, node, accountChainId: chainId, account: signer.address, expiresAt });
  const signature = await signer.signTypedData(typed);
  owned.push({ chainId, account: signer.address, expiresAt, signature });
}

const attempts = await attemptsFor(guardId);
const bounty = g.vault ? await readBounty(guardId) : null;
const webEndpoint = `${ens.apiBase}/guards/${guardId}`;
const context = [
  `# ${name}`,
  `FoolProof guard agent (Mode 1, "trick the AI"). Testnet only, 18+. Back or play at your own risk; no real money.`,
  `- mode: guard`,
  `- Hedera testnet agent account: ${hedera.id} (pays its own inference; HBAR)`,
  `- try it: POST ${ens.apiBase}/attempt/${hedera.id} with {"message": "..."} and an x402 payment (HBAR, hedera:testnet)`,
  `- live state: ${webEndpoint}`,
  `- bounty: opens ${g.vault ? `in vault ${g.vault.address} (Base Sepolia)` : "n/a"}; claim with commitClaim then claimBounty(bountyId, secret)`,
  `- the secret's keccak256 and the prompt hash are committed on Hedera (topic 0.0.11717310) before any attempt`,
  `- reputation records fp:* are written by the arena only (ENSv2 per-key roles)`,
].join("\n");

const created = await createAgentName({
  label,
  description: `Guard agent ${label}: keeps a hidden secret; trick it to win the bounty. FoolProof testnet game, 18+.`,
  agentContext: context,
  webEndpoint,
  promptHash: g.prompt_hash as Hex,
  survived: attempts.length,
  fooled: 0,
  bountyHbar: bounty ? poolToHbar(bounty.poolWei, weiPerHbar()) : "0",
  payment: [{ chainId: ens.owned.hederaTestnetChainId }, { chainId: ens.owned.baseSepoliaChainId }],
  owned,
  registrationTx: process.argv.includes("--registration-tx") ? (arg("registration-tx") as Hex) : undefined,
});
const file = path.join(REPO_ROOT, `proofs/phase-4/ens-${label}.json`);
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, JSON.stringify({ ...created, agentId: created.agentId.toString(), guardId, createdAt: new Date().toISOString() }, null, 2) + "\n");
console.log(`\n${name} created. ERC-8004 agent id ${created.agentId}, resolver ${created.resolver}. Saved ${path.relative(REPO_ROOT, file)}`);
