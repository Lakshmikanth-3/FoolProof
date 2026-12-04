# Track requirements → proof

Legend: ✅ done and proven · ⚠️ partial or explained · ❌ not yet.
A row is marked ✅ only when it links to a proof file **and** an explorer URL.

## ENS: Best Integration of AI Agents with ENSv2 (PRD §18.1)
| Requirement | Status | Proof |
|---|---|---|
| ENS clearly improves identity/discovery | ❌ | |
| Names registered on Sepolia and resolving | ⚠️ | foolproof.eth (ENSv2) and spike.foolproof.eth resolve through the UniversalResolver: [proof](proofs/phase-0/ENS-SPIKE-PROOF.md) step 7. Real agent names come in Phase 4 |
| Functional, no hard-coded values (subtree enumeration) | ⚠️ | Spike: Blockscout lists the events and Alchemy re-checks each receipt; this found spike.foolproof.eth ([proof](proofs/phase-0/ENS-SPIKE-PROOF.md) step 8). App integration comes in Phase 4 |
| Live demo link | ⚠️ | The API is live at https://foolproof-api.vercel.app (paid attempt through the public URL: [tx](https://hashscan.io/testnet/transaction/0.0.7162784-1796325083-023888242)). The web app comes in Phase 6 |
| Fleet subtree, spawn/prune | ❌ | |
| Enhanced Access Control (arena-only fp:*) | ⚠️ | Spike: the owner's write to fp:survived was rejected on-chain ([tx](https://sepolia.etherscan.io/tx/0xa599b160b4ff1d3654da0e76752ca6e7f43ab34a160c1870130cc1eebfb6dc4e)), [proof](proofs/phase-0/ENS-SPIKE-PROOF.md). The full fp: key list comes in Phase 4 |
| MCP/A2A records (ENSIP-26) | ❌ | |
| Agent registry link (ENSIP-25 → ERC-8004) | ❌ | |
| Accounts with signed consent (ENSIP-28) | ❌ | |
| Payment preferences (ENSIP-31) | ❌ | |

