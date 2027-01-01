# What happens to Xenon's own folder: removed, trimmed to the person's data, or left as it
# is. Sourced by uninstall.sh, which has the helpers (step, ok, info, warn), root-guard.sh
# and ROOT_DIR, DATA_DIR, KEEP_DATA, KEEP_FILES, DRY_RUN.

# The app puts its engine there itself and says so (engine_install/posix.rs). Anything else
# is a folder the person downloaded, which keeping the data leaves as it was.
engine_from_app() {
  grep -q '"engine"[[:space:]]*:[[:space:]]*"carried"' "$DATA_DIR/install-mode.json" 2>/dev/null
}

# Sets ROOT_FATE (remove | trim | keep) and ROOT_SKIP, before anything is touched.
decide_install_folder() {
  ROOT_FATE=remove
  ROOT_SKIP=''
  if [ "$KEEP_DATA" = 1 ]; then
    if engine_from_app; then ROOT_FATE=trim; else ROOT_FATE=keep; fi
  fi
  [ "$KEEP_FILES" = 1 ] && ROOT_FATE=keep
  [ "$ROOT_FATE" = keep ] && return 0
  # A git checkout is somebody's working copy, not an install: it holds their
  # branches, their unpushed commits and whatever else they keep next to it. A
  # release download has no .git, so this costs a real user nothing.
  if [ -e "$ROOT_DIR/.git" ]; then
    ROOT_FATE=keep
    ROOT_SKIP='kept: this is a git checkout, not an install'
  elif ! ROOT_UNSAFE="$(root_dir_is_removable "$ROOT_DIR")"; then
    ROOT_FATE=keep
    ROOT_SKIP="kept: refusing to delete it ($ROOT_UNSAFE)"
  fi
}

install_folder_summary() {
  case "$ROOT_FATE" in
    remove) info "Install folder : WILL BE DELETED ($ROOT_DIR)" ;;
    trim)   info "Install folder : the program is deleted, server/data stays ($ROOT_DIR)" ;;
    *)      info "Install folder : ${ROOT_SKIP:-kept} ($ROOT_DIR)" ;;
  esac
}

# Leaves server/data, which is all a reinstall reads. -H: the folder itself may be a link
# to another disk; a link found inside it is removed, never followed.
keep_only_data() { # $1 = the install folder
  local left=0
  find -H "$1" -mindepth 1 -maxdepth 1 ! -name server -exec rm -rf {} + 2>/dev/null || left=1
  find -H "$1/server" -mindepth 1 -maxdepth 1 ! -name data -exec rm -rf {} + 2>/dev/null || left=1
  return "$left"
}

# This script lives inside the folder it is deleting. Unlinking an open file is legal
# here — unlike on Windows — but the shell is still reading from it and the user's own
# working directory is inside it, so the delete is handed to a detached copy that waits
# for this process to exit first and then removes itself.
delete_install_folder() {
  local self_del
  self_del="$(mktemp -t xenon-selfdelete.XXXXXX 2>/dev/null)"
  if [ -z "$self_del" ]; then
    warn "could not schedule the folder delete — remove it by hand: $ROOT_DIR"
    return 1
  fi
  {
    printf '#!/bin/bash\n'
    printf 'target=%q\n' "$ROOT_DIR"
    printf 'self=%q\n'   "$self_del"
    printf 'parent=%d\n' "$$"
    cat <<'SELFDEL'
# Wait for the uninstaller to exit (bounded: never outlive a stuck parent).
waited=0
while kill -0 "$parent" 2>/dev/null && [ "$waited" -lt 60 ]; do
  sleep 1
  waited=$((waited + 1))
done
# Last guard, in the copy that actually runs rm -rf: never / or an empty path.
case "$target" in ''|/|//*) rm -f "$self"; exit 1 ;; esac
attempt=0
while [ -d "$target" ] && [ "$attempt" -lt 15 ]; do
  rm -rf "$target" 2>/dev/null
  [ -d "$target" ] || break
  sleep 2
  attempt=$((attempt + 1))
done
rm -f "$self"
SELFDEL
  } > "$self_del"
  chmod +x "$self_del" 2>/dev/null
  nohup bash "$self_del" >/dev/null 2>&1 &
  ok "the install folder will be removed once this window closes ($ROOT_DIR)"
}

apply_install_folder() {
  case "$ROOT_FATE" in
    remove) step 'Removing the install folder' ;;
    trim)   step 'Removing the program, keeping your data' ;;
    *)
      [ -n "$ROOT_SKIP" ] || return 0
      step 'Keeping the install folder'
      info "$ROOT_DIR — $ROOT_SKIP"
      info 'Delete it yourself when you no longer want it.'
      return 0 ;;
  esac
  if [ "$DRY_RUN" = 1 ]; then
    info "would remove: $ROOT_DIR$([ "$ROOT_FATE" = trim ] && printf ', except server/data')"
    return 0
  fi
  # Re-checked right before deleting: the tree may have changed since the decision.
  if ! ROOT_UNSAFE="$(root_dir_is_removable "$ROOT_DIR")"; then
    warn "not removing $ROOT_DIR: $ROOT_UNSAFE"
  elif [ "$ROOT_FATE" = remove ]; then
    delete_install_folder
  elif keep_only_data "$ROOT_DIR"; then
    ok "removed the program from $ROOT_DIR"
  else
    warn "some of the program could not be removed: $ROOT_DIR"
  fi
}
