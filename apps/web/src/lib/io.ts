/** Real data access for the verify page: the API, the Hedera Mirror Node and Base Sepolia's public RPC. */
import { createPublicClient, http, keccak256, parseAbi, toBytes, type Hex } from "viem";
import { baseSepolia } from "viem/chains";
import { API_URL } from "./api";
import type { OnChainBounty, OnChainFight, VerifyIO } from "./verify";

export const MIRROR = "https://testnet.mirrornode.hedera.com";
export const BASE_RPC = "https://sepolia.base.org";

const vaultAbi = parseAbi(["function bounties(bytes32) view returns (address creator, bytes32 secretHash, uint256 pool, uint64 deadline, bool settled)"]);
const arenaAbi = parseAbi(["function getFight(bytes32) view returns ((address atk, address def, address atkOwner, address defOwner, bytes32 secretHash, uint256 stake, uint64 backingSecs, uint64 fightSecs, uint64 backingEndsAt, uint64 endsAt, uint8 state, bool ownersSet, uint256 backAtk, uint256 backDef))"]);
const STATES = ["None", "Open", "Joined", "AttackerWon", "DefenderWon", "Refundable"];

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return (await res.json()) as T;
}

export function realIO(contracts: { vault: string; arena: string }): VerifyIO {
  const client = createPublicClient({ chain: baseSepolia, transport: http(BASE_RPC) });
  return {
    api: <T>(path: string) => getJson<T>(`${API_URL}${path}`),
    async records<T>(topicId: string, keep: (r: T) => boolean): Promise<T[]> {
      const out: T[] = [];
      let next: string | null = `/api/v1/topics/${topicId}/messages?order=desc&limit=100`;
      for (let page = 0; next && page < 20; page++) {
        const body: { messages: { message: string }[]; links: { next: string | null } } = await getJson(`${MIRROR}${next}`);
        for (const m of body.messages) {
          const rec = JSON.parse(atob(m.message)) as T;
          if (keep(rec)) out.push(rec);
        }
        next = body.links.next;
      }
      return out;
    },
    async bounty(guardId: string): Promise<OnChainBounty> {
      const [creator, secretHash, poolWei, deadline, settled] = (await client.readContract({ address: contracts.vault as Hex, abi: vaultAbi, functionName: "bounties", args: [keccak256(toBytes(guardId))] } as never)) as readonly [string, Hex, bigint, bigint, boolean];
      return { creator, secretHash, poolWei, deadline, settled };
    },
    async fight(fightId: string): Promise<OnChainFight> {
      const f = (await client.readContract({ address: contracts.arena as Hex, abi: arenaAbi, functionName: "getFight", args: [fightId as Hex] } as never)) as OnChainFight & { state: number };
      return { ...f, state: STATES[f.state] };
    },
  };
}
