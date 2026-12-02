# shellcheck shell=bash
# Sourced by install.sh; the twin of other-install.ps1. Run from a second folder
# - an archive unpacked into Downloads, a copy of the code from GitHub - the
# installer used to point the login service at that copy and start it with an
# empty data folder, so settings, widgets and Bit looked gone while they sat
# untouched in the other folder (reported on Discord, Dec 2026). This finds that
# other Xenon before anything is installed and asks which one to use.

# server/data/settings.json is written by the engine on its first run, so a
# folder that has one is a Xenon somebody has been using.
xenon_has_data() { [ -f "$1/server/data/settings.json" ]; }

# Every folder that may hold the Xenon this machine already runs, one per line:
# where the login service points, and the folder the app installs into.
xenon_install_candidates() {
  if [ "$XENON_OS" = 'macos' ]; then
    local support="$HOME/Library/Application Support/Xenon"
    [ -f "$support/backend.json" ] && sed -n 's/^ *"root": *"\(.*\)" *$/\1/p' "$support/backend.json"
    [ -f "$PLIST" ] && sed -n 's/^ *<string>\(.*\)\/server\/server\.js<\/string> *$/\1/p' "$PLIST"
    printf '%s\n' "$support"
  else
    [ -f "$UNIT" ] && sed -n 's/^WorkingDirectory=//p' "$UNIT"
    [ -f "$AUTOSTART" ] && sed -n 's/^Path=//p' "$AUTOSTART"
    printf '%s\n' "${XDG_DATA_HOME:-$HOME/.local/share}/Xenon"
  fi
}

# Reads candidate folders on stdin and prints the first other one with the
# person's Xenon in it. Nothing when the folder being installed has data of its
# own: run again in a folder already in use, this is a repair of that Xenon. A
# git checkout is never offered as a place to copy files into.
find_other_xenon_install() {
  xenon_has_data "$1" && return 1
  local here dir candidate
  here="$(cd "$1" 2>/dev/null && pwd -P)" || return 1
  while IFS= read -r candidate || [ -n "$candidate" ]; do
    [ -n "$candidate" ] && [ -d "$candidate" ] || continue
    dir="$(cd "$candidate" 2>/dev/null && pwd -P)" || continue
    [ "$dir" = "$here" ] && continue
    [ -f "$dir/server/server.js" ] || continue
    [ -e "$dir/.git" ] && continue
    if xenon_has_data "$dir"; then printf '%s\n' "$dir"; return 0; fi
  done
  return 1
}

# Copies folder $1 into $2. node_modules (rebuilt there) and .git stay behind,
# and so does server/data whenever $2 already has one, so the data of the Xenon
# copied into is never overwritten - by rsync or by the tar used without it.
copy_xenon_tree() {
  local from="$1" to="$2"
  local rsync_skip=(--exclude=node_modules/ --exclude=/.git/)
  local tar_skip=(--exclude=./node_modules --exclude=./.git)
  if [ -d "$to/server/data" ]; then
    rsync_skip+=(--exclude=/server/data/)
    tar_skip+=(--exclude=./server/data)
  fi
  if command -v rsync >/dev/null 2>&1; then
    rsync -a "${rsync_skip[@]}" "$from"/ "$to"/
  else
    (cd "$from" && tar -cf - "${tar_skip[@]}" .) | (cd "$to" && tar -xf -)
  fi
}

# Copies this Xenon into $1 and carries on the install from there. Never returns.
continue_install_in() {
  local dest="$1"
  local again='Unpack the Xenon archive into a folder of your own and run install.sh from there.'
  mkdir -p "$dest" || fail "Could not create $dest. $again"
  copy_xenon_tree "$ROOT_DIR" "$dest" || fail "Copying Xenon into $dest failed. $again"
  [ -f "$dest/server/install.sh" ] || fail "The copy to $dest is incomplete. $again"
  step 'Continuing the installation from there…'
  # No "$@": install.sh takes no arguments, and bash 3.2 (macOS /bin/bash)
  # errors on "$@" under `set -u` when there are none.
  exec bash "$dest/server/install.sh"
}

# 0 = update the Xenon in $1 with this version, 1 = carry on here, empty.
# Without a terminal to ask in (the app's bootstrap) it says so and carries on.
ask_about_other_install() {
  printf '\n  You already have Xenon, with your settings, widgets and Bit, in:\n    %s\n' "$1"
  printf '  This folder starts empty, and would take over from that one.\n'
  if [ ! -t 0 ]; then
    warn 'Carrying on here. Your other Xenon keeps its data in its own folder.'
    return 1
  fi
  printf '\n  [1] Update that Xenon   Installs this version there. Everything you made stays.\n'
  printf '  [2] Start fresh here    A separate Xenon with nothing in it. The other one\n'
  printf '                          keeps its data in its own folder.\n\n'
  local choice=''
  printf '  Enter 1 or 2 (default 1): '
  read -r choice || choice=''
  [ "$choice" != '2' ]
}

check_other_install() {
  local other
  other="$(xenon_install_candidates | find_other_xenon_install "$ROOT_DIR")" || return 0
  ask_about_other_install "$other" || return 0
  printf '  When this finishes you can delete this folder: %s\n' "$ROOT_DIR"
  step "Copying Xenon to: $other"
  continue_install_in "$other"
}
