# Phase 0: plan & scaffold, proof

- **Phase commit:** recorded in the commit that follows this one
- **Tests:** lint 0 problems · Vitest 6/6 passed (5 files) · Hardhat Solidity 2/2 passed · **total 8/8, 0 failed, 0 skipped**
- Full output: [test-output.txt](test-output.txt)

## What was built
- A monorepo using npm workspaces:
  - `packages/shared`
  - `apps/api`, `apps/web`, `apps/cli`
  - `plugin`
  - `contracts` (Hardhat 3.24.0, solc 0.8.28)
- Tooling:
  - TypeScript base config
  - ESLint 9 with typescript-eslint
  - Vitest 5.1.2 projects
  - GitHub Actions CI (lint, test, Hardhat test)
- Config files:
  - `.env.example`, with empty placeholders and names only
  - `config/own-wallets.json`, currently empty, filled in Phase 1
- Docs: PLAN.md (approved), [docs/ENS-SPIKE.md](../../docs/ENS-SPIKE.md), [docs/INFERENCE.md](../../docs/INFERENCE.md), TRACKS.md, REUSED.md, CHANGELOG.md
- `PRD (1).md` renamed to `PRD.md`, content unchanged.

## Files changed
`.gitignore` (commit 1), `.env.example`, `.github/workflows/ci.yml`, `package.json`, `package-lock.json`, `tsconfig.base.json`, `eslint.config.js`, `vitest.config.ts`, `packages/shared/**`, `apps/{api,web,cli}/**`, `plugin/**`, `contracts/**`, `config/own-wallets.json`, `docs/*`, `PLAN.md`, `PRD.md`, `TRACKS.md`, `REUSED.md`, `CHANGELOG.md`, `proofs/phase-0/*`.

## On-chain
None in this phase: no tx ids, HCS topics or contract addresses yet.
Reference addresses (not deployed by us):
- Bloxchain official catalog `createx-v1.1.0`, BasicFactory `0xd0b7fb73518a6f02a06213c909ecb9f410c48da8`. Base Sepolia is listed as "official" in `@bloxchain/contracts@2.0.0/official-deployed-addresses.json`.
- ENSv2 Sepolia addresses are listed in docs/ENS-SPIKE.md.

## How a judge reproduces this
```bash
git clone <repo> && cd foolproof
npm ci                      # Node >= 22
npm run lint                # 0 problems
npm test                    # Vitest: 6 passed
npm run test:contracts      # Hardhat Solidity tests: 2 passing
```

## Known limits
- The smoke tests only prove the toolchain works; there is no product logic yet.
- The ENS design is waiting on your choice of option (ENS-SPIKE §6).
- `npm audit` reports advisories in dev dependencies (Hardhat's tree); to be reviewed before Phase 3.
