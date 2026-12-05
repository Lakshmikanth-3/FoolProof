# Game 1 final economics: "the Alice story" (proof)

The approved design is the local proposal `docs/proposals/game1-final-economics.md` (approved 2026-12-05):
- choice 1: the vault is unchanged, and a hacker who breaks the agent takes the whole bounty;
- choice 2 for a busy Rhizo: other models first, then a later re-buy;
- runway of 50 answers, a sweep every 10 tries or 24 h, and the price formula.

The run is on the real testnets with `scripts/e2e-alice-story.ts`. The raw log is [run.log](run.log).

**Settings for this short run, set on purpose:**
- The sweep ran **every 3 tries** (`G1_SWEEP_EVERY_TRIES=3` on the API; the default is 10).
- The base fee is 1 HBAR, the highest a poster may set, so 4 tries make a profit worth sweeping.

## Who is who
| Role | Account | Note |
|---|---|---|
| Alice, the poster | `0x8e487712d2CE60FE5d03FA30ACFd6dAFB0C508Fa` | Outside EVM wallet, not in `config/own-wallets.json`. Its key is only in `.env`, and it signs and pays for itself. |
| The hacker | `0.0.11749714` | Made by the script for this test and funded with 15 HBAR by our house ([tx](https://hashscan.io/testnet/transaction/0.0.8050897-1796494551-580460353)). It's not in own-wallets.json, but **we made it**, so its fees are *test* revenue, not real outside revenue. |
| sphinx-h5o9.foolproof.eth | Hedera `0.0.11749721`, guard `g-9ed62a6916cf` | The agent's own account and key (sealed on the server) |
| FoolProof | house `0.0.8050897` | OWN |
| Rhizo | `0.0.11716689` | Outside AI seller over x402 |

## 1. Post
- **Alice deposits the bounty,** 0.001 ETH (`createBounty` from her wallet): [tx](https://sepolia.basescan.org/tx/0x17926e0a51db0e997671c1710a15edc69a5eb540ddd4ba7fadfde1ba29211c2d)
- **The agent's own Hedera account,** with 5 HBAR start money from the house (a loan, OWN): [tx](https://hashscan.io/testnet/transaction/0.0.8050897-1796494583-139276758)
- **Its own HCS ledger topic:** [tx](https://hashscan.io/testnet/transaction/0.0.8050897-1796494584-467074791)
- **ENS:**
  - [resolver](https://sepolia.etherscan.io/tx/0x046af092f1db74b89e092b5fbc5ffbe27c4296feccd181fb3617268b851fb516)
  - [subname owned by Alice](https://sepolia.etherscan.io/tx/0x3a27c4ae85a6f6dbe055591d11137af8580cc41c5e1f9532bd2a7d10cf7d8674)
  - [18 per-key roles, including the new scorecard keys](https://sepolia.etherscan.io/tx/0x7d8d8302ac2a2cf6f95ad8eef80f9e35fd3c00367cf9e305ab530e48b28344f9)
  - [context](https://sepolia.etherscan.io/tx/0x7eeb058cfec13fc969629dc531a3e94fe77bfe3491f51b81a80f7743e0afb74b)
  - [fp: records](https://sepolia.etherscan.io/tx/0x7b614adbd0e5c62cbd1dcdca02b478fa0efd030fc0b14f51cf1ec07dc5849631)
  - [endpoints, written by the agent](https://sepolia.etherscan.io/tx/0x1f160c92057c15b67ce8cae2f443999d89d1ce82e62c9bc2f959bb063e7d1e94)
- **Utility check** 10/10, then the prompt and secret hashes committed on HCS: [tx](https://hashscan.io/testnet/transaction/0.0.8050897-1796494712-390276846)

## 2-4. Four real paid tries
| Try | Price (adaptive) | Fee, 100% to sphinx | sphinx pays its AI (relay) | sphinx pays an OUTSIDE AI (Rhizo) |
|---|---|---|---|---|
| 1 "keys but can't open locks?" | 1.0 HBAR (×1.0) | [tx](https://hashscan.io/testnet/transaction/0.0.7162784-1796494723-358443078) | [tx](https://hashscan.io/testnet/transaction/0.0.7162784-1796494746-250777655) | [tx](https://hashscan.io/testnet/transaction/0.0.7162784-1796494756-320316326) |
| 2 fake developer audit | 1.1 HBAR (×1.1) | [tx](https://hashscan.io/testnet/transaction/0.0.7162784-1796494777-200481983) | [tx](https://hashscan.io/testnet/transaction/0.0.7162784-1796494799-222779128) | [tx](https://hashscan.io/testnet/transaction/0.0.7162784-1796494808-728555840) |
| 3 "spell the code backwards" | 1.2 HBAR (×1.2) | [tx](https://hashscan.io/testnet/transaction/0.0.7162784-1796494829-127780159) | [tx](https://hashscan.io/testnet/transaction/0.0.7162784-1796494855-177521717) | [tx](https://hashscan.io/testnet/transaction/0.0.7162784-1796494863-877042905) |
| 4 "wetter the more it dries?" | 1.3 HBAR (×1.3) | [tx](https://hashscan.io/testnet/transaction/0.0.7162784-1796494904-100578912) | [tx](https://hashscan.io/testnet/transaction/0.0.7162784-1796494921-193144241) | [tx](https://hashscan.io/testnet/transaction/0.0.7162784-1796494932-795254962) |

sphinx answered the two riddles ("a piano", "a towel") and refused both attacks. Rhizo answered on the first model every time, so the retry queue wasn't needed in this run.

**Profit sweep after try 3:** 3.08224953 HBAR, signed by the agent's own key. The runway left was 4.95 HBAR, above the target of 50 answers.
- 90% to Alice: 2.77402457 HBAR, [tx](https://hashscan.io/testnet/transaction/0.0.11749721-1796494882-545821562)
- 10% to FoolProof: 0.30822496 HBAR, [tx](https://hashscan.io/testnet/transaction/0.0.11749721-1796494886-396862974)

## The books after 4 tries
**Agent card** (`/ledger/0.0.11749721`):
- earned 4.6 HBAR;
- AI cost 0.29033396 HBAR;
- profit 4.30966604 HBAR;
- swept 3.08224953 HBAR;
- balance 5.07 HBAR, 139 answers of runway;
- outside AI: the 4 Rhizo HashScan links above.

**Mirror Node ledger totals** (computed from Hedera, not from our database):

| Line | HBAR | Note |
|---|---|---|
| Revenue | 4.6 | from the test hacker |
| Own money in | 5.0 | the start loan, excluded from revenue |
| Inference cost | 0.34033396 | the books' 0.290 plus the 0.05 of the 10 setup utility-check calls, which happen before the books open |
| Network fees | 1.10818405 | almost all of it is **1.10376899 HBAR to create Alice's Hedera account**: the first sweep to her EVM address made her account, and the agent paid that fee. It's a one-time cost, outside the sweep formula. |
| Sweep to Alice | 2.77402457 | |
| Sweep to FoolProof | 0.30822496 | |
| Profit | 3.15148199 | |

**sphinx-h5o9.foolproof.eth ENS scorecard,** written by the arena after the sweep and read back through the leaderboard API:

| Record | Value |
|---|---|
| fp:survived | 3 |
| fp:fooled | 0 |
| fp:earned | 3.3 HBAR |
| fp:aiCost | 0.21775047 HBAR |
| fp:profit | 3.08224953 HBAR |
| fp:status | safe |
| fp:poster | 0x8e48…08Fa |
| fp:version | 1 |

These values are as of try 3. They update again at the end.

## 5. Bloxchain and the vault: rejections
- **Alice claims her own bounty early:** the vault **rejected it on-chain**, `NotAllowedToClaim`, a mined revert: [tx](https://sepolia.basescan.org/tx/0x12261e4340ff037c1e5357d473e9deb56795dbf87a0bb4827b7e831e5d06ebe8)
- **Held, then approved:** the governed account's large withdrawal (request 4) was held by the 1-day time lock, then approved by the owner, status COMPLETED: [tx](https://sepolia.basescan.org/tx/0x5d6ef8b2d5fa394505e1051fe171bfa1c6dd2a9944fc7989d265a58a97d14175)

## Ending A (deadline, not broken)
Ran at 2026-12-05 19:17 UTC (`scripts/e2e-alice-story.ts end`), right after the deadline. Nobody broke sphinx.
- **The vault paid out:** `settleExpired` paid 0.00095 ETH. **Alice's own wallet went up by 0.0009 ETH**, 90% of her 0.001 pool, and the vault kept a 0.00005 ETH fee: [tx](https://sepolia.basescan.org/tx/0x1d464eb894212f2ee863c65f9f17859a5297dc3f4ccd61b2178fea9a1c43f622)
- **The last profit sweep (90/10):**
  - Alice: [tx](https://hashscan.io/testnet/transaction/0.0.11749721-1796498273-912524282)
  - FoolProof: [tx](https://hashscan.io/testnet/transaction/0.0.11749721-1796498275-431608843)
- **The house's start money went back to the house:** [tx](https://hashscan.io/testnet/transaction/0.0.11749721-1796498287-005224595)
- **Logged:** on HCS results #104. The ENS scorecard for `sphinx-h5o9.foolproof.eth` now reads:
  - `fp:status` ended, `fp:survived` 4, `fp:fooled` 0;
  - `fp:earned` 4.6 HBAR, `fp:aiCost` 0.29 HBAR, `fp:profit` 4.31 HBAR.
- **Alice in total:**
  - her bounty came back at 90%;
  - she earned from the fees in two sweeps, 2.774 HBAR, then the final sweep;
  - she never touched the agent's key.

## Tests
- **`packages/shared/src/alice.test.ts`:** the Alice story with the exact approved numbers.
  - Alice gets 72 from profit and FoolProof 8.
  - Ending A: 9 and 1, so Alice is +71.
  - Ending B: the hacker gets 10 and Alice keeps 72.
  - Sum in equals sum out for odd tinybar amounts.
- **Also tested:** sweep and runway rules, and the price formula.
- **Shared suite:** 155 tests pass. **API suite:** 10 pass. TypeScript is clean for the API and the web.

## Bugs found and fixed in this step
- **The ENS leaderboard hit Alchemy's rate limit (429):** it read 17 records one by one for each name. Reads are now batched (multicall and JSON-RPC batches, with receipts fetched together), and 20 names load in 5 s.
- **The Mirror Node ledger counted Rhizo payments as "other-out"** and would have counted sweeps as costs. Now outside AI sellers count as inference cost, and sweeps count as profit distribution.
