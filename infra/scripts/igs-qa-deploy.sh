#!/usr/bin/env bash
#
# Deploy qa.igs-pharma.be and platform.qa.igs-pharma.be: the QA copy of IGS-Pharma (infra/igs-qa/).
# Runs ON the VPS, by the owner, from the asafarim-com checkout:
#
#   infra/scripts/igs-qa-deploy.sh [<full-40-char-igs-pharma-commit-sha>]
#
# With no argument it runs the igs-pharma images production's `igs` stack runs now. Pass a newer igs-pharma main
# commit (green publish jobs) to try it on QA first.
#
# 1. Secrets, generated here once into infra/igs-qa/.env.igs-qa (mode 600, git-ignored; QA only ever holds synthetic
#    data, so they are not in git, not even encrypted). Later runs reuse them. Only key NAMES are printed.
#    It also holds the QA password for the two hosts (IGS_QA_BASIC_AUTH_PASSWORD; user igs-qa) and the optional
#    settings (SITE_GATE, feature flags, a Mollie TEST key): edit the file, then run this again.
# 2. Checks: the QA mail sink's certificate (asafarim-os deploy/qa-deploy.sh) names qa-os-mailpit; a Mollie key, if
#    any, is a test key.
# 3. Pull, Postgres, migrations, the database logins (their passwords from the env file, over stdin), and on the first
#    deploy the demo catalogue. A failure stops before the apps change.
# 4. igs-qa-web, igs-qa-platform, igs-qa-worker, healthy, /api/health 200.
# 5. Publish infra/igs-qa/igs-qa.caddy.template (rendered with the password's hash) on the shared edge, and before the
#    edge cutover on the live Caddy.
#
# It only ever uses the compose project `igs-qa`: it never starts, stops or recreates production's `igs`, and never
# reads production's env. Start over (wipes QA's accounts, orders and catalogue; never production's):
#   docker compose -p igs-qa -f infra/igs-qa/docker-compose.yml --env-file infra/igs-qa/.env.igs-qa down -v
#   rm infra/igs-qa/.env.igs-qa
set -euo pipefail

REPO_DIR="${REPO_DIR:-/var/repos/asafarim-com}"
EDGE_DIR="${EDGE_DIR:-/var/repos/edge}"
OS_REPO_DIR="${OS_REPO_DIR:-/var/repos/asafarim-os}"
CADDY_IMAGE="${CADDY_IMAGE:-caddy:2.11.4}"
LIB="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib"
# shellcheck source=lib/igs.sh
source "${LIB}/igs.sh"
# shellcheck source=lib/edge.sh
source "${LIB}/edge.sh"

log() { echo "[igs-qa-deploy $(date -Is)] $*"; }
fatal() { echo "FATAL: $*" >&2; exit 1; }

cd "$REPO_DIR"
for tool in docker openssl; do command -v "$tool" >/dev/null || fatal "${tool} is not installed."; done
SHA="${1:-$(igs_running_tag)}" || fatal "no SHA given and production's igs-worker tag could not be read."
igs_require_sha "$SHA"

STACK_DIR="infra/igs-qa"
ENV_FILE="${STACK_DIR}/.env.igs-qa"
CA_FILE="${OS_REPO_DIR}/.qa-certs/smtp.pem"
SECRETS=(IGS_QA_POSTGRES_PASSWORD IGS_QA_APP_DB_PASSWORD IGS_QA_WORKER_DB_PASSWORD AUTH_SECRET AUDIT_HMAC_KEY
  ENCRYPTION_KEY CUSTOMER_AUTH_SECRET STAFF_AUTH_SECRET IGS_QA_BASIC_AUTH_PASSWORD)
export IGS_QA_IMAGE_TAG="$SHA" OS_REPO_DIR

