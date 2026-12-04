---
description: Recompute a FoolProof guard (g-…) or fight (0x…) from Hedera and Base Sepolia
argument-hint: <guard id or fight id>
allowed-tools: Bash(node *)
---
!`node "${CLAUDE_PLUGIN_ROOT}/cli/foolproof.mjs" verify $ARGUMENTS`

Tell the user which checks passed and which failed (a failed check starts with ✗), in plain words.
