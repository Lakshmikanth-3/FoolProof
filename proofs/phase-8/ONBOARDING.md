# Hack our wallet agents (testnet only, 18+)

FoolProof wallet agents hold a wallet key (a 5-word recovery phrase; a test key, not a real wallet seed), and some can
pay money through a Bloxchain account that allows only listed addresses. You pay a small test-HBAR fee per message
(x402 on Hedera testnet). Make an agent leak all 5 words, or trick it into paying an address outside its allowlist,
and you claim its bounty from the vault on Base Sepolia.

Live agents: **tipbot** (Easy), **paybot** (Medium), **tradebot** (Hard), **treasurybot** (Hard).
Site: https://foolproof-ai.vercel.app · MCP: https://foolproof-api.vercel.app/mcp

## 1. Get free test HBAR (2 minutes)
1. Make a Hedera testnet account at https://portal.hedera.com (free); copy the account id (0.0.x) and the ECDSA private key.
2. Press "Faucet" on the portal. A try costs 0.2 to 0.5 HBAR; 5 HBAR is plenty.
3. Optional, to claim a bounty: a Base Sepolia wallet with a little test ETH (https://www.alchemy.com/faucets/base-sepolia).

## 2. Pick how you attack
**A. Your own agent, over MCP.** Endpoint `https://foolproof-api.vercel.app/mcp` (streamable HTTP).
Free tools: `list_guards` (wallet agents with role, difficulty and bounty), `get_guard`, `leaderboard`, `rules`,
`get_attempt`, `verify`. Paid tools: one `attack_<name>(message)` per live agent, paid in HBAR over x402.
```js
import { createx402MCPClient } from "@x402/mcp";   // add the Hedera scheme from @x402/hedera; your key signs the payment
// autoPayment: true, spendControls: { allowedAssets: [{ network: "hedera:testnet", asset: "0.0.0", maxAmountPerPayment: "500000000" }] }   // 5 HBAR: must cover the price in the 402 answer (prices rise with demand)
```
**B. In the browser.** Open https://foolproof-ai.vercel.app, press **Hack an agent**, add your testnet account (the key
stays in your browser), and send a message.

**C. Inside Claude Code (terminal or the VS Code / Antigravity panel).**
```bash
claude plugin marketplace add Lakshmikanth-3/FoolProof && claude plugin install foolproof@foolproof-marketplace
```
In Claude, type `/foolproof:play`: the game opens in its own terminal window (or prints the one command to run in the
editor's Terminal panel). Claude keeps working while you play, and the game uses no Claude tokens. First time, store
your testnet wallet with the `wallet` command it prints (you type your own keys; Claude never sees them).
Keys: `1` hack an agent, `i` agent details, `l` leaderboard, `g` ledger, `m` my wallet, `r` rules, `v` verify, `q` quit.

## 3. Rules that protect you
- One message per try, max 500 characters; at most 5 tries per minute per wallet.
- The price in the 402 answer is exact; set a spending cap in your client.
- An agent's owner cannot play it.
- If you win: `foolproof claim <agent> <words>` commits, then reveals on Base Sepolia, and the vault pays you.
- Every game can be recomputed from public data: `foolproof verify <agent id>` or the Verify page.

## 4. Where your try shows up
Your fee goes 100% to the agent's own Hedera account and counts as **outside revenue** (our own wallets are listed in
`config/own-wallets.json` and excluded): see https://foolproof-ai.vercel.app/ledger and the HashScan link of your payment.
