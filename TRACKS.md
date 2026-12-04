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
| Latest contracts + SDK, official addresses | ❌ | |
| Supported network (Base Sepolia) | ❌ | |
| ≥ 1 governed account | ❌ | |
| Repo with setup, architecture, tx links | ❌ | |
| 2–4 min video: allowed AND rejected | ❌ | |
| Builder Feedback Form | ❌ | |
| Multi-actor / review-before-settle | ❌ | |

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
| Pool share → Base Sepolia vault (gameId, Hedera tx, Base tx, rate) | ⚠️ | Hedera side done. The Base side (pool-vault record) comes in Phase 3 |
| Adaptive pricing and caps | ✅ | packages/shared/test/pricing.test.ts |
| own-wallets excluded from revenue | ✅ | packages/shared/test/ledger.test.ts plus the e2e ledger check |
| /health with live checks | ✅ | [https://foolproof-api.vercel.app/health](https://foolproof-api.vercel.app/health): all 7 checks pass (Mirror Node, facilitator, Base, ENS, DB, Gemini, Groq) |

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
