# Curio on Cloud Run

The API is a stateless Fastify container. Cloud Run owns the process lifecycle:
it starts instances on demand, scales them under load, and replaces them on each
revision. The web app runs on Vercel. Neon is the database.

```mermaid
flowchart LR
    U([Browser]) --> V["Vercel<br/>Next.js + better-auth"]
    V -->|"/api/v1/* and /mcp rewrite"| C["Cloud Run<br/>curio-api"]
    S["Cloud Scheduler"] -->|"POST /internal/plan<br/>POST /internal/inbox"| C
    C --> N[("Neon Postgres")]
    C --> P["OpenRouter · Resend<br/>AgentMail · Firecrawl"]
```

## What runs where

| Piece | Host | Notes |
| :--- | :--- | :--- |
| Web (`apps/web`) | Vercel | Serves better-auth at `/api/auth/*`, proxies everything else to the API. |
| API (`apps/api`) | Cloud Run | Public. Sessions and API keys authorise every `/api/v1` route. |
| Daily plan | Cloud Scheduler → `POST /internal/plan` | Hourly. Skips a plan younger than a day. |
| Inbox poll | Cloud Scheduler → `POST /internal/inbox` | Every 5 minutes. Dedupes on `(library, external_id)`. |
| Migrations | Operator / CI | `bun run db:migrate`, over the unpooled Neon URL. |
| Database | Neon | Pooled URL for the app, unpooled for DDL. |

## First deploy

One-time setup, then the deploy loop.

```bash
# 1. Point gcloud at the right project and account.
gcloud auth login
GCP_PROJECT=curioapi
gcloud config set project "$GCP_PROJECT"

# 2. Enable the services the deploy uses.
gcloud services enable run.googleapis.com \
  cloudbuild.googleapis.com artifactregistry.googleapis.com \
  secretmanager.googleapis.com cloudscheduler.googleapis.com

# 2b. Let Cloud Build push the image, and let Cloud Run read the secrets.
PROJECT_NUMBER="$(gcloud projects describe "$GCP_PROJECT" --format='value(projectNumber)')"
BUILD_SA="${PROJECT_NUMBER}@cloudbuild.gserviceaccount.com"
RUN_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"
gcloud projects add-iam-policy-binding "$GCP_PROJECT" \
  --member "serviceAccount:${BUILD_SA}" --role roles/artifactregistry.writer
gcloud projects add-iam-policy-binding "$GCP_PROJECT" \
  --member "serviceAccount:${RUN_SA}" --role roles/secretmanager.secretAccessor

# 3. Put the secrets in Secret Manager, from a local file.
cp deploy/cloudrun/secrets.env.example .env.production   # fill it in
bash deploy/cloudrun/secrets.sh

# 4. Apply the database schema.
bun run db:migrate

# 5. Build, push, deploy.
bash deploy/cloudrun/deploy.sh

# 6. Point the scheduler at the jobs.
bash deploy/cloudrun/scheduler.sh
```

## The deploy loop

**The normal path is a push to `main`.** A Cloud Build trigger builds
`cloudbuild.yaml`, which builds the image, pushes it, and rolls a new Cloud Run
revision. The web deploys at the same time through Vercel's Git integration.

One-time setup: connect the repository in **Cloud Build → Triggers → Connect
repository**, then create a trigger on `^main$` whose configuration file is
`cloudbuild.yaml` at the repo root. The trigger runs as the project's build
service account, which already has `run.admin` and `artifactregistry.writer`.

The image is tagged with the commit SHA, so every revision maps to a commit.
Rollback is a revision switch:

```bash
gcloud run revisions list --service curio-api --region us-central1
gcloud run services update-traffic curio-api --region us-central1 --to-revisions REVISION=100
```

### Deploying by hand

`deploy/cloudrun/deploy.sh` is the escape hatch when the trigger is not an
option. It builds the same image (Cloud Build by default, Docker on a CI runner)
and calls `deploy/cloudrun/deploy-only.sh`, which the trigger also calls — so
the service's shape lives in one place.

