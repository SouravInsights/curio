#!/usr/bin/env bash
# Build the API image, push it, and deploy a new Cloud Run revision.
#
#   deploy/cloudrun/deploy.sh
#
# The image is tagged with the git SHA, so a revision names the commit it came
# from. Run `bun run db:migrate` first when the schema changed; migrations are
# deliberately not part of this script, so a bad migration is a separate,
# reversible step.
set -euo pipefail

PROJECT="${GCP_PROJECT:-curioapi}"
REGION="${GCP_REGION:-us-central1}"
SERVICE="${SERVICE:-curio-api}"
REPO="${REPO:-curio}"
TAG="${TAG:-$(git rev-parse --short HEAD)}"
# cloudbuild (default) builds in Google's cloud, which is right from an Apple
# Silicon laptop. docker builds on the machine, which is right on a CI runner:
# it is linux/amd64 already, and `docker push` uses the gcloud credential
# without Cloud Build's source-bucket permissions.
BUILD_MODE="${BUILD_MODE:-cloudbuild}"

cd "$(dirname "$0")/../.."

IMAGE="${REGION}-docker.pkg.dev/${PROJECT}/${REPO}/${SERVICE}:${TAG}"

echo "— artifact registry —"
if ! gcloud artifacts repositories describe "$REPO" \
  --project "$PROJECT" --location "$REGION" >/dev/null 2>&1; then
  gcloud artifacts repositories create "$REPO" \
    --project "$PROJECT" --location "$REGION" --repository-format=docker
fi

echo "— build + push $IMAGE —"
if [ "$BUILD_MODE" = "docker" ]; then
  gcloud auth configure-docker "${REGION}-docker.pkg.dev" --quiet
  docker build --file apps/api/Dockerfile --tag "$IMAGE" .
  docker push "$IMAGE"
else
  gcloud builds submit --project "$PROJECT" \
    --config deploy/cloudrun/cloudbuild.yaml \
    --substitutions "_IMAGE=${IMAGE}" .
fi

echo "— deploy $SERVICE —"
# Only wire the secrets that exist, so an optional key (Firecrawl, Resend) that
# was never set does not fail the deploy. DATABASE_URL is the one that must be
# there; without it the first query fails at runtime, which is the right place.
SECRET_ARGS=""
for name in DATABASE_URL BETTER_AUTH_SECRET OPENROUTER_API_KEY INTERNAL_CRON_SECRET \
  AGENTMAIL_API_KEY AGENTMAIL_WEBHOOK_SECRET RESEND_API_KEY FIRECRAWL_API_KEY; do
  if gcloud secrets describe "$name" --project "$PROJECT" >/dev/null 2>&1; then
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
