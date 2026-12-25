#!/usr/bin/env bash
#
# Deploy qa.testora.cloud: the QA copy of Testora, signing in with @asafarim/app-auth (TESTORA_AUTH_MODE=app-auth).
# Runs ON the VPS, by the owner, from the asafarim-com checkout:
#
#   infra/scripts/testora-qa-deploy.sh [<full-40-char-platform-commit>]
#
# With no argument it runs the images of the commit production runs now (this checkout's HEAD). Pass a newer main
# commit to try its images on QA first. Every platform commit on main has testora images (built or re-tagged).
#
# 1. Secrets, generated here once into infra/testora-qa/.env.testora-qa (mode 600, git-ignored; QA only ever holds
#    synthetic accounts, so they are not in git, not even encrypted). Later runs reuse them.
# 2. The QA mail sink: asafarim-os's qa-os-mailpit on edge_net, and its certificate, which must name qa-os-mailpit
#    (asafarim-os deploy/qa-deploy.sh). Testora trusts exactly that certificate for the STARTTLS hop.
# 3. Pull, Postgres, migrations (Testora's, then app-auth's), the catalog seed. A failure stops before the app changes.
# 4. The app, healthy (/api/status from inside the container).
# 5. Publish infra/testora-qa/testora-qa.caddy on the shared edge, and before the edge cutover on the live Caddy.
#
# It only ever uses the compose project `testora-qa`: it never starts, stops or recreates production's testora.
# Start over (wipes QA's accounts, grants and runs; never production's):
#   docker compose -p testora-qa -f infra/testora-qa/docker-compose.yml --env-file infra/testora-qa/.env.testora-qa down -v
#   rm infra/testora-qa/.env.testora-qa
set -euo pipefail

REPO_DIR="${REPO_DIR:-/var/repos/asafarim-com}"
EDGE_DIR="${EDGE_DIR:-/var/repos/edge}"
OS_REPO_DIR="${OS_REPO_DIR:-/var/repos/asafarim-os}"
LIB="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib"
# shellcheck source=lib/igs.sh
source "${LIB}/igs.sh"
# shellcheck source=lib/edge.sh
source "${LIB}/edge.sh"

log() { echo "[testora-qa-deploy $(date -Is)] $*"; }
fatal() { echo "FATAL: $*" >&2; exit 1; }

cd "$REPO_DIR"
SHA="${1:-$(git rev-parse HEAD)}"
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || fatal "'${SHA}' is not a full 40-character commit sha."
for tool in docker openssl; do command -v "$tool" >/dev/null || fatal "${tool} is not installed."; done

STACK_DIR="infra/testora-qa"
ENV_FILE="${STACK_DIR}/.env.testora-qa"
CA_FILE="${OS_REPO_DIR}/.qa-certs/smtp.pem"
export TESTORA_QA_IMAGE_TAG="$SHA" OS_REPO_DIR

# 1. Secrets.
if [[ ! -f "$ENV_FILE" ]]; then
  log "First QA deploy: generating ${ENV_FILE} (names only are printed)..."
  (
    umask 077
    {
      echo "# qa.testora.cloud secrets, generated $(date -Is) by testora-qa-deploy.sh. Synthetic data only."
      for key in TESTORA_QA_DB_PASSWORD TESTORA_APP_AUTH_SECRET TESTORA_SECRET TESTORA_QA_AUTH_SECRET; do
        echo "${key}=$(openssl rand -hex 32)"
        echo "  ${key}" >&2
      done
    } >"$ENV_FILE"
  )
fi
chmod 600 "$ENV_FILE"
for key in TESTORA_QA_DB_PASSWORD TESTORA_APP_AUTH_SECRET TESTORA_SECRET TESTORA_QA_AUTH_SECRET; do
  value="$(igs_env_value "$ENV_FILE" "$key" || true)"
  [[ ${#value} -ge 32 ]] || fatal "${key} in ${ENV_FILE} is missing or shorter than 32 characters."
done

# 2. The mail sink.
[[ -f "$CA_FILE" ]] || fatal "${CA_FILE} is missing: deploy asafarim-os's QA stack first (deploy/qa-deploy.sh), which makes the mail sink's certificate."
openssl x509 -in "$CA_FILE" -noout -ext subjectAltName 2>/dev/null | grep -q "DNS:qa-os-mailpit" \
  || fatal "the mail sink's certificate doesn't name qa-os-mailpit (its name on edge_net). Run asafarim-os deploy/qa-deploy.sh from a commit that includes that name; it renews the certificate."
docker ps --format '{{.Names}}' | grep -qx 'asafarim-os-qa-qa-os-mailpit-1' \
  || log "WARNING: qa-os-mailpit isn't running: sign-in codes can't be sent until it is (asafarim-os deploy/qa-deploy.sh)."
ensure_edge_net

COMPOSE=(docker compose -p testora-qa -f "${STACK_DIR}/docker-compose.yml" --env-file "$ENV_FILE")

# 3. Images, database, migrations, catalog.
# Disk space first: check, free old images if it's low, stop if it still isn't enough.
# shellcheck source=lib/prune-release-images.sh
source "${LIB}/prune-release-images.sh"
# shellcheck source=lib/disk-space.sh
source "${LIB}/disk-space.sh"
ensure_deploy_space "${DEPLOY_MIN_FREE_GB:-10}" reclaim_docker_space || fatal "not enough disk space."
log "Pulling testora-${SHA:0:12} and testora-migrator-${SHA:0:12}..."
"${COMPOSE[@]}" pull --quiet || fatal "the pull failed (docker login ghcr.io?). Nothing was changed."
log "Starting testora-qa-postgres..."
"${COMPOSE[@]}" up -d --wait testora-qa-postgres
log "Running the migrations (Testora's, then app-auth's)..."
"${COMPOSE[@]}" run --rm --no-deps testora-qa-migrate || fatal "the migrations failed; the running QA app was not changed."
log "Seeding the test catalog..."
"${COMPOSE[@]}" run --rm --no-deps testora-qa-seed || fatal "the catalog seed failed; the running QA app was not changed."

# 4. The app.
log "Starting testora-qa..."
"${COMPOSE[@]}" up -d --wait --no-deps testora-qa || fatal "testora-qa did not become healthy. Look at: ${COMPOSE[*]} logs --tail 80 testora-qa"

# 5. Publish.
[[ -f "${EDGE_DIR}/caddy/Caddyfile" ]] || fatal "the shared edge is not installed at ${EDGE_DIR} (an asafarim-com deploy installs it)."
log "Publishing sites/testora-qa.caddy on the shared edge..."
EDGE_DIR="$EDGE_DIR" bash infra/edge/scripts/edge-deploy-site.sh testora-qa "${STACK_DIR}/testora-qa.caddy"
if ! edge_is_live; then
  log "Pre-cutover: the asafarim-com Caddy owns 443; installing the site file there too..."
  live_publish_site "${STACK_DIR}/testora-qa.caddy" testora-qa testora-qa \
    || fatal "the live Caddy did not take testora-qa.caddy (see above). The edge has it."
fi

log "Done: qa.testora.cloud runs testora-${SHA:0:12} with app-auth."
log "Check https://qa.testora.cloud/api/status in a browser signed in to Cloudflare Access. The direct public origin responds with 403."
log "First admin: register at https://qa.testora.cloud/register, then"
log "  ${COMPOSE[*]} run --rm --no-deps testora-qa-migrate pnpm --filter testora access:bootstrap"
log "  and enter the code at https://qa.testora.cloud/settings/access/bootstrap."
