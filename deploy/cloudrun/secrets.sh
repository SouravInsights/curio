#!/usr/bin/env bash
# Put the API's secrets in Secret Manager.
#
#   deploy/cloudrun/secrets.sh [path-to-env-file]
#
# Reads KEY=VALUE lines, creates a secret the first time and adds a version when
# the value changes. The value travels over stdin, so it never lands in a shell
# history or the process list.
set -euo pipefail

PROJECT="${GCP_PROJECT:-curioapi}"
ENV_FILE="${1:-.env.production}"

SECRETS=(
  DATABASE_URL
  BETTER_AUTH_SECRET
  OPENROUTER_API_KEY
  INTERNAL_CRON_SECRET
  AGENTMAIL_API_KEY
  AGENTMAIL_WEBHOOK_SECRET
  RESEND_API_KEY
  FIRECRAWL_API_KEY
  NEATLOGS_API_KEY
)

if [ ! -f "$ENV_FILE" ]; then
  echo "no $ENV_FILE — copy deploy/cloudrun/secrets.env.example and fill it in" >&2
  exit 1
fi

for name in "${SECRETS[@]}"; do
  value="$(grep -E "^${name}=" "$ENV_FILE" | head -1 | cut -d= -f2- || true)"
  value="${value%\"}"
  value="${value#\"}"
  if [ -z "$value" ]; then
    echo "skip $name (unset)"
    continue
  fi

  if gcloud secrets describe "$name" --project "$PROJECT" >/dev/null 2>&1; then
    printf '%s' "$value" | gcloud secrets versions add "$name" \
      --project "$PROJECT" --data-file=- >/dev/null
    echo "updated $name"
  else
    printf '%s' "$value" | gcloud secrets create "$name" \
      --project "$PROJECT" --replication-policy=automatic --data-file=- >/dev/null
    echo "created $name"
  fi
done

echo "done. deploy.sh reads these by name with --set-secrets."
