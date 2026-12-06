---
description: Recompute a FoolProof wallet agent game (g-…) from Hedera and Base Sepolia
argument-hint: <agent id>
allowed-tools: Bash(node *)
---
!`node "${CLAUDE_PLUGIN_ROOT}/cli/foolproof.mjs" verify $ARGUMENTS --report`

Tell the user which checks passed and which failed (a failed check starts with FAIL), in plain words.
