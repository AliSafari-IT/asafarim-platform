# shellcheck shell=bash
# One env file per isolated app, holding only the variables it may read (infra/app-env/README.md).

# write_app_env ENV_FILE ALLOW_FILE OUT_FILE
# Copies the allowed entries unchanged, multi-line quoted values included, and prints the names left out.
write_app_env() {
  local env_file="$1" allow_file="$2" out_file="$3"
  (
    umask 077
    awk -v out="${out_file}.tmp" '
      function allowed(name,   i) {
        if (name in exact) return 1
        for (i = 1; i <= prefixes; i++) if (index(name, prefix[i]) == 1) return 1
        return 0
      }
      # Does the quoted value that starts with q still lack its closing quote after this text?
      function unclosed(text, q,   i, c) {
        for (i = 1; i <= length(text); i++) {
          c = substr(text, i, 1)
          if (c == "\\" && q == "\"") { i++; continue }
          if (c == q) return 0
        }
        return 1
      }
      BEGIN { printf "" > out }
      { sub(/\r$/, "") }
      FNR == NR {
        sub(/#.*/, ""); gsub(/[ \t]/, "")
        if ($0 == "") next
        if ($0 ~ /\*$/) prefix[++prefixes] = substr($0, 1, length($0) - 1)
        else exact[$0] = 1
        next
      }
      open != "" { if (keep) print > out; if (!unclosed($0, open)) open = ""; next }
      /^[ \t]*(export[ \t]+)?[A-Za-z_][A-Za-z0-9_]*[ \t]*=/ {
        name = $0; sub(/^[ \t]*(export[ \t]+)?/, "", name); sub(/[ \t]*=.*/, "", name)
        value = $0; sub(/^[^=]*=[ \t]*/, "", value)
        keep = allowed(name)
        if (keep) print > out
        else if (!(name in seen)) { seen[name] = 1; print name }
        first = substr(value, 1, 1)
        if ((first == "\"" || first == "\047") && unclosed(substr(value, 2), first)) open = first
      }
    ' "${allow_file}" "${env_file}" || exit 1
    mv -f -- "${out_file}.tmp" "${out_file}"
  )
}

# write_all_app_envs REPO_ROOT: .env.production → .env.production.<app> for every infra/app-env/<app>.allow
write_all_app_envs() {
  local root="$1" allow_file app withheld
  for allow_file in "${root}"/infra/app-env/*.allow; do
    app="$(basename "${allow_file}" .allow)"
    withheld="$(write_app_env "${root}/.env.production" "${allow_file}" "${root}/.env.production.${app}")" || return 1
    echo "  ${app} does not receive: $(tr '\n' ' ' <<<"${withheld}")"
  done
}
