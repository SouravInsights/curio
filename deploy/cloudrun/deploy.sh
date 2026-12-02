#!/usr/bin/env bash
# Build the API image, push it, and deploy a new Cloud Run revision — the local
# escape hatch. The normal path is a push to main, which a Cloud Build trigger
# builds with the root `cloudbuild.yaml`.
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
GCP_PROJECT="$PROJECT" GCP_REGION="$REGION" SERVICE="$SERVICE" \
  bash deploy/cloudrun/deploy-only.sh "$IMAGE"
