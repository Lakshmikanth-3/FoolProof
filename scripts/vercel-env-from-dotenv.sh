#!/usr/bin/env bash
# Copies the named keys from .env into the foolproof-api project's production settings on Vercel.
# Run it yourself. From PowerShell:
#   & "C:\Program Files\Git\bin\bash.exe" C:/HACK/ETH/scripts/vercel-env-from-dotenv.sh
# Values are read from .env and piped straight to the Vercel CLI; nothing is printed.
set -uo pipefail
cd "$(dirname "$0")/.."
NAMES="AGENT4_ACCOUNT_ID AGENT4_PRIVATE_KEY AGENT5_ACCOUNT_ID AGENT5_PRIVATE_KEY AGENT6_ACCOUNT_ID AGENT6_PRIVATE_KEY VAULT_OWNER_PRIVATE_KEY BASE_AI_AGENT_PRIVATE_KEY"
grep -q '"projectName":"foolproof-api"' .vercel/project.json || { echo "this folder is not linked to foolproof-api"; exit 1; }
echo "Vercel account: $(npx vercel whoami 2>/dev/null | tail -1)"
for n in $NAMES; do
  v=$(grep -E "^$n=" .env | head -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//" | tr -d '\r')
  if [ -z "$v" ]; then echo "$n: not in .env, skipped"; continue; fi
  npx vercel env rm "$n" production --yes >/dev/null 2>&1 || true
  # the Vercel CLI never echoes the value; on failure, show its reason
  if out=$(printf '%s' "$v" | npx vercel env add "$n" production 2>&1); then
    echo "$n: added"
  else
    reason=$(printf '%s\n' "$out" | grep -iE 'error|message' | head -2 | tr '\n' ' ')
    echo "$n: FAILED - $reason"
  fi
done
echo "--- now on Vercel:"
npx vercel env ls production 2>/dev/null | awk '{print $1}' | grep -E '^(AGENT[4-6]|VAULT_OWNER|BASE_AI_AGENT)' | sort
echo "done. Tell Claude to redeploy."
