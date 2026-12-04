# Changelog

## Phase 0: plan & scaffold (2026-12-03)
- PLAN.md approved, with Hardhat 3.24.0 replacing Foundry.
- PRD renamed from `PRD (1).md` to `PRD.md`; content unchanged.
- npm workspaces: packages/shared, apps/api, apps/web, apps/cli, plugin, contracts (Hardhat 3).
- ESLint 9, Vitest 5.1.2 projects, Hardhat Solidity tests, GitHub Actions CI.
- `.env.example` with empty placeholders; `config/own-wallets.json`.
- docs/ENS-SPIKE.md (verdict b) and docs/INFERENCE.md (own pass-through relay).
- TRACKS.md: all PRD §18 and §24 rows start at ❌.

## Phase 1: Hedera money layer (2026-12-04)
- Shared: exact 50/40/10 fee split, adaptive price with a 10× cap, a Mirror Node ledger that excludes own wallets, and HCS record formats.
- API (Hono with the official @x402/hono): `POST /attempt/:agent` paid in HBAR through Blocky402; after settlement, the agent → house split and 4 HCS records.
- Inference relay `POST /inference`: x402-paid, Gemini or Groq per the official docs, a per-call HCS record with tokens and upstream id.
- `GET /price/:agent`, `GET /ledger/:agent` and `GET /health` (live checks of every dependency).
- 6 HCS topics on testnet (submit key = house). `@hiero-ledger/sdk` 2.90.1 instead of `@hashgraph/sdk` (the version `@x402/hedera` depends on).
- One key per LLM provider (the Groq AUP forbids extra accounts; Gemini limits are per project).
- e2e: a real paid attempt, the split, and a paid Gemini call on Hedera testnet. Tests 30/30 + 2/2.

## Phase 2: Agent runtime + Mode 1 (2026-12-04)
- Shared: 128-bit secret + keccak256 commit, utility gate (10 Q, ≥ 8/10), pro-rata round split, owner-cannot-play, rate limit, runway, guard input builder.
- API: guards stored in Neon Postgres with the secret sealed (AES-256-GCM); the guard pays the inference relay from its own account; attempt flow with checks before payment; round-end settlement; `GET /guards`, `GET /guards/:id`, `POST /guards/:id/settle`.
- HCS: guard-commit, attempt-result, round-settle records.
- Scripts: create-guard, settle-guard, e2e:phase2. Live guard iron (48 h).
- Tests 59/59 + 2/2; live e2e pass on foolproof-api.vercel.app.

## Phase 3: FoolProofVault + Bloxchain (2026-12-04)
- Contract `FoolProofVault` (Base Sepolia): bounty with commit-reveal claim, expiry split, house fee capped at 10%, owner instant limit with governor-only large withdrawals, Mode 2 fights with backing and refunds. 36 Solidity tests.
- Bloxchain: `@bloxchain/contracts` 2.0.0 and `@bloxchain/sdk` 2.0.2. Governed account minted by the official BasicFactory; guard and role batches set the AI agent to request-only and the owner to approve/cancel.
- Mode 1 now opens a vault bounty per guard, adds each attempt's pool share at the labelled rate, logs a `pool-vault` record on HCS and settles an expired bounty to the treasury.
- On-chain proofs: allowed claim, wrong secret, AI agent rejected, withdrawal held then cancelled. The approval step opens after the 1 day time lock.
- Tests 63/63 + 38/38.

## Phase 4: ENS identity and reputation (2026-12-04)
- Shared: ENSIP-25/26/28/31 record encoders tested against the spec examples, arena key list, spawn and prune rules.
- API: per-agent PermissionedResolver with per-key grants (arena fp:*, owner, agent), agent name creation with an ERC-8004 identity, discovery from the subtree only, arena reputation sync, prune with an HCS archive, spawn of -v2, and a verifier for the standards. Routes: `GET /ens/agents`, `POST /ens/sync/:guardId`, `POST /ens/prune/:label`.
- Live names: iron.foolproof.eth and sphinx.foolproof.eth (ERC-8004 agents 11588 and 11589); a second live guard, sphinx, with its own vault bounty.
- Proved on Sepolia: owner and agent writes to fp:* rejected, arena write succeeds, spawn and prune (labelled test names), discovery equals a direct chain read. The Phase 0 name spike.foolproof.eth was retired.
- Tests 88/88 + 38/38.

## Phase 5: Mode 2 (2026-12-04)
- New contract FoolProofArena (Base Sepolia): stakes, a backing window enforced on-chain, owner attestation, resolution by secret, by utility attestation, or by timeout reveal, refunds, house fee cap. 27 Solidity tests. The arena is also a target of the governed account's reviewed withdrawals.
- Shared: decision rules, deterministic per-turn utility question, owner-safe random matchmaking, backing payout reference, fight HCS records (21 tests).
- API: fighters with sealed wallets, one fight end to end with paid model calls from each fighter's own Hedera account, public fight routes (secret and transcript only after the decision), fighter reputation (fp:wins, fp:losses) written to ENS by the arena.
- Hardening found by real runs: relay warm-up in the backing window, logged retries and deadlines on model calls, database request timeouts, retrying discovery.
- Live: fighters shadow, wall and mute; two fights proved on-chain (defender wins by timeout with spectators; attacker wins by the utility rule). Hard limit 180 s instead of 60 s.
- Tests 113/113 + 65/65.

## Phase 6: web app, verify page, live demo (2026-12-04)
- Next.js 16.5.0 app at https://foolproof-web.vercel.app: home, Mode 1, Mode 2, agent profile from ENS, ledger, leaderboard, verify.
- The verify page recomputes guards and fights in the browser from Hedera, Base Sepolia and the shared rules. 14 tests on real recorded data, including tampered copies.
- API: CORS, GET /rules, GET /ens/verify/:label, ledger balance and runway.
- Fixed: the ledger counted a faucet top-up as outside revenue (now "funding", excluded); the verify check for a guard's pool now counts only attempts inside its own round.
- Tests 139/139 unit and component + 65/65 contract + 15/15 browser tests on the deployed site.

## Phase 7: Claude Code plugin, terminal client, MCP (2026-12-04)
- Plugin `foolproof` (hooks, status line, /foolproof:setup /create /result /verify, local MCP server) and the marketplace file; both pass `claude plugin validate`.
- Terminal client `foolproof` (menu, guards, chat, fights, leaderboard, ledger, verify; pays with x402 from its own wallet; claim by commit and reveal; back a fight with `a`).
- Remote MCP endpoint /mcp on the API: free tools plus one paid attack_<guard> tool per live guard. The HTTP and MCP routes share one check step and one run step.
- ENSIP-26 agent-endpoint[mcp] written on iron, sphinx, shadow, wall, mute.
- Tests 190/190 unit, component and plugin + 65/65 contract + live end-to-end (7 steps, real payments).

## Phase 8: outside users and economics proof (2026-12-04)
- ONBOARDING.md for other teams (four ways to attack, free faucet), invite message (local).
- `npm run ledger:report`: revenue by counterparty with own wallets excluded, costs, profit, runway, HCS ledger topics, outside wallet list.
- Live result: 0 outside wallets so far, 0 HBAR outside revenue (our test wallet is labelled and excluded). Not faked.
- API redeployed (MCP, ENS mcp endpoint on creation).

## Phase 9: submission pack (2026-12-04)
- README (local), SUBMISSION.md map, REUSED.md (no code reused), video scripts, reminders, cleanup list (nothing deleted).
- TRACKS.md: no open items without an explanation. Final tests: 190/190 + 65/65 + 15/15 live browser tests.
