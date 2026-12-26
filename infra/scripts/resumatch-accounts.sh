#!/usr/bin/env bash
#
# Ops-only: ResuMatch's own accounts. Runs ON the VPS, after a deploy.
#
#   infra/scripts/resumatch-accounts.sh move            what would be moved; changes nothing
#   infra/scripts/resumatch-accounts.sh move --apply    gives existing users a ResuMatch account
#   infra/scripts/resumatch-accounts.sh list
#   infra/scripts/resumatch-accounts.sh grant someone@example.com       makes an administrator
#   infra/scripts/resumatch-accounts.sh revoke someone@example.com
#   infra/scripts/resumatch-accounts.sh status someone@example.com approved|rejected|suspended|revoked
#
# "move" reads the e-mail address, and whether it was verified, of the people
# who already have data in ResuMatch, and only of them, from the platform's
# database. It goes straight from one container to the other: nothing is
# written to disk. Safe to run again.
#
set -euo pipefail

if [[ $# -eq 0 ]]; then
  sed -n '3,10p' "$0" | sed 's/^# \{0,1\}//' >&2
  exit 2
fi

cd "${REPO_DIR:-/var/repos/asafarim-com}"
export COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-asafarim-com}"
# The release that is checked out is the one that runs (vps-deploy.sh). Without
# its image, "compose run" would start building on the server.
IMAGE_TAG="${IMAGE_TAG:-$(git rev-parse HEAD)}"
export IMAGE_TAG
image="${IMAGE_REPOSITORY:-ghcr.io/alisafari-it/asafarim-platform}:resumatch-migrate-${IMAGE_TAG}"
if ! docker image inspect "$image" >/dev/null 2>&1; then
  echo "The image $image is not on this server. Finish a deploy first." >&2
  exit 1
fi
compose() { docker compose -f docker-compose.prod.yml --env-file .env.production "$@"; }
accounts() { compose run --rm --no-deps -T resumatch-migrate node scripts/accounts.mjs "$@"; }

if [[ "$1" != move ]]; then
  accounts "$@" </dev/null
  exit
fi

ids="$(accounts move-ids </dev/null)"
compose exec -T postgres \
  psql -U asafarim -d asafarim -v ON_ERROR_STOP=1 -v ids="$ids" --quiet --tuples-only --no-align <<'SQL' | accounts "$@"
SELECT coalesce(json_agg(json_build_object(
  'id', "id", 'email', "email", 'verified', "emailVerified" IS NOT NULL, 'active', "isActive")), '[]')
FROM "User" WHERE "id" = ANY (string_to_array(:'ids', ','));
SQL
