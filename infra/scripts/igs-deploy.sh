#!/usr/bin/env bash
#
# Deploy igs-pharma.be staging (asafarim-platform#822, roadmap IGS-D2/D3/D5/D8).
# Runs ON the VPS, by Ali, from the asafarim-com checkout:
#
#   infra/scripts/igs-deploy.sh <full-40-char-igs-pharma-commit-sha>
#   infra/scripts/igs-deploy.sh --migrate-only <sha>   steps 1-3 only (#841)
#
# 1. Decrypt infra/igs/.env.igs.age (the igs env, separate from every other app's)
#    and check it: required keys set, no placeholders, a valid allowlist or none
#    (IGS_PLATFORM_ALLOW_IPS empty or unset: the back-office is open to every network).
# 2. Pull the three igs-pharma images for that SHA. With no allowlist, refuse a
#    platform image without the staff sign-in hardening (igs-pharma d4a1eb8)
#    before anything changes: the back-office is never open on older code.
# 3. Start igs-postgres, run igs-migrate (one-shot, idempotent). A failed
#    migration stops here: the running release keeps serving. With
#    --migrate-only it also stops here, successfully: that is how the database
#    roles exist before infra/scripts/igs-db-roles.sh creates the logins.
# 4. Start igs-web, igs-platform and igs-worker on the same SHA and wait until
#    they are healthy and /api/health (with the database) answers 200.
# 5. Render the site file (the allowlist variant, or the open one) and publish it on the shared edge
#    (edge-deploy-site.sh). Before the edge cutover, also install it for the
#    Caddy that owns 443 today (asafarim-com's), validated and reloaded.
# 6. Install or refresh the health check (igs-healthcheck.timer, every 2
#    minutes, #828): it alerts to Discord and/or Telegram when the stack goes down or recovers.
# 7. Install or refresh the nightly encrypted backup (igs-backup.timer, #829)
#    when the IGS_BACKUP_* keys are set; otherwise skip it with a warning.
#
# Idempotent: running it again with the same SHA changes nothing but the
# reloads. It only ever uses the compose project `igs`: it never starts, stops
# or recreates anything of the asafarim-com stack. Before the cutover, step 5
# reloads the live Caddy gracefully, as every asafarim-com deploy does.
set -euo pipefail

MIGRATE_ONLY=false
if [[ "${1:-}" == --migrate-only ]]; then MIGRATE_ONLY=true; shift; fi
SHA="${1:-}"
REPO_DIR="${REPO_DIR:-/var/repos/asafarim-com}"
EDGE_DIR="${EDGE_DIR:-/var/repos/edge}"
LIB="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib"
# shellcheck source=lib/igs.sh
source "${LIB}/igs.sh"
# shellcheck source=lib/edge.sh
source "${LIB}/edge.sh"

igs_require_sha "$SHA"
cd "$REPO_DIR"

STACK_DIR="infra/igs"
ENV_FILE="${STACK_DIR}/.env.igs"
log() { echo "[igs-deploy $(date -Is)] $*"; }

# 1. The env.
[[ -f .age/key.txt ]] || { echo "FATAL: .age/key.txt missing on the server." >&2; exit 1; }
[[ -f "${ENV_FILE}.age" ]] || { echo "FATAL: ${ENV_FILE}.age missing." >&2; exit 1; }
(umask 077 && age -d -i .age/key.txt "${ENV_FILE}.age" >"$ENV_FILE")

missing=()
for key in IGS_POSTGRES_PASSWORD IGS_MIGRATOR_DATABASE_URL IGS_APP_DATABASE_URL \
  IGS_WORKER_DATABASE_URL AUTH_SECRET AUDIT_HMAC_KEY ENCRYPTION_KEY; do
  value="$(igs_env_value "$ENV_FILE" "$key" || true)"
  if [[ -z "$value" || "$value" == *CHANGE_ME* ]]; then missing+=("$key"); fi
