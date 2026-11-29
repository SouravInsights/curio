#!/usr/bin/env bash
# Deploy Curio to its Sprite: snapshot, sync, boot, check.
#
# The checkpoint is the deploy step, not a flourish: the agent's home is one
# machine, so before it changes — new code, a migration, a prompt — the
# machine gets saved. A bad deploy is one `sprite restore <id>` from the agent
# as it worked: not a git revert reconstructed across files, but the whole
# box — services, checkout, cron of a life — put back in one move.
#
# Runs on the operator's machine. boot.sh + check.sh run on the box; only a
# Sprite can checkpoint itself, so that call stays out here.
set -euo pipefail

SPRITE="${SPRITE:-curio-agent}"
cd "$(dirname "$0")/../.."

echo "— checkpoint: the agent as it is —"
sprite checkpoint create -s "$SPRITE" --comment "before deploy $(git rev-parse --short HEAD)"

echo "— sync + boot —"
sprite exec -s "$SPRITE" --no-stdin -- bash -lc \
  'cd /srv/curio && git pull --ff-only origin main && bash deploy/sprites/boot.sh'

echo "— check —"
sprite exec -s "$SPRITE" --no-stdin -- bash -lc \
  'cd /srv/curio && bash deploy/sprites/check.sh'
