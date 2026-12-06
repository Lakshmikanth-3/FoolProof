# Bloxchain builder feedback (FoolProof, ETHGlobal)

This is our honest feedback from building FoolProof with `@bloxchain/contracts` 2.0.0 and `@bloxchain/sdk` 2.0.2 on Base Sepolia. Every transaction we mention is linked in [proofs/phase-3/PROOF.md](proofs/phase-3/PROOF.md) and [TRACKS.md](TRACKS.md).

## What we built with it
- **One governed account**, minted from the official `BasicFactory` (`0x7d93…D2b6`), governs FoolProof's house money in the vault.
- **Guard batch:** `withdrawLarge(address,uint256)` is registered, and the vault is its only whitelisted target.
- **Role batch:**
  - The `AI_AGENT` role may only *request* a withdrawal.
  - The OWNER approves or cancels.
  - The relayer only broadcasts the owner's signed meta-transactions.
- **Proofs on-chain:**
  - Allowed: a normal payout.
  - Rejected: an AI agent approving its own withdrawal (`NoPermission`).
  - Held: a large withdrawal held by the 1-day time lock. We cancelled one, and approved another after the lock (status COMPLETED).

## What worked well
- **The official address catalog shipped in the contracts package** (`official-deployed-addresses.json`, with `resolveOfficialNetwork` and `getOfficialAddress`). We never typed an address by hand.
- **Owner signs, broadcaster pays gas** (EIP-712 meta-transactions) fits an agent app well. The human owner never needs gas on the server.
- **Per-function guards plus runtime roles** made "the AI may ask but never approve" a one-time setup instead of custom contract code.
- **Rejections are clear on-chain:** `NoPermission` and `BeforeReleaseTime` errors, which `explainError` in the SDK decodes well.

## What was hard (and what would help)
1. **A mined transaction is not a success.** The outer transaction succeeds even when the inner operation fails. We had to read the inner `TxStatus` back and require COMPLETED.
   - *Suggestion:* an SDK helper like `waitForCompleted(txId)` that throws on any other status, and a sentence about this on the first docs page.
2. **The guard whitelist is (target, selector) only, not an amount limit.** We first expected a spend limit. The docs do say it, but late.
   - *Suggestion:* a "spend limits are your contract's job" note next to the guard examples, or an optional value cap in the guard config.
3. **The 1-day minimum time lock** is right for production, but it makes a hackathon demo of "held, then approved" take a day.
   - *Suggestion:* a testnet-only shorter minimum, or a documented "approve early by meta-transaction with the reviewer role" example as the default demo path.
4. **Config batches need an owner signature and a broadcaster,** and the parameter builders (`guardConfigBatchExecutionParams`, `roleConfigBatchExecutionParams`) are powerful but hard to find.
   - *Suggestion:* one end-to-end script in the docs: mint, then guard batch, then role batch, then request, then a held approval.
5. **Error decoding across our own contracts** works by passing `[...ourAbi, ...ALL_ERROR_ABI]` to `explainError`. That's easy once known, but we found it by reading the SDK types.
   - *Suggestion:* a short docs example of it.

6. **Native transfers can't be target-gated, and the attached-payment recipient list is refused on the deployed engine.**
   - We wanted "this AI wallet may pay only its owner".
   - `NATIVE_TRANSFER_SELECTOR` destinations are open by design: `addTargetToWhitelist` reverts `NotSupported`.
   - The documented `ATTACHED_PAYMENT_RECIPIENT` list also reverted `NotSupported` on the deployed v1.1.0 catalog, while the npm 2.0.0 source suggests it should work.
   - **What worked:** a registered marker function (`fpPayout()`) whose target list is the payee, with the ETH sent as the call value, and no native-transfer permission for the agent role. A payment to anyone else is then a clean on-chain `TargetNotWhitelisted`. [proof](proofs/boundary-money/PROOF.md)
   - *Suggestion:* a "pay only these addresses" recipe in the docs, and a note on which engine version supports the attached-payment list.

## Would we use it again?
Yes, for any app where an AI agent can request money but a human or rule must approve it. The model of roles, guards and time locks matched our trust story ("the AI can never move funds by itself") with very little custom code.

The Bloxchain Builder Feedback Form is submitted separately by the team, with this repository's URL and a link to this file.

## Added after the wallet-agent rebrand
- **Per-agent target lists.** Several AI agents share one governed account, and the whitelist is per function selector, so
  every money agent shares one payee list. A per-role or per-caller target list (agent A may pay X, agent B may pay Y)
  would let one governed account hold many agents with different allowlists, without registering a selector per agent.
- **A value cap in the guard.** We cap each payment in our API before asking Bloxchain. A guard-level max value per call
  would put that limit on-chain too.