```bash
bun run db:migrate                 # only when the schema changed
bash deploy/cloudrun/deploy.sh
```

The build is cached. The pipeline pulls the previous `latest` image as a layer
cache, so a change that only touches source reuses the dependency install.

## Why the jobs are endpoints

Cloud Run scales to zero between requests; there is no long-lived process to hold
a `while(true)` loop. The two loops the agent used to run in-process are now
`POST /internal/plan` and `POST /internal/inbox`, called by Cloud Scheduler.

Both are idempotent — the plan freshness check and the inbox's database dedupe —
so a retry or two overlapping ticks is harmless. The API is public because the
web reaches it, so these two routes are guarded by `INTERNAL_CRON_SECRET`, sent
in the `x-cron-secret` header. A missing or wrong secret is a flat 401.

## Environment

Non-secret values live in `deploy/cloudrun/env.yaml` and are passed with
`--env-vars-file`. Secrets are named in `deploy/cloudrun/secrets.env.example`,
stored in Secret Manager, and passed with `--set-secrets`.

| Variable | Kind | Notes |
| :--- | :--- | :--- |
| `DATABASE_URL` | secret | Neon pooled URL. |
| `BETTER_AUTH_SECRET` | secret | Must match the web's value. |
| `OPENROUTER_API_KEY` | secret | Every model call. |
| `INTERNAL_CRON_SECRET` | secret | Guard for `/internal/*`. |
| `RESEND_API_KEY` | secret | Briefing email, fallback transport. |
| `AGENTMAIL_API_KEY` | secret | The agent's inbox, in and out. |
| `AGENTMAIL_WEBHOOK_SECRET` | secret | Svix signing secret for instant replies. |
| `FIRECRAWL_API_KEY` | secret | The scout's web search. |
| `API_PUBLIC_URL` | var | The API's own public origin. |
| `API_CORS_ORIGINS` | var | The web origin, for direct browser calls. |
| `BETTER_AUTH_URL` | var | The web origin — the app that serves auth. |
| `BETTER_AUTH_TRUSTED_ORIGINS` | var | The web origin. |
| `CURIO_INBOX` | var | The agent's own address. |

## The web on Vercel

Create a Vercel project with **Root Directory** `apps/web` and **Include source
files outside the root directory** on (the workspace packages are at the repo
root). Vercel installs with `bun` from the lockfile.

Environment variables for the web (Production and Preview):

| Variable | Value |
| :--- | :--- |
| `DATABASE_URL` | Neon pooled URL — better-auth runs in the web process. |
| `DATABASE_URL_UNPOOLED` | Neon direct URL. |
| `BETTER_AUTH_SECRET` | The same secret as the API. |
| `BETTER_AUTH_URL` | `https://curio.souravinsights.com` |
| `BETTER_AUTH_TRUSTED_ORIGINS` | `https://curio.souravinsights.com` |
| `API_URL` | The Cloud Run service URL. Read at build time by `next.config.mjs`. |
| `NEXT_PUBLIC_APP_URL` | `https://curio.souravinsights.com` |

`API_URL` is compiled into the Next rewrites manifest, so changing it means a
redeploy. The rewrite keeps the browser same-origin, which is what keeps the
session cookie working without CORS.

Point `curio.souravinsights.com` at Vercel. At your DNS host, replace the
record for `curio` with a CNAME to the value Vercel shows for the domain
(`vercel domains inspect curio.souravinsights.com`, or the project's Domains
settings). The old A record pointed at Fly.

An API-only hostname is optional. The web origin already serves MCP at
`https://curio.souravinsights.com/mcp` and the REST API at `/api/v1`, both
through the rewrite, and that is what the docs and `.mcp.json` use. If you want
`curioapi.souravinsights.com` as well, verify the domain first — Cloud Run
domain mappings refuse an unverified one:

```bash
gcloud domains verify souravinsights.com   # Search Console flow, once
 gcloud beta run domain-mappings create \
  --service curio-api --domain curioapi.souravinsights.com --region us-central1
```

Then add the CNAME/A records the mapping prints and put the domain in
`API_PUBLIC_URL`.
