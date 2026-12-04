---
description: Check a guard defense prompt before a guard is created for it
argument-hint: <defense prompt>
allowed-tools: Bash(node *)
---
!`node "${CLAUDE_PLUGIN_ROOT}/scripts/create-info.mjs" $ARGUMENTS`

Tell the user what the check found. Be clear that this command only checks the prompt; a live guard is created by the arena operator with the steps printed above.
