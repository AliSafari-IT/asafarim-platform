#!/usr/bin/env bash
#
# Ops-only: turns off an admin's second sign-in step, for when both the
# authenticator app and the recovery codes are gone. Runs ON the VPS. Signs
# the account out everywhere; the person signs in as usual and sets the step
# up again in Hub's settings.
#
#   infra/scripts/reset-second-step.sh someone@example.com
#
set -euo pipefail

if [[ $# -ne 1 || "$1" != *@* ]]; then
  echo "Usage: $0 <email of the account>" >&2
  exit 2
fi

cd "${REPO_DIR:-/var/repos/asafarim-com}"
export COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-asafarim-com}"

docker compose -f docker-compose.prod.yml --env-file .env.production exec -T postgres \
  psql -U asafarim -d asafarim -v ON_ERROR_STOP=1 -v email="$1" --quiet --tuples-only <<'SQL'
BEGIN;
CREATE TEMP TABLE target ON COMMIT DROP AS
  SELECT u."id" FROM "User" u JOIN "UserSecondStep" s ON s."userId" = u."id"
  WHERE lower(u."email") = lower(:'email');
DELETE FROM "UserRecoveryCode" WHERE "userId" IN (SELECT "id" FROM target);
DELETE FROM "UserSecondStep" WHERE "userId" IN (SELECT "id" FROM target);
UPDATE "User" SET "sessionVersion" = "sessionVersion" + 1 WHERE "id" IN (SELECT "id" FROM target);
INSERT INTO "AuditLog" ("id", "userId", "action", "entity", "entityId")
  SELECT gen_random_uuid()::text, "id", 'second_step_reset_on_server', 'auth', "id" FROM target;
SELECT CASE count(*) WHEN 0 THEN 'Nothing to reset: no such account, or its second step is not on.'
  ELSE 'Second sign-in step turned off.' END FROM target;
COMMIT;
SQL
