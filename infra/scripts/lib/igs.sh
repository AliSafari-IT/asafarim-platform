#!/usr/bin/env bash
# igs-pharma.be staging (#822): helpers for igs-deploy.sh, sourced (not executed).
# Tests: infra/igs/igs-deploy.test.mjs.
#
#   igs_require_sha <sha>           a FULL 40-character commit SHA, or fail
#   igs_env_value <file> <key>      one KEY=value from a dotenv file (no `source`:
#                                   values may contain $ or quotes)
#   igs_allowlist <raw>             validate IGS_PLATFORM_ALLOW_IPS (IPv4/IPv6 CIDRs,
#                                   comma- or space-separated); prints them space-separated.
#                                   Empty or unset: prints nothing (no IP filter, the default)
#   igs_render_site <template> <allowlist> <out>
#                                   the site file: the allowlist variant with the CIDRs
#                                   filled in, or (empty allowlist) the open variant
#   igs_platform_open_ready <sha>   the igs-pharma-platform image of that SHA has the staff
#                                   sign-in hardening the open back-office relies on
#   igs_app_env <full> <out>        the apps' env: the env file without its IGS_*
#                                   keys (deploy-only: the migrator's connection, the
#                                   Postgres password and the allowlist never reach an app)
#                                   and without DATABASE_URL / DATABASE_MIGRATE_URL: the
#                                   compose file sets each service's connection (#841)
#   igs_db_logins <env file>        check the three database connections (#841): the
#                                   apps' and the worker's log in as their own users, never
#                                   as the migrator, and all use host igs-postgres (the
#                                   name the database certificate is issued for)
#   igs_running_tag                 the image tag (full igs-pharma SHA) igs-worker runs now
#   igs_publish_live <rendered>     BEFORE the edge cutover only: install the site file
#                                   for the Caddy that owns 443 today (asafarim-com's),
#                                   validate → swap → reload → verify, restore on failure
#
# Expects REPO_DIR (the asafarim-com checkout) for igs_publish_live.

IGS_ALLOWLIST_TOKEN='{$IGS_PLATFORM_ALLOW_IPS}'

igs_require_sha() {
  local sha="${1:-}"
  if [[ ! "$sha" =~ ^[0-9a-f]{40}$ ]]; then
    echo "igs: '${sha}' is not a full 40-character commit SHA. The igs-pharma images are tagged with the full SHA of an igs-pharma main commit (no short SHAs, no 'latest')." >&2
    return 2
  fi
}