done
if ((${#missing[@]})); then
  echo "FATAL: set these in ${ENV_FILE}.age (decrypt, edit, re-encrypt): ${missing[*]}" >&2
  exit 1
fi
igs_db_logins "$ENV_FILE" || exit 1
# Optional: empty or unset means no IP filter in front of the back-office.
ALLOWLIST="$(igs_allowlist "$(igs_env_value "$ENV_FILE" IGS_PLATFORM_ALLOW_IPS || true)")"
igs_app_env "$ENV_FILE" "${STACK_DIR}/.env.igs.apps"

export IGS_IMAGE_TAG="$SHA"
COMPOSE=(docker compose -p igs -f "${STACK_DIR}/docker-compose.yml" --env-file "$ENV_FILE")
ensure_edge_net

# Disk space first: check, free old images if it's low, stop if it still isn't enough.
# shellcheck source=lib/prune-release-images.sh
source "${LIB}/prune-release-images.sh"
# shellcheck source=lib/disk-space.sh
source "${LIB}/disk-space.sh"
ensure_deploy_space "${DEPLOY_MIN_FREE_GB:-10}" reclaim_docker_space || exit 1

# 2. Images.
log "Pulling igs-pharma-{web,platform,worker}:${SHA:0:12}..."
"${COMPOSE[@]}" pull --quiet igs-postgres-tls igs-postgres igs-migrate igs-web igs-platform igs-worker
if [[ -z "$ALLOWLIST" && "$MIGRATE_ONLY" != true ]]; then
  log "No IGS_PLATFORM_ALLOW_IPS: the back-office will be open; checking igs-pharma-platform:${SHA:0:12} for the staff sign-in hardening..."
  igs_platform_open_ready "$SHA" || { echo "FATAL: nothing was changed." >&2; exit 1; }
fi

# 3. Database, then migrations, before any app changes.
log "Starting igs-postgres..."
"${COMPOSE[@]}" up -d --wait igs-postgres
log "Running igs-migrate..."
if ! "${COMPOSE[@]}" run --rm --no-deps igs-migrate; then
  echo "FATAL: igs-migrate failed; the apps were not changed (the running release keeps serving)." >&2
  exit 1
fi
if [[ "$MIGRATE_ONLY" == true ]]; then
  log "Done: migrations of igs-pharma ${SHA:0:12} applied; the apps were not changed. Next: infra/scripts/igs-db-roles.sh"
  exit 0
fi

# 4. Apps, on the same SHA.
log "Starting igs-web, igs-platform, igs-worker..."
"${COMPOSE[@]}" up -d --wait --no-deps igs-web igs-platform igs-worker

ready() { # <service> <port>
  "${COMPOSE[@]}" exec -T "$1" node -e \
    "fetch('http://127.0.0.1:$2/api/health').then(r=>process.exit(r.status===200?0:1),()=>process.exit(1))"
}
for svc in "igs-web 3000" "igs-platform 3001"; do
  read -r name port <<<"$svc"
  for _ in $(seq 1 24); do
    if ready "$name" "$port"; then log "${name}: /api/health 200"; continue 2; fi
    sleep 5
  done
  echo "FATAL: ${name} /api/health did not answer 200 within 2 minutes (database reachable? migrated?)." >&2
  exit 1
done

# 5. The site file: render (the allowlist, if any, stays on the server), publish.
rendered="$(mktemp)"
trap 'rm -f "$rendered"' EXIT
igs_render_site "${STACK_DIR}/igs-pharma.caddy.template" "$ALLOWLIST" "$rendered"
[[ -f "${EDGE_DIR}/caddy/Caddyfile" ]] || {
  echo "FATAL: the shared edge is not installed at ${EDGE_DIR} (an asafarim-com deploy installs it)." >&2
  exit 1
}
log "Publishing sites/igs-pharma.caddy on the shared edge..."
EDGE_DIR="$EDGE_DIR" bash infra/edge/scripts/edge-deploy-site.sh igs-pharma "$rendered"

if [[ -z "$(docker compose -p edge ps -q caddy 2>/dev/null || true)" ]]; then
  log "Pre-cutover: the asafarim-com Caddy owns 443; installing the site file there too..."
  igs_publish_live "$rendered"
fi

# 6. The health check (#828): the script, the service (with this checkout's path)
#    and the timer. Idempotent: the same files are rewritten and the timer stays on.
as_root() { if ((EUID == 0)); then "$@"; else sudo -n "$@"; fi; }
log "Installing the health check (igs-healthcheck.timer, every 2 minutes)..."
unit="$(mktemp)"
trap 'rm -f "$rendered" "$unit"' EXIT
sed "s|@REPO_DIR@|${REPO_DIR}|" "${STACK_DIR}/igs-healthcheck.service" >"$unit"
as_root install -m 0755 infra/scripts/igs-healthcheck.sh /usr/local/sbin/igs-healthcheck
as_root install -m 0644 "$unit" /etc/systemd/system/igs-healthcheck.service
as_root install -m 0644 "${STACK_DIR}/igs-healthcheck.timer" /etc/systemd/system/igs-healthcheck.timer
as_root systemctl daemon-reload
as_root systemctl enable --now --quiet igs-healthcheck.timer
if [[ "$(igs_env_value "$ENV_FILE" IGS_ALERT_WEBHOOK_DISCORD || true)" != https://* &&
  -z "$(igs_env_value "$ENV_FILE" IGS_ALERT_TELEGRAM_TOKEN || true)" ]]; then
  log "Note: neither IGS_ALERT_WEBHOOK_DISCORD nor IGS_ALERT_TELEGRAM_TOKEN is set in ${ENV_FILE}.age; the health check only logs (journalctl -u igs-healthcheck)."
fi

# 7. The nightly backup (#829): installed and enabled only when the IGS_BACKUP_*
#    keys are set; without them the deploy still succeeds and the timer is off.
log "Installing the nightly backup (igs-backup.timer, 02:30 Europe/Brussels)..."
backup_unit="$(mktemp)"
trap 'rm -f "$rendered" "$unit" "$backup_unit"' EXIT
sed "s|@REPO_DIR@|${REPO_DIR}|" "${STACK_DIR}/igs-backup.service" >"$backup_unit"
as_root install -m 0755 infra/scripts/igs-backup.sh /usr/local/sbin/igs-backup
as_root install -m 0644 "$backup_unit" /etc/systemd/system/igs-backup.service
as_root install -m 0644 "${STACK_DIR}/igs-backup.timer" /etc/systemd/system/igs-backup.timer
as_root systemctl daemon-reload
if IGS_BACKUP_ENV_FILE="$ENV_FILE" bash infra/scripts/igs-backup.sh --check; then
  as_root systemctl enable --now --quiet igs-backup.timer
else
  as_root systemctl disable --now --quiet igs-backup.timer 2>/dev/null || true
  log "WARNING: the backup keys are not set in ${ENV_FILE}.age, so there are NO backups (igs-backup.timer is off)."
fi

log "Done: igs-pharma ${SHA:0:12} is up. Check: curl -sI https://igs-pharma.be/nl ; curl -s https://igs-pharma.be/api/health"
