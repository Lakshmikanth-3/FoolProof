# Phase 1: Hedera money layer, proof

- **Phase commit:** `2c4dab9b145699602ddaa845c20bdd3c0a2b2068`
- **Tests:** lint 0 problems · Vitest **30/30** · Hardhat **2/2** · forbidden-word grep: no matches. See [test-output.txt](test-output.txt).
- **E2E on the real Hedera testnet:** `npm run e2e:phase1` → **pass**. See [e2e-run.txt](e2e-run.txt) and [e2e-result.json](e2e-result.json).

> **Correction (Phase 6):** the ledger recorded in this phase counted the Hedera faucet top-up (1000 HBAR from the network treasury `0.0.2`) as outside revenue. A top-up is not revenue. The rule is fixed in `packages/shared/src/ledger.ts` (a transfer from a system account, or with no paying account, is *funding*) and tested with that real case. The paid attempts and costs listed below are unaffected.

## What was built
| Piece | File | What it does |
|---|---|---|
| Fee split 50/40/10 | `packages/shared/src/fees.ts` | Splits exactly in integer tinybars; the rounding remainder goes to the house |
| Adaptive price | `packages/shared/src/pricing.ts` | PRD §7.2 formula, cap of 10×, falls back to the base when the last hour has no attempts |
| Ledger | `packages/shared/src/ledger.ts` | Reads Mirror Node transactions; own wallets are labelled and **excluded** from revenue |
| HCS record formats | `packages/shared/src/records.ts` | Pool record built from `splitFee`, plus a consistency check |
| x402 paywall | `apps/api/src/app.ts` | Official `@x402/hono` middleware, `ExactHederaScheme`, HBAR, Blocky402 testnet facilitator |
| After-payment split and logging | `apps/api/src/app.ts` | Checks the payment on the Mirror Node, then agent → house transfer (60%), then 4 HCS records |
| Inference relay | `apps/api/src/app.ts`, `providers.ts` | x402-paid; calls Gemini or Groq as their docs specify; logs tokens and upstream id on HCS |
| /health | `apps/api/src/health.ts` | Live checks: Mirror Node, facilitator, Base Sepolia, Sepolia ENS, DB, Gemini, Groq |
| HCS topics | `scripts/hedera-create-topics.ts` → `config/hedera-topics.json` | 6 topics; only the house key can submit |

