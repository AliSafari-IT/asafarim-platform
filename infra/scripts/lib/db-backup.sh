# shellcheck shell=bash
# Encrypted copy of the platform database, taken by vps-deploy.sh right before
# its migrations (#494) — sourced, not executed. How to restore: infra/db-backup/README.md.
#
#   backup_platform_db <dir>   pg_dump | age → <dir>/platform-<UTC time>.dump.age, read back in
#                              full, then old copies removed. Sets DB_BACKUP_FILE. Non-zero if
#                              anything failed; older copies are then left alone.
#
# Needs the COMPOSE array, a running `postgres` service, and .age/key.pub and .age/key.txt.
# Never prints sizes or contents: the deploy log is public.

DB_BACKUP_KEEP_NEWEST="${DB_BACKUP_KEEP_NEWEST:-5}"
DB_BACKUP_KEEP_DAYS="${DB_BACKUP_KEEP_DAYS:-7}"
DB_BACKUP_TIMEOUT="${DB_BACKUP_TIMEOUT:-900}"

# File names on stdin; prints those to delete: all but the newest few, and the
# newest one of each of the last days that have any. Other names are never printed.
db_backup_expired() {
  { grep -xE 'platform-[0-9]{8}T[0-9]{6}Z\.dump\.age' || true; } | LC_ALL=C sort -r |
    awk -v newest="$DB_BACKUP_KEEP_NEWEST" -v days="$DB_BACKUP_KEEP_DAYS" '{
      day = substr($0, 10, 8)
      first = !(day in seen)
      if (first) { seen[day] = 1; count++ }
      if (NR <= newest || (first && count <= days)) next
      print
    }'
}

backup_platform_db() {
  local dir="$1" file old
  DB_BACKUP_FILE=""
  mkdir -p "$dir" && chmod 700 "$dir" || return 1
  # Left by a cancelled deploy; the deploy lock means nobody is still writing it.
  rm -f -- "$dir"/platform-*.partial
  file="${dir}/platform-$(date -u +%Y%m%dT%H%M%SZ).dump.age"

  # shellcheck disable=SC2016 # expanded inside the container, not here
  if ! (
    set -o pipefail
    umask 077
    timeout -k 10 "$DB_BACKUP_TIMEOUT" "${COMPOSE[@]}" exec -T postgres \
      sh -c 'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' </dev/null |
      age -R .age/key.pub -o "${file}.partial"
  ); then
    echo "Database backup: the dump failed." >&2
    rm -f -- "${file}.partial"
    return 1
  fi

  # Decrypt and read the whole archive, so a copy that can't be restored is found now.
  if ! (
    set -o pipefail
    age -d -i .age/key.txt "${file}.partial" |
      timeout -k 10 "$DB_BACKUP_TIMEOUT" "${COMPOSE[@]}" exec -T postgres pg_restore -f /dev/null
  ); then
    echo "Database backup: the copy could not be read back." >&2
    rm -f -- "${file}.partial"
    return 1
  fi

  mv -- "${file}.partial" "$file" || return 1
  # shellcheck disable=SC2034 # read by vps-deploy.sh
  DB_BACKUP_FILE="$file"

  while IFS= read -r old; do
    rm -f -- "${dir}/${old}"
  done < <(find "$dir" -maxdepth 1 -type f -printf '%f\n' | db_backup_expired)
}
