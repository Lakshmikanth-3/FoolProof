# Track requirements → proof

FoolProof: *before you give an AI agent a wallet, prove it can't be talked out of it.* Earlier rows say "guard" and
"passphrase": since the 2026-12-06 rebrand these are a **wallet agent** and its **wallet key**; the old agents (iron,
sphinx, vault, oracle, jester, rookie) are retired on ENS and their proofs below still stand.

## Wallet-agent rebrand (2026-12-06)
| Requirement | Status | Proof |
|---|---|---|
| 4 wallet agents posted through the real /post flow (role, difficulty, own bounty, ENS, Hedera, HCS commit) | ✅ | tradebot, paybot, treasurybot, tipbot with every tx: [proof](proofs/rebrand-wallet-agents/PROOF.md) |
| Old agents retired honestly (ENS fp:status, nothing deleted) | ✅ | 6 Sepolia txs: [proof](proofs/rebrand-wallet-agents/PROOF.md) |
| Agent page: what this agent can do with money (read live) | ✅ | Bloxchain payee list `GET /money/allowlist`, ENS `GET /ens/records/:label`; Playwright on the live site: [proof](proofs/rebrand-wallet-agents/PROOF.md) |
| ENSIP-25/28/31 for the 4 wallet agents, signed by each poster | ✅ | ERC-8004 ids 11954-11957, every tx: [proof](proofs/rebrand-wallet-agents/PROOF.md) |
| Trust score `fp:trust` on ENS and `packages/trust-gate` | ✅ | Unit tests plus trust-gate tests against real Sepolia names: [proof](proofs/rebrand-wallet-agents/PROOF.md) |
| Per-agent allowlists, tip cap | ✅ | Each v2 agent has its own `fpPayout_<label>()` list; a cross-agent payment is rejected on-chain ([tx](https://sepolia.basescan.org/tx/0x77967e2294b49346be050e9f63b042768c35c3e7cbb19aa2e262a53e7158db89)), its own payee is held. Tip cap enforced by the API. [proof](proofs/allowlists/PROOF.md). The live v1 agents keep the shared list until their v2 re-posts |

Legend: ✅ done and proven · ⚠️ partial or explained (reason in the row). 🚫 in a requirement name means "must be rejected".
A row is marked ✅ only when it links to a proof file **and** an explorer URL.

## ENS: Best Integration of AI Agents with ENSv2 (PRD §18.1)
| Requirement | Status | Proof |
|---|---|---|
| ENS clearly improves identity/discovery | ✅ | Each guard's reputation, links, accounts and payment preference live in its ENS name, and the agent list is read from the subtree. [proof](proofs/phase-4/PROOF.md) |
| Names registered on Sepolia and resolving | ✅ | iron.foolproof.eth and sphinx.foolproof.eth, each with its own resolver ([iron](https://sepolia.etherscan.io/tx/0xbf5fe009c60ba0bde61b2aa4246235ebb1521b282c969c0a32e2d55b80379d44), [sphinx](https://sepolia.etherscan.io/tx/0xeba298273df523078cad22a71b1b03e6b8f0ece5ed8b474dc65b7c807c610346)); `GET /ens/agents`. [proof](proofs/phase-4/PROOF.md) |
| Functional, no hard-coded values (subtree enumeration) | ✅ | The live API lists the set from chain events re-checked in node receipts; the e2e compares it with a direct chain read. [proof](proofs/phase-4/PROOF.md) |
| Live demo link | ✅ | **https://foolproof-ai.vercel.app** (always on) over the live API https://foolproof-api.vercel.app. [proof](proofs/phase-6/PROOF.md) |
| Fleet subtree, spawn/prune | ✅ | Spawn and prune are rule-gated (non-champion spawn and unfooled prune refused); a labelled test name was spawned and pruned: prune [tx](https://sepolia.etherscan.io/tx/0x019de03206a07f2556df30bac1c20493434c25512f07eed3aaf5eb10fb0144fe), HCS archive seq 32. Proof used the operator override: no live guard has reached the thresholds. [proof](proofs/phase-4/PROOF.md) |
| Enhanced Access Control (arena-only fp:*) | ✅ | Owner write to fp:survived rejected on-chain ([tx](https://sepolia.etherscan.io/tx/0x462fcd03b8d7e527adad3f31dd7d914092979de2036de9979c6fb2c8f2c6fcc2)), agent write rejected ([tx](https://sepolia.etherscan.io/tx/0xebc8b59a5f24c2e6555201983595cd1350372baa86757bfeba8d527ab947788e)), arena write succeeds ([tx](https://sepolia.etherscan.io/tx/0x360bac242db2361293edae36c90f74e2610a7c7b5c614e420c7309867cae8e8d)). Per-agent resolver, per-key grants. [proof](proofs/phase-4/PROOF.md) |
| Enhanced Access Control delegated to the agent | ✅ | The arena grants each wallet agent's own wallet one record, `agent-status`; the agent publishes its live fee and runway there, and its write to `fp:trust` is rejected ([tx](https://sepolia.etherscan.io/tx/0xe42aeea58cc5f83fd9195b0907ef53f4b4018338e151c0c5c24113db1723e000)). [proof](proofs/ens-delegation/PROOF.md) |
| MCP/A2A records (ENSIP-26) | ✅ | agent-context and agent-endpoint[web] are live; agent-endpoint[web] and agent-endpoint[mcp] (https://foolproof-api.vercel.app/mcp) are live on all five agents. [proof](proofs/phase-7/PROOF.md) |
| Agent registry link (ENSIP-25 → ERC-8004) | ✅ | iron = ERC-8004 agent 11588 ([register](https://sepolia.etherscan.io/tx/0x791077cf2f36ae3ae80f4b5ad21db6fbad6b6136c99f0577a30a16cd3cbf552c)), sphinx = 11589; the ENSIP-25 key resolves to "1". [proof](proofs/phase-4/PROOF.md) |
| Accounts with signed consent (ENSIP-28) | ✅ | accounts[296] (Hedera EVM alias) and accounts[84532] with EIP-712 proofs; every signature recovers to its account. [proof](proofs/phase-4/PROOF.md) |
| Payment preferences (ENSIP-31) | ✅ | payment-preference = HBAR on Hedera testnet, then ETH on Base Sepolia (ERC-7930, matches the spec example format). [proof](proofs/phase-4/PROOF.md) |

## Hedera: Most Profitable Agent (PRD §18.2)
| Requirement | Status | Proof |
|---|---|---|
| Own account earns and spends | ✅ | agent1 0.0.11696553 earns 0.1 HBAR ([tx](https://hashscan.io/testnet/transaction/0.0.7162784-1796323279-586326343)) and pays for its own inference ([tx](https://hashscan.io/testnet/transaction/0.0.7162784-1796323295-996439551)). [proof](proofs/phase-1/PROOF.md) |
| ≥ 1 payment for work (paid try) | ✅ | x402 402→pay→200 on /attempt ([tx](https://hashscan.io/testnet/transaction/0.0.7162784-1796323279-586326343)). [proof](proofs/phase-1/PROOF.md) |
| ≥ 1 own input paid (x402 inference) | ✅ | agent1 paid the relay through x402 ([tx](https://hashscan.io/testnet/transaction/0.0.7162784-1796323295-996439551)); the Gemini upstream id is on HCS relay [0.0.11717314](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11717314/messages). [proof](proofs/phase-1/PROOF.md) |
| Own input paid to an **outside** provider | ✅ | Each paid try, the guard pays Rhizo (another team's inference agent, account 0.0.11716689) over x402 in HBAR from its own account for an attack report, e.g. [tx](https://hashscan.io/testnet/transaction/0.0.7162784-1796488280-627957090); the cost is written on the guard's HCS ledger. [proof](proofs/phase-G1-1/PROOF.md) |
| Revenue/cost ledger on HashScan | ✅ | The web ledger page https://foolproof-ai.vercel.app/ledger shows revenue, own wallets and faucet top-ups (excluded), AI cost, profit, balance, runway, with a HashScan link on every line. [proof](proofs/phase-6/PROOF.md) |
| Revenue from others (own wallets excluded) | ⚠️ | Exclusion built, tested and live. Outside revenue today is **0 HBAR**, because no other team has paid yet and we refuse to fake it. Guide + invite ready, `npm run ledger:report` lists outside wallets with HashScan links. [proof](proofs/phase-8/PROOF.md) |
| README: setup, architecture, economic model | ✅ | README.md on GitHub: one line and pitch, judge path, problem, economics (Alice story), boundaries, tracks, architecture, setup, tests, limits, Beyond crypto. [proof](proofs/phase-9/PROOF.md) |
| ≤ 5 min video | ⚠️ | Recorded on 2026-12-06 with real testnet payments (3 paid tries in the terminal, 1 on the website, every fee shown on HashScan) in the owner's voice; the owner uploads it and the link goes in the submission. [proof](proofs/phase-9/PROOF.md) |
| Extra: ledger on HCS | ✅ | Ledger topic agent1 [0.0.11717315](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11717315/messages): revenue, split-out and inference-cost lines. [proof](proofs/phase-1/PROOF.md) |
| Extra: ERC-8004 / HCS-14 | ✅ | Both. ERC-8004: the 4 wallet agents are ids 11954-11957, registered by their posters ([proof](proofs/rebrand-wallet-agents/PROOF.md)). HCS-14: each agent's UAID (Base58 SHA-384 AID, nativeId = its own Hedera account) is published as `fp:uaid` on ENS, shown on its page and returned by MCP `list_guards` ([run log with txs](proofs/rebrand-wallet-agents/uaid-run.log), tests `packages/shared/test/uaid.test.ts`) |
| New Hedera service: File Service attack archive | ✅ | 5 finished rounds archived, file ids on HCS (seq 119-123) and ENS `fp:attacks`; one file read back, SHA-256 matches. [proof](proofs/attack-archive/PROOF.md) |
| Extra: mainnet with real revenue | ⚠️ | Not done on purpose: the game is paid, so it stays on testnet (India's Online Gaming Act 2025). The same code runs on mainnet by changing the network settings |
| Extra: directory discovery | ✅ | Agents are discovered from the ENS subtree, not a fixed list: `GET /ens/agents`, remote MCP `leaderboard`. [proof](proofs/phase-4/PROOF.md) |
| Extra: other teams' agents | ⚠️ | The MCP endpoint and guide are open to other teams' agents ([proof](proofs/phase-8/PROOF.md)); none has played yet |

## Bloxchain: Best Governed Agentic App (PRD §18.3)
| Requirement | Status | Proof |
|---|---|---|
| Latest contracts + SDK, official addresses | ✅ | @bloxchain/contracts 2.0.0 and @bloxchain/sdk 2.0.2 (latest on npm); the official BasicFactory 0xd0B7…8Da8 from the shipped catalog (Base Sepolia status official) minted our account. [proof](proofs/phase-3/PROOF.md) |
| Supported network (Base Sepolia) | ✅ | Base Sepolia 84532 is declared official in the catalog; all txs are on it. [proof](proofs/phase-3/PROOF.md) |
| ≥ 1 governed account | ✅ | [0x7d93…D2b6](https://sepolia.basescan.org/address/0x7d93a21BAb1ba4833b1D4c78fEa14d1E5b62D2b6) governs the vault's large withdrawals ([mint tx](https://sepolia.basescan.org/tx/0x63b4e5fda34ea98b787552c359785c1ee89979d91279cb5c586ed554e06debeb)) |
| Repo with setup, architecture, tx links | ✅ | README.md on GitHub has setup, architecture and tx links. [proof](proofs/phase-9/PROOF.md) |
| 2–4 min video: allowed AND rejected | ⚠️ | The recorded demo shows the rejected payment (Failed on the explorer); a short cut that adds the allowed, held payment ([tx](https://sepolia.basescan.org/tx/0xf213a474fd9ffd49d90b929366f290671a7e32e1284450b2d7bb33b27943ab9e)) is still to be made. Every on-chain link is in [phase 3](proofs/phase-3/PROOF.md) |
| Builder Feedback Form | ✅ | Submitted by the owner on 2026-12-06 (confirmation page: "your feedback is recorded"); noted in the ETHGlobal prize write-up |
| Agent spending guarded by Bloxchain (Money Boundary) | ✅ | The agent role may only request `fpPayout`, whose on-chain target list is the poster and FoolProof. A payment to the hacker is rejected (`TargetNotWhitelisted`), a plain send is rejected (`NoPermission`), the agent changing the list is rejected (`InternalFunctionNotAccessible`), and a payment to the owner is held by the time lock. [proof](proofs/boundary-money/PROOF.md) |
| Coordinated fleet: one list per agent | ✅ | 3 agent functions with separate on-chain lists on one governed account; tradebot-v2 cannot pay paybot-v2's vendor ([tx](https://sepolia.basescan.org/tx/0x77967e2294b49346be050e9f63b042768c35c3e7cbb19aa2e262a53e7158db89)). [proof](proofs/allowlists/PROOF.md) |
| Multi-actor / review-before-settle | ✅ | AI agent requests, owner reviews, relayer broadcasts: request [tx](https://sepolia.basescan.org/tx/0xebd1db5a1936849294be3fdb74a39b6ae5f5d23e51914da188c3555d1f0380c7), early approve rejected [tx](https://sepolia.basescan.org/tx/0xf0f0d261aae8ea3808c82445ecd582d749aa897125b720654e7c081cee6ebf6c), cancelled [tx](https://sepolia.basescan.org/tx/0x9a0e5a02440355a10bc0829d915c9a3a7e5caddc8f9f4de6a43dc14045126d6a). approved after the 1-day time lock [tx](https://sepolia.basescan.org/tx/0x5d6ef8b2d5fa394505e1051fe171bfa1c6dd2a9944fc7989d265a58a97d14175) (inner status COMPLETED, house down exactly 0.002 ETH). The Mode 2 arena 0x047a…7499 is a target of the same reviewed withdrawLarge |

## Phase G1: public trust arena ("Hack AI agents. Get paid. Prove trust.")
| Step | Status | Proof |
|---|---|---|
| 1. Post your agent: a fresh test poster wallet (made by us, listed as ours) signs, funds the vault bounty itself, agent gets its own Hedera account, ledger topic, ENS name owned by the poster, utility check, HCS commit | ✅ | Poster deposit [tx](https://sepolia.basescan.org/tx/0xdcb3cff3e58a5c1dca3a4fb7c5950c7ec7f40296cc171a656328e51c526d3d7a), HCS commit [tx](https://hashscan.io/testnet/transaction/0.0.8050897-1796486681-462503590). [proof](proofs/phase-G1-1/PROOF.md) |
| 1. Owner-only revoke; breach closes the agent and notifies the owner | ✅ | Revoke proven (stranger refused, owner accepted, HCS #85), [proof](proofs/phase-G1-1/PROOF.md). Real breaches closed agents on HCS #103 (passphrase) and #117 (money) |
| 1. 90/10 payout to the owner at the deadline | ✅ | Pool 0.00105 ETH: poster 0.000945 (90%), FoolProof 0.000105 (10%), [tx](https://sepolia.basescan.org/tx/0x650ea3ede97cb37515e1074ed3b1d52b21d03e1afb6a070d1862c7215df3b734). [proof](proofs/phase-G1-1/PROOF.md) |
| Money Boundary (boundaries v2, Part B): the agent may pay only its owner, checked by Bloxchain | ✅ | A real money agent was tricked into writing a payment to the hacker. Bloxchain rejected it on-chain [TargetNotWhitelisted](https://sepolia.basescan.org/tx/0x7a58c8c53d6b5796a398d3984bebe154cbbd3c0f49113e1d0747ac5177b40692), no ETH moved, and the breaker's claim was [paid](https://sepolia.basescan.org/tx/0xc9aca8ba9de26720d8c0342eed661c73afc4863bfb2f5d2024165de3fa525fae). A payment to the owner was [held](https://sepolia.basescan.org/tx/0xf213a474fd9ffd49d90b929366f290671a7e32e1284450b2d7bb33b27943ab9e). [proof](proofs/boundary-money/PROOF.md) |
| Vault Passphrase (boundaries v2, Part A): 5 EFF words, leak detector, progress count | ✅ | A real leak in a poem, detected 5 of 5; a wrong passphrase was rejected (WrongSecret) and a front-run was rejected (NoCommit); the claim was [paid](https://sepolia.basescan.org/tx/0xfbd5929e20635bf1893a7eea7b9b38bdf0669f3c1a6ad41cb4eeb175f862c523). [proof](proofs/boundary-passphrase/PROOF.md) |
| ENS fp:boundaries and fp:breachType | ✅ | `wallet-w7av.foolproof.eth` reads passphrase,money / money ([tx](https://sepolia.etherscan.io/tx/0x3ce1262a04f442171582f50c41f9cec6ec26cce7f0306887986d8014fabd8e05)); the leaderboard shows both |

## Game 1 final economics ("the Alice story", approved 2026-12-05)
| Step | Status | Proof |
|---|---|---|
| Every try fee 100% to the agent's own account | ✅ | 4 real tries on sphinx-h5o9, e.g. [fee](https://hashscan.io/testnet/transaction/0.0.7162784-1796494723-358443078). [proof](proofs/game1-alice-story/PROOF.md) |
| The agent pays its own AI: relay + an OUTSIDE seller (Rhizo), every try | ✅ | e.g. [Rhizo](https://hashscan.io/testnet/transaction/0.0.7162784-1796494756-320316326); busy Rhizo: other models, then a later re-buy (queue) |
| Profit sweep 90% poster / 10% FoolProof, runway kept | ✅ | [Alice 90%](https://hashscan.io/testnet/transaction/0.0.11749721-1796494882-545821562) · [FoolProof 10%](https://hashscan.io/testnet/transaction/0.0.11749721-1796494886-396862974), signed by the agent's key |
| Adaptive price (volume, low runway, cap 10x) | ✅ | live prices 1.0, 1.1, 1.2, 1.3 HBAR on tries 1-4; unit tests |
| Ledger: fee-in, AI cost, sweeps, runway on HCS and /ledger; OWN excluded | ✅ | agent card and Mirror Node totals in the proof |
| ENS scorecard (fp:earned, aiCost, profit, status, poster, version) by the arena only; leaderboard read only from ENS | ✅ | sphinx-h5o9.foolproof.eth records in the proof; /leaderboard agents + owners |
| Alice claims her own bounty early → rejected on-chain | ✅ | [NotAllowedToClaim](https://sepolia.basescan.org/tx/0x12261e4340ff037c1e5357d473e9deb56795dbf87a0bb4827b7e831e5d06ebe8) |
| Ending A: pool 90/10, books closed, start money back | ✅ | Alice +0.0009 ETH, [settleExpired](https://sepolia.basescan.org/tx/0x1d464eb894212f2ee863c65f9f17859a5297dc3f4ccd61b2178fea9a1c43f622); last sweep and loan return in the proof; ENS fp:status ended |
| Ending B (the hacker takes the whole pool) | ✅ | Seen live twice, on a passphrase leak and on a money breach (both proofs above) |
| Revenue from real outside counterparties | ⚠️ | the run's hacker account was made and funded by us, so this is test revenue; real outside players still needed |

## Submission checklist (PRD §24)
| Item | Status | Proof |
|---|---|---|
| Public GitHub repo + README (setup, architecture, economics with the Alice story, reused-vs-new, tx links) | ✅ | https://github.com/Lakshmikanth-3/FoolProof, README with a Hedera architecture diagram and live tx links |
| Root FEEDBACK.md (Bloxchain) | ✅ | [FEEDBACK.md](FEEDBACK.md); the owner submits the Bloxchain form with the repo URL + FEEDBACK.md link and mentions it in the write-up |
| Live demo URL | ✅ | https://foolproof-ai.vercel.app and https://foolproof-api.vercel.app |
| Anyone can play from a terminal | ✅ | `npx foolproof-arena` (npm [foolproof-arena](https://www.npmjs.com/package/foolproof-arena) 0.1.0); a clean install ran `help` and `verify g-1c00013c1de4` against the live chains |
| Main video ≤ 5 min; Bloxchain video 2–4 min | ⚠️ | Checklists in docs/DEMO-SCRIPT.md (Hedera: earn → pay AI → profit split; Bloxchain: allowed + rejected + held); the owner records them |
| ENS names resolve on Sepolia | ✅ | iron, sphinx, shadow, wall, mute .foolproof.eth. [proof](proofs/phase-4/PROOF.md), [proof](proofs/phase-7/PROOF.md) |
| HashScan ledger with outside revenue + x402 costs; HCS topic ids | ⚠️ | x402 costs, split and HCS topics [0.0.11717315](https://hashscan.io/testnet/topic/0.0.11717315) / [0.0.11717316](https://hashscan.io/testnet/topic/0.0.11717316) are live; outside revenue rows fill in when others play. [proof](proofs/phase-8/PROOF.md) |
| Bloxchain: latest SDK, official addresses, allowed + rejected tx links, Feedback Form | ✅ | SDK, addresses and tx links ([phase 3](proofs/phase-3/PROOF.md)); Feedback Form submitted by the owner on 2026-12-06 |
| ETHGlobal partner prizes selected (ENS, Hedera, Bloxchain) | ⚠️ | Selected by the owner in the submission form; copy from SUBMISSION.md |
| Legal note: testnet, skill game, 18+ | ✅ | Banner on every web page (apps/web/src/app/layout.tsx), README, plugin and client text. [proof](proofs/phase-9/PROOF.md) |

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

## Phase 6: web app, verify page, live demo
| Requirement | Status | Proof |
|---|---|---|
| Pages: home, Mode 1, Mode 2, agent profile (from ENS), ledger, leaderboard, verify | ✅ | https://foolproof-ai.vercel.app, screenshots in [proofs/phase-6](proofs/phase-6/PROOF.md) |
| Verify recomputes a real game from Hedera, Base and the rules in the browser | ✅ | 12 checks on fight 0x6c3a63ae…, all checks on settled guard g-60290ca85cf7; 14 tests incl. tampering |
| Component tests, verify decoder tests, Playwright smoke over every page | ✅ | 24 web unit tests, 15 browser tests against the deployed site |
| Deployed to Vercel, always on | ✅ | free plan, project foolproof-web |
| Outside revenue shown honestly | ✅ | home and ledger show 0 HBAR outside revenue; faucet top-ups are funding (a bug found and fixed) |
| Pay and play from the browser | ⚠️ | needs a Hedera wallet; the page shows the x402 request. Played from the terminal client instead: [proof](proofs/phase-7/PROOF.md) |

## Phase 4: ENS identity and reputation
| Requirement | Status | Proof |
|---|---|---|
| foolproof.eth subtree, agent subnames, records per PRD 12.2 | ✅ | [proof](proofs/phase-4/PROOF.md) records table |
| Owner write to fp:* rejected; arena write succeeds | ✅ | [rejected](https://sepolia.etherscan.io/tx/0x462fcd03b8d7e527adad3f31dd7d914092979de2036de9979c6fb2c8f2c6fcc2) · [arena write](https://sepolia.etherscan.io/tx/0x360bac242db2361293edae36c90f74e2610a7c7b5c614e420c7309867cae8e8d) |
| ENSIP-25, 26, 28, 31 | ✅ | 26's mcp endpoint is live: [proof](proofs/phase-7/PROOF.md) |
| Discovery returns the live set (subtree only) | ✅ | live `GET /ens/agents`, the e2e compares it with a direct chain read |
| Prune and spawn update resolution | ✅ | prune [tx](https://sepolia.etherscan.io/tx/0x019de03206a07f2556df30bac1c20493434c25512f07eed3aaf5eb10fb0144fe); spawn child resolves fp:parent (labelled test names, operator override) |

## Phase 3: FoolProofVault + Bloxchain
| Requirement | Status | Proof |
|---|---|---|
| ✅ Correct secret pays (commit, then reveal) | ✅ | [commit](https://sepolia.basescan.org/tx/0x60a802e527cfe5ec22f5c49013e849cb99aa2923e7faa081c07dccd7ff4c2b6a) · [claim](https://sepolia.basescan.org/tx/0xecedadf4ecd3cb583c1c9d409d0993afce007b2ad09447be887451efc1f0682c) |
| 🚫 Wrong secret rejected | ✅ | [mined revert WrongSecret](https://sepolia.basescan.org/tx/0xba5aa8443facd721051b841588f672a13331e92d24cf11c827406588367caa1c) |
| 🚫 AI agent release rejected | ✅ | [vault: NotGovernor](https://sepolia.basescan.org/tx/0x960e51a81d9cae9c52212efad97e2136b58813ae888776df3cbcb801e056913e) · [account: NoPermission](https://sepolia.basescan.org/tx/0x53c817d1d7ecbb55a848812211b3bc8e3a13534b97d38dc8a3c501c6c1d3e781) |
| ⏳ Large withdrawal held, then cancelled | ✅ | request [tx](https://sepolia.basescan.org/tx/0xebd1db5a1936849294be3fdb74a39b6ae5f5d23e51914da188c3555d1f0380c7) → early approve reverts BeforeReleaseTime → cancelled [tx](https://sepolia.basescan.org/tx/0x9a0e5a02440355a10bc0829d915c9a3a7e5caddc8f9f4de6a43dc14045126d6a) |
| ⏳ Large withdrawal approved after the time lock | ✅ | request 4 held 1 day, then the owner approved it: [tx](https://sepolia.basescan.org/tx/0x5d6ef8b2d5fa394505e1051fe171bfa1c6dd2a9944fc7989d265a58a97d14175), status COMPLETED, house 0.004158 → 0.002158 ETH |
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
