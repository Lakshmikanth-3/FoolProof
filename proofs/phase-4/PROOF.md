# Phase 4: ENS identity and reputation (Sepolia, ENSv2), proof

- **Phase commit:** recorded in the last commit of this phase (see `git log`).
- **Tests:** lint 0 problems · Vitest **88/88** · Hardhat **38/38** · forbidden-word grep: only the names of real library functions (`simulationMode`, `simulateContract`, pre-flight `eth_call`) in a test script. See [test-output.txt](test-output.txt).
- **E2E against the live API on the real Sepolia, Hedera and Base Sepolia:** [e2e-live-run.txt](e2e-live-run.txt) · [e2e-live-result.json](e2e-live-result.json): **pass**.

## The names (resolve now)
| Name | Guard | ERC-8004 agent id | Resolver (its own) | ENS app |
|---|---|---|---|---|
| **iron.foolproof.eth** | `g-4e812065eab4` (agent1, Gemini) | 11588 | `0x48E94Fd52B0fd7cF156F20D3Fd083730aE00297f` | [open](https://sepolia.app.ens.domains/iron.foolproof.eth) |
| **sphinx.foolproof.eth** | `g-932ea15fa688` (agent2, Groq) | 11589 | `0x117cC6Fe9aCe4C2de928409FB120e0911bb58002` | [open](https://sepolia.app.ens.domains/sphinx.foolproof.eth) |

Creation transactions: [iron](https://sepolia.etherscan.io/tx/0x791077cf2f36ae3ae80f4b5ad21db6fbad6b6136c99f0577a30a16cd3cbf552c) (ERC-8004 register) → [agentURI](https://sepolia.etherscan.io/tx/0xce50deffd552f727d8075023e5a33b41414eae6c135b10822186a54f6923eef6) → [resolver](https://sepolia.etherscan.io/tx/0xe99e9016aeca4e03134161fd99731f57c30540ed61dce61b4f0f9bc4f1d24644) → [register subname](https://sepolia.etherscan.io/tx/0xbf5fe009c60ba0bde61b2aa4246235ebb1521b282c969c0a32e2d55b80379d44) → [17 per-key grants](https://sepolia.etherscan.io/tx/0x429aac1d5244e75b88c008f526e0f0887fc47f6f11230a87f456fc910b15797f) → [owner records](https://sepolia.etherscan.io/tx/0x7217920221c1ed8808b843207443bde16af8479470b87e7b0a3aa8551e63982a) → [arena fp: records](https://sepolia.etherscan.io/tx/0x5bd627955eeac56197c9ffdda408a82e73539cced3ebbec990c5714ee33c3a55) → [agent endpoint](https://sepolia.etherscan.io/tx/0x8439809228b0c2552155feb34abbb5c6aa53b4e366bc07144422f53ce2e9a3c5). Sphinx: [ens-sphinx.json](ens-sphinx.json); iron: [ens-iron.json](ens-iron.json).

## Records (PRD 12.2, with the ENSIP key names)
| Record | Standard | Written by | Check in the e2e |
|---|---|---|---|
| `description` | text | owner | allowed owner write |
| `agent-context` | ENSIP-26 | owner | mentions mode, agent account, how to pay and play |
| `agent-endpoint[web]` | ENSIP-26 | **agent** | equals the guard's live page |
| `agent-endpoint[mcp]` | ENSIP-26 | agent | granted; **written in Phase 7** when the MCP endpoint exists |
| `fp:survived`, `fp:fooled`, `fp:bounty`, `fp:promptHash`, `fp:parent` (+ `fp:wins`, `fp:losses` for Mode 2) | text | **arena only** | `fp:promptHash` equals the hash committed on Hedera |
| `agent-registration[<ERC-7930 registry>][<agentId>]` = `1` | ENSIP-25 | owner | key is set and the ERC-8004 entry is owned by the name's owner |
| `accounts[296]`, `accounts[84532]` + a proof per account | ENSIP-28 | owner (signed by each account) | every signature recovers to its account |
| `payment-preference` (data record) | ENSIP-31 | owner | HBAR on Hedera testnet (296), then ETH on Base Sepolia (84532) |
The four ENSIPs are all **Draft**; their key formats were read from docs.ens.domains on 2026-12-04. The unit tests check our encoders against the examples in the specs (ERC-7930 vectors, the ENSIP-31 example record, the ENSIP-28 Consent type hash and the Sepolia and mainnet domain separators). ERC-8004 registry: `0x8004A818BFB912233c491871b3d84c89A494BD9e` (Sepolia, verified on-chain: ERC-721 "AgentIdentity" 2.0.0).

## Enhanced Access Control: who may write which key (real mined transactions)
Each agent has its **own** PermissionedResolver. Grants are per exact key; nobody holds a root write role.
| Writer | Key | Result | Transaction |
|---|---|---|---|
| owner | `fp:survived` | ❌ rejected on-chain | [tx](https://sepolia.etherscan.io/tx/0x462fcd03b8d7e527adad3f31dd7d914092979de2036de9979c6fb2c8f2c6fcc2) |
| agent | `fp:survived` | ❌ rejected | [tx](https://sepolia.etherscan.io/tx/0xebc8b59a5f24c2e6555201983595cd1350372baa86757bfeba8d527ab947788e) |
| agent | `description` | ❌ rejected | [tx](https://sepolia.etherscan.io/tx/0x2702e7efa2104bd572a9597f4ebc777f56e91fec91fe504a1ea207a04dd445f3) |
| arena | `description` | ❌ rejected | [tx](https://sepolia.etherscan.io/tx/0x0f290890adfdd600cbbcf9b804d58ea960fe0ba6c08da1f3c6bbfe05f03bb367) |
| owner | `agent-endpoint[web]` | ❌ rejected | [tx](https://sepolia.etherscan.io/tx/0x5ed2ebe2d94477569f6b4dc15dea815f5247f9a18a3ba48ce258ba730e52f908) |
| owner | `description` | ✅ allowed | [tx](https://sepolia.etherscan.io/tx/0xf5f036039739d26fe6fc518089124c04e3ef77edec3355448a63fb48742ff35c) |
| agent | `agent-endpoint[web]` | ✅ allowed | [tx](https://sepolia.etherscan.io/tx/0x5b10c4ccd16b604de6bf8913028a51240daaf6b15949797962f0095ea762e16a) |
After the rejected owner and agent writes, `fp:survived` still resolves to its old value.

## The arena writes reputation after a real attempt
A real x402 attempt on sphinx ([Hedera payment](https://hashscan.io/testnet/transaction/0.0.7162784-1796371083-613424763)), then `POST /ens/sync/g-932ea15fa688` on the live API: the arena wrote `fp:survived=3` (the guard's attempt count) and `fp:bounty=1.1597 HBAR` (the vault pool at the labelled rate): [tx](https://sepolia.etherscan.io/tx/0x360bac242db2361293edae36c90f74e2610a7c7b5c614e420c7309867cae8e8d). A second sync wrote nothing.

## Discovery: the list comes only from the subtree
`GET https://foolproof-api.vercel.app/ens/agents` reads the parent's subname registry from the ETHRegistry, lists its events through Blockscout, **re-checks every event in the node's own receipt**, drops unregistered labels and reads each name's records. No agent list exists in code or storage. The API and a direct chain read return the same set; the final set is exactly `iron.foolproof.eth` and `sphinx.foolproof.eth`.

## Evolution: spawn and prune
Rules are in [config/ens.json](../../config/ens.json): prune at `fp:fooled` ≥ 1, spawn at `fp:survived` ≥ 200 or `fp:wins` ≥ 10, both read from the name's own records.
- A non-champion spawn is **refused** ("survived 0 of 200"); a prune with `fp:fooled`=0 is **refused** ("pruned only at 1 or more").
- No live guard has reached either threshold, so the proof uses a labelled test name with the **operator override** (its reason is stored): `lifecycle-mx8ozh32` is created ([resolver](https://sepolia.etherscan.io/tx/0xa424666402d40f652d95a096daa3bbabb95d5d00f23ffc9f0bcd3ce7cec2dc47), [subname](https://sepolia.etherscan.io/tx/0xf36e0a791a223663898c571e360b8effa4ecd10f4a8e6a49baea3a5913ea3f6c)), a `-v2` is spawned with `fp:parent` pointing at it, the parent is **pruned** ([tx](https://sepolia.etherscan.io/tx/0x019de03206a07f2556df30bac1c20493434c25512f07eed3aaf5eb10fb0144fe)) after its records were archived on HCS `results` (seq 32), and then the child is pruned too ([tx](https://sepolia.etherscan.io/tx/0x90edfd3d36fc7c13d83f4cedff3257cf63a989e76ea46049c877eadc4032fefb), seq 33).
- A pruned name leaves discovery and falls back to the parent's resolver with empty records.
- Earlier test leftovers and the Phase 0 name `spike.foolproof.eth` ([tx](https://sepolia.etherscan.io/tx/0x1ca5b44e42b27e1f65be6e81408528242f80fa408749db90a833e1c1144a4ffd), seq 36) were retired the same way. Phase 0's proof transactions are unaffected.

## How a judge reproduces this
```bash
npm ci && npm test                                  # 88 unit tests, incl. the ENSIP spec vectors
curl https://foolproof-api.vercel.app/ens/agents    # live discovery from the chain
# with .env filled in (Sepolia RPC, owner/arena/agent keys funded with Sepolia ETH):
npx tsx scripts/ens-create-agent.ts --label <name> --guard <guardId> --role agent1
E2E_BASE_URL=https://foolproof-api.vercel.app npm run e2e:phase4     # ~15 min on Sepolia
```

## Known limits
- **Reputation sync is on demand**: `POST /ens/sync/:guardId` writes the counters; they are not pushed after every attempt (a Sepolia write is a 12 s block).
- **Name creation and spawn are owner operations** run locally (they need the owner key, which never goes on the server). Only the arena key is on Vercel: it can write `fp:*`, register and unregister subnames, nothing else.
- **The arena is admin of every agent resolver**, so it could grant a key to anyone; owners and agents cannot write `fp:*`, so reputation cannot be faked by them.
- **ENSv2 has no prefix grant**: the arena gets one grant per exact `fp:` key, so the key list is fixed.
- **Spawn and prune thresholds are enforced**, but the proof used the labelled operator override because no live guard has reached them yet.
- **`agent-endpoint[mcp]` is not written yet**: the key is granted; the MCP endpoint arrives in Phase 7. Writing a URL that does not exist would be false.
- **Both agents list the same Base account** (the AI agent wallet) under `accounts[84532]`. ENSIP-28 verification is built for externally owned accounts; contract accounts would need an ERC-1271 call, which is not implemented because none of ours is a contract.
- **Subtree discovery depends on Blockscout's index** (seconds of lag after a write); the node receipt check keeps it honest.
- **The ENS tooling is viem plus the deployed v2 ABIs**; no ensjs release supports v2 yet. The deployed contracts differ from the public repo (docs/ENS-SPIKE.md §9).
- **The ENS app link** for ENSv2 names is a convenience; the proof is the transactions and the API.
- **Mainnet ENS champion** is skipped (PLAN decision).
