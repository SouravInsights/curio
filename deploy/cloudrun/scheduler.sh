#!/usr/bin/env bash
# Point Cloud Scheduler at the API's two jobs.
#
#   deploy/cloudrun/scheduler.sh
#
# Idempotent: creates a job the first time, updates it after. The jobs carry the
# `x-cron-secret` header, which is the only thing standing between the public API
# and these endpoints. Cloud Scheduler stores that header, so anyone who can read
# the job can read the secret — acceptable for a single-operator project, and the
# reason the secret is rotatable without touching the API.
set -euo pipefail

PROJECT="${GCP_PROJECT:-curioapi}"
REGION="${GCP_REGION:-us-central1}"
SERVICE="${SERVICE:-curio-api}"

URL="$(gcloud run services describe "$SERVICE" \
  --project "$PROJECT" --region "$REGION" --format='value(status.url)')"
SECRET="$(gcloud secrets versions access latest \
  --secret=INTERNAL_CRON_SECRET --project "$PROJECT")"

create_or_update() {
  local name="$1" schedule="$2" path="$3" deadline="$4"
  local args=(
    --project "$PROJECT" --location "$REGION"
    --schedule "$schedule"
    --uri "${URL}${path}"
    --http-method POST
    --headers "x-cron-secret=${SECRET},content-type=application/json"
    --message-body '{}'
    --attempt-deadline "${deadline}s"
  )
  if gcloud scheduler jobs describe "$name" \
    --project "$PROJECT" --location "$REGION" >/dev/null 2>&1; then
    gcloud scheduler jobs update http "$name" "${args[@]}"
    echo "updated $name"
  else
    gcloud scheduler jobs create http "$name" "${args[@]}"
    echo "created $name"
  fi
}

# Hourly: each reader's plan is written at their own local hour. The freshness
# check inside makes the other 23 ticks a no-op.
create_or_update "curio-plan" "0 * * * *" "/internal/plan" 900

# Every five minutes: file new mail. The database dedupe makes an overlapping
# tick a no-op.
create_or_update "curio-inbox" "*/5 * * * *" "/internal/inbox" 180

echo "jobs: gcloud scheduler jobs list --project $PROJECT --location $REGION"
