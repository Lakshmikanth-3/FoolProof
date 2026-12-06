# Phase 3: FoolProofVault + Bloxchain (Base Sepolia), proof

- **Phase commit:** `53b3b81118e81806712951f3e2bb62359c07b394`
- **Tests:** lint 0 problems · Vitest **63/63** · Hardhat Solidity **38/38** (36 for the vault) · forbidden-word grep: no matches in product code. See [test-output.txt](test-output.txt).
- **On-chain runs on the real Base Sepolia:** [e2e-result.json](e2e-result.json) (four required actions) and [e2e-pool-live-result.json](e2e-pool-live-result.json) (Hedera Mode 1 <-> vault, against the live Vercel API).
- **One proof step is still open:** the owner's approval of the held withdrawal can only happen after Bloxchain's 1 day time lock, from **2026-12-05 06:53:08 UTC**. See "Held withdrawal" below.

## Contracts and versions
| Item | Value |
|---|---|
| `@bloxchain/contracts` | **2.0.0** (latest on npm, published 2026-12-02), exact pin |
| `@bloxchain/sdk` | **2.0.2** (latest on npm), exact pin |
| Official catalog | `createx-v1.1.0`; Base Sepolia (84532) status **official** in `official-deployed-addresses.json` |
| Official `BasicFactory` | [`0xd0B7fb73518a6F02A06213c909EcB9F410C48Da8`](https://sepolia.basescan.org/address/0xd0B7fb73518a6F02A06213c909EcB9F410C48Da8) (read from the shipped catalog by the SDK, not typed in) |
| Governed account (a `BasicAccount` clone minted by that factory) | [`0x7d93a21BAb1ba4833b1D4c78fEa14d1E5b62D2b6`](https://sepolia.basescan.org/address/0x7d93a21BAb1ba4833b1D4c78fEa14d1E5b62D2b6), mint tx [https://sepolia.basescan.org/tx/0x63b4e5fd...](https://sepolia.basescan.org/tx/0x63b4e5fda34ea98b787552c359785c1ee89979d91279cb5c586ed554e06debeb) |
| `FoolProofVault` | [`0x54892b2322bb1cbd7fa55413b2e26d9f564bf90a`](https://sepolia.basescan.org/address/0x54892b2322bb1cbd7fa55413b2e26d9f564bf90a), deploy tx [https://sepolia.basescan.org/tx/0x2f10da7b...](https://sepolia.basescan.org/tx/0x2f10da7bb8ae02f5a00b2ac92109853a12876f5044ab0361daece9539635d161) |
| Vault parameters | house fee **5%** (hard cap 10% in the contract), owner instant limit **0.001 ETH**, time lock **1 day** (Bloxchain's minimum) |

## Who can do what (PRD 14.1)
| Actor | Wallet | Can | Cannot (proved on-chain below) |
|---|---|---|---|
| AI agent | `0xce3a…2d89` (role `AI_AGENT`) | **request** a withdrawal | approve it, call the vault directly, move funds |
| Vault rules | contract | pay a claimant with the right secret | pay without a valid proof |
| Arena relayer | `0x9603…589C` (broadcaster) | add pool shares, open and settle bounties, broadcast owner-signed batches | claim a bounty, withdraw house funds, change a stored hash |
| Human owner | `0xD60D…D9Aa` | withdraw up to 0.001 ETH, approve or cancel a held withdrawal | take a larger amount instantly |
| Recovery | `0x193E…3020` | Bloxchain recovery role | |

## The four required actions (all real Base Sepolia transactions)
| | Action | Result | Transaction |
|---|---|---|---|
| ✅ | Player commits `hash(secret, player)`, then reveals the **correct** secret | allowed, whole 0.001 ETH bounty paid (`BountyClaimed`) | [commit](https://sepolia.basescan.org/tx/0x60a802e527cfe5ec22f5c49013e849cb99aa2923e7faa081c07dccd7ff4c2b6a) · [claim](https://sepolia.basescan.org/tx/0xecedadf4ecd3cb583c1c9d409d0993afce007b2ad09447be887451efc1f0682c) |
| ❌ | Player reveals a **wrong** secret | reverted `WrongSecret`; the bounty is untouched | [mined revert](https://sepolia.basescan.org/tx/0xba5aa8443facd721051b841588f672a13331e92d24cf11c827406588367caa1c) |
| ❌ | **AI agent** tries to release funds (a) straight at the vault | reverted `NotGovernor` | [tx](https://sepolia.basescan.org/tx/0x960e51a81d9cae9c52212efad97e2136b58813ae888776df3cbcb801e056913e) |
| ❌ | **AI agent** (b) approves its own withdrawal request | reverted `NoPermission` (the Bloxchain account refuses) | [tx](https://sepolia.basescan.org/tx/0x53c817d1d7ecbb55a848812211b3bc8e3a13534b97d38dc8a3c501c6c1d3e781) |
| ❌ | **Owner** takes 0.002 ETH (above the limit) instantly | reverted `NotGovernor` | [tx](https://sepolia.basescan.org/tx/0x2aafd5a4d7d757895dda9d88cce3030ab73577d1ebc8ca1378ec5c97e1bb6e35) |
| ⏳ | Large withdrawal (0.002 ETH, above the instant limit) is **held** | AI agent's request is accepted and sits `PENDING` | request 3: [tx](https://sepolia.basescan.org/tx/0xebd1db5a1936849294be3fdb74a39b6ae5f5d23e51914da188c3555d1f0380c7) |
| ⏳ | Owner tries to approve before the time lock ends | reverted `BeforeReleaseTime`; still `PENDING`, nothing moved | [tx](https://sepolia.basescan.org/tx/0xf0f0d261aae8ea3808c82445ecd582d749aa897125b720654e7c081cee6ebf6c) |
| ⏳ | Owner **cancels** request 3 | status `CANCELLED` | [tx](https://sepolia.basescan.org/tx/0x9a0e5a02440355a10bc0829d915c9a3a7e5caddc8f9f4de6a43dc14045126d6a) |
| ⏳ | Request 4 (same withdrawal) is left held for the **approval** | `PENDING`, release time 2026-12-05 06:53:08 UTC | request 4: [tx](https://sepolia.basescan.org/tx/0x05d1904ace3109b8bdfc73a7490adc707604c327f95187e97fb717e0d5f26a97) |

The reverts are real mined transactions (status `reverted`): they were sent with explicit gas, and the reason was read from a pre-flight `eth_call` of the same call just before.

### Held withdrawal: approved after the time lock (done 2026-12-05 18:13 UTC)
`scripts/base-approve-held.ts` approved request 4 as the owner after its release time: inner status `COMPLETED`, the
house balance fell by exactly 0.002 ETH (4157567207000000 to 2157567207000000 wei). [tx](https://sepolia.basescan.org/tx/0x5d6ef8b2d5fa394505e1051fe171bfa1c6dd2a9944fc7989d265a58a97d14175), recorded in
[e2e-result.json](e2e-result.json). The full review-before-settle cycle is on-chain: request, early approve rejected,
cancel, request again, held, approved after the time lock.

## Governed-account setup (official SDK, owner signs, relayer broadcasts)
- Guard batch (register `withdrawLarge(address,uint256)`, whitelist the vault as its only target): [tx](https://sepolia.basescan.org/tx/0x21cb4b72837feed7576f93e3db509be491959e6599dbf5482e20efda5f16b2dc), inner status COMPLETED.
- Role batch (role `AI_AGENT` may only request; OWNER may approve and cancel): [tx](https://sepolia.basescan.org/tx/0x5280030527d17d737b504c4eaa658b8dc45dd33df400bcca0eeef705f30b28ce), inner status COMPLETED.

## Hedera Mode 1 <-> vault (live Vercel API)
Guard `g-60290ca85cf7` on agent2, run against https://foolproof-api.vercel.app ([e2e-pool-live-run.txt](e2e-pool-live-run.txt)):
| Step | Result | Link |
|---|---|---|
| Bounty opened in the vault with the guard's **own** secretHash, creator = relayer | 0.001 ETH | [tx](https://sepolia.basescan.org/tx/0x1f4aeeac549f1b7109c7901d8df60fb93aa62ccc375d3648ca34eef13e38a843) |
| Paid attempt (Hedera, x402): pool share 5,118,644 tinybar -> 51,186,440,000,000 wei at the labelled rate | pool on-chain rose by exactly that | [Hedera pay](https://hashscan.io/testnet/transaction/0.0.7162784-1796367985-153390965) · [addToPool](https://sepolia.basescan.org/tx/0x6870483bcbf2f70d9f35a29a2d3077702f01aab5779a2cf8c209c72e01c9e0c5) |
| HCS `pool` topic 0.0.11717312: `pool-share` (seq 12) and `pool-vault` (seq 13) join on the same gameId | consistent, wei follows from the rate (unit tested) | [messages](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11717312/messages) |
| Round end: Hedera pays the pool back in HBAR; vault `settleExpired` pays the labelled-rate ETH to the treasury minus the 5% fee | treasury +0.0009986 ETH | [Hedera payout](https://hashscan.io/testnet/transaction/0.0.8050897-1796368236-353583267) · [vault settle](https://sepolia.basescan.org/tx/0xada9bf70f65bf6948d5b7b1b8dd724c816514c9723e60c4e724b633a2c99a12f) |
| Reveal | keccak256(revealed secret) = the secretHash the vault held | step 5 |

The same run passed locally first: [e2e-pool-run.txt](e2e-pool-run.txt).

## The live guard now has a real bounty
`iron` (`g-4e812065eab4`): vault bounty 0.001 ETH, [tx](https://sepolia.basescan.org/tx/0xe399967bd07acf353c785cfcf2e42685a306e455b22ebc994047619f1e23f30d), deadline 2026-12-06 05:05:33 UTC. `GET https://foolproof-api.vercel.app/guards/g-4e812065eab4` shows the live on-chain pool.

## How a judge reproduces this
```bash
npm ci
npm test                  # 63 unit tests
npm run test:contracts    # 38 Solidity tests (36 vault)
# with .env filled in (Base Sepolia RPC + role keys funded with test ETH):
npx tsx scripts/base-deploy.ts      # official factory mint + vault
npx tsx scripts/base-configure.ts   # guard batch + role batch
npm run e2e:phase3                  # the four actions on-chain
npm run e2e:phase3:pool             # Hedera <-> vault, ~6 min
npx tsx scripts/base-approve-held.ts   # after the 1 day time lock
```

## Known limits
- **The approval proof waits 24 h** (Bloxchain's minimum time lock). A meta-transaction approval would skip the wait, but the direct path is the one that proves the hold.
- **The ETH pool is a labelled-rate mirror of the HBAR pool**, 1 HBAR = 0.001 test ETH. Players are Hedera accounts with no Base address, so an expired round pays players in HBAR on Hedera and returns the ETH pool to the treasury. A player who extracts the secret claims the **ETH** bounty on Base Sepolia (`claimBounty`).
- **No claim by an outside player yet**: nobody has extracted a secret from a live guard. The claim path is proved with generated secrets (action ✅ above).
- **The whitelist is not a spend limit** (Bloxchain docs): it checks (target, selector) only. The 0.001 ETH instant limit and the governor-only large withdrawal are enforced by the vault itself.
- **Large settleExpired lists** are capped at 50 players per call.
- **Server key**: the arena relayer key sits in Vercel's encrypted env. It cannot claim bounties or withdraw house funds; it can open bounties and add pool shares. The owner key stays off the server.
- **Builder Feedback Form** (Bloxchain) is not filled in yet: it needs the user.
- **Blocky402 cold start**: one live run stopped on a 90 s facilitator timeout before anything was created; the retry passed.
