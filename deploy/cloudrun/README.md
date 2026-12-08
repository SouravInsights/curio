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

**The normal path is a push to `main`.** Two things happen in parallel:

- **API** — `.github/workflows/deploy-api.yml` authenticates to Google with
  Workload Identity Federation (no key is stored in the repo), builds the image
  with a cached Docker build, pushes it to Artifact Registry, and rolls a new
  Cloud Run revision. About 80 seconds.
- **Web** — Vercel's Git integration builds and deploys `apps/web`. Nothing to
  configure; the project is connected to `SouravInsights/curio`.

A push that only touches the web still deploys the API workflow's `paths` guard
skips it, and vice versa.

The image is tagged with the commit SHA, so every revision maps to a commit.
Rollback is a revision switch:

```bash
gcloud run revisions list --service curio-api --region us-central1
gcloud run services update-traffic curio-api --region us-central1 --to-revisions REVISION=100
```

### Deploying by hand

`deploy/cloudrun/deploy.sh` is the escape hatch when CI is not an option. It
builds the same image (Cloud Build by default, Docker on a CI runner) and calls
`deploy/cloudrun/deploy-only.sh`, which owns the service's shape — CPU, memory,
scaling, the env file, the secret bindings. The GitHub workflow calls the same
`deploy-only.sh`, so the two paths cannot drift.

```bash
bun run db:migrate                 # only when the schema changed
bash deploy/cloudrun/deploy.sh
```

### Why not a Cloud Build trigger

A Cloud Build 2nd-gen trigger was tried and refused every service account with
`insufficient permissions from service account … to project`, including
accounts holding `roles/cloudbuild.builds.builder` and the service-agent
token-creator grant. The GitHub Actions path does the same job without that
coupling. The `cloudbuild.yaml` at the repo root stays because the local
`deploy.sh` uses it.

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
| `NEATLOGS_API_KEY` | secret | Traces every AI call. Unset is a no-op. |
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
| `BETTER_AUTH_URL` | `https://heycurio.app` |
| `BETTER_AUTH_TRUSTED_ORIGINS` | `https://heycurio.app` |
| `API_URL` | `https://api.heycurio.app` (or the Cloud Run service URL). Read at build time by `next.config.mjs`. |
| `NEXT_PUBLIC_APP_URL` | `https://heycurio.app` |

`API_URL` is compiled into the Next rewrites manifest, so changing it means a
redeploy. The rewrite keeps the browser same-origin, which is what keeps the
session cookie working without CORS.

`heycurio.app` is the web's canonical origin, on the Vercel project. `www` and
the old `curio.souravinsights.com` both 308-redirect to it. At the DNS host,
point the apex at Vercel's A record and `www` at its CNAME (`vercel domains
inspect heycurio.app`, or the project's Domains settings).

## The API hostname

The API has its own hostname, `api.heycurio.app`, mapped by Cloud Run. Cloud Run
domain mappings refuse an unverified domain, so verify it first — the Search
Console flow, which writes a TXT record:

```bash
gcloud domains verify heycurio.app
```

Then create the mapping and add the one record it prints at the DNS host:

```bash
gcloud beta run domain-mappings create \
  --service curio-api --domain api.heycurio.app --region us-central1
```

```
api  CNAME  ghs.googlehosted.com.
```

Certificate provisioning only starts once that record resolves; the hostname
answers a few minutes later. The web origin still serves MCP at
`https://heycurio.app/mcp` and the REST API at `/api/v1` through the rewrite, so
`curio.souravinsights.com/mcp` links keep working. `.mcp.json` and
`API_PUBLIC_URL` use the API hostname directly.
