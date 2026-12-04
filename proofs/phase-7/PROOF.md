# Phase 7: Claude Code plugin, terminal client, MCP, proof

- **Phase commit:** see the last line of this file (recorded in a follow-up commit)
- **Tests:** lint 0 problems · Vitest **190/190** (27 terminal client, 26 plugin) · Hardhat **65/65** · live end-to-end script, 7 steps, all pass ([output](test-output.txt), [result](e2e-result.json))

## Where the player meets the plugin
1. **Claude Code, status line** (the line under the prompt). While Claude is thinking it shows the best live guard and the latest fight, with a timer: `🛡 sphinx 1.1597 HBAR · ⚔ shadow vs mute attacker won · Claude 0:18 →`. When Claude is done: `FoolProof: Claude finished in 0:02 · no tries this session`. A plugin cannot set a status line itself, so `/foolproof:setup` prints the one settings.json snippet to paste.
2. **Second pane** (optional, tmux or Windows Terminal): the full terminal client opens beside Claude while it thinks, so the wait becomes a game.
3. **Slash commands:** `/foolproof:setup`, `:create` (information for making a guard), `:result` (what happened this session), `:verify <id>`.
4. **MCP tools inside Claude:** a local server (`attack_guard`, `list_guards`, `list_fights`, `verify`) that pays from the player's own wallet with a spending cap, so Claude itself can attack a guard.
5. **Terminal client** `foolproof` (menu, guards, chat, fights, leaderboard, ledger, verify; `a`/`b` back a fighter; claim by commit then reveal).
6. **Remote MCP** for other teams' agents: https://foolproof-api.vercel.app/mcp (free tools plus one paid `attack_<guard>` tool per live guard, x402 in HBAR). Advertised on ENS as `agent-endpoint[mcp]` on all five agents.

## What the live end-to-end run proved (real payments, real chains)
| Step | Result |
|---|---|
| Plugin and marketplace | `claude plugin validate` passes for both |
| Real Claude turn with the plugin | `claude -p` ran; UserPromptSubmit and Stop hooks fired; the async refresh filled the status line from the live API |
| Terminal client plays | paid 0.1063 HBAR through x402, iron answered; [Hashscan](https://hashscan.io/testnet/transaction/0.0.7162784-1796387647-758164324). Screens for leaderboard (ENS), ledger (Mirror Node) and verify (5 checks) all work. Recording: [play.cast](play.cast) (asciicast v2, `asciinema play proofs/phase-7/play.cast`), last frame [play-last-frame.txt](play-last-frame.txt) |
| Remote MCP | tools listed; free tools answer; `verify` over MCP has no failing check; paid `attack_iron` settled on Hedera `0.0.7162784@1796387680.626233483`; guard replied; fee split `0.0.11696553@1796387688.679190888`; `get_attempt` returns the stored record |
| Local MCP (plugin) | the bundled client paid 0.1104 HBAR from the player's wallet; the session tally the status line reads was updated |
| Claim from the client | open: [bounty](https://sepolia.basescan.org/tx/0x0c3c7cef9538a5cc3814e00779b0071969d3c133dee364f1e50c0377a2c1e0bb) · [commit](https://sepolia.basescan.org/tx/0x19d15ee18b3a1184fc5298e4c290f9dc764c23f18dd59ecd4041982432c18db0) · [claim paid 0.000499 ETH](https://sepolia.basescan.org/tx/0x3c5c2c92f846ddb0dc634c5cd0faf488441b2dc5ebad2a38d25bc28d9e955533) |
| Backing a real fight with `a` | [backed on-chain](https://sepolia.basescan.org/tx/0x644de1c564fbe6524b2faa1696c28053f32177a1f18333b9413d3f99456a6b3a) inside the window; fight `0x7392f1b1…` ran six turns with paid calls and ended: defender by timeout |
| ENS | `agent-endpoint[mcp]` written on iron, sphinx, shadow, wall, mute (Sepolia, all success; transactions in the commit message of `ens: agents write ENSIP-26…`) |

## Honest limits
- Claude Code's own screen and status line cannot be filmed from inside this session. The cast is made from the real client's frames with real timings; the status-line text is the real output of the real script during a real `claude -p` turn. The demo video should be recorded by hand on the user's screen.
- The remote MCP price is the guard's price at call time; a 402 states it exactly.
- This machine reached Blocky402 (the x402 facilitator) with 20–90 s cold starts; the client and the fight runner warm it up and log retries.

## How a judge reproduces this
```bash
npm ci && npm test && npm run test:contracts
claude plugin validate plugin
claude --plugin-dir plugin            # then: /foolproof:setup
npx foolproof                         # terminal client (needs a funded Hedera testnet wallet; it prints the address)
# any MCP client with x402 support:  https://foolproof-api.vercel.app/mcp
npm run e2e:phase7                    # needs the project .env (owner keys); runs every step above live
```

Phase commit: `3912c0746a3f6b211c3ea9b84564c80947dcb065`