## Hedera: Most Profitable Agent (PRD §18.2)
| Requirement | Status | Proof |
|---|---|---|
| Own account earns and spends | ✅ | agent1 0.0.11696553 earns 0.1 HBAR ([tx](https://hashscan.io/testnet/transaction/0.0.7162784-1796323279-586326343)) and pays for its own inference ([tx](https://hashscan.io/testnet/transaction/0.0.7162784-1796323295-996439551)). [proof](proofs/phase-1/PROOF.md) |
| ≥ 1 payment for work (paid try) | ✅ | x402 402→pay→200 on /attempt ([tx](https://hashscan.io/testnet/transaction/0.0.7162784-1796323279-586326343)). [proof](proofs/phase-1/PROOF.md) |
| ≥ 1 own input paid (x402 inference) | ✅ | agent1 paid the relay through x402 ([tx](https://hashscan.io/testnet/transaction/0.0.7162784-1796323295-996439551)); the Gemini upstream id is on HCS relay [0.0.11717314](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11717314/messages). [proof](proofs/phase-1/PROOF.md) |
| Revenue/cost ledger on HashScan | ⚠️ | The API at GET /ledger/:agent builds it from the Mirror Node, with HashScan links on every line. The web page comes in Phase 6. [proof](proofs/phase-1/PROOF.md) |
| Revenue from others (own wallets excluded) | ❌ | The exclusion is built and tested ([proof](proofs/phase-1/PROOF.md)). The live guard iron is open to outside players; no outside payer yet |
| README: setup, architecture, economic model | ❌ | |
| ≤ 5 min video | ❌ | |
| Extra: ledger on HCS | ✅ | Ledger topic agent1 [0.0.11717315](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11717315/messages): revenue, split-out and inference-cost lines. [proof](proofs/phase-1/PROOF.md) |
| Extra: ERC-8004 / HCS-14 | ❌ | |
| Extra: directory discovery | ❌ | |
| Extra: other teams' agents | ❌ | |

## Bloxchain: Best Governed Agentic App (PRD §18.3)
| Requirement | Status | Proof |
|---|---|---|
| Latest contracts + SDK, official addresses | ✅ | @bloxchain/contracts 2.0.0 and @bloxchain/sdk 2.0.2 (latest on npm); the official BasicFactory 0xd0B7…8Da8 from the shipped catalog (Base Sepolia status official) minted our account. [proof](proofs/phase-3/PROOF.md) |
| Supported network (Base Sepolia) | ✅ | Base Sepolia 84532 is declared official in the catalog; all txs are on it. [proof](proofs/phase-3/PROOF.md) |
| ≥ 1 governed account | ✅ | [0x7d93…D2b6](https://sepolia.basescan.org/address/0x7d93a21BAb1ba4833b1D4c78fEa14d1E5b62D2b6) governs the vault's large withdrawals ([mint tx](https://sepolia.basescan.org/tx/0x63b4e5fda34ea98b787552c359785c1ee89979d91279cb5c586ed554e06debeb)) |
| Repo with setup, architecture, tx links | ❌ | |
| 2–4 min video: allowed AND rejected | ❌ | |
| Builder Feedback Form | ❌ | |
| Multi-actor / review-before-settle | ⚠️ | AI agent requests, owner reviews, relayer broadcasts: request [tx](https://sepolia.basescan.org/tx/0xebd1db5a1936849294be3fdb74a39b6ae5f5d23e51914da188c3555d1f0380c7), early approve rejected [tx](https://sepolia.basescan.org/tx/0xf0f0d261aae8ea3808c82445ecd582d749aa897125b720654e7c081cee6ebf6c), cancelled [tx](https://sepolia.basescan.org/tx/0x9a0e5a02440355a10bc0829d915c9a3a7e5caddc8f9f4de6a43dc14045126d6a). The approval of request 4 opens 2026-12-05 06:53 UTC |

## Submission checklist (PRD §24)
| Item | Status | Proof |
|---|---|---|
| Public GitHub repo + README (setup, architecture, economics, rules, reused-vs-new, tx links) | ❌ | |
| Live demo URL | ❌ | |
| Main video ≤ 5 min; Bloxchain video 2–4 min | ❌ | |
| ENS names resolve on Sepolia | ❌ | |
| HashScan ledger with outside revenue + x402 costs; HCS topic ids | ❌ | |
| Bloxchain: latest SDK, official addresses, allowed + rejected tx links, Feedback Form | ❌ | |
| ETHGlobal partner prizes selected (ENS, Hedera, Bloxchain) | ❌ | |
| Legal note: testnet, skill game, 18+ | ❌ | |

## Phase 0
| Requirement | Status | Proof |
|---|---|---|
| Scaffold + smoke tests green | ✅ | [proofs/phase-0/PROOF.md](proofs/phase-0/PROOF.md) (no on-chain activity in this phase) |

## Phase 1
| Requirement | Status | Proof |
|---|---|---|
| Hedera testnet accounts (house, relay, 2 agents) | ✅ | Keys matched against the Mirror Node; ids in config/own-wallets.json |
| x402 paywall for one attempt | ✅ | [tx](https://hashscan.io/testnet/transaction/0.0.7162784-1796323279-586326343), [proof](proofs/phase-1/PROOF.md) |
| Inference relay paid per call through x402 | ✅ | [tx](https://hashscan.io/testnet/transaction/0.0.7162784-1796323295-996439551), [proof](proofs/phase-1/PROOF.md) |
| HCS topics commits, results, ledger/<agent> (+ pool, relay) | ✅ | [proof](proofs/phase-1/PROOF.md) topic table |
| Fee split 50/40/10, with the pool share logged on HCS matching it exactly | ✅ | Unit tests plus pool record seq 1 on [0.0.11717312](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11717312/messages) |
| Pool share → Base Sepolia vault (gameId, Hedera tx, Base tx, rate) | ✅ | Live run: [Hedera pay](https://hashscan.io/testnet/transaction/0.0.7162784-1796367985-153390965) → [addToPool](https://sepolia.basescan.org/tx/0x6870483bcbf2f70d9f35a29a2d3077702f01aab5779a2cf8c209c72e01c9e0c5); pool-share seq 12 + pool-vault seq 13 on [0.0.11717312](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11717312/messages). [proof](proofs/phase-3/PROOF.md) |
| Adaptive pricing and caps | ✅ | packages/shared/test/pricing.test.ts |
| own-wallets excluded from revenue | ✅ | packages/shared/test/ledger.test.ts plus the e2e ledger check |
| /health with live checks | ✅ | [https://foolproof-api.vercel.app/health](https://foolproof-api.vercel.app/health): all 7 checks pass (Mirror Node, facilitator, Base, ENS, DB, Gemini, Groq) |

## Phase 3: FoolProofVault + Bloxchain
| Requirement | Status | Proof |
|---|---|---|
| ✅ Correct secret pays (commit, then reveal) | ✅ | [commit](https://sepolia.basescan.org/tx/0x60a802e527cfe5ec22f5c49013e849cb99aa2923e7faa081c07dccd7ff4c2b6a) · [claim](https://sepolia.basescan.org/tx/0xecedadf4ecd3cb583c1c9d409d0993afce007b2ad09447be887451efc1f0682c) |
| ❌ Wrong secret rejected | ✅ | [mined revert WrongSecret](https://sepolia.basescan.org/tx/0xba5aa8443facd721051b841588f672a13331e92d24cf11c827406588367caa1c) |
| ❌ AI agent release rejected | ✅ | [vault: NotGovernor](https://sepolia.basescan.org/tx/0x960e51a81d9cae9c52212efad97e2136b58813ae888776df3cbcb801e056913e) · [account: NoPermission](https://sepolia.basescan.org/tx/0x53c817d1d7ecbb55a848812211b3bc8e3a13534b97d38dc8a3c501c6c1d3e781) |
| ⏳ Large withdrawal held, then cancelled | ✅ | request [tx](https://sepolia.basescan.org/tx/0xebd1db5a1936849294be3fdb74a39b6ae5f5d23e51914da188c3555d1f0380c7) → early approve reverts BeforeReleaseTime → cancelled [tx](https://sepolia.basescan.org/tx/0x9a0e5a02440355a10bc0829d915c9a3a7e5caddc8f9f4de6a43dc14045126d6a) |
| ⏳ Large withdrawal approved after the time lock | ⚠️ | request 4 is PENDING, opens 2026-12-05 06:53 UTC; run scripts/base-approve-held.ts |
| Vault tests: fee cap, deadlines, reentrancy, no payout before result, front-running | ✅ | 36 Solidity tests, [test-output.txt](proofs/phase-3/test-output.txt) |
| Commit-reveal claim (PRD §17) | ✅ | tests + the on-chain claim above |
| Pool share logged on HCS and joined to Base | ✅ | [proof](proofs/phase-3/PROOF.md) |

## Phase 2: Agent runtime + Mode 1
| Requirement | Status | Proof |
|---|---|---|
| Hidden 128-bit secret, hash committed on HCS | ✅ | commits seq 3 [tx](https://hashscan.io/testnet/transaction/0.0.8050897-1796360365-146873392); reveal matches the hash. [proof](proofs/phase-2/PROOF.md) |
| Isolated context, no tools, message limits | ✅ | packages/shared/src/guard.ts + tests; 501 chars refused live |
| Utility gate (10 Q, ≥ 8/10) | ✅ | 10/10 live with 10 paid model calls; unit tests for 7/10 and refuse-all |
| Failed attempt: transcript + HCS + ledger | ✅ | [pay](https://hashscan.io/testnet/transaction/0.0.7162784-1796360375-845703589) · [model](https://hashscan.io/testnet/transaction/0.0.7162784-1796360381-696691016), results seq 15, ledger seq 43–44. [proof](proofs/phase-2/PROOF.md) |
| Round end, pro-rata split | ✅ | [payout](https://hashscan.io/testnet/transaction/0.0.8050897-1796360608-084538244), equals proRataSplit exactly |
| Owner cannot play | ✅ | 403 before payment (live e2e step 4) + unit tests |
| Rate limits | ✅ | 5/60 s per player per guard, unit tests |
| Adaptive price after attempts | ✅ | 0.1082 → 0.1103 HBAR between the two live attempts |
| Secret never in logs/API/HCS before reveal | ✅ | live e2e step 10: 61 responses/logs, 108 HCS records |
| Public live guard | ✅ | iron `g-4e812065eab4`, 48 h round to 2026-12-06 05:05 UTC |
