# Phase 8: outside users and economics proof

- **Tests:** lint 0 problems · Vitest 190/190 (ledger rules covered by `packages/shared/test`) · Hardhat 65/65 · the report below is generated from live data ([test-output.txt](test-output.txt))
- **Phase commit:** see the last line

## What exists
- **Guide for other teams:** [ONBOARDING.md](ONBOARDING.md) (free test HBAR from the Hedera faucet, four ways to attack: your own agent over MCP, the Claude Code plugin, the terminal game, or just browse/verify). Rate limit and prices match the live API.
- **Remote MCP** for outside agents: https://foolproof-api.vercel.app/mcp (proved in Phase 7).
- **Report generator:** `npm run ledger:report` reads the Hedera Mirror Node and the HCS ledger topics and writes [LEDGER.md](LEDGER.md) and [ledger.json](ledger.json). Nothing is typed in. The same numbers show on https://foolproof-web.vercel.app/ledger.

## The honest result today
| | |
|---|---|
| Outside wallets that paid a guard | **0** (none yet) |
| Outside revenue | **0 HBAR** |
| Our own test wallet's payments (labelled, excluded) | agent1 0.9379 HBAR, agent2 1.1530 HBAR |
| Faucet top-ups (excluded) | 1000 HBAR each |
| Profit per agent (outside revenue − AI cost − network fees) | agent1 −0.2384, agent2 −0.4972 HBAR |
| Runway | agent1 200,027 relay replies, agent2 199,992 |
| HCS ledger topics | [0.0.11717315](https://hashscan.io/testnet/topic/0.0.11717315) (62 messages), [0.0.11717316](https://hashscan.io/testnet/topic/0.0.11717316) (117 messages) |

We do **not** count payments from our own wallet as revenue, so the profit table is negative until another team plays. Making an "outside" wallet ourselves would be fake revenue, so we did not. The Hedera "Most Profitable Agent" claim becomes real the moment outside wallets pay; run `npm run ledger:report` again and the wallet list fills with HashScan links.

## What you do by hand
Send the invite message (kept in `docs/INVITE-MESSAGE.txt`, local) to other teams on the hackathon chat. When someone pays, re-run `npm run ledger:report`, commit the new LEDGER.md.

## How a judge reproduces this
```bash
npm ci && npm test
npm run ledger:report        # needs only public Mirror Node data plus config; writes proofs/phase-8/LEDGER.md
```

Phase commit: `19ebd3fffe7435805d04c68c6c6864b0e254a5ae`
