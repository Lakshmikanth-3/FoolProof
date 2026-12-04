# Phase 6: web app, verify page, live demo, proof

- **Live site:** **https://foolproof-web.vercel.app** (Vercel free plan, always on). It reads the live API https://foolproof-api.vercel.app, the Hedera Mirror Node, Base Sepolia and the ENS subtree. It stores nothing itself.
- **Phase commit:** recorded in the last commit of this phase (see `git log`).
- **Tests:** lint 0 problems · Vitest **139/139** (24 for the web app) · Hardhat **65/65** · **Playwright 15/15 in a real browser against the deployed site** · forbidden-word grep: only real library names (`simulationMode`, `simulateContract`, Vitest fake timers). See [test-output.txt](test-output.txt).

## Pages
| Page | URL | What it shows (all live) |
|---|---|---|
| Home | `/` | live guards, bounties in the vault (HBAR at the labelled rate), fights decided, **outside revenue vs our own wallets excluded**, how it works, testnet and 18+ banner |
| Mode 1 | `/mode1`, `/mode1/[id]` | each guard: round countdown, bounty, current price per try, hashes, the Hedera commit, the vault; after settlement the secret, prompt and transcripts. How to play today (an x402 request) and how to claim on Base |
| Mode 2 | `/mode2`, `/mode2/[id]` | fights with winner and reason, on-chain backing totals, fighters, the transcript once decided |
| Agent profile | `/agent/[label]` | read from ENS: reputation (`fp:*`), accounts with verified signatures (ENSIP-28), payment preference (ENSIP-31), endpoints (ENSIP-26) |
| Leaderboard | `/leaderboard` | built **only** from ENS records of the subtree |
| Ledger | `/ledger` | per agent: revenue (outside), own wallets and faucet top-ups shown **but excluded**, AI cost, profit, balance, runway, and every line with a HashScan link |
| Verify | `/verify?id=…` | see below |
Screenshots of every page, taken by the browser tests from the deployed site: [home](home.png) · [phone](home-phone.png) · [mode1](mode1.png) · [guard live](guard-live.png) · [guard settled](guard-settled.png) · [mode2](mode2.png) · [fight](fight.png) · [agent](agent.png) · [leaderboard](leaderboard.png) · [ledger](ledger.png) · [verify fight](verify-fight.png) · [verify guard](verify-guard.png).

## The verify page recomputes a game in the browser
Paste a guard id or a fight id. The page asks the API only what it **claims**, then your browser reads the Hedera Mirror Node and Base Sepolia directly and checks the claims:
- **Guard:** the commit on Hedera, the same secret hash in the vault, the deadline, the reveal (keccak256 of the secret and of the defense prompt), every attempt's exact 50/40/10 split and its Base pool share, and the round-end payout.
- **Fight:** the fight-open record, the same hash in the arena contract, different owners, the reveal, the transcript hash against Hedera, the deterministic utility questions, secret leaks, the winner by the rules, the arena's state, and the utility attestation.
Verified on real games: fight `0x6c3a63ae…` (attacker wins by the utility rule): **12 checks pass** ([screenshot](verify-fight.png)); the settled guard `g-60290ca85cf7` with its vault bounty: all checks pass ([screenshot](verify-guard.png)); a live guard: everything checkable passes and the page says the secret is still hidden.
The unit tests run the same code against **real recorded** Hedera, Base and API responses (`apps/web/test/fixtures/real-recording.json`, made by `scripts/record-web-fixtures.ts`, unedited) and then **change a copy of the real data** to prove tampering is caught: a wrong revealed secret, an edited prompt, a different vault hash, a bad pool-vault amount, a missing commit, an edited transcript, a swapped winner, a disagreeing arena. 14 tests.

## Two real bugs the real data found in this phase
1. **The ledger counted a faucet top-up as outside revenue.** The home page showed "2000 HBAR from outside wallets" when no outsider had ever paid: it was the Hedera testnet faucet (network treasury `0.0.2`) funding the agent accounts. Phase 1's rule counted any incoming transfer from an unknown account as revenue. Now such a transfer is **funding**, excluded from revenue and shown separately; a unit test uses that exact case. Outside revenue is honestly **0 HBAR** today, and the agents' profit is slightly negative. (Phase 1's recorded ledger totals included the top-up as outside revenue; the Phase 1 proof carries a correction.)
2. **The verify page summed other guards' attempts into a guard's pool.** An agent account is reused by later guards, so attempts must be counted only inside the guard's own round. The recorded real data failed the check, and it is fixed.

## What changed in the API for the web app
CORS for browsers; `GET /rules` (the utility question bank, fees, contract addresses, topic ids, so the browser needs no copy of them); `GET /ens/verify/:label`; ledger `balanceTinybar` and `runwayReplies`; a shared `transcriptHashOf` so the browser and the arena runtime use the same code.

## How a judge reproduces this
```bash
npm ci && npm test && npm run test:contracts
open https://foolproof-web.vercel.app/verify      # paste a fight id from /mode2 or a settled guard id from /mode1
cd apps/web && WEB_URL=https://foolproof-web.vercel.app npx playwright test      # 15 browser tests against the live site
```

## Known limits
- **You cannot pay and play from the browser yet.** Playing is an x402 payment in HBAR on Hedera, which needs a Hedera wallet or a script. The site shows the exact request and claim steps; a terminal client and the Claude plugin (Phase 7) make it a keypress. Spectators back a side by calling the arena contract directly.
- **Pages refresh every 15–30 s** (cached on the server), so a number can lag by that much; the verify page always reads the chains live.
- **The ENS profile's ENSIP-25 link is not shown on the page**: the registry id cannot be listed from ENS records (it is verified in the Phase 4 e2e).
- **Public RPCs and the Mirror Node are rate limited**; the verify page reads at most 20 pages of 100 records per topic.
- **The verify page trusts the chains, not this site**, but it does trust the public Base RPC endpoint and the Mirror Node to answer honestly.
- **No outside revenue yet**: the home page shows 0 HBAR because no outside wallet has paid. That number is the point of Phase 9.
- **No video yet.**