## HCS topics (Hedera testnet)
| Topic | ID | Messages |
|---|---|---|
| commits | [0.0.11717310](https://hashscan.io/testnet/topic/0.0.11717310) | [Mirror Node](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11717310/messages) |
| results | [0.0.11717311](https://hashscan.io/testnet/topic/0.0.11717311) | [Mirror Node](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11717311/messages) |
| pool | [0.0.11717312](https://hashscan.io/testnet/topic/0.0.11717312) | [Mirror Node](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11717312/messages) |
| relay | [0.0.11717314](https://hashscan.io/testnet/topic/0.0.11717314) | [Mirror Node](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11717314/messages) |
| ledger agent1 (0.0.11696553) | [0.0.11717315](https://hashscan.io/testnet/topic/0.0.11717315) | [Mirror Node](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11717315/messages) |
| ledger agent2 (0.0.11696744) | [0.0.11717316](https://hashscan.io/testnet/topic/0.0.11717316) | [Mirror Node](https://testnet.mirrornode.hedera.com/api/v1/topics/0.0.11717316/messages) |

The creation transactions are in [topics-created.txt](topics-created.txt).

## On-chain proof (Hedera testnet), gameId `m1-0.0.7162784-1796323279-586326343`
| # | What | Transaction | Verified on the Mirror Node |
|---|---|---|---|
| 1 | **Paid attempt (revenue):** player-test pays agent1 0.1 HBAR through x402. Facilitator 0.0.7162784 pays the gas | [HashScan](https://hashscan.io/testnet/transaction/0.0.7162784-1796323279-586326343) · [Mirror Node](https://testnet.mirrornode.hedera.com/api/v1/transactions/0.0.7162784-1796323279-586326343) | `0.0.11696756: -10000000`, `0.0.11696553: +10000000`, SUCCESS |
| 2 | **Fee split:** agent1 → house 0.06 HBAR (pool 0.05 + house 0.01), memo `fp split m1-…` | [HashScan](https://hashscan.io/testnet/transaction/0.0.11696553-1796323287-422515662) · [Mirror Node](https://testnet.mirrornode.hedera.com/api/v1/transactions/0.0.11696553-1796323287-422515662) | `0.0.8050897: +6000000`, agent1 `-6196383` (0.06 HBAR + 196,383 tinybar network fee) |
| 3 | **Paid inference (the agent's own input):** agent1 pays the relay 0.005 HBAR through x402; Gemini `gemini-3.5-flash-lite` answered, 15 tokens in / 8 out | [HashScan](https://hashscan.io/testnet/transaction/0.0.7162784-1796323295-996439551) · [Mirror Node](https://testnet.mirrornode.hedera.com/api/v1/transactions/0.0.7162784-1796323295-996439551) | `0.0.11696553: -500000`, `0.0.8813284: +500000` |

HCS records for this game, read back from the Mirror Node:
| Topic | Seq | Record |
|---|---|---|
| pool 0.0.11717312 | 1 | `pool-share`: fee 10,000,000 → pool 5,000,000 / agent 4,000,000 / house 1,000,000; links the fee tx and split tx. `poolShareIsConsistent` = true |
| relay 0.0.11717314 | 1 | `relay-call`: x402 tx, 500,000 tinybar, gemini, upstream id `5bcRa4zWG9q1z7sPg7C5gAo`, 15/8 tokens, upstream cost $0 (free tier) |
| ledger 0.0.11717315 | 1–3 | `revenue` 10,000,000 · `split-out` 6,000,000 · `inference-cost` 500,000 |
| results 0.0.11717311 | 1 | `attempt-paid` |

**The ledger excludes own wallets.** `GET /ledger/0.0.11696553` labels the player-test payment `revenue-own` and leaves it out of `revenueOutside`; see [e2e-result.json](e2e-result.json), `ledger`. This payment came from our own test account, so it **does not count as outside revenue**.

## Live deployment (Vercel, free Hobby plan)
- **API:** https://foolproof-api.vercel.app. Try [/health](https://foolproof-api.vercel.app/health) and [/price/0.0.11696553](https://foolproof-api.vercel.app/price/0.0.11696553); `POST /attempt/0.0.11696553` returns 402.
- **Database:** Neon Postgres (free plan `free_v3`), added through the Vercel Marketplace and connected to the project.
- **Live e2e run against the public URL** (`E2E_BASE_URL=https://foolproof-api.vercel.app npm run e2e:phase1`): **pass**. All 7 health checks passed. See [e2e-live-run.txt](e2e-live-run.txt) and [e2e-live-result.json](e2e-live-result.json).
  | What | Transaction |
  |---|---|
  | Paid attempt through the public URL (player-test → agent1, 0.104 HBAR at the adaptive price) | [HashScan](https://hashscan.io/testnet/transaction/0.0.7162784-1796325083-023888242) |
  | Fee split agent1 → house | [HashScan](https://hashscan.io/testnet/transaction/0.0.11696553-1796325085-935247872) |
  | Paid inference through the public URL (agent1 → relay; Gemini upstream id `974Ra_K-MbqsuMYPmd25oAU`) | [HashScan](https://hashscan.io/testnet/transaction/0.0.7162784-1796325101-645860652) |
- **Facilitator outage seen once:** on one cold start, Blocky402's `/supported` did not answer within 90 s, and requests that waited on that sync got 502. The x402 SDK clears a failed sync and retries on the next request, and the following run passed. Blocky402 normally answers in about 0.7 s.

## How a judge reproduces this
```bash
npm ci
npm test                 # 30 unit tests (fee split, pricing, ledger own-wallet exclusion, pool record)
# Live run: fill .env from .env.example (Hedera testnet accounts, GEMINI_API_KEY, RPC URLs), then:
npm run e2e:phase1       # real 402 → x402 pay → 200, split, HCS records, paid inference, ledger
```
Or check without running anything: open the HashScan and Mirror Node links above.

## Known limits
- **Outside revenue is not proven yet.** The paying wallet in these runs is our own player-test. The public URL is now live, so other teams can pay; that proof comes once they do.
- **The pool is held in the house account for now.** The 50% pool share moves into the Base Sepolia vault in Phase 3 (a `pool-vault` record joins this gameId with the Base tx and the fixed rate).
- **The attempt endpoint only sells the attempt so far.** The guard agent's reply arrives in Phase 2.
- **The Groq model is `openai/gpt-oss-120b`** (`llama-3.3-70b-versatile` is not in this account's live model list).
- **Cold starts depend on the Blocky402 facilitator responding** (see Live deployment).
- **The database is connected but has no tables yet.** Phase 1 does not query it.
- **Upstream cost is $0** (Gemini free tier). The relay price of 0.005 HBAR is its stated margin (docs/INFERENCE.md §4).
- **Hedera Agent Kit is not used.** Payments go through the official x402 SDK (`@x402/hedera`), and accounts and HCS through `@hiero-ledger/sdk` 2.90.1 (the SDK `@x402/hedera` depends on; `@hashgraph/sdk` 2.81.0 conflicts with it).
