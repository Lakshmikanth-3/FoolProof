/**
 * Completes the owner-side ENS records of agents posted through /post, which the API cannot write (it holds no key
 * for the poster's wallet): ENSIP-25 (an ERC-8004 entry owned by the poster, plus the registration record), ENSIP-28
 * (the agent's Base Sepolia wallet, with its signed consent) and ENSIP-31 (payment preference: HBAR, then ETH).
 * The posters of the demo wallet agents are test wallets the team made (keys in .env, listed in own-wallets.json), so
 * this script signs as them, exactly as an outside poster would from their own wallet. Keys are never printed.
 * The arena (the resolver's admin) first grants the poster the setter roles for those keys.
 *   npx tsx scripts/ens-complete-posted.ts tradebot paybot treasurybot tipbot
 */
import "dotenv/config";
import fs from "node:fs";
import {
  accountProofKey, accountsKey, agentRegistrationKey, AGENT_REGISTRATION_VALUE, consentTypedData, encodeAccountProof, encodeAccounts,
  encodePaymentPreference, KEY_PAYMENT_PREFERENCE,
} from "@foolproof/shared";
import { createWalletClient, decodeEventLog, encodeFunctionData, http, namehash, parseEther, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { env } from "../apps/api/src/config.js";
import { getPostedByLabel } from "../apps/api/src/db.js";
import { agentURI } from "../apps/api/src/ens/agent.js";
import { ens, ensAccount, ensName, ensPublic, ensWallet, etherscanTx, identityRegistryAbi, resolverAbi } from "../apps/api/src/ens/chain.js";
import { multicallData, readText, resolverOf, sendResolver, setDataCall, setTextCall } from "../apps/api/src/ens/records.js";

const POSTER_KEYS = ["G1_POSTER_PRIVATE_KEY", "POSTER2_PRIVATE_KEY", "POSTER3_PRIVATE_KEY"];
const pub = ensPublic();
const out: string[] = [];
const log = (s: string) => { console.log(s); out.push(s); };
const idsFile = "config/ens-agent-ids.json";
const ids = JSON.parse(fs.readFileSync(idsFile, "utf8")) as Record<string, string>;

function posterAccount(owner: string) {
  for (const k of POSTER_KEYS) {
    const v = process.env[k];
    if (v && privateKeyToAccount(v as Hex).address.toLowerCase() === owner.toLowerCase()) return privateKeyToAccount(v as Hex);
  }
  throw new Error(`no poster key in .env for ${owner}`);
}

async function mined(hash: Hex, what: string) {
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`${what} reverted: ${etherscanTx(hash)}`);
  log(`  ${what}: ${etherscanTx(hash)}`);
  return r;
}

for (const label of process.argv.slice(2)) {
  const name = ensName(label);
  log(`\n== ${name}`);
  const p = await getPostedByLabel(label);
  if (!p) throw new Error(`${label} is not a posted agent`);
  const poster = posterAccount(p.owner_address);
  const wallet = createWalletClient({ account: poster, chain: sepolia, transport: http(env("SEPOLIA_RPC_URL")) });
  const resolver = await resolverOf(name);

  // gas for the poster on Ethereum Sepolia, from the team's ENS owner wallet
  if ((await pub.getBalance({ address: poster.address })) < parseEther("0.0001")) {
    await mined(await ensWallet("owner2").sendTransaction({ to: poster.address, value: parseEther("0.0003") } as never), "test ETH for the poster's gas");
  }

  // 1. ERC-8004: the poster registers the agent and points its agentURI at the agent
  let agentId = ids[name] ? BigInt(ids[name]) : null;
  if (agentId === null) {
    const r = await mined(await wallet.writeContract({ address: ens.agentRegistry.identityRegistry, abi: identityRegistryAbi, functionName: "register" } as never), "poster registers the agent in ERC-8004");
    for (const l of r.logs as unknown as { data: Hex; topics: [Hex, ...Hex[]] }[]) {
      try { const ev = decodeEventLog({ abi: identityRegistryAbi, data: l.data, topics: l.topics }) as { eventName: string; args: { agentId: bigint } }; if (ev.eventName === "Registered") agentId = ev.args.agentId; } catch { /* other event */ }
    }
    if (agentId === null) throw new Error("no Registered event");
    ids[name] = agentId.toString();
    fs.writeFileSync(idsFile, JSON.stringify(ids, null, 2) + "\n");
    const description = await readText(name, "description");
    await mined(await wallet.writeContract({ address: ens.agentRegistry.identityRegistry, abi: identityRegistryAbi, functionName: "setAgentURI", args: [agentId, agentURI({ name, description, webEndpoint: `${ens.apiBase}/guards/${p.guard_id}`, agentId })] } as never), "poster sets the ERC-8004 agentURI");
  }
  log(`  ERC-8004 agent id ${agentId}`);

  // 2. ENSIP-28 consent: the agent's Base Sepolia wallet signs that this name owns it
  const agentWallet = ensAccount("agent");
  const expiresAt = BigInt(Math.floor(Date.now() / 1000) + ens.consentValiditySeconds);
  const signature = await agentWallet.signTypedData(consentTypedData({ ensChainId: ens.chainId, node: namehash(name), accountChainId: ens.owned.baseSepoliaChainId, account: agentWallet.address, expiresAt }));

  // 3. the arena grants the poster the setter roles for the owner keys it does not hold yet
  const regKey = agentRegistrationKey(ens.agentRegistry.chainId, ens.agentRegistry.identityRegistry, agentId);
  const grant = (setter: Hex) => encodeFunctionData({ abi: resolverAbi, functionName: "grantSetterRoles", args: [setter, poster.address] });
  const g = await sendResolver("arena", resolver, multicallData([
    grant(setTextCall(name, regKey, "")),
    grant(setDataCall(name, accountsKey(ens.owned.baseSepoliaChainId), "0x")),
    grant(setDataCall(name, accountProofKey(ens.owned.baseSepoliaChainId, agentWallet.address), "0x")),
    grant(setDataCall(name, KEY_PAYMENT_PREFERENCE, "0x")),
  ]));
  if (g.status !== "success") throw new Error(`grants reverted ${g.url}`);
  log(`  arena grants the poster 4 owner-key roles: ${g.url}`);

  // 4. the poster writes the records in one multicall
  const calls = [
    setTextCall(name, regKey, AGENT_REGISTRATION_VALUE),
    setDataCall(name, accountsKey(ens.owned.baseSepoliaChainId), encodeAccounts([agentWallet.address])),
    setDataCall(name, accountProofKey(ens.owned.baseSepoliaChainId, agentWallet.address), encodeAccountProof(expiresAt, signature)),
    setDataCall(name, KEY_PAYMENT_PREFERENCE, encodePaymentPreference([{ chainId: ens.owned.hederaTestnetChainId }, { chainId: ens.owned.baseSepoliaChainId }])),
  ];
  await mined(await wallet.writeContract({ address: resolver, abi: resolverAbi, functionName: "multicall", args: [calls] } as never), "poster writes ENSIP-25, ENSIP-28 and ENSIP-31 records");
}
fs.mkdirSync("proofs/rebrand-wallet-agents", { recursive: true });
fs.writeFileSync("proofs/rebrand-wallet-agents/ens-complete-run.log", out.join("\n") + "\n");
void (null as unknown as Address);
