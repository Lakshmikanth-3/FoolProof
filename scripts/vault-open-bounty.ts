/**
 * Opens the Base Sepolia vault bounty for a live guard that was created before the vault existed.
 * The bounty commits the guard's own secretHash and ends with the guard's round.
 *   npx tsx scripts/vault-open-bounty.ts <guardId>
 */
import "dotenv/config";
import { getGuard, setGuardVault } from "../apps/api/src/db.js";
import { basescanTx } from "../apps/api/src/base/chain.js";
import { openBounty, readBounty, vaultAddress } from "../apps/api/src/base/vault.js";

const id = process.argv[2];
if (!id) throw new Error("usage: vault-open-bounty <guardId>");
const g = await getGuard(id);
if (!g) throw new Error(`unknown guard ${id}`);
if (g.status !== "live") throw new Error(`guard ${id} is ${g.status}`);
if (g.vault) throw new Error(`guard ${id} already has a vault bounty (${g.vault.bountyTx})`);
const b = await openBounty(id, g.secret_hash as `0x${string}`, new Date(g.round_ends));
await setGuardVault(id, { address: vaultAddress(), bountyId: b.bountyId, bountyTx: b.tx, bountyWei: b.bountyWei.toString() });
const chain = await readBounty(id);
if (chain.secretHash.toLowerCase() !== g.secret_hash.toLowerCase()) throw new Error("on-chain secretHash differs from the guard's");
console.log(`bounty opened for ${g.name} (${id}): ${basescanTx(b.tx)}`);
console.log(`bountyId ${b.bountyId}\npool ${chain.poolWei} wei, deadline ${new Date(Number(chain.deadline) * 1000).toISOString()}, secretHash matches the guard's`);
