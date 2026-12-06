---
description: Play FoolProof while Claude works: inside VS Code or Antigravity it gives the one command for the Terminal panel; elsewhere it opens a game window (no tokens used)
argument-hint: [--window]
allowed-tools: Bash(node *)
---
!`node "${CLAUDE_PLUGIN_ROOT}/scripts/play.mjs" $ARGUMENTS`

Repeat the output to the user in two or three short lines: the one command to paste in the editor Terminal panel (or where the game window opened). Do not run the game yourself.
