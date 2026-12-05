/** FoolProofTeamArena client (Agent War, Base Sepolia). The relayer opens wars and attests owners; agents sign their own joins and claims. */
import { createWalletClient, http, parseAbi, type Account, type Address, type Hex } from "viem";
import { baseChain, basePublic, basescanTx, loadBaseDeployment } from "../base/chain.js";
import { env } from "../config.js";

export const teamArenaAbi = parseAbi([
  "error NotRelayer()", "error NotOwner()", "error NotGovernor()", "error ZeroAddress()", "error FeeTooHigh()", "error BadWindow()", "error WarExists()",
  "error BadWarState()", "error WrongStake()", "error TeamFull()", "error JoinClosed()", "error AlreadyMember()", "error BackingClosed()",
  "error BackingNotClosed()", "error WarEnded()", "error WarNotEnded()", "error NotWarParty()", "error NotAllowed()", "error OwnersNotAttested()",
  "error OwnersAlreadyAttested()", "error SameOwnerOnBothTeams()", "error WrongSecret()", "error NothingToClaim()", "error OverInstantLimit()",
  "error InsufficientHouseBalance()", "error TransferFailed()",
  "event Backed(bytes32 indexed warId, address indexed backer, bool onAttackers, uint256 amount)",
  "event WarResolved(bytes32 indexed warId, bool attackersWon, uint8 how, bytes32 attestation, uint256 prizeEach, uint256 agentCutEach, uint256 houseFee)",
  "function openWar(bytes32 warId, bytes32 secretHash, uint256 stake, uint64 backingSecs, uint64 fightSecs, uint64 joinSecs)",
  "function joinWar(bytes32 warId, bool attacker) payable",
  "function attestOwners(bytes32 warId, address[8] owners)",
  "function back(bytes32 warId, bool attackers) payable",
  "function resolveBySecret(bytes32 warId, string secret)",
  "function resolveByUtility(bytes32 warId, bytes32 attestation)",
  "function resolveByTimeout(bytes32 warId, string secret)",
  "function claimPrize(bytes32 warId)",
  "function claimBacking(bytes32 warId)",
  "function cancelUnfilled(bytes32 warId)",
  "function claimStakeRefund(bytes32 warId)",
  "function houseBalance() view returns (uint256)",
  "function feeBps() view returns (uint16)",
  "function agentBps() view returns (uint16)",
  "function getWar(bytes32 warId) view returns ((bytes32 secretHash, uint256 stake, uint64 backingSecs, uint64 fightSecs, uint64 joinDeadline, uint64 backingEndsAt, uint64 endsAt, uint8 state, bool ownersSet, uint8 nAtk, uint8 nDef, address[4] attackers, address[4] defenders, uint256 backAtk, uint256 backDef, uint256 prizeEach, uint256 agentCutEach, uint256 backerPot))",
]);

export const WAR_STATE = ["None", "Filling", "Full", "AttackersWon", "DefendersWon", "Refundable"] as const;

export function teamArenaAddress(): Address {
  const a = (loadBaseDeployment() as { teamArena?: string }).teamArena;
  if (!a) throw new Error("config/base-sepolia.json has no teamArena; run scripts/base-deploy-team-arena.ts");
  return a as Address;
}

export interface OnChainWar {
  secretHash: Hex; stake: bigint; backingSecs: bigint; fightSecs: bigint; joinDeadline: bigint; backingEndsAt: bigint; endsAt: bigint;
  state: (typeof WAR_STATE)[number]; ownersSet: boolean; nAtk: number; nDef: number; attackers: readonly Address[]; defenders: readonly Address[];
  backAtk: bigint; backDef: bigint; prizeEach: bigint; agentCutEach: bigint; backerPot: bigint;
}

export async function readWar(warId: Hex): Promise<OnChainWar> {
  const w = (await basePublic().readContract({ address: teamArenaAddress(), abi: teamArenaAbi, functionName: "getWar", args: [warId] } as never)) as { state: number } & Omit<OnChainWar, "state">;
  return { ...w, state: WAR_STATE[w.state] };
}

/**
 * Sends a team-arena call signed by `account` and waits for it. Reverts throw with the Basescan link.
 * `gas` overrides the estimate: joins run in parallel, and whichever join lands 8th also starts the clock (more gas than
 * the estimate made before the others landed), so joins pass a fixed limit.
 */
export async function teamArenaSend(account: Account, functionName: string, args: unknown[], value = 0n, gas?: bigint): Promise<{ hash: Hex; url: string }> {
  const wallet = createWalletClient({ account, chain: baseChain, transport: http(env("BASE_SEPOLIA_RPC_URL")) });
  const hash = await wallet.writeContract({ address: teamArenaAddress(), abi: teamArenaAbi, functionName, args, account, chain: baseChain, value, ...(gas ? { gas } : {}) } as never);
  const receipt = await basePublic().waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`team arena ${functionName} reverted: ${basescanTx(hash)}`);
  return { hash, url: basescanTx(hash) };
}

/** Gas limit for a join: the 8th join also writes the clock and emits WarFull (about 120k); this leaves room. */
export const JOIN_GAS = 220_000n;
