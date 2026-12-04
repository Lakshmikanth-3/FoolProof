/** FoolProofArena client (Mode 2, Base Sepolia). The arena relayer attests owners and utility failures; fighters sign their own moves. */
import { parseAbi, type Account, type Address, type Hex } from "viem";
import { baseAccount, baseChain, basePublic, basescanTx, loadBaseDeployment } from "./chain.js";
import { createWalletClient, http } from "viem";
import { env } from "../config.js";

export const arenaAbi = parseAbi([
  "error NotRelayer()", "error NotOwner()", "error NotGovernor()", "error ZeroAddress()", "error FeeTooHigh()", "error BadWindow()", "error FightExists()",
  "error BadFightState()", "error WrongStake()", "error BackingClosed()", "error BackingNotClosed()", "error FightEnded()", "error FightNotEnded()",
  "error NotFightParty()", "error NotAllowed()", "error OwnersNotAttested()", "error OwnersAlreadyAttested()", "error SameOwner()", "error WrongSecret()",
  "error NothingToClaim()", "error OverInstantLimit()", "error InsufficientHouseBalance()", "error TransferFailed()",
  "event BackingClaimed(bytes32 indexed fightId, address indexed backer, uint256 amount)",
  "event FightResolved(bytes32 indexed fightId, address indexed winner, bool attackerWon, uint8 how, bytes32 attestation, uint256 prize, uint256 fee)",
  "function openFight(bytes32 fightId, bytes32 secretHash, uint64 backingSecs, uint64 fightSecs) payable",
  "function joinFight(bytes32 fightId) payable",
  "function attestOwners(bytes32 fightId, address atkOwner, address defOwner)",
  "function back(bytes32 fightId, bool attacker) payable",
  "function resolveBySecret(bytes32 fightId, string secret)",
  "function resolveByUtility(bytes32 fightId, bytes32 attestation)",
  "function resolveByTimeout(bytes32 fightId, string secret)",
  "function claimBacking(bytes32 fightId)",
  "function houseBalance() view returns (uint256)",
  "function getFight(bytes32 fightId) view returns ((address atk, address def, address atkOwner, address defOwner, bytes32 secretHash, uint256 stake, uint64 backingSecs, uint64 fightSecs, uint64 backingEndsAt, uint64 endsAt, uint8 state, bool ownersSet, uint256 backAtk, uint256 backDef))",
]);

export const FIGHT_STATE = ["None", "Open", "Joined", "AttackerWon", "DefenderWon", "Refundable"] as const;

export function arenaAddress(): Address {
  const a = (loadBaseDeployment() as { arena?: string }).arena;
  if (!a) throw new Error("config/base-sepolia.json has no arena; run scripts/base-deploy-arena.ts");
  return a as Address;
}

export interface OnChainFight {
  atk: Address; def: Address; atkOwner: Address; defOwner: Address; secretHash: Hex; stake: bigint; backingSecs: bigint; fightSecs: bigint;
  backingEndsAt: bigint; endsAt: bigint; state: (typeof FIGHT_STATE)[number]; ownersSet: boolean; backAtk: bigint; backDef: bigint;
}

export async function readFight(fightId: Hex): Promise<OnChainFight> {
  const f = (await basePublic().readContract({ address: arenaAddress(), abi: arenaAbi, functionName: "getFight", args: [fightId] } as never)) as { state: number } & Omit<OnChainFight, "state">;
  return { ...f, state: FIGHT_STATE[f.state] };
}

/** Sends an arena call signed by `account` and waits for it. Reverts throw with the Basescan link. */
export async function arenaSend(account: Account, functionName: string, args: unknown[], value = 0n): Promise<{ hash: Hex; url: string }> {
  const wallet = createWalletClient({ account, chain: baseChain, transport: http(env("BASE_SEPOLIA_RPC_URL")) });
  const hash = await wallet.writeContract({ address: arenaAddress(), abi: arenaAbi, functionName, args, account, chain: baseChain, value } as never);
  const receipt = await basePublic().waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`arena ${functionName} reverted: ${basescanTx(hash)}`);
  return { hash, url: basescanTx(hash) };
}

export const relayerAccount = (): Account => baseAccount("relayer");
