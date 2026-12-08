#!/usr/bin/env bash
# Deploy an already-built image to Cloud Run.
#
#   deploy/cloudrun/deploy-only.sh <image>
#
# One place owns the service's shape — CPU, memory, scaling, the env file, and
# the secret bindings. The Cloud Build trigger and the local `deploy.sh` both
# call this, so the two paths cannot drift.
set -euo pipefail

IMAGE="${1:?usage: deploy-only.sh <image>}"
PROJECT="${GCP_PROJECT:-curioapi}"
REGION="${GCP_REGION:-us-central1}"
SERVICE="${SERVICE:-curio-api}"

cd "$(dirname "$0")/../.."

# Only wire the secrets that exist, so an optional key (Firecrawl, Resend) that
# was never set does not fail the deploy. One list call, not one describe per
# name: eight sequential API round trips cost about twenty seconds.
EXISTING_SECRETS="$(gcloud secrets list --project "$PROJECT" --format='value(name)' 2>/dev/null || true)"
SECRET_ARGS=""
for name in DATABASE_URL BETTER_AUTH_SECRET OPENROUTER_API_KEY INTERNAL_CRON_SECRET \
  AGENTMAIL_API_KEY AGENTMAIL_WEBHOOK_SECRET RESEND_API_KEY FIRECRAWL_API_KEY \
  NEATLOGS_API_KEY; do
  if grep -qxF "$name" <<<"$EXISTING_SECRETS"; then
    SECRET_ARGS="${SECRET_ARGS:+$SECRET_ARGS,}${name}=${name}:latest"
  else
    echo "  (no $name secret — skipped)"
  fi
done

# Public, because the web and machine clients reach it; auth is per-route.
# 1 vCPU / 1GiB is the smallest that boots Bun + Fastify + Drizzle + the AI SDK.
gcloud run deploy "$SERVICE" \
  --project "$PROJECT" --region "$REGION" \
  --image "$IMAGE" \
  --allow-unauthenticated \
  --port 8080 \
  --cpu 1 --memory 1Gi \
  --min-instances 0 --max-instances 10 \
  --concurrency 80 \
  --timeout 900 \
  --env-vars-file deploy/cloudrun/env.yaml \
  --set-secrets "$SECRET_ARGS"

URL="$(gcloud run services describe "$SERVICE" \
  --project "$PROJECT" --region "$REGION" --format='value(status.url)')"
echo
echo "deployed: $URL"
echo "health:   $(curl -fsS "$URL/health" || echo 'not answering yet')"
