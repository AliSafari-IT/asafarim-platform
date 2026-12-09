#!/usr/bin/env bash
#
# Run an igs-pharma operator CLI on the QA copy (infra/igs-qa/). Runs ON the VPS, from the asafarim-com checkout:
#
#   infra/scripts/igs-qa-cli.sh bootstrap-owner --email <address> --name <full name> --base-url https://platform.qa.igs-pharma.be
#   infra/scripts/igs-qa-cli.sh bootstrap-owner --reissue --email <address> --base-url https://platform.qa.igs-pharma.be
#   infra/scripts/igs-qa-cli.sh seed-catalog
#
# Like igs-cli.sh, but for the compose project `igs-qa` and its own env file: it never touches production. The CLIs
# run in a throwaway igs-qa-migrate container (the owner's connection) on the image igs-qa-worker runs now. QA holds
# synthetic data only, so the demo seed is always allowed here.
set -euo pipefail
REPO_DIR="${REPO_DIR:-/var/repos/asafarim-com}"
LIB="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib"
# shellcheck source=lib/igs.sh
source "${LIB}/igs.sh"
cmd="${1:-}"
case "$cmd" in
  bootstrap-owner | seed-catalog) shift ;;
  *)
    echo "usage: $0 bootstrap-owner|seed-catalog [args...]" >&2
    exit 2
    ;;
esac
cd "$REPO_DIR"
STACK_DIR="infra/igs-qa"
ENV_FILE="${STACK_DIR}/.env.igs-qa"
[[ -f "$ENV_FILE" ]] || { echo "FATAL: ${ENV_FILE} missing: deploy QA first (infra/scripts/igs-qa-deploy.sh)." >&2; exit 1; }
id="$(docker compose -p igs-qa ps -q igs-qa-worker 2>/dev/null | head -n 1)"
[[ -n "$id" ]] || { echo "FATAL: igs-qa-worker is not running; deploy QA first." >&2; exit 1; }
image="$(docker inspect -f '{{.Config.Image}}' "$id")"
IGS_QA_IMAGE_TAG="$(igs_require_sha "${image##*:}" >/dev/null && printf '%s' "${image##*:}")"
export IGS_QA_IMAGE_TAG
exec docker compose -p igs-qa -f "${STACK_DIR}/docker-compose.yml" --env-file "$ENV_FILE" \
  run --rm --no-deps -T -e IGS_ALLOW_SYNTHETIC_SEED=1 igs-qa-migrate node "dist/${cmd}.js" "$@"
