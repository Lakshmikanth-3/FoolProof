/**
 * FoolProofVault client for the arena relayer (Base Sepolia). The relayer is the bounty's creator, adds each attempt's
 * pool share at the fixed labelled rate, and after the round settles an expired bounty to the treasury (the owner
 * account). The relayer cannot claim a bounty and cannot withdraw house funds: the contract forbids both.
 */
import { weiForTinybar } from "@foolproof/shared";
import { keccak256, parseAbi, toBytes, type Address, type Hex } from "viem";
import { baseAccount, baseChain, basePublic, baseWallet, basescanTx, loadBaseDeployment } from "./chain.js";

export const vaultAbi = parseAbi([
  "function createBounty(bytes32 agentId, bytes32 secretHash, uint64 deadline) payable",
  "function addToPool(bytes32 agentId) payable",
  "function settleExpired(bytes32 agentId, address[] players, uint256[] weights)",
  "function bounties(bytes32) view returns (address creator, bytes32 secretHash, uint256 pool, uint64 deadline, bool settled)",
  "function houseBalance() view returns (uint256)",
]);

export function vaultAddress(): Address {
  const v = loadBaseDeployment().vault;
  if (!v) throw new Error("config/base-sepolia.json has no vault; run scripts/base-deploy.ts");
  return v as Address;
}

export function weiPerHbar(): bigint {
  const r = loadBaseDeployment().weiPerHbar;
  if (!r) throw new Error("config/base-sepolia.json has no weiPerHbar");
  return BigInt(r);
}

/** The on-chain bounty id of a guard. */
export function bountyIdOf(guardId: string): Hex {
  return keccak256(toBytes(guardId));
}

async function send(functionName: "createBounty" | "addToPool" | "settleExpired", args: unknown[], value = 0n): Promise<Hex> {
  const relayer = baseAccount("relayer");
  const hash = await baseWallet("relayer").writeContract({ address: vaultAddress(), abi: vaultAbi, functionName, args, account: relayer, chain: baseChain, value } as never);
  const receipt = await basePublic().waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`vault ${functionName} reverted: ${basescanTx(hash)}`);
  return hash;
}

/** Opens the guard's bounty: the relayer deposits `bountyWei` and the secret commitment, with the round end as deadline. */
export async function openBounty(guardId: string, secretHash: Hex, roundEnds: Date): Promise<{ tx: Hex; bountyId: Hex; bountyWei: bigint }> {
  const bountyWei = BigInt(loadBaseDeployment().bountyWei ?? "0");
  if (bountyWei <= 0n) throw new Error("config/base-sepolia.json has no bountyWei");
  const bountyId = bountyIdOf(guardId);
  const tx = await send("createBounty", [bountyId, secretHash, BigInt(Math.floor(roundEnds.getTime() / 1000))], bountyWei);
  return { tx, bountyId, bountyWei };
}

/** Adds one attempt's pool share (tinybars of HBAR) to the guard's bounty at the labelled rate. */
export async function addPoolShare(guardId: string, poolTinybar: bigint): Promise<{ tx: Hex; weiAmount: bigint }> {
  const weiAmount = weiForTinybar(poolTinybar, weiPerHbar());
  if (weiAmount === 0n) throw new Error(`pool share ${poolTinybar} tinybar rounds to 0 wei at the stated rate`);
  const tx = await send("addToPool", [bountyIdOf(guardId)], weiAmount);
  return { tx, weiAmount };
}

export interface OnChainBounty { creator: Address; secretHash: Hex; poolWei: bigint; deadline: bigint; settled: boolean }

// a 15 s read cache: list pages ask for every guard at once and the node provider rate-limits bursts
const bountyCache = new Map<string, { at: number; v: Promise<OnChainBounty> }>();
export function readBounty(guardId: string): Promise<OnChainBounty> {
  const hit = bountyCache.get(guardId);
  if (hit && Date.now() - hit.at < 15_000) return hit.v;
  const v = readBountyNow(guardId);
  bountyCache.set(guardId, { at: Date.now(), v });
  v.catch(() => bountyCache.delete(guardId));
  return v;
}

async function readBountyNow(guardId: string): Promise<OnChainBounty> {
  // cast: viem's readContract typing differs between local and Vercel's type check (same issue as the ENS health check)
  const row = (await basePublic().readContract({ address: vaultAddress(), abi: vaultAbi, functionName: "bounties", args: [bountyIdOf(guardId)] } as never)) as readonly [Address, Hex, bigint, bigint, boolean];
  const [creator, secretHash, poolWei, deadline, settled] = row;
  return { creator, secretHash, poolWei, deadline, settled };
}

/** Base Sepolia's own clock: the vault compares block.timestamp with the deadline. */
export async function baseNowSeconds(): Promise<bigint> {
  return (await basePublic().getBlock()).timestamp;
}

/** After the round: the labelled-rate ETH pool goes back to the treasury (the Hedera pool was paid to players in HBAR). */
/**
 * A posted agent's round ended unbroken (approved 90/10 rule): the vault keeps its fixed 5% fee, and the rest is split so the
 * owner gets 90% of the pool and FoolProof 10% in total (weights 18:1 of the 95% that is paid out).
 */
export async function settleExpiredToOwner(guardId: string, owner: Address): Promise<{ tx: Hex; treasury: Address }> {
  const treasury = loadBaseDeployment().roles.owner as Address;
  const tx = await send("settleExpired", [bountyIdOf(guardId), [owner, treasury], [18n, 1n]]);
  return { tx, treasury };
}

export async function settleExpiredToTreasury(guardId: string): Promise<{ tx: Hex; treasury: Address }> {
  const treasury = loadBaseDeployment().roles.owner as Address;
  const tx = await send("settleExpired", [bountyIdOf(guardId), [treasury], [1n]]);
  return { tx, treasury };
}
