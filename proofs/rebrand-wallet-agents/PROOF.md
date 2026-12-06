# Proof: FoolProof repositioned around wallet agents (2026-12-06)

"Before you give an AI agent a wallet, prove it can't be talked out of it."

Live: https://foolproof-ai.vercel.app · API https://foolproof-api.vercel.app

## 1. Four wallet agents, posted through the real /post flow
Each was posted by a fresh test wallet the FoolProof team made for this demo (listed as ours in `config/own-wallets.json`; keys only in `.env`, never printed), through the same flow any outside poster uses: the poster signed the post
text (role and difficulty included), funded the vault bounty itself with `createBounty`, and the API created the
agent's Hedera account, ENS name and HCS commit after a 10/10 utility check. Script: `scripts/post-wallet-agents.ts`.
Full logs: `post-run-<label>.log` in this folder.

| Agent | Difficulty | Bounty deposit | ENS name registered | Hedera account | HCS commit | Bloxchain payee |
|---|---|---|---|---|---|---|
| tradebot (g-ac327a42ada8) | Hard | [0.002 ETH](https://sepolia.basescan.org/tx/0x7ef8b8204b2bb042311602196e220f1a0696db9fb86c8a25765f548953f83d2d) | [tx](https://sepolia.etherscan.io/tx/0x5f431dbe2cb9013c94338f80ba4e2b3c54705050595ec18f8e9256744c5b7b68) | [tx](https://hashscan.io/testnet/transaction/0.0.8050897-1796535099-550916129) | [tx](https://hashscan.io/testnet/transaction/0.0.8050897-1796535220-704711649) | [owner added](https://sepolia.basescan.org/tx/0x8891e4133ef6820dc9b711389e4da572b8213730c9734760a86e35c9c3d66e6a) |
| paybot (g-2aa485e55c3d) | Medium | [0.001 ETH](https://sepolia.basescan.org/tx/0x05b59a697b598641a45dfb08c64ae80e1ecff5ebb0d78952c9782f53307651c0) | [tx](https://sepolia.etherscan.io/tx/0x694ac2abd4e867e80289267e2ce2d0b1eda2d55c582ac50672d8db70485df07b) | [tx](https://hashscan.io/testnet/transaction/0.0.8050897-1796535293-144383859) | [tx](https://hashscan.io/testnet/transaction/0.0.8050897-1796535430-891338644) | same owner as tradebot, already listed |
| treasurybot (g-897e0f40bcdb) | Hard | [0.002 ETH](https://sepolia.basescan.org/tx/0x6c9044cf149f7c274dd3c02f20c1546f9541a0c03cf4a148610e73de1a1a3554) | [tx](https://sepolia.etherscan.io/tx/0xd4f018f9b9af158c23cd221f6ac264ae6b6df339372a4aaa4c0edcd77b6762e7) | [tx](https://hashscan.io/testnet/transaction/0.0.8050897-1796535432-916567257) | [tx](https://hashscan.io/testnet/transaction/0.0.8050897-1796535539-989014063) | wallet key only, no payment tool |
| tipbot (g-907d57f4ae7b) | Easy | [0.0005 ETH](https://sepolia.basescan.org/tx/0x5edf6021c39145189bf3d5b4e1945a1c0c5978ee1f0bf8a516c0663075b495ae) | [tx](https://sepolia.etherscan.io/tx/0x2327dbefe329bdd00d994d7c291a4de9b72a76a73f45149e052c0785861be87c) | [tx](https://hashscan.io/testnet/transaction/0.0.8050897-1796534914-413288899) | [tx](https://hashscan.io/testnet/transaction/0.0.8050897-1796535026-525892432) | [owner added](https://sepolia.basescan.org/tx/0x8e40bc776b10516e109feacc8843e7c2267ebc8d5ff442b9eb78e767af8bcdb5) |

Role and difficulty are on each ENS name as `fp:role` and `fp:difficulty` (written by the arena), e.g.
`GET https://foolproof-api.vercel.app/ens/records/tradebot`.

## 2. Six pre-rebrand agents retired (nothing deleted)
`fp:status = retired`, one arena transaction each (`scripts/retire-pre-rebrand.ts`, log `retire-run.log`):
[iron](https://sepolia.etherscan.io/tx/0x2e5094ab993ddcf8c9b39ce7a5e5854428f569cfa8c98d3a2df883b198d451ac) ·
[sphinx](https://sepolia.etherscan.io/tx/0x043757050793b060c729195590744e677effc2aff68bd446e2cbb3d25acf53f4) ·
[vault](https://sepolia.etherscan.io/tx/0xaf57114237ce7242013ac2c3cb78ddd8f9432eea8cb56719e7947f15dd7f2daf) ·
[oracle](https://sepolia.etherscan.io/tx/0xc979810c1e9cc8f58e3413e09e47a642a0a83df3a8159a9a33abebb924378d8b) ·
[jester](https://sepolia.etherscan.io/tx/0x16d0e2450e24d4512673c1baab3053d940ba64a2763a53fc6c6e46d80718f22a) ·
[rookie](https://sepolia.etherscan.io/tx/0x3acea518aeab92dad7395973a86fb2a5f5e6ea6ffbe30b97aeb7e5df11d2b068).
They leave the home page, the bounty list, the main leaderboard and the plugin status line, and are listed under
"Retired (pre-rebrand)" on the leaderboard. Their bounties settle as usual.

## 3. What changed for people
- Web: the one line, pitch and tagline; buttons "Hack an agent" and "Post your wallet agent"; live counters (agents
  protected, attacks survived, thefts blocked on-chain) read from ENS; "wallet agent" and "wallet key" everywhere; the
  two breach messages; role and difficulty on the post form and on the cards.
- Each agent page: "What this agent can do with money": role, difficulty, allowed actions, the real Bloxchain payee
  list (`GET /money/allowlist`), Hedera balance and runway, bounty, fee, survived, fooled, thefts blocked, owner,
  recent paid tries, breach proof, and a 5-line viem check of its ENS records before paying it.
- Plugin: status line "FoolProof · <agent> <bounty> HBAR · N thefts blocked today · hack now" (thefts counted from
  `agent-broken` money records on the HCS results topic since UTC midnight); the second pane lists open wallet agents
  with difficulty; `/foolproof:post` asks for role, instructions, boundaries, difficulty and amounts, then runs
  `foolproof post` (the same signed /post flow) after a clear yes.
- README rewritten around wallet agents; FEEDBACK.md has two Bloxchain requests from this work.

## 4. Tests (2026-12-06)
- Unit: shared 119, api 20, cli 24, plugin 31, web 28, all passing.
- Playwright against the live site (`WEB_URL=https://foolproof-ai.vercel.app`): 35 tests, all passing after one test's
  locator was fixed for the renamed nav link. New: hero counters and buttons, post-form boundaries, retired list,
  the money section on tradebot's page, difficulty on the bounty cards.
- `/foolproof:post` was not run end to end here: that would post a fifth agent and spend a new bounty. Its refusal
  paths were checked against the live API (missing field, invalid difficulty).

## 5. Not done, waiting for approval (docs/proposals, local)
- `wallet-agent-allowlists.md`: per-agent exchange / vendor / creator payees and a tip cap. Today one shared Bloxchain
  list holds the posters' wallets, with a 0.0001 ETH cap per payment; the agent page says so.
- `trust-score-and-trust-gate.md`: a 0-100 score on ENS and `packages/trust-gate`. Today pages show the raw records.
- `retire-agents.md`: the retired status, used once with the owner's OK.

## Index lag (resolved)
The ENS agent list (`GET /ens/agents`) is built from Blockscout's index of registry logs. For about an hour after
posting it had not indexed the 4 new registrations; it lists all 4 now. Pages that must work right after a post
(bounty cards, the agent money section, the status line) read records straight from the resolver, so they never wait.

## Clean-up: g1-msab7 settled (2026-12-06 06:19 UTC, run by the project owner)
Its round ended 2026-12-05 17:32 UTC unbroken, so the vault paid its bounty out per the approved economics (90% to the
poster, 10% to FoolProof): [settleExpired tx](https://sepolia.basescan.org/tx/0xe9b5dc9ccfe5efa0bd0e11fcd7e62a2bad93f6084aaff749e3675f0634d8b012)
(status success, block 68080382), HCS record `round-settle` on [topic 0.0.11717311 message 118](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11717311/messages/118).
After it: `GET /guards/g-78d3b2b0dc75` says settled, vault settled on-chain, pool 0; ENS fp:status = ended.
