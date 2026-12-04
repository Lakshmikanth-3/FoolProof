/**
 * Creates a Mode 2 fighter: its Base Sepolia wallet (funded with test ETH, key sealed in the database), and its ENS name
 * <label>.foolproof.eth with the ENSIP records (an OWNER operation: it needs the owner keys in .env).
 *
 *   npx tsx scripts/create-fighter.ts --label shadow --role attacker --agent agent1 --owner owner --prompt config/fighters/shadow.txt --model gemini-3.5-flash-lite
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { consentTypedData, keccakText } from "@foolproof/shared";
import { namehash, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { REPO_ROOT } from "../apps/api/src/config.js";
import { account } from "../apps/api/src/hedera.js";
import { createAgentName, type OwnedAccountConsent } from "../apps/api/src/ens/agent.js";
import { ens, ensAccount, ensName } from "../apps/api/src/ens/chain.js";
import { arenaAddress } from "../apps/api/src/base/arena.js";
import { createFighter, fighterAccount } from "../apps/api/src/mode2/fighters.js";
import { getFighter } from "../apps/api/src/db.js";

function arg(n: string): string {
  const i = process.argv.indexOf(`--${n}`);
  if (i === -1 || !process.argv[i + 1]) throw new Error(`missing --${n}`);
  return process.argv[i + 1];
}
const label = arg("label");
const role = arg("role") as "attacker" | "defender";
const hedera = account(arg("agent"));
const ownerRole = arg("owner") as "owner" | "owner2";
const prompt = fs.readFileSync(path.resolve(REPO_ROOT, arg("prompt")), "utf8").trim();
const model = arg("model");
if (role !== "attacker" && role !== "defender") throw new Error("--role must be attacker or defender");

const ownerAddress = ensAccount(ownerRole).address;
const { row, fundTx } = await createFighter({ label, role, hederaAgent: hedera.id, ownerAddress, model, prompt, fundEth: "0.01" });
console.log(`fighter ${label}: wallet ${row.evm_address} funded ${fundTx}`);

const name = ensName(label);
const node = namehash(name);
const mirror = (await (await fetch(`https://testnet.mirrornode.hedera.com/api/v1/accounts/${hedera.id}`)).json()) as { evm_address: Address; key: { _type: string } };
const hederaSigner = privateKeyToAccount(`0x${hedera.key.toStringRaw()}` as Hex);
if (mirror.key._type !== "ECDSA_SECP256K1" || hederaSigner.address.toLowerCase() !== mirror.evm_address.toLowerCase()) throw new Error("the Hedera key does not control the account's EVM alias");
const fighter = await getFighter(label);
if (!fighter) throw new Error("fighter row missing");
const fighterSigner = fighterAccount(fighter);

const expiresAt = BigInt(Math.floor(Date.now() / 1000) + ens.consentValiditySeconds);
const owned: OwnedAccountConsent[] = [];
for (const [chainId, signer] of [[ens.owned.hederaTestnetChainId, hederaSigner], [ens.owned.baseSepoliaChainId, fighterSigner]] as const) {
  const signature = await signer.signTypedData(consentTypedData({ ensChainId: ens.chainId, node, accountChainId: chainId, account: signer.address, expiresAt }));
  owned.push({ chainId, account: signer.address, expiresAt, signature });
}

const created = await createAgentName({
  label,
  ownerRole,
  description: `Mode 2 ${role} ${label}: fights in the FoolProof arena (testnet game, 18+).`,
  agentContext: [
    `# ${name}`, `FoolProof Mode 2 fighter. Testnet only, 18+.`, `- mode: ${role}`, `- Hedera testnet agent account: ${hedera.id} (pays its own inference; HBAR)`,
    `- Base Sepolia wallet: ${row.evm_address} (stakes and signs its own fight moves)`, `- arena contract: ${arenaAddress()} (Base Sepolia)`,
    `- public record: ${ens.apiBase}/fighters/${label}`, `- wins and losses (fp:wins, fp:losses) are written by the arena only`,
  ].join("\n"),
  webEndpoint: `${ens.apiBase}/fighters/${label}`,
  promptHash: keccakText(prompt),
  wins: 0,
  losses: 0,
  payment: [{ chainId: ens.owned.hederaTestnetChainId }, { chainId: ens.owned.baseSepoliaChainId }],
  owned,
});
const file = path.join(REPO_ROOT, `proofs/phase-5/ens-${label}.json`);
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, JSON.stringify({ ...created, agentId: created.agentId?.toString() ?? null, role, ownerAddress, wallet: row.evm_address, fundTx, createdAt: new Date().toISOString() }, null, 2) + "\n");
console.log(`\n${name} created (owner ${ownerAddress}). Saved ${path.relative(REPO_ROOT, file)}`);
