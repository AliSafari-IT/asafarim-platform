# shellcheck shell=bash
# Shared disk-space guard for every deploy script on the VPS — sourced, not executed.
# Needs lib/prune-release-images.sh. Callers `cd` to the repo root first.
#
#   disk_available_gb                      whole GB free where Docker keeps its data (0 if unknown)
#   ensure_deploy_space <min-gb> <reclaim> check; if low, run <reclaim> and check again;
#                                          non-zero (with a message) if there still isn't enough
#   reclaim_docker_space                   what a deploy other than the platform's may free
#   run_with_disk_floor <min-gb> <cmd...>  run a command (an image pull) and stop it before
#                                          the disk is full
#
# Nothing here ever removes a volume, a container or a log. Docker also refuses
# to remove an image that any container, running or stopped, still uses.

# Asked once per script: a slow Docker must not make a running pull look out of space.
DISK_DOCKER_ROOT=""
disk_find_docker_root() {
  [[ -z "$DISK_DOCKER_ROOT" ]] || return 0
  DISK_DOCKER_ROOT="$(timeout 20 docker info -f '{{.DockerRootDir}}' 2>/dev/null)" || DISK_DOCKER_ROOT=""
  [[ -d "$DISK_DOCKER_ROOT" ]] || DISK_DOCKER_ROOT=""
}

disk_available_gb() {
  local avail
  disk_find_docker_root
  if [[ -z "$DISK_DOCKER_ROOT" ]]; then printf 0; return 0; fi
  avail="$(df -BG --output=avail "$DISK_DOCKER_ROOT" 2>/dev/null | tail -n1 | tr -dc '0-9')" || avail=""
  printf '%s' "${avail:-0}"
}

# igs-pharma images are never pruned by their own deploy. Keep the three newest
# of each (rollback) and whatever a container uses.
prune_old_igs_images() {
  local name ref
  local -a refs removable=()
  for name in igs-pharma-web igs-pharma-platform igs-pharma-worker; do
    mapfile -t refs < <(docker image ls "ghcr.io/alisafari-it/${name}" --format '{{.Repository}}:{{.Tag}}' 2>/dev/null | grep -v '<none>')
    for ref in "${refs[@]:3}"; do removable+=("$ref"); done
  done
  if (( ${#removable[@]} > 0 )); then
    docker image rm "${removable[@]}" >/dev/null 2>&1 || true
  fi
}

prune_old_build_cache() {
  docker builder prune -f --filter until=24h >/dev/null 2>&1 || true
}

# For callers that don't hold the platform deploy lock: a platform deploy in
# progress has pulled images that no container uses yet, so leave them alone.
reclaim_docker_space() {
  (
    if flock -n 8; then prune_superseded_platform_images; else echo "[disk] A platform deploy is running; leaving its images alone."; fi
  ) 8>>"${DEPLOY_LOCK_FILE:-.vps-deploy.lock}" || true
  prune_old_igs_images
  prune_old_build_cache
}

ensure_deploy_space() {
  local min="$1" reclaim="$2" avail
  disk_find_docker_root
  avail="$(disk_available_gb)"
  echo "[disk] ${avail}GB free, ${min}GB needed."
  if (( avail < min )); then
    echo "[disk] Too little space; removing old images and build cache (never volumes)..."
    "$reclaim"
    avail="$(disk_available_gb)"
    echo "[disk] ${avail}GB free after clean-up."
  fi
  if (( avail < min )); then
    echo "FATAL: only ${avail}GB free; ${min}GB is required. Nothing was deployed; the running release keeps serving." >&2
    return 1
  fi
}

DISK_GUARDED_PID=""
# Stops the guarded command and its direct children (`docker` runs Compose as a child).
stop_guarded_command() {
  local children
  [[ -n "$DISK_GUARDED_PID" ]] || return 0
  children="$(pgrep -P "$DISK_GUARDED_PID" 2>/dev/null)" || children=""
  # shellcheck disable=SC2086 # one PID per word
  kill "$DISK_GUARDED_PID" $children 2>/dev/null || true
  wait "$DISK_GUARDED_PID" 2>/dev/null || true
  DISK_GUARDED_PID=""
}
run_with_disk_floor() {
  local floor="$1" rc=0 low=false avail ticks=0
  shift
  disk_find_docker_root
  "$@" &
  DISK_GUARDED_PID=$!
  while kill -0 "$DISK_GUARDED_PID" 2>/dev/null; do
    avail="$(disk_available_gb)"
    if (( avail < floor )); then
      low=true
      stop_guarded_command
      break
    fi
    # The heartbeat also makes a cancelled deploy notice that its SSH session is gone.
    if (( ++ticks % 6 == 0 )); then echo "[disk] ${avail}GB free, still working..."; fi
    sleep "${DISK_POLL_SECONDS:-5}"
  done
  if [[ -n "$DISK_GUARDED_PID" ]]; then
    wait "$DISK_GUARDED_PID" || rc=$?
    DISK_GUARDED_PID=""
  fi
  if [[ "$low" == true ]]; then
    echo "FATAL: stopped at ${avail}GB free (floor ${floor}GB) before the disk filled up." >&2
    return 1
  fi
  return "$rc"
}
