#!/usr/bin/env bash
# Boot Curio on a Fly Sprite. The only Fly-aware code in the repo, on purpose:
# the app itself never learns where it runs.
set -euo pipefail

cd "$(dirname "$0")/../.."

if [ ! -f .env ]; then
  echo "no .env — copy .env.example and fill DATABASE_URL + BETTER_AUTH_SECRET" >&2
  exit 1
fi

echo "installing dependencies…"
bun install --frozen-lockfile 2>/dev/null || bun install

echo "applying migrations…"
bun run db:migrate

echo "registering curio as a service…"
# A service, not a background process. A Sprite pauses when idle and drops
# process state on a cold boot, so `nohup` loses the process. The service
# supervisor starts it at boot, restarts it on crash, and wakes the Sprite when
# a request arrives. See docs/deployment.md.
if sprite-env services get curio-api >/dev/null 2>&1; then
  sprite-env services restart curio-api
else
  sprite-env services create curio-api \
    --cmd "$(command -v bun)" \
    --args "apps/api/src/server.ts" \
    --dir "$(pwd)" \
    --http-port 8787 \
    --env "PORT=8787,API_HOST=0.0.0.0"
fi
echo "curio is a service: sprite-env services list"

# The plan service: the agent's own daily job. It writes one piece to read and
# one highlight to remember, and emails it to each reader at the hour they set.
# The freshness check inside `curio plan` is what keeps it to one a day, however
# often the loop ticks.
echo "registering the plan service…"
if sprite-env services get curio-plan >/dev/null 2>&1; then
  sprite-env services restart curio-plan
else
  sprite-env services create curio-plan \
    --cmd "$(command -v bun)" \
    --args "run,cli,plan,--watch,--deliver" \
    --dir "$(pwd)"
fi

# The inbox service: the agent's own mailbox. It polls the AgentMail inbox every
# few minutes, files each new issue, and answers the reader's own mail. Dedupe
# is the database's, so a poll that re-sees the same mail files nothing twice.
# Needs CURIO_INBOX plus the AgentMail connector (or a direct AGENTMAIL_API_KEY).
echo "registering the inbox service…"
if sprite-env services get curio-inbox >/dev/null 2>&1; then
  sprite-env services restart curio-inbox
else
  sprite-env services create curio-inbox \
    --cmd "$(command -v bun)" \
    --args "run,cli,inbox,--watch" \
    --dir "$(pwd)"
fi
echo "all services: sprite-env services list"
