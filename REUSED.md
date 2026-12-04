# Reused code from PassBCH.cash (prior work)

Source project: PassBCH.cash (BCH BLAZE, Nov 2026), kept read-only on the author's machine.

**Result: no code was reused.** The commit-reveal helpers, the verify page, the terminal client and the Claude Code hooks were all rewritten for this project's EVM and Hedera stack (viem, x402, HCS, Next.js, Vitest). Only the ideas carried over:

| Idea from PassBCH.cash | Written fresh in this repo |
|---|---|
| Commit-reveal of a secret | `packages/shared/src/secret.ts`, `contracts/` (vault commit-reveal claim) |
| A page that recomputes a game from public data | `packages/shared/src/verify.ts`, `apps/web` verify page |
| A terminal client | `apps/cli` |
| Claude Code status-line and hook basics | `plugin/` |

Because nothing was copied, there is no "import reused helpers" commit.
