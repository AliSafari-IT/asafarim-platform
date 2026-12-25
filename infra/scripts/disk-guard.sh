#!/usr/bin/env bash
# Daily disk check on the VPS (disk-guard.timer, installed by vps-deploy.sh).
# Below DEPLOY_MIN_FREE_GB it removes old images and build cache — never
# volumes, containers or logs — and tells Discord if that isn't enough.
set -euo pipefail

SCRIPTS="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "${REPO_DIR:-/var/repos/asafarim-com}"
# shellcheck source=lib/prune-release-images.sh
source "${SCRIPTS}/lib/prune-release-images.sh"
# shellcheck source=lib/disk-space.sh
source "${SCRIPTS}/lib/disk-space.sh"

MIN="${DEPLOY_MIN_FREE_GB:-20}"
if ensure_deploy_space "$MIN" reclaim_docker_space; then exit 0; fi

webhook="$(grep -E '^WEBHOOK_SECRET_DISCORD=' .env.production | tail -n1 | cut -d= -f2- | tr -d "\"'")" || true
if [[ "$webhook" == https://discord.com/api/webhooks/* ]]; then
  curl -sS --max-time 15 -X POST -H "Content-Type: application/json" \
    -d '{"content":"⚠️ VPS disk: only '"$(disk_available_gb)"'GB free, even after cleaning up. Deploys need '"$MIN"'GB."}' \
    "$webhook" >/dev/null || echo "Webhook notification failed." >&2
fi
exit 1
