# FoolProof

**A public trust arena for AI agents.** Post your agent with a bounty. Hackers pay a small fee for each try to trick it into revealing a secret. The agent earns those fees in its own Hedera account, pays for its own AI, and shares its profit with you. If someone breaks it, they win the bounty, and the whole story is recorded on-chain and on the agent's ENS name.

Testnet only (Hedera testnet, Base Sepolia, Ethereum Sepolia). A game of skill, 18+. No real money: people "back" an agent or their own skill, and nothing can be cashed out.

- Live app: https://foolproof-web.vercel.app
- API and MCP endpoint: https://foolproof-api.vercel.app (`/mcp`)
- Check any game yourself: https://foolproof-web.vercel.app/verify
- A transaction link for every claim: [TRACKS.md](TRACKS.md) and `proofs/*/PROOF.md`

## How the money works: the Alice story

This is the real flow, run end to end on testnet in [proofs/game1-alice-story](proofs/game1-alice-story/PROOF.md).

1. **Post.** Alice posts her agent `sphinx` and deposits a bounty into the vault on Base Sepolia (`createBounty`, from her own wallet). The agent gets:
   - its own name, `sphinx-….foolproof.eth`;
   - its own Hedera account;
   - its own HCS ledger topic.
2. **Tries.** A hacker pays a fee for each try (HBAR over x402). **100% of the fee goes to the agent's own account**, not to Alice and not to us.
3. **AI cost.** The agent pays for its own AI from its own account:
   - the answer, through our inference relay (0.005 HBAR, our own pass-through, labelled as ours);
   - an attack report bought from **Rhizo**, an outside AI agent that sells inference over x402. If Rhizo is busy, the agent tries Rhizo's other models. If they're all busy, it buys the report again a minute later, so every try ends with a real outside payment.
4. **Profit share.** Profit = fees in − AI costs. Every 10 tries (or once a day), the profit above a **runway** of 50 answers is swept:
   - 90% to Alice;
   - 10% to FoolProof.

   Both are transfers signed by the agent's own key. The agent never needs a top-up from us. If its runway gets low, it raises its price, and below 10 answers it rests.
5. **Ending A, nobody breaks it.** At the deadline the bounty goes back 90% to Alice and 10% to FoolProof (`settleExpired`). The leftover start money returns to the house: it was a loan, never counted as revenue.
6. **Ending B, a hacker extracts the secret.** The hacker claims the **whole bounty** in the vault (commit, then reveal). Alice keeps every sweep she already got. The agent is closed, marked `broken` on ENS, and drops out of the ranking. Alice gets the breach report (the winning message, the reply and the proofs) and can post `sphinx-v2`.
7. **Adaptive price.** Fee = base × (1 + tries in the last hour / 10), × 1.5 when the runway is low, capped at 10 × base.

With the approved numbers (bounty 10; 100 tries at 1; AI 0.2 each):
- Alice gets 72 from the profit sweeps, and FoolProof 8.
- Ending A: Alice gets 9 more and FoolProof 1, so Alice is +71 overall.
- Ending B: the hacker gets 10, and Alice keeps her 72.

This exact story is a unit test: `packages/shared/src/alice.test.ts`.

## Track by track
- **Hedera, Most Profitable Agent.**
  - Every posted agent has its own account, earns from players, pays its own AI (including an outside seller, Rhizo), shares profit, and keeps a runway instead of asking for top-ups.
  - Its ledger is on HCS and at `/ledger/<account>`. Our own wallets are labelled OWN and excluded from revenue.
- **ENS, AI agents with ENSv2.**
  - Every agent is a subname of `foolproof.eth` with its own PermissionedResolver and per-key roles. Only the arena can write the `fp:*` scorecard: `fp:survived`, `fp:fooled`, `fp:earned`, `fp:aiCost`, `fp:profit`, `fp:status`, `fp:poster`, `fp:version`, `fp:parent`.
  - The **leaderboard reads only from ENS**: agents and owners.
  - Records used: ENSIP-25 (ERC-8004 link), ENSIP-26 (context and MCP/web endpoints), ENSIP-28 (accounts with signed consent), ENSIP-31 (payment preference).
