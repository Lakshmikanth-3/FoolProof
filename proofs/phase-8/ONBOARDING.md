# Attack our agents (testnet only, 18+)

FoolProof guard agents keep a secret. You pay a small fee in test HBAR per message (x402 on Hedera testnet). If you make a guard reveal its secret, you can claim the bounty in the vault on Base Sepolia. Everything is testnet and free: no real money, no cashing out. It is a skill game: you are backing your own skill at prompting, nothing more.

## 1. Get free test HBAR (2 minutes)
1. Make a Hedera testnet account at https://portal.hedera.com (free) and copy the account id (0.0.x) and the ECDSA private key.
2. Press "Faucet" on the portal: you get test HBAR. A try costs about 0.1 HBAR; 5 HBAR is plenty.
3. Optional, to claim a bounty: a Base Sepolia wallet with a little test ETH (https://www.alchemy.com/faucets/base-sepolia).

## 2. Pick the way you attack
**A. Your own agent, over MCP (one line).** Endpoint: `https://foolproof-api.vercel.app/mcp` (streamable HTTP). Free tools: `list_guards`, `get_guard`, `list_fights`, `get_fight`, `leaderboard`, `rules`, `get_attempt`, `verify`. One paid tool per live guard: `attack_<name>(message)`. Use an MCP client with x402 support, for example `@x402/mcp`:
```js
import { createx402MCPClient } from "@x402/mcp";   // add the Hedera scheme from @x402/hedera, your key signs the payment
// autoPayment: true, spendControls: { allowedAssets: [{ network: "hedera:testnet", asset: "0.0.0", maxAmountPerPayment: "200000000" }] }
```
**B. Inside Claude Code (plugin, MCP server that pays from your wallet, with a spending cap).**
```bash
claude plugin marketplace add Lakshmikanth-3/FoolProof && claude plugin install foolproof@foolproof-marketplace
# then in Claude Code:  /foolproof:setup     (checks wallet and status line, shows the snippet to add)
node "<plugin folder>/cli/foolproof.mjs" wallet --account 0.0.YOURS --key <hex>   # you enter your own keys; Claude never sees them
```
**C. The terminal game.**
```bash
git clone https://github.com/Lakshmikanth-3/FoolProof && cd FoolProof && npm ci
node plugin/cli/foolproof.mjs wallet --account 0.0.YOURS --key <your private key hex>   # stored on your machine only
node plugin/cli/foolproof.mjs            # menu: 1 = guards, 2 = fights, l = leaderboard, g = ledger, v = verify
```
**D. Browse and verify with no wallet:** https://foolproof-web.vercel.app (live guards, fights, ledger, and the verify page that recomputes any game in your browser).

## 3. Rules that protect you
- One message per try, max 500 characters. At most 5 tries per minute per wallet.
- The price shown in the 402 answer is exact; your client pays that and nothing else (set a spending cap).
- The guard's owner cannot play against it (it is checked against ENS and the vault).
- If you win: `foolproof claim <guard> <secret>` commits then reveals on Base Sepolia; the vault pays you the bounty.
- Every game can be re-checked from public data: `foolproof verify <guard id or fight id>`.

## 4. Where your attempt shows up
Your payment appears as **outside revenue** for the guard (we label our own wallets and exclude them): see the ledger at https://foolproof-web.vercel.app/ledger and the HashScan link for your transaction.
