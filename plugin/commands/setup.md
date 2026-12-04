---
description: Check FoolProof is ready (wallet, status line, second pane) and show what to add
allowed-tools: Bash(node *)
---
Here is the current FoolProof setup check:

!`node "${CLAUDE_PLUGIN_ROOT}/scripts/setup.mjs"`

Explain the result to the user in plain words. If the status line is not set, show them the JSON above and ask whether they want you to add it to their `~/.claude/settings.json`; do not change their settings unless they say yes. Never ask for, print or store their private keys: they enter them themselves with the `wallet` command. FoolProof is a testnet game for adults (18+).
