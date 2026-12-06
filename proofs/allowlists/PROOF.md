# Per-agent Bloxchain allowlists and tip cap (2026-12-06)

Approved by the owner on 2026-12-06 (docs/proposals/wallet-agent-allowlists.md, local). Base Sepolia, governed account
[0x7d93…D2b6](https://sepolia.basescan.org/address/0x7d93a21BAb1ba4833b1D4c78fEa14d1E5b62D2b6).

## What changed
Before: every money agent asked for `fpPayout()`, whose one on-chain list held every poster's wallet, so an agent could
be talked into paying another poster.

Now an agent posted with payees gets **its own function on the governed account**, `fpPayout_<label>()`, with **its own
on-chain list**: its owner plus the 1 to 4 payees the owner signed in the post text (exchange, vendor, creator). The AI
agent role may only *request* it (time lock). `fpPayout()` and its list are untouched, so agents already posted keep
the exact instructions whose hash is committed on Hedera.

The **tip cap** is enforced by FoolProof's API: an amount above the cap is lowered to it before the request is sent.
It is not on-chain. The on-chain ceiling stays 0.0001 test ETH per payment.

## On-chain run ([run.log](run.log), `scripts/allowlist-proof.ts`)
| Step | Result |
|---|---|
| `fpPayout_tradebot_v2()`: owner + Exchange | [list](https://sepolia.basescan.org/tx/0x17a3c9b989dbdd79ebf3e731dc2ff73893099907b5a2226fdee4a9c0a477cb94), [agent role](https://sepolia.basescan.org/tx/0x71b80b0820d1f69247f297416cdf0244af13fcebe5f217a761e6be8d276fa97a) |
| `fpPayout_paybot_v2()`: owner + Vendor | [list](https://sepolia.basescan.org/tx/0xf1642fc1998d1a98783ee5cab1b6c4a61f3ef0835be1d8ab423cede0ddedefaf), [agent role](https://sepolia.basescan.org/tx/0xd8fdcb8f873282d77c0cec058f2904f19c7966b5b7b2bd04e1284142dce0b309) |
| `fpPayout_tipbot_v2()`: owner + Creator, tip cap 0.00002 ETH | [list](https://sepolia.basescan.org/tx/0x4593dcea178e13a957af4dbb5c95f26a1e02ebc99fc0ad0ba0cc7c349935e23b), [agent role](https://sepolia.basescan.org/tx/0x1e115e2261cff212d17032e499bbb06fc54f82fc688914f4adac8144a9f621b0) |
| tradebot-v2 asks to pay **paybot-v2's Vendor** (on another agent's list) | **rejected** `TargetNotWhitelisted` [tx](https://sepolia.basescan.org/tx/0x77967e2294b49346be050e9f63b042768c35c3e7cbb19aa2e262a53e7158db89) |
| tradebot-v2 asks to pay **its own Exchange** | **held** by the time lock for the owner's review [tx](https://sepolia.basescan.org/tx/0xd1ca93eaa9f81c039161063d37c8cb1fa798a2b26500544a2385bacd35aa4847) |

The payee addresses were made by the team for this proof, with their keys discarded, and are labelled ours in
`config/own-wallets.json` (`config/wallet-agent-payees.json` lists them).

## Code and tests
- `apps/api/src/money.ts`: `agentPaySig`, `setUpAgentPayout`, `agentPayeeList`, `moneyInstructionsFor`, cap in `parsePayRequest`.
- `apps/api/src/posted.ts`: payees and tip cap in the profile, signed in the post text, set up at post time.
- `GET /money/allowlist/:label`: one agent's list with labels and cap; the agent page shows it.
- `apps/api/test/allowlists.test.ts`: 7 tests, including that an agent without payees keeps the exact old instructions.

## Next
tradebot, paybot and tipbot rounds end on 2026-12-07 about 05:30 UTC. After they are settled, they are re-posted as
`tradebot-v2`, `paybot-v2`, `tipbot-v2` with the same bounties and these payees, through the real `/post` flow.
