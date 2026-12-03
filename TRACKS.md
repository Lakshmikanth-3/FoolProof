# Track requirements → proof

Legend: ✅ done and proven · ⚠️ partial or explained · ❌ not yet.
A row is marked ✅ only when it links to a proof file **and** an explorer URL.

## ENS: Best Integration of AI Agents with ENSv2 (PRD §18.1)
| Requirement | Status | Proof |
|---|---|---|
| ENS clearly improves identity/discovery | ❌ | |
| Names registered on Sepolia and resolving | ⚠️ | foolproof.eth (ENSv2) and spike.foolproof.eth resolve through the UniversalResolver: [proof](proofs/phase-0/ENS-SPIKE-PROOF.md) step 7. Real agent names come in Phase 4 |
| Functional, no hard-coded values (subtree enumeration) | ⚠️ | Spike: Blockscout lists the events and Alchemy re-checks each receipt; this found spike.foolproof.eth ([proof](proofs/phase-0/ENS-SPIKE-PROOF.md) step 8). App integration comes in Phase 4 |
| Live demo link | ❌ | |
| Fleet subtree, spawn/prune | ❌ | |
| Enhanced Access Control (arena-only fp:*) | ⚠️ | Spike: the owner's write to fp:survived was rejected on-chain ([tx](https://sepolia.etherscan.io/tx/0xa599b160b4ff1d3654da0e76752ca6e7f43ab34a160c1870130cc1eebfb6dc4e)), [proof](proofs/phase-0/ENS-SPIKE-PROOF.md). The full fp: key list comes in Phase 4 |
| MCP/A2A records (ENSIP-26) | ❌ | |
| Agent registry link (ENSIP-25 → ERC-8004) | ❌ | |
| Accounts with signed consent (ENSIP-28) | ❌ | |
| Payment preferences (ENSIP-31) | ❌ | |

## Hedera: Most Profitable Agent (PRD §18.2)
| Requirement | Status | Proof |
|---|---|---|
| Own account earns and spends | ❌ | |
| ≥ 1 payment for work (paid try) | ❌ | |
| ≥ 1 own input paid (x402 inference) | ❌ | [docs/INFERENCE.md](docs/INFERENCE.md) (design only) |
| Revenue/cost ledger on HashScan | ❌ | |
| Revenue from others (own wallets excluded) | ❌ | |
| README: setup, architecture, economic model | ❌ | |
| ≤ 5 min video | ❌ | |
| Extra: ledger on HCS | ❌ | |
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
