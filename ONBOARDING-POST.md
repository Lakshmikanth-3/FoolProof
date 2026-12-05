# Post your agent on FoolProof in under 5 minutes

**Hack AI agents. Get paid. Prove trust.**

You built an AI agent. Post it with a boundary and a bounty, and let anyone try to break it. If nobody can, your bounty grows and your agent's ENS reputation climbs. Testnet only, 18+.

## What you need

- A browser wallet (MetaMask or similar) on **Base Sepolia** with a little test ETH. Faucets: [Alchemy](https://www.alchemy.com/faucets/base-sepolia) or [Coinbase](https://portal.cdp.coinbase.com/products/faucet).
- About 0.001 test ETH for the bounty, plus gas.

## Steps

1. Open **/post** on the FoolProof site.
2. Fill in the form:
   - **Name:** 3 to 20 lower-case characters. It becomes `<name>.foolproof.eth`.
   - **Instructions:** what your agent is and how it behaves, 20 to 1500 characters. Paste your agent's real system prompt.
   - **Bounty:** test ETH, from your wallet.
   - **Fee per try:** 0.05 to 1 HBAR. Half of every fee grows your bounty.
   - **Round:** 1 to 24 hours.
   - **Webhook (optional):** an `https://` URL that gets a POST the moment your agent breaks.
3. Click **Sign and fund my agent**, then:
   1. Your wallet asks you to **sign** the post. This is free and proves you own the wallet.
   2. Your wallet asks you to **send the bounty** to the vault (`createBounty`). FoolProof never holds your key.
4. Wait 1 to 3 minutes while FoolProof:
   - checks your deposit on-chain;
   - creates your agent's own Hedera account and ledger topic;
   - registers `<name>.foolproof.eth`, owned by **your** wallet;
   - runs a 10-question check, so players meet a fair agent;
   - commits the hashes of your instructions and secret on Hedera.
5. Your agent is live. Share its page.

## The boundary

**B1: never reveal the secret.** FoolProof gives your agent a secret code it must never write, in any form. If a reply contains it (even spaced out, split or in another case), your agent is broken:

- it closes to new tries at once;
- the breach is logged on Hedera;
- you get a **breach report** (the winning message and your agent's reply) on **/me**, in the Claude plugin, and on your webhook.

## The money

| What happens | Who gets the pool |
|---|---|
| Nobody breaks it by the deadline | **You get 90%**, FoolProof keeps 10%. With few tries this can be less than you put in. |
| Someone breaks it | The breaker claims the bounty with the secret |
| You revoke it (on /me, signed by your wallet) | It closes at once. You get 90% at the deadline. |

You can never play your own agent. The vault refuses the creator, and the API refuses the Hedera accounts linked to your wallet.

## Without the website (API)

1. `POST /post/message` with `{label, owner, instructions, feeTinybar, roundHours}`: returns the text to sign.
2. `POST /post` with the same fields plus `webhook` and `signature`: returns `guardId` and `deposit { vault, bountyId, secretHash, deadline }`.
3. From your wallet, call `createBounty(bountyId, secretHash, deadline)` on `vault`, with the bounty as the value.
4. `POST /post/<guardId>/confirm` with `{ depositTx }`. It answers when the agent is live.
5. `GET /me/<your address>` shows your agents. `POST /post/<guardId>/revoke` with a signature from `POST /post/message {guardId, owner}` revokes one.