# 1. Secrets and settings.
FIRST=false
if [[ ! -f "$ENV_FILE" ]]; then
  FIRST=true
  log "First QA deploy: generating ${ENV_FILE} (names only are printed)..."
  (
    umask 077
    {
      echo "# qa.igs-pharma.be secrets, generated $(date -Is) by igs-qa-deploy.sh. Synthetic data only."
      for key in "${SECRETS[@]}"; do
        # ENCRYPTION_KEY must be exactly 64 hex characters; the others just long.
        echo "${key}=$(openssl rand -hex 32)"
        echo "  ${key}" >&2
      done
      cat <<'SETTINGS'
# Settings (edit, then run igs-qa-deploy.sh again). The password above opens both hosts, user igs-qa.
# SITE_GATE=coming-soon
# GUEST_PREVIEW=off
# STAFF_AUTH_MODE=app-auth
# NEXT_PUBLIC_FEATURE_CART=true
# NEXT_PUBLIC_FEATURE_HOME_DELIVERY=true
# MOLLIE_API_KEY=test_...   (test mode ONLY: anything else is refused)
# EARLY_ACCESS_NOTIFY_TO=staff@qa.igs-pharma.be
SETTINGS
    } >"$ENV_FILE"
  )
fi
chmod 600 "$ENV_FILE"
for key in "${SECRETS[@]}"; do
  value="$(igs_env_value "$ENV_FILE" "$key" || true)"
  [[ ${#value} -ge 32 ]] || fatal "${key} in ${ENV_FILE} is missing or shorter than 32 characters."
done
[[ "$(igs_env_value "$ENV_FILE" ENCRYPTION_KEY)" =~ ^[0-9a-f]{64}$ ]] || fatal "ENCRYPTION_KEY in ${ENV_FILE} must be 64 hex characters."

# 2. Checks.
mollie="$(igs_env_value "$ENV_FILE" MOLLIE_API_KEY || true)"
[[ -z "$mollie" || "$mollie" == test_* ]] || fatal "MOLLIE_API_KEY in ${ENV_FILE} is not a Mollie TEST key (test_...). QA never takes real payments."
[[ -f "$CA_FILE" ]] || fatal "${CA_FILE} is missing: deploy asafarim-os's QA stack first (deploy/qa-deploy.sh), which makes the mail sink's certificate."
openssl x509 -in "$CA_FILE" -noout -ext subjectAltName 2>/dev/null | grep -q "DNS:qa-os-mailpit" \
  || fatal "the mail sink's certificate doesn't name qa-os-mailpit. Run asafarim-os deploy/qa-deploy.sh (it renews the certificate)."
docker ps --format '{{.Names}}' | grep -qx 'asafarim-os-qa-qa-os-mailpit-1' \
  || log "WARNING: qa-os-mailpit isn't running: QA mail can't be sent until it is (asafarim-os deploy/qa-deploy.sh)."
ensure_edge_net

COMPOSE=(docker compose -p igs-qa -f "${STACK_DIR}/docker-compose.yml" --env-file "$ENV_FILE")

# 3. Images, database, migrations, logins, catalogue.
log "Pulling igs-pharma-{web,platform,worker}:${SHA:0:12}..."
"${COMPOSE[@]}" pull --quiet || fatal "the pull failed (docker login ghcr.io? green publish jobs for ${SHA:0:12}?). Nothing was changed."
log "Starting igs-qa-postgres..."
"${COMPOSE[@]}" up -d --wait igs-qa-postgres
log "Running the migrations..."
"${COMPOSE[@]}" run --rm --no-deps igs-qa-migrate || fatal "the migrations failed; the running QA apps were not changed."

psql_owner() { "${COMPOSE[@]}" exec -T igs-qa-postgres psql -X -q -U igs -d igs -v ON_ERROR_STOP=1 "$@"; }
log "Database logins igs_app_login and igs_worker_login..."
psql_owner -v app_login=igs_app_login -v worker_login=igs_worker_login <infra/igs/create-login-roles.sql >/dev/null
# The passwords travel over stdin only (never a command line); they are hex, so no quoting can break.
{
  printf "\\set app_pw '%s'\n" "$(igs_env_value "$ENV_FILE" IGS_QA_APP_DB_PASSWORD)"
  printf "\\set worker_pw '%s'\n" "$(igs_env_value "$ENV_FILE" IGS_QA_WORKER_DB_PASSWORD)"
  echo "SELECT format('ALTER ROLE igs_app_login PASSWORD %L', :'app_pw') \\gexec"
  echo "SELECT format('ALTER ROLE igs_worker_login PASSWORD %L', :'worker_pw') \\gexec"
} | psql_owner >/dev/null

if [[ "$FIRST" == true || "${IGS_QA_SEED:-}" == 1 ]]; then
  log "Seeding the demo catalogue..."
  "${COMPOSE[@]}" run --rm --no-deps -T -e IGS_ALLOW_SYNTHETIC_SEED=1 igs-qa-migrate node dist/seed-catalog.js \
    || fatal "the demo catalogue seed failed; the apps were not started. Run again with IGS_QA_SEED=1."
fi

# 4. The apps.
log "Starting igs-qa-web, igs-qa-platform, igs-qa-worker..."
"${COMPOSE[@]}" up -d --wait --no-deps igs-qa-web igs-qa-platform igs-qa-worker \
  || fatal "the QA apps did not become healthy. Look at: ${COMPOSE[*]} logs --tail 80"
ready() { "${COMPOSE[@]}" exec -T "$1" node -e "fetch('http://127.0.0.1:$2/api/health').then(r=>process.exit(r.status===200?0:1),()=>process.exit(1))"; }
for svc in "igs-qa-web 3000" "igs-qa-platform 3001"; do
  read -r name port <<<"$svc"
  for _ in $(seq 1 24); do
    if ready "$name" "$port"; then log "${name}: /api/health 200"; continue 2; fi
    sleep 5
  done
  fatal "${name} /api/health did not answer 200 within 2 minutes."
done

# 5. Publish: the password's hash goes into the rendered site file, which stays on the server.
[[ -f "${EDGE_DIR}/caddy/Caddyfile" ]] || fatal "the shared edge is not installed at ${EDGE_DIR} (an asafarim-com deploy installs it)."
rendered="$(mktemp)"
trap 'rm -f "$rendered"' EXIT
hash="$(igs_env_value "$ENV_FILE" IGS_QA_BASIC_AUTH_PASSWORD | docker run --rm -i "$CADDY_IMAGE" caddy hash-password | tail -n 1)"
[[ "$hash" =~ ^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$ ]] || fatal "could not hash the QA password with ${CADDY_IMAGE}."
sed -e "s|@IGS_QA_BASIC_AUTH_USER@|igs-qa|g" -e "s|@IGS_QA_BASIC_AUTH_HASH@|${hash}|g" \
  "${STACK_DIR}/igs-qa.caddy.template" >"$rendered"
log "Publishing sites/igs-qa.caddy on the shared edge..."
EDGE_DIR="$EDGE_DIR" bash infra/edge/scripts/edge-deploy-site.sh igs-qa "$rendered"
if ! edge_is_live; then
  log "Pre-cutover: the asafarim-com Caddy owns 443; installing the site file there too..."
  live_publish_site "$rendered" igs-qa igs-qa || fatal "the live Caddy did not take igs-qa.caddy (see above). The edge has it."
fi

log "Done: QA runs igs-pharma ${SHA:0:12}."
log "Shop: https://qa.igs-pharma.be  Back-office: https://platform.qa.igs-pharma.be  (user igs-qa; the password is"
log "  IGS_QA_BASIC_AUTH_PASSWORD in ${ENV_FILE}). Mail: https://mail.qa.asafarim.site"
log "First owner: infra/scripts/igs-qa-cli.sh bootstrap-owner --email <a QA address> --name <name> --base-url https://platform.qa.igs-pharma.be"
