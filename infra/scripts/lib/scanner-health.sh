# shellcheck shell=bash
# Sourced by vps-deploy.sh, not executed.
#
# Defines warn_if_scanner_unhealthy(), which sends a Discord warning when the
# ClamAV container is not doing its job (#1039). ResuMatch and the contact form
# refuse every file they can't scan, so a broken scanner blocks uploads while
# all other containers look fine.
#
# It only warns and always returns 0: a broken scanner must not fail a deploy.
# The Docker calls have a time limit, so a Docker that stops answering can't keep
# the deploy job waiting either.
# Expects COMPOSE, IMAGE_TAG and notify_discord from the caller.
warn_if_scanner_unhealthy() {
  local id="" state="" problem="" limit="${SCANNER_CHECK_TIMEOUT:-20}"

  # -a: a stopped container is a problem to report too, not "no container".
  id="$(timeout -k 5 "${limit}" "${COMPOSE[@]}" ps -a -q clamav 2>/dev/null | head -n1)" || true
  if [[ -n "${id}" ]]; then
    state="$(timeout -k 5 "${limit}" docker inspect -f '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{else}}no-health-check{{end}}' "${id}" 2>/dev/null)" || true
  fi

  case "${state}" in
    "running healthy")
      echo "[deploy $(date -Is)] Virus scanner (clamav): healthy"
      return 0 ;;
    "running starting")
      # Normal for some minutes after a (re)start, while it loads its virus database.
      echo "[deploy $(date -Is)] Virus scanner (clamav): still starting, health not known yet"
      return 0 ;;
    "running unhealthy") problem="is unhealthy" ;;
    "running "*) problem="has no health check" ;;
    "") problem="was not found or could not be checked" ;;
    *) problem="is not running" ;;
  esac

  echo "WARNING: the virus scanner (clamav) ${problem}. ResuMatch and contact form uploads may be refused." >&2
  notify_discord "⚠️ ASafariM deploy ${IMAGE_TAG:0:12}: the virus scanner (clamav) ${problem}. ResuMatch and contact form uploads may be refused. Check: docker logs --tail 100 ${COMPOSE_PROJECT_NAME:-asafarim-com}-clamav-1" || true
  return 0
}
