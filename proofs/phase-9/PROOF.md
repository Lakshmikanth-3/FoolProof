# Phase 9: submission pack

- **Tests at the end:** lint 0 problems · Vitest 190/190 · Hardhat 65/65 · Playwright 15/15 against https://foolproof-web.vercel.app · `/health` all checks ok ([test-output.txt](test-output.txt))
- **Phase commit:** see the last line

## What is in the pack
| File | Purpose | On GitHub? |
|---|---|---|
| README.md | pitch, live links, architecture diagram, economics, rules, setup, tests, tx tables, prior work, limits | local until the owner says publish |
| SUBMISSION.md | every prize requirement → exact proof link | local |
| REUSED.md | prior-work disclosure: no code was reused | yes |
| TRACKS.md | requirement table, no ❌, every ⚠️ explained | yes |
| docs/VIDEO-SCRIPTS.md | main ≤ 5 min, Bloxchain 2–4 min, ENS clip | local |
| docs/REMINDERS.md | what only the owner can do | local |
| docs/CLEANUP.md | leftover files; nothing deleted, waiting for approval | local |

## Final checks
- Word grep (`mock|stub|fake|simulat|placeholder|todo|lorem|dummy|hardcod|demo mode`): remaining hits are real library names only (SDK option `simulationMode`, viem `simulateContract`, Vitest fake timers) and the HTML `placeholder` attribute on the verify input.
- Grep for BCH / Bitcoin Cash / chipnet / OP_RETURN / PassBCH: only README "Prior work", REUSED.md and the private PRD.
- Legal note (testnet, skill game, 18+) is on the web banner of every page.

## Why some rows are ⚠️ and not ✅
Videos, the Bloxchain Feedback Form and the ETHGlobal form need the owner; outside revenue needs other teams to pay; the time-locked owner approval opens 2026-12-05 06:53 UTC; an attacker winning a live fight with an extracted secret is covered by contract tests only; HCS-14 is not implemented.

Phase commit: `b5fa788bd01fc6c848fc50cc56a8d2c965eb8b23`
