#!/usr/bin/env bash
#
# Server-side deploy for the ASafariM platform (runs ON the VPS).
# Invoked manually or by the GitHub Actions "Deploy to VPS" workflow over SSH.
#
# Prerequisites already provisioned on the VPS (one-time):
#   - Docker Engine + Compose plugin
#   - age CLI            (apt install age)
#   - repo cloned at     /var/repos/asafarim-com
#   - age private key at /var/repos/asafarim-com/.age/key.txt  (chmod 600)
#   - GHCR authentication for manual runs (Actions supplies a temporary token)
#
set -euo pipefail

REPO_DIR="${REPO_DIR:-/var/repos/asafarim-com}"
BRANCH="${BRANCH:-main}"
cd "$REPO_DIR"

# GitHub Actions lets a running deploy finish before it starts the next one, but
# a run can still be cancelled by hand or lose its SSH connection. The lock is the
# hard safety boundary: if the old remote shell survives briefly, a replacement
# deploy waits instead of running git, builds, migrations, or Compose operations
# against the same checkout at the same time. The descriptor releases
# automatically whenever this process exits, including on signals or failures.
DEPLOY_LOCK_FILE="${DEPLOY_LOCK_FILE:-${REPO_DIR}/.vps-deploy.lock}"
DEPLOY_LOCK_WAIT_SECONDS="${DEPLOY_LOCK_WAIT_SECONDS:-900}"
exec 9>"${DEPLOY_LOCK_FILE}"
if ! flock -w "${DEPLOY_LOCK_WAIT_SECONDS}" 9; then
  echo "FATAL: another VPS deployment still holds ${DEPLOY_LOCK_FILE} after ${DEPLOY_LOCK_WAIT_SECONDS}s." >&2
  exit 75
fi

echo "[deploy $(date -Is)] Fetching latest ${BRANCH}..."
git fetch --prune origin "$BRANCH"

# GitHub Actions passes the commit whose images it published. Reset to that
# exact revision so Compose configuration, migrations, and images can never
# come from different commits if main advances during a deployment.
if [[ -n "${IMAGE_TAG:-}" ]]; then
  if ! git cat-file -e "${IMAGE_TAG}^{commit}" 2>/dev/null; then
    echo "FATAL: image commit ${IMAGE_TAG} is not present in the repository." >&2
    exit 1
  fi
else
  IMAGE_TAG="$(git rev-parse "origin/${BRANCH}")"
fi