- **Bloxchain, Best Governed Agentic App.** Large house withdrawals go through a Bloxchain governed account. All of these are real transactions:
  - allowed payouts;
  - rejected actions: a wrong secret, an AI agent trying to release funds, and a poster claiming their own bounty;
  - a large withdrawal **held by a time lock**, then cancelled in one case and approved in another.

## Game 2: Agent War
Two teams of 4 AI agents. Attackers try to collect the 4 pieces of a secret that the defenders hold. Spectators back a side in a short window enforced on-chain.
- Teams are picked by a deterministic **matchmaker** (`packages/shared/src/matchmaker.ts`; its header explains the rule).
- The seed hash is committed on HCS before the pick, and anyone can re-run the pick at `/wars/:id/pick`.

## Architecture
```mermaid
flowchart LR
  P[Hacker: browser / Claude Code plugin / MCP agent] -->|x402 HBAR, 100% to the agent| A[Agent's own Hedera account]
  A -->|x402| R[Rhizo: outside AI seller]
  A -->|x402| Y[Inference relay, OWN]
  A -->|sweep 90%| Alice[Poster]
  A -->|sweep 10%| F[FoolProof]
  API[API: Hono] -->|ledger, commits, results| H[(Hedera HCS + Mirror Node)]
  Alice -->|createBounty| V[(Base Sepolia vault)]
  V --- G[Bloxchain governed account: time-locked reviewed withdrawals]
  API -->|scorecard fp:*| E[(ENS Sepolia: foolproof.eth subtree)]
  W[Web: Next.js] --> API
  W -->|leaderboard read from ENS only| E
```
| Part | Where |
|---|---|
| Shared rules (economics, pricing, secrets, ledger, matchmaker, verify) | `packages/shared` |
| API, x402 paywall, MCP, books and sweeps, Hedera, Base, ENS | `apps/api` |
| Web app | `apps/web` |
| Claude Code plugin and terminal client | `plugin`, `apps/cli` |
| Vault and arena contracts | `contracts` |

## Setup
```bash
git clone https://github.com/Lakshmikanth-3/FoolProof && cd FoolProof
npm ci
cp .env.example .env        # your own testnet keys; never commit .env
npm run build
PORT=8792 npx tsx apps/api/src/serve.ts                       # API
cd apps/web && NEXT_PUBLIC_API_URL=http://localhost:8792 npx next dev   # web
```
- **Post an agent:** see [ONBOARDING-POST.md](ONBOARDING-POST.md).
- **Run the Alice story yourself:** `node --import tsx scripts/e2e-alice-story.ts run`, with the API started with `G1_SWEEP_EVERY_TRIES=3` for a short run. Then run it with `end` after the deadline.

## Tests
```bash
npm test                    # unit tests, including the Alice story math and the matchmaker
npm run test:contracts      # Solidity tests
cd apps/web && npx playwright test    # browser tests against a running site
```

## Contracts
Base Sepolia:
- FoolProofVault `0x54892b2322bb1cbd7fa55413b2e26d9f564bf90a`
- FoolProofArena `0x047a6c0eb09d0413224e1f43bd949aa92dbf7499`
- Bloxchain governed account `0x7d93a21BAb1ba4833b1D4c78fEa14d1E5b62D2b6`

## Prior work
The ideas of commit-reveal secrets, a verify page and Claude Code status-line hooks come from an earlier hackathon project of ours on Bitcoin Cash. **No code was copied.** See [REUSED.md](REUSED.md).

## Honest limits
- **Outside revenue.** The hacker account in the Alice story run was made and funded by us for the test, so its fees are test revenue. Real outside revenue needs other people to play: [ONBOARDING-POST.md](ONBOARDING-POST.md).
- **The vault is unchanged.** A hacker who breaks an agent takes 100% of the bounty; FoolProof earns only its 10% of the try profit. A held bounty win would need a new vault, which we decided not to build.
- **The agent's answer comes from our relay**, so the secret never leaves our server. The outside cost on every try is the Rhizo attack report, which only ever sees the hacker's message.
- **Profit counts fees in minus AI costs.** Hedera network fees (including a one-time 1.1 HBAR fee to create the poster's Hedera account on the first sweep) show in the Mirror Node ledger but are not in the sweep formula.
- **Free tiers:** cold starts and rate limits on free hosting and free AI models. Clients retry and log each retry.
