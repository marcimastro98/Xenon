# What the Linux app put on the system, outside Xenon's folder. Sourced by uninstall.sh,
# which has the helpers (ok, info, warn) and APP_ID, ROOT_DIR, DRY_RUN.

# The .deb/.rpm package, if the app was installed from one.
linux_pkg_kind() {
  if command -v dpkg-query >/dev/null 2>&1 &&
     dpkg-query -W -f='${Status}' xenon 2>/dev/null | grep -q 'install ok installed'; then
    printf 'deb'; return 0
  fi
  if command -v rpm >/dev/null 2>&1 && rpm -q xenon >/dev/null 2>&1; then
    printf 'rpm'; return 0
  fi
  return 1
}

# Fails when the package is still installed. Removing it needs root, and asking for the
# password is honest: the alternative is "uninstalled" with the icon still in the menu.
# With no terminal (the button in Settings) the desktop's own password window asks.
remove_linux_package() { # $1 = deb | rpm
  local cmd ask=''
  case "$1" in
    deb) cmd='apt-get remove -y xenon' ;;
    *)   cmd='rpm -e xenon' ;;
  esac
  if [ "$DRY_RUN" = 1 ]; then info "would remove the $1 package: $cmd"; return 0; fi
  if [ "$(id -u)" != 0 ]; then
    info 'Removing the Xenon package needs administrator rights.'
    if command -v sudo >/dev/null 2>&1 && { sudo -n true >/dev/null 2>&1 || [ -t 0 ]; }; then ask=sudo
    elif command -v pkexec >/dev/null 2>&1; then ask=pkexec
    else ask=false
    fi
  fi
  if ${ask:+"$ask"} sh -c "$cmd" >/dev/null; then ok "removed the $1 package"; return 0; fi
  warn "the package is still installed — remove it with: sudo $cmd"
  if [ -n "${XENON_UNINSTALL_REFUSED:-}" ]; then
    : > "$XENON_UNINSTALL_REFUSED" # the button in Settings waits on this and says it itself
  else
    # From a file manager there is no terminal to read the line above in.
    command -v notify-send >/dev/null 2>&1 && notify-send 'Xenon' "sudo $cmd" >/dev/null 2>&1
  fi
  return 1
}

# The launcher entries that put the icon in the app menu. The package owns the one in
# /usr/share and takes it with it; these are the ones written per-user, by AppImage
# integration or by the app itself, which nothing else would ever remove. Only one that
# starts Xenon: a game or a folder that merely has "xenon" in its name is left alone.
linux_desktop_entries() {
  local dir="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
  [ -d "$dir" ] || return 0
  local entry
  for entry in "$dir"/*.desktop; do
    [ -f "$entry" ] || continue
    { grep -qE -e '^Exec=.*(xenon-native|/Xenon[^/]*\.AppImage)' -e '^Icon=xenon-native' -e "$APP_ID" "$entry" ||
      grep -qF -e "$ROOT_DIR/server/" "$entry"; } 2>/dev/null &&
      printf '%s\n' "$entry"
  done
}