# Failure notice for the deploy gates below. The message is fixed text from
# this script (no quotes or backslashes), so it needs no JSON escaping.
notify_discord() {
  local webhook=""
  webhook="$(grep -E '^WEBHOOK_SECRET_DISCORD=' .env.production | tail -n1 | cut -d= -f2- | tr -d '"' | tr -d "'")" || true
  if [[ -n "${webhook}" && "${webhook}" == https://discord.com/api/webhooks/* ]]; then
    curl -sS --max-time 15 -X POST -H "Content-Type: application/json" \
      -d '{"content":"'"$1"'"}' "${webhook}" >/dev/null || echo "Webhook notification failed (non-fatal)." >&2
  fi
}

# Disk space comes first: before the checkout, the decrypted env or any image
# changes, because writing those on a full disk can leave them cut off. The
# checkout is still the previous release here, so read the helpers from the
# commit being deployed.
#
# Always remove what failed or cancelled deploys left behind (everything except
# the live, the previous and this release), then check. If that isn't enough,
# free more; if it still isn't, stop with the running release untouched.
for lib in prune-release-images disk-space; do
  lib_source="$(git show "${IMAGE_TAG}:infra/scripts/lib/${lib}.sh")"
  eval "$lib_source"
done
unset lib_source
MIN_PULL_FREE_GB="${DEPLOY_MIN_FREE_GB:-20}"
reclaim_platform_space() {
  prune_superseded_platform_images "${IMAGE_TAG}"
  prune_old_igs_images
  prune_old_build_cache
}
DEPLOY_DOCKER_CONFIG=""

# Runs on every exit, including a cancelled GitHub run (its SSH session closes,
# so this script gets HUP, TERM or PIPE). A failed deploy has already pulled up
# to 20 images. Keep this release's images for a retry only while there is
# enough space; the live and previous releases always stay.
cleanup_on_exit() {
  local exit_code=$?
  trap '' HUP INT TERM PIPE
  stop_guarded_command
  rm -f -- .env.production.tmp
  if [[ -n "${DEPLOY_DOCKER_CONFIG}" && -d "${DEPLOY_DOCKER_CONFIG}" ]]; then
    rm -f -- "${DEPLOY_DOCKER_CONFIG}/config.json"
    rmdir -- "${DEPLOY_DOCKER_CONFIG}" 2>/dev/null || true
  fi
  if (( exit_code != 0 )); then
    # The output may be gone after a cancelled run; that must not stop the clean-up.
    echo "[deploy $(date -Is)] Deploy did not finish — removing leftover images and build cache..." 2>/dev/null || true
    prune_superseded_platform_images "${IMAGE_TAG}"
    prune_old_build_cache
    if (( $(disk_available_gb) < MIN_PULL_FREE_GB )); then
      prune_superseded_platform_images
    fi
  fi
  exit "${exit_code}"
}
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 141' PIPE
trap cleanup_on_exit EXIT

echo "[deploy $(date -Is)] Checking disk space..."
prune_superseded_platform_images "${IMAGE_TAG}"
if ! ensure_deploy_space "${MIN_PULL_FREE_GB}" reclaim_platform_space; then
  notify_discord "❌ ASafariM deploy ${IMAGE_TAG:0:12} stopped: not enough disk space on the VPS, even after cleaning up. The running release is unchanged."
  exit 1
fi

git reset --hard "${IMAGE_TAG}"
export IMAGE_TAG
export IMAGE_REPOSITORY="${IMAGE_REPOSITORY:-ghcr.io/alisafari-it/asafarim-platform}"

echo "[deploy $(date -Is)] Decrypting production environment..."
if [[ ! -f .age/key.txt ]]; then
  echo "FATAL: .age/key.txt missing on server. Provision it once (chmod 600)." >&2
  exit 1
fi
# Written next to it and moved into place, so a failed write never leaves a
# cut-off .env.production behind.
(umask 077 && age -d -i .age/key.txt .env.production.age > .env.production.tmp)
mv -f .env.production.tmp .env.production

echo "[deploy $(date -Is)] Validating required environment variables..."
# TIMELINEAI_GUEST_IP_HASH_KEY is listed here because a blank value does not
# fail the build or the container start — it fails at request time, on every
# page that resolves a guest identity, as a 500. It shipped absent and that is
# how tlai.asafarim.com/t/<publicId> served errors while the container looked
# perfectly healthy. Better to refuse the deploy than to serve 500s.
# SMTP_HOST and SMTP_FROM: testora.cloud signs people in with e-mail codes sent through the platform's mail server
# (TESTORA_AUTH_MODE=app-auth); without them Testora refuses to start, so refuse the deploy before anything changes.
REQUIRED_VARS=(POSTGRES_PASSWORD TESTORA_DB_PASSWORD APPBUILDER_DB_PASSWORD TASKSAI_DB_PASSWORD RESUMATCH_DB_PASSWORD TIMELINEAI_GUEST_IP_HASH_KEY SMTP_HOST SMTP_FROM)
MISSING_VARS=()
for var in "${REQUIRED_VARS[@]}"; do
  # Matches KEY=value with a non-empty value; tolerates quoted values.
  if ! grep -qE "^${var}=[\"']?[^\"'[:space:]]" .env.production; then
    MISSING_VARS+=("$var")
  fi
done
if (( ${#MISSING_VARS[@]} > 0 )); then
  echo "FATAL: .env.production is missing values for: ${MISSING_VARS[*]}" >&2
  echo "Docker Compose would silently interpolate these as blank strings, breaking DB auth." >&2
  echo "Restore them (see .env.production.example) and re-encrypt with 'pnpm env:encrypt:production'." >&2
  exit 1
fi

# Testora's isolated runner (#718) is opt-in: it starts only once
# TESTORA_RUNNER_TOKEN is in .env.production. Production order (#723): ship the
# Caddy /internal/* block and the testora_control network first (a deploy
# without the token does that), then add the token.
env_has() { grep -qE "^$1=[\"']?[^\"'[:space:]]" .env.production; }
TESTORA_RUNNER_ENABLED=false
if env_has TESTORA_RUNNER_TOKEN; then
  if ! env_has TESTORA_RUNNER_SIGNING_SECRETS; then
    echo "FATAL: TESTORA_RUNNER_TOKEN is set but TESTORA_RUNNER_SIGNING_SECRETS is not." >&2
    exit 1
  fi
  TESTORA_RUNNER_ENABLED=true
fi

# Apps with their own database get their own env file, without the platform's
# database password or another app's secrets (infra/app-env/README.md).
echo "[deploy $(date -Is)] Writing the env files of the isolated apps..."
# shellcheck source=lib/app-env.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/app-env.sh"
write_all_app_envs "${PWD}"

as_root() { if (( EUID == 0 )); then "$@"; else sudo -n "$@"; fi; }

# The runner's host egress filter goes in BEFORE any container starts, and on
# every deploy whether or not the runner is enabled: it only matches the
# testora_egress subnet, so it is inert until the runner exists. The systemd
# unit re-applies it at boot and after Docker restarts.
#
# OPERATORS: never run `ufw reload` / `ufw enable` (or anything else that
# rewrites iptables) on this host without re-running the filter right after:
#   sudo /usr/local/sbin/testora-egress-firewall
# They can drop the TESTORA-EGRESS chains. The runner re-checks its fence
# every few minutes and before leasing after idle, and exits with
# EGRESS_SELF_TEST_FAILED when it's gone — but until then it is unfenced.
echo "[deploy $(date -Is)] Installing the Testora runner egress filter..."
as_root install -m 0755 infra/scripts/testora-egress-firewall.sh /usr/local/sbin/testora-egress-firewall
as_root install -m 0644 infra/scripts/testora-egress-firewall.service /etc/systemd/system/testora-egress-firewall.service
as_root systemctl daemon-reload
as_root systemctl enable --quiet testora-egress-firewall.service
# Print only this run's output: `-n 40` also replayed earlier runs, including
# full rule listings from before the summary line (#739 follow-up).
FW_FAILED=""
as_root systemctl restart testora-egress-firewall.service || FW_FAILED=1
FW_INVOCATION="$(as_root systemctl show -p InvocationID --value testora-egress-firewall.service || true)"
if [[ -n "${FW_INVOCATION}" ]]; then
  as_root journalctl "_SYSTEMD_INVOCATION_ID=${FW_INVOCATION}" --no-pager -o cat || true
fi
if [[ -n "${FW_FAILED}" ]]; then
  echo "FATAL: the Testora egress filter could not be installed." >&2
  exit 1
fi

# Use the workflow's short-lived GITHUB_TOKEN without persisting it in the
# deploy user's normal Docker configuration. Manual deploys can instead rely
# on an existing `docker login ghcr.io` session on the VPS.
if [[ -n "${GHCR_TOKEN:-}" ]]; then
  if [[ -z "${GHCR_USERNAME:-}" ]]; then
    echo "FATAL: GHCR_TOKEN was provided without GHCR_USERNAME." >&2
    exit 1
  fi
  DEPLOY_DOCKER_CONFIG="$(mktemp -d)"
  chmod 700 "${DEPLOY_DOCKER_CONFIG}"
  export DOCKER_CONFIG="${DEPLOY_DOCKER_CONFIG}"
  printf '%s' "${GHCR_TOKEN}" | docker login ghcr.io \
    --username "${GHCR_USERNAME}" --password-stdin >/dev/null
  unset GHCR_TOKEN
fi

export COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-asafarim-com}"
export COMPOSE_PARALLEL_LIMIT="${COMPOSE_PARALLEL_LIMIT:-4}"
COMPOSE=(docker compose -f docker-compose.prod.yml --env-file .env.production)

RELEASE_SERVICES=(platform-migrate web hub showcase admin vionto vionto-worker edumatch testora-migrate testora-seed testora appbuilder-migrate appbuilder-worker appbuilder timelineai labs resumatch-migrate resumatch tasksai-migrate tasksai-worker tasksai)
if [[ "${TESTORA_RUNNER_ENABLED}" == true ]]; then
  export COMPOSE_PROFILES=testora-runner
  RELEASE_SERVICES+=(testora-runner)
fi

# shellcheck source=lib/verify-caddy.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/verify-caddy.sh"
# shellcheck source=lib/edge.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/edge.sh"
# shellcheck source=lib/proxy.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/proxy.sh"
# shellcheck source=lib/scanner-health.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/scanner-health.sh"
# shellcheck source=lib/db-backup.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/db-backup.sh"

# Remove only legacy Compose-built application tags from the old deployment
# model. Docker refuses to delete an image still used by a container, so the
# currently running release remains protected. This migration cleanup avoids
# carrying the ~11GB of failed local builds observed in September 2026.
mapfile -t LEGACY_IMAGES < <(
  docker image ls --format '{{.Repository}}:{{.Tag}}' |
    awk '$0 ~ /^asafarim-com-/ { print }'
)
if (( ${#LEGACY_IMAGES[@]} > 0 )); then
  echo "[deploy $(date -Is)] Removing unused legacy VPS-built image tags..."
  docker image rm "${LEGACY_IMAGES[@]}" >/dev/null 2>&1 || true
fi

# Check again right before the pull: another stack may have used the space since.
if ! ensure_deploy_space "${MIN_PULL_FREE_GB}" reclaim_platform_space; then
  notify_discord "❌ ASafariM deploy ${IMAGE_TAG:0:12} stopped: not enough disk space on the VPS, even after cleaning up. The running release is unchanged."
  exit 1
fi

echo "[deploy $(date -Is)] Pulling ${#RELEASE_SERVICES[@]} service images for ${IMAGE_TAG} ($(disk_available_gb)GB free)..."
if ! run_with_disk_floor "${DEPLOY_DISK_FLOOR_GB:-5}" "${COMPOSE[@]}" pull "${RELEASE_SERVICES[@]}"; then
  notify_discord "❌ ASafariM deploy ${IMAGE_TAG:0:12} stopped while downloading images. The running release is unchanged. See the deploy log."
  exit 1
fi

mapfile -t STALE_REPLACEMENT_CONTAINERS < <(
  docker ps -a \
    --filter "label=com.docker.compose.project=${COMPOSE_PROJECT_NAME}" \
    --format '{{.ID}} {{.Names}}' |
    awk -v project="${COMPOSE_PROJECT_NAME}" '$2 ~ "^[[:xdigit:]]{12}_" project "-" { print $1 }'
)
if (( ${#STALE_REPLACEMENT_CONTAINERS[@]} > 0 )); then
  echo "[deploy $(date -Is)] Removing stale replacement containers..."
  docker rm -f "${STALE_REPLACEMENT_CONTAINERS[@]}"
fi

# postgres joins the external identity_db network (asafarim-os's identity reads the
# platform database over it), so it must exist before the FIRST `up` below, not
# just before the full stack start. Idempotent; creating it changes nothing else.
ensure_identity_db_net

# Run the shared-schema migration BEFORE recreating any app container, and let
# a failure abort the deploy while the currently-running (working) stack is
# still untouched. `up -d` would enforce this ordering on its own via
# depends_on, but doing it as an explicit step keeps the migration output as
# its own section in the deploy log instead of interleaved with 13 services.
echo "[deploy $(date -Is)] Applying platform database migrations..."
"${COMPOSE[@]}" up -d --wait --no-build postgres
# `docker compose run` has no `--no-build` flag (only `--build`, to force
# one) — unlike `up`, it silently builds locally when the image is missing
# rather than failing. Check the image is actually present first so a gap
# earlier in this script (pull skipped or silently incomplete for just this
# one image) fails loudly here instead of falling back to the slow,
# disk-hungry local build this whole redesign exists to avoid.
PLATFORM_MIGRATE_IMAGE="${IMAGE_REPOSITORY}:platform-migrate-${IMAGE_TAG}"
if ! docker image inspect "${PLATFORM_MIGRATE_IMAGE}" >/dev/null 2>&1; then
  echo "FATAL: ${PLATFORM_MIGRATE_IMAGE} is not present locally — refusing to let" >&2
  echo "'docker compose run' fall back to building it on the VPS. Re-run the pull step." >&2
  exit 1
fi
# Without a good copy, don't touch the data: the running release keeps serving.
echo "[deploy $(date -Is)] Backing up the platform database..."
if ! backup_platform_db .deploy/db-backups; then
  echo "FATAL: no usable database backup — aborting before the migrations. The previous release is still running." >&2
  notify_discord "❌ ASafariM deploy ${IMAGE_TAG:0:12} stopped: the database backup failed. Nothing was migrated; the running release is unchanged. See the deploy log."
  exit 1
fi
echo "[deploy $(date -Is)] Database backup ready: ${DB_BACKUP_FILE}"
# `run --rm` rather than `up --exit-code-from`: the latter implies
# --abort-on-container-exit, which would tear down the attached `postgres`
# dependency the moment the migration finishes — stopping the database in the
# middle of a deploy. `run` propagates the job's exit code without touching
# anything else, and still honours the service_healthy condition on postgres.
if ! "${COMPOSE[@]}" run --rm platform-migrate; then
  echo "FATAL: platform database migration failed — aborting before app containers are replaced." >&2
  echo "The previous release is still running. Inspect with:" >&2
  echo "  docker compose -f docker-compose.prod.yml --env-file .env.production logs platform-migrate" >&2
  echo "Database copy from before the migration: ${DB_BACKUP_FILE} (restore: infra/db-backup/README.md)" >&2
  exit 1
fi

# identity_ro (#782, P2.2): the migration creates this login role NOLOGIN and
# without a password; the identity service (P2.3) uses it to read
# identity_accounts_v and nothing else. Its password lives only in the
# encrypted env. It travels as an environment variable into the container and
# psql reads it with \getenv, so it never appears on a command line.
# Empty or absent → the role is put back to NOLOGIN with no password on every
# deploy, so removing the variable really revokes a previously enabled login.
#
# The value is read the way Compose reads it: only a pair of SURROUNDING
# quotes is removed, so quotes inside the password survive.
IDENTITY_RO_PASSWORD="$(grep -E '^IDENTITY_RO_PASSWORD=' .env.production | tail -n1 | cut -d= -f2- | tr -d '\r')" || true
if [[ ${#IDENTITY_RO_PASSWORD} -ge 2 ]]; then
  first="${IDENTITY_RO_PASSWORD:0:1}"
  last="${IDENTITY_RO_PASSWORD: -1}"
  if [[ ( "$first" == '"' || "$first" == "'" ) && "$first" == "$last" ]]; then
    IDENTITY_RO_PASSWORD="${IDENTITY_RO_PASSWORD:1:${#IDENTITY_RO_PASSWORD}-2}"
  fi
fi
if [[ -n "${IDENTITY_RO_PASSWORD}" ]]; then
  export IDENTITY_RO_PASSWORD
  # shellcheck disable=SC2016 # expanded inside the container, not here
  if printf '%s\n' '\getenv pw IDENTITY_RO_PASSWORD' "ALTER ROLE identity_ro LOGIN PASSWORD :'pw';" |
      "${COMPOSE[@]}" exec -T -e IDENTITY_RO_PASSWORD postgres \
        sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -qAt -v ON_ERROR_STOP=1'; then
    echo "[deploy $(date -Is)] identity_ro: login enabled (password from the encrypted env)"
  else
    echo "WARNING: could not set the identity_ro password; the identity service can't read accounts." >&2
    notify_discord "⚠️ ASafariM deploy ${IMAGE_TAG:0:12}: could not set the identity_ro password. See the deploy log."
  fi
  unset IDENTITY_RO_PASSWORD
else
  # shellcheck disable=SC2016 # expanded inside the container, not here
  if printf '%s\n' 'ALTER ROLE identity_ro NOLOGIN PASSWORD NULL;' |
      "${COMPOSE[@]}" exec -T postgres \
        sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -qAt -v ON_ERROR_STOP=1'; then
    echo "[deploy $(date -Is)] identity_ro: NOLOGIN (no IDENTITY_RO_PASSWORD in the env)"
  else
    echo "WARNING: could not set identity_ro to NOLOGIN." >&2
    notify_discord "⚠️ ASafariM deploy ${IMAGE_TAG:0:12}: could not set identity_ro to NOLOGIN. See the deploy log."
  fi
fi

# The public services join the shared edge's network (#770); it must exist
# before `up`. Creating it changes nothing for traffic: the asafarim-com Caddy
# still owns 80/443 until the edge cutover.
ensure_edge_net

# After the cutover the shared edge owns 80/443 and asafarim-com's own Caddy is
# stopped (lib/proxy.sh). Decided once, so every proxy step below agrees.
EDGE_LIVE=false
if edge_is_live; then EDGE_LIVE=true; fi

echo "[deploy $(date -Is)] Starting stack..."
# Caddy is started but never recreated here (#733): a change to its service
# definition (mounts, image, ports) would otherwise recreate it from CI and
# drop 80/443. Ops applies those with infra/scripts/caddy-recreate.sh.
mapfile -t STACK_SERVICES < <("${COMPOSE[@]}" config --services | grep -vx caddy)
"${COMPOSE[@]}" up -d --remove-orphans --no-build "${STACK_SERVICES[@]}"
start_legacy_caddy "${EDGE_LIVE}"

# Positive production marker (#747). The synthetic test-data CLIs
# (db:seed:tasksai-identities, tasks-ai test-data) refuse any database marked
# asafarim-env=production, whatever its URL looks like (e.g. a tunnel onto a
# development port). Idempotent; the container's own user owns its database.
# Add a compose service here to stamp another app's database.
PRODUCTION_MARKED_DB_SERVICES=(postgres tasksai-postgres)
for db_service in "${PRODUCTION_MARKED_DB_SERVICES[@]}"; do
  # shellcheck disable=SC2016 # expanded inside the container, not here
  if stamped="$("${COMPOSE[@]}" exec -T "$db_service" sh -c \
      'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -qAt -v ON_ERROR_STOP=1 -c "COMMENT ON DATABASE \"$POSTGRES_DB\" IS '"'"'asafarim-env=production'"'"'" -c "SELECT current_database()"')"; then
    echo "[deploy $(date -Is)] production marker: ${db_service}/${stamped} → asafarim-env=production"
  else
    # Not fatal: the CLIs' URL and machine checks still apply. But loud.
    echo "WARNING: could not stamp the production marker on ${db_service}." >&2
    notify_discord "⚠️ ASafariM deploy ${IMAGE_TAG:0:12}: could not stamp asafarim-env=production on ${db_service}. See the deploy log."
  fi
done

# Validate, reload and verify the proxy that serves traffic, and publish this
# stack's site file to the shared edge (lib/proxy.sh): before the cutover that is
# asafarim-com's own Caddy, after it the shared edge.
apply_proxy_config "${EDGE_LIVE}" || exit 1

if [[ "${TESTORA_RUNNER_ENABLED}" == true ]]; then
  # Egress self-test (ADR 0004 §7), from a fresh container on the runner's own
  # networks: every internal address must be unreachable, the public Hub
  # reachable. The runner's built-in probes (service names, metadata, an
  # RFC1918 address, its gateway) plus this host's real addresses.
  echo "[deploy $(date -Is)] Testora runner egress self-test..."
  ip_of() {
    local id; id="$("${COMPOSE[@]}" ps -q "$1" | head -n1)"
    [[ -n "$id" ]] && docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}' "$id" | awk '{print $1}'
  }
  gateway_of() {
    docker network inspect -f '{{range .IPAM.Config}}{{.Gateway}} {{end}}' "$1" 2>/dev/null | awk '{print $1}'
  }
  PROBES=()
  add_probe() { [[ -n "$1" ]] && PROBES+=("$1:$2"); return 0; }
  add_probe "$(ip_of testora-postgres)" 5432
  add_probe "$(ip_of redis)" 6379
  add_probe "$(ip_of postgres)" 5432
  add_probe "$(ip_of caddy)" 443
  add_probe "$(gateway_of "${COMPOSE_PROJECT_NAME}_asafarim_net")" 22
  add_probe "$(gateway_of "${COMPOSE_PROJECT_NAME}_testora_egress")" 22
  add_probe "$(gateway_of bridge)" 22
  # The host's public address: sshd, and every port published on it other
  # than Caddy's 80/443 (MinIO's 9100/9011 at the time of #718).
  for host_ip in $(ip -4 -o addr show scope global | awk '$2 !~ /^(docker|br-|veth)/ { split($4, a, "/"); print a[1] }'); do
    add_probe "$host_ip" 22
    for port in $(docker ps --format '{{.Ports}}' | grep -oE '0\.0\.0\.0:[0-9]+' | cut -d: -f2 | sort -un); do
      [[ "$port" == 80 || "$port" == 443 ]] || add_probe "$host_ip" "$port"
    done
  done
  # The probe list names internal addresses, and a public repo's Actions logs
  # are public: print a count on success, the full list only on failure.
  if SELF_TEST_OUT="$("${COMPOSE[@]}" run --rm --no-deps -T testora-runner \
      node main.mjs --egress-self-test --public https://hub.asafarim.com/ "${PROBES[@]}" 2>&1)"; then
    echo "Egress self-test: $(grep -c '✔ blocked' <<<"$SELF_TEST_OUT")/$(grep -cE '(✔ blocked|✖ REACHABLE)' <<<"$SELF_TEST_OUT") internal targets blocked," \
      "public $(grep -q '✔ reachable' <<<"$SELF_TEST_OUT" && echo reachable || echo UNREACHABLE) — EGRESS SELF-TEST PASSED"
  else
    printf '%s\n' "$SELF_TEST_OUT" >&2
    echo "FATAL: the Testora runner egress self-test failed — stopping testora-runner." >&2
    "${COMPOSE[@]}" stop testora-runner || true
    notify_discord "❌ ASafariM deploy ${IMAGE_TAG:0:12}: Testora runner egress self-test FAILED — testora-runner stopped. See the deploy log."
    exit 1
  fi
else
  # Rollback path: removing the token stops a runner from an earlier deploy
  # (an inactive profile's container is not an orphan to --remove-orphans).
  "${COMPOSE[@]}" --profile testora-runner rm -sf testora-runner >/dev/null 2>&1 || true
  echo "[deploy $(date -Is)] Testora runner not enabled (no TESTORA_RUNNER_TOKEN) — egress self-test skipped."
fi

# Record immutable revisions for operators and retain recent images for a
# quick rollback. Active container images are always protected by Docker.
mkdir -p .deploy
if [[ -f .deploy/current-release ]]; then
  cp .deploy/current-release .deploy/previous-release
fi
printf '%s\n' "${IMAGE_TAG}" > .deploy/current-release

echo "[deploy $(date -Is)] Retaining only the current and previous platform image sets..."
prune_superseded_platform_images
FREE_GB="$(disk_available_gb)"
echo "[deploy $(date -Is)] ${FREE_GB}GB free after clean-up."
if (( FREE_GB < MIN_PULL_FREE_GB )); then
  notify_discord "⚠️ VPS disk: only ${FREE_GB}GB free after the deploy of ${IMAGE_TAG:0:12}. The next deploy needs ${MIN_PULL_FREE_GB}GB."
fi

# Daily check between deploys, for every stack on this server.
as_root install -d -m 0755 /usr/local/lib/asafarim-disk-guard/lib
as_root install -m 0755 infra/scripts/disk-guard.sh /usr/local/lib/asafarim-disk-guard/disk-guard.sh
as_root install -m 0644 infra/scripts/lib/disk-space.sh infra/scripts/lib/prune-release-images.sh /usr/local/lib/asafarim-disk-guard/lib/
as_root install -m 0644 infra/scripts/disk-guard.service /etc/systemd/system/disk-guard.service
as_root install -m 0644 infra/scripts/disk-guard.timer /etc/systemd/system/disk-guard.timer
as_root systemctl daemon-reload
as_root systemctl enable --quiet --now disk-guard.timer || echo "WARNING: could not enable disk-guard.timer." >&2

echo "[deploy $(date -Is)] Sending deployment notification..."
DISCORD_WEBHOOK=""
if [[ -f ".env.production" ]]; then
  DISCORD_WEBHOOK="$(grep -E '^WEBHOOK_SECRET_DISCORD=' .env.production | tail -n1 | cut -d= -f2- | tr -d '"' | tr -d "'")"
fi
if [[ -n "${DISCORD_WEBHOOK}" && "${DISCORD_WEBHOOK}" == https://discord.com/api/webhooks/* ]]; then
  HOSTNAME="${HOSTNAME:-$(hostname)}"
  curl -sS --max-time 15 -X POST -H "Content-Type: application/json" \
    -d '{"content":"✅ ASafariM Platform deployed successfully on '"${HOSTNAME}"'."}' \
    "${DISCORD_WEBHOOK}" || echo "Webhook notification failed (non-fatal)." >&2
else
  echo "WEBHOOK_SECRET_DISCORD not configured — skipping notification."
fi

# Warn, but never fail the deploy: uploads are refused while the scanner is
# down, and nothing else would tell us (#1039).
warn_if_scanner_unhealthy

echo "[deploy $(date -Is)] Done. Current state:"
# Only a listing: the release is live and recorded, so a slow or failing Docker
# must not turn this into a failed deploy.
timeout -k 5 60 "${COMPOSE[@]}" ps || echo "WARNING: could not list the containers." >&2
