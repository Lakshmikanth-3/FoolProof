#!/usr/bin/env bash
# Copies the named keys from .env into the foolproof-api project's production settings on Vercel.
# Run it yourself from C:\HACK\ETH in Git Bash:   bash scripts/vercel-env-from-dotenv.sh
# Values are read from .env and piped straight to the Vercel CLI; nothing is printed.
set -euo pipefail
cd "$(dirname "$0")/.."
NAMES="AGENT4_ACCOUNT_ID AGENT4_PRIVATE_KEY AGENT5_ACCOUNT_ID AGENT5_PRIVATE_KEY AGENT6_ACCOUNT_ID AGENT6_PRIVATE_KEY VAULT_OWNER_PRIVATE_KEY BASE_AI_AGENT_PRIVATE_KEY"
grep -q '"projectName":"foolproof-api"' .vercel/project.json || { echo "this folder is not linked to foolproof-api"; exit 1; }
for n in $NAMES; do
  v=$(grep -E "^$n=" .env | head -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//" | tr -d '\r')
  if [ -z "$v" ]; then echo "$n: not in .env, skipped"; continue; fi
  npx vercel env rm "$n" production --yes >/dev/null 2>&1 || true
  printf '%s' "$v" | npx vercel env add "$n" production >/dev/null 2>&1 && echo "$n: added" || echo "$n: FAILED"
done
echo "done. Tell Claude to redeploy."
