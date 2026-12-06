# shellcheck shell=bash
# The dependency step of update-apply.sh, loaded by it: node_modules set aside, npm
# install, and the one thing npm's skipped scripts did for us. Uses the applier's
# NPM_BIN, NODE_BIN, NM, NM_BAK, NM_BAK_ACTIVE, LOG and log.

# The old node_modules goes aside by RENAME: instant, and a failed install is undone
# exactly by renaming it back, with no npm or network. If the rename is blocked, npm
# installs in place and the rollback reconciles against the restored lockfile.
set_aside_node_modules() {
  [ -d "$NM" ] || return 0
  if mv "$NM" "$NM_BAK" 2>/dev/null; then
    NM_BAK_ACTIVE=1
    log 'node_modules snapshotted (renamed aside)'
  else
    log 'node_modules rename blocked; installing in place'
  fi
}

# --ignore-scripts, as update-apply.ps1 and the app's engine bundle do: msedge-tts's
# preinstall (`npx only-allow pnpm`) needs an npx on PATH, and an install that runs on
# the Node the app carries has none (SteamOS, a Mac without Homebrew's Node). npm then
# failed every update here, rolled back, and said only "dependency installation failed"
# (Discord, Dec 2026). Our own postinstall, the one script needed, runs after it.
npm_install_deps() { # $1 = the install root, $2 = a file for npm's output
  local status
  ( cd "$1" && "$NPM_BIN" install --ignore-scripts --no-audit --no-fund ) > "$2" 2>&1
  status=$?
  cat "$2" >> "$LOG" 2>/dev/null
  [ "$status" = 0 ] || return "$status"
  log 'npm install done'
  if [ -f "$1/tools/link-shared.mjs" ] && [ -n "$NODE_BIN" ]; then
    ( cd "$1" && "$NODE_BIN" tools/link-shared.mjs ) >> "$LOG" 2>&1
    log "shared links restored (exit $?)"
  fi
}

# The line of a failed npm install that tells its cause, for the dashboard: the first error
# line in words ("FetchError: request to … failed", "sh: npx: command not found"), past npm's
# fields (code 127, errno, path, where its log is); the first error line when all are fields;
# the last line when npm printed no error line at all. At most 200 characters.
npm_detail() { # $1 = file holding npm's output
  local errors line
  errors="$(grep -E '^npm (ERR!|error) ' "$1" | sed -E 's/^npm (ERR!|error) +//')"
  line="$(printf '%s\n' "$errors" | grep -v -E '^(code|errno|syscall|path|type|signal) |^command( failed$| )|^A complete log |^[[:space:]]*$|^[{}]' | head -n 1)"
  [ -n "$line" ] || line="$(printf '%s\n' "$errors" | head -n 1)"
  [ -n "$line" ] || line="$(grep -v '^[[:space:]]*$' "$1" | tail -n 1)"
  printf '%s' "${line:0:200}"
}