igs_env_value() {
  local file="$1" key="$2" line value
  line="$(grep -E "^${key}=" "$file" | tail -n 1)" || return 1
  value="${line#*=}"
  # Strip one pair of surrounding quotes, as dotenv does.
  if [[ "$value" =~ ^\"(.*)\"$ || "$value" =~ ^\'(.*)\'$ ]]; then value="${BASH_REMATCH[1]}"; fi
  printf '%s' "$value"
}

_igs_valid_v4() {
  local cidr="$1" ip prefix o
  [[ "$cidr" =~ ^([0-9]{1,3}(\.[0-9]{1,3}){3})/([0-9]{1,2})$ ]] || return 1
  ip="${BASH_REMATCH[1]}"
  prefix="${BASH_REMATCH[3]}"
  ((10#$prefix >= 1 && 10#$prefix <= 32)) || return 1
  for o in ${ip//./ }; do ((10#$o <= 255)) || return 1; done
}

_igs_valid_v6() {
  local cidr="$1" prefix
  [[ "$cidr" =~ ^([0-9A-Fa-f:]+)/([0-9]{1,3})$ ]] || return 1
  [[ "${BASH_REMATCH[1]}" == *:* ]] || return 1
  prefix="${BASH_REMATCH[2]}"
  ((10#$prefix >= 1 && 10#$prefix <= 128))
}

igs_allowlist() {
  local raw="${1:-}" entry valid=()
  raw="${raw//,/ }"
  for entry in $raw; do
    if _igs_valid_v4 "$entry" || _igs_valid_v6 "$entry"; then
      valid+=("$entry")
    else
      # Never echo the value back: this runs in deploy logs.
      echo "igs: IGS_PLATFORM_ALLOW_IPS has an entry that is not an IPv4 or IPv6 CIDR with a prefix of /1 or more (e.g. 203.0.113.7/32, 2001:db8:1::/64). A /0 would allow everyone." >&2
      return 1
    fi
  done
  # Nothing set (empty, unset, only separators): no IP filter. The back-office is then open to
  # every network and its staff sign-in protects it; igs-deploy.sh checks that the platform image
  # has that hardening (igs_platform_open_ready).
  printf '%s' "${valid[*]}"
}

# The template marks the back-office's two variants with `# igs:<variant>:begin|end` lines;
# igs_render_site keeps the allowlist variant (with the CIDRs filled in) when there is an
# allowlist, the open variant when there is none, and drops the marker lines.
igs_render_site() {
  local template="$1" allowlist="$2" out="$3" text line variant edge section="" drop
  local lines=()
  text="$(<"$template")"
  if [[ "$text" != *"$IGS_ALLOWLIST_TOKEN"* ]]; then
    echo "igs: ${template} has no ${IGS_ALLOWLIST_TOKEN} placeholder." >&2
    return 1
  fi
  for variant in allowlist open; do
    for edge in begin end; do
      if [[ "$(grep -cE "^[[:space:]]*# igs:${variant}:${edge}$" "$template")" != 1 ]]; then
        echo "igs: ${template} needs exactly one '# igs:${variant}:${edge}' line." >&2
        return 1
      fi
    done
  done
  if [[ -n "$allowlist" ]]; then drop=open; else drop=allowlist; fi
  while IFS= read -r line || [[ -n "$line" ]]; do
    if [[ "$line" =~ ^[[:space:]]*#\ igs:(allowlist|open):(begin|end)$ ]]; then
      if [[ "${BASH_REMATCH[2]}" == begin ]]; then section="${BASH_REMATCH[1]}"; else section=""; fi
      continue
    fi
    if [[ "$line" == *"$IGS_ALLOWLIST_TOKEN"* && "$section" != allowlist ]]; then
      echo "igs: ${template} has ${IGS_ALLOWLIST_TOKEN} outside the allowlist variant." >&2
      return 1
    fi
    [[ "$section" == "$drop" ]] && continue
    lines+=("${line//"$IGS_ALLOWLIST_TOKEN"/$allowlist}")
  done <"$template"
  printf '%s\n' "${lines[@]}" >"$out"
}

# What the open back-office relies on (igs-pharma d4a1eb8, "staff auth safe on the open
# internet"), as it appears in the platform's server bundle: the staff instance refusing
# non-staff sessions ("STAFF_ONLY") and its per-IP rate-limit rules ("/sign-in/*"). Neither
# string exists in igs-pharma, nor in its dependencies, before that commit. If igs-pharma
# renames them, update these: the deploy fails closed (refuses the open variant) until then.
IGS_PLATFORM_IMAGE="ghcr.io/alisafari-it/igs-pharma-platform"
IGS_OPEN_PLATFORM_MARKERS=('"STAFF_ONLY"' '"/sign-in/*"')

igs_platform_open_ready() {
  local sha="$1" image marker
  igs_require_sha "$sha" || return 2
  image="${IGS_PLATFORM_IMAGE}:${sha}"
  for marker in "${IGS_OPEN_PLATFORM_MARKERS[@]}"; do
    if ! docker run --rm --network none --entrypoint grep "$image" \
        -rqF -- "$marker" /app/apps/platform/.next/server; then
      echo "igs: IGS_PLATFORM_ALLOW_IPS is empty, so platform.igs-pharma.be would be open to every network, but ${image##*/} does not have the staff sign-in hardening that requires (igs-pharma d4a1eb8: per-IP rate limits, staff-only sessions). Deploy that igs-pharma commit or a later one, or set IGS_PLATFORM_ALLOW_IPS." >&2
      return 1
    fi
  done
}

igs_app_env() {
  local full="$1" out="$2"
  (umask 077 && grep -Ev '^[[:space:]]*(IGS_[A-Z0-9_]*|DATABASE_URL|DATABASE_MIGRATE_URL)=' "$full" >"$out" || true)
}

# The user and the host of a postgres:// connection string (never the password).
_igs_dsn_part() { # <dsn> user|host
  local dsn="$1" rest auth
  [[ "$dsn" =~ ^postgres(ql)?://([^/?#]*) ]] || return 1
  rest="${BASH_REMATCH[2]}"
  if [[ "$rest" == *@* ]]; then auth="${rest%@*}"; rest="${rest##*@}"; else auth=""; fi
  case "$2" in
    user) printf '%s' "${auth%%:*}" ;;
    host) rest="${rest%:*}"; printf '%s' "$rest" ;;
  esac
}

igs_db_logins() {
  local file="$1" key dsn user host migrator="" failed=0
  declare -A users=()
  for key in IGS_MIGRATOR_DATABASE_URL IGS_APP_DATABASE_URL IGS_WORKER_DATABASE_URL; do
    dsn="$(igs_env_value "$file" "$key" || true)"
    user="$(_igs_dsn_part "$dsn" user || true)"
    host="$(_igs_dsn_part "$dsn" host || true)"
    # Never echo a connection string: it carries a password.
    if [[ -z "$user" ]]; then
      echo "igs: ${key} is not a postgres:// connection string with a user." >&2
      failed=1
      continue
    fi
    if [[ "$host" != igs-postgres ]]; then
      echo "igs: ${key} must use host igs-postgres (the name the database certificate is issued for), not '${host}'." >&2
      failed=1
    fi
    users[$key]="$user"
  done
  ((failed == 0)) || return 1
  migrator="${users[IGS_MIGRATOR_DATABASE_URL]}"
  for key in IGS_APP_DATABASE_URL IGS_WORKER_DATABASE_URL; do
    if [[ "${users[$key]}" == "$migrator" ]]; then
      echo "igs: ${key} logs in as '${migrator}', the migrator (owner). Use its own login (igs_app_login / igs_worker_login, infra/scripts/igs-db-roles.sh)." >&2
      failed=1
    fi
  done
  if [[ "${users[IGS_APP_DATABASE_URL]}" == "${users[IGS_WORKER_DATABASE_URL]}" ]]; then
    echo "igs: IGS_APP_DATABASE_URL and IGS_WORKER_DATABASE_URL log in as the same user; the worker has its own login (igs_worker_login)." >&2
    failed=1
  fi
  return "$failed"
}

igs_running_tag() {
  local id image
  id="$(docker compose -p igs ps -q igs-worker 2>/dev/null | head -n 1)"
  [[ -n "$id" ]] || { echo "igs: igs-worker is not running; deploy first (infra/scripts/igs-deploy.sh <sha>)." >&2; return 1; }
  image="$(docker inspect -f '{{.Config.Image}}' "$id")" || return 1
  igs_require_sha "${image##*:}" >/dev/null 2>&1 || { echo "igs: igs-worker runs '${image}', not a full-SHA tag." >&2; return 1; }
  printf '%s' "${image##*:}"
}

igs_publish_live() {
  live_publish_site "$1" igs-pharma igs
}

# live_publish_site <file> <name> <log-tag>: install <file> as the live Caddy's sites.local/<name>.caddy (before the
# edge cutover). Used by igs-deploy.sh (igs-pharma) and testora-qa-deploy.sh (testora-qa).
live_publish_site() {
  local rendered="$1" name="$2" tag="$3" live_id image dir candidate dest prev had_prev=false host_sum live_sum
  dir="${REPO_DIR}/infra/caddy"
  dest="${dir}/sites.local/${name}.caddy"
  prev="${dest}.prev"
  live_id="$(docker ps -q --filter label=com.docker.compose.project=asafarim-com --filter label=com.docker.compose.service=caddy | head -n 1)"
  if [[ -z "$live_id" ]]; then
    echo "${tag}: no running asafarim-com Caddy and no edge container: nothing serves 443." >&2
    return 1
  fi
  if ! docker inspect -f '{{range $name, $_ := .NetworkSettings.Networks}}{{$name}} {{end}}' "$live_id" | grep -qw edge_net; then
    echo "${tag}: the live Caddy is not on edge_net, so it can't reach the stack's services. Once, with no restart:" >&2
    echo "  docker network connect edge_net ${live_id:0:12}" >&2
    return 1
  fi

  (
    exec 9>"${REPO_DIR}/.igs-live-site.lock"
    flock -w 300 9 || { echo "${tag}: live site lock busy" >&2; exit 75; }

    # 1. Validate the WHOLE live config with our file in, with the live Caddy's image.
    candidate="$(mktemp -d)"
    trap 'rm -rf "$candidate"' EXIT
    cp -R "${dir}/." "$candidate/"
    mkdir -p "$candidate/sites.local"
    cp "$rendered" "$candidate/sites.local/${name}.caddy"
    image="$(docker inspect -f '{{.Config.Image}}' "$live_id")"
    if ! docker run --rm -v "$candidate:/etc/caddy:ro" "$image" \
        caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >"$candidate.log" 2>&1; then
      echo "${tag}: the site file is invalid with the live Caddy config; live config untouched." >&2
      tail -n 20 "$candidate.log" >&2 || true
      rm -f "$candidate.log"
      exit 1
    fi
    rm -f "$candidate.log"

    # 2. Swap atomically, keeping the previous file.
    mkdir -p "${dir}/sites.local"
    if [[ -f "$dest" ]]; then cp -p "$dest" "$prev"; had_prev=true; fi
    cp "$rendered" "${dest}.next"
    mv -f "${dest}.next" "$dest"

    restore() {
      echo "${tag}: $1; restoring the previous live site file." >&2
      if [[ "$had_prev" == true ]]; then mv -f "$prev" "$dest"; else rm -f "$dest"; fi
      docker exec "$live_id" caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile ||
        echo "${tag}: reload after the restore failed too; the live Caddy keeps its last loaded config. Investigate now." >&2
      exit 1
    }

    # 3. Graceful reload, then prove the running Caddy reads this exact file.
    docker exec "$live_id" caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile || restore "caddy reload failed"
    host_sum="$(sha256sum "$dest" | awk '{print $1}')"
    live_sum="$(docker exec "$live_id" sha256sum "/etc/caddy/sites.local/${name}.caddy" | awk '{print $1}' || true)"
    [[ "$host_sum" == "$live_sum" ]] || restore "the live Caddy does not see the new file"
    echo "${tag}: live Caddy serves sites.local/${name}.caddy (sha256 ${host_sum:0:16})"
  )
}
