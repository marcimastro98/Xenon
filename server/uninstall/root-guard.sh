# Which folder uninstall.sh may delete whole. Sourced by it.

# The folder is removed with `rm -rf`, and ROOT_DIR is only "the parent of the
# directory this script sits in". Copied, unpacked loose or run from somewhere
# unexpected, that can be /, the home folder, Downloads, or something that is not
# Xenon at all. Refuse unless it is a real directory that is visibly ours: holding
# Xenon's own package.json, and not one of the folders a person keeps things in.
root_dir_is_removable() { # $1 = dir; echoes the reason and fails when it is not
  local dir="$1" real home name own
  [ -n "$dir" ] || { echo 'the install path is empty'; return 1; }
  real="$(cd "$dir" 2>/dev/null && pwd -P)" || { echo 'the install path cannot be resolved'; return 1; }
  [ -n "$real" ] && [ "$real" != '/' ] || { echo 'the install path is the filesystem root'; return 1; }
  if [ -n "${HOME:-}" ]; then
    home="$(cd "$HOME" 2>/dev/null && pwd -P)"
    if [ -n "$home" ] && { [ "$real" = "$home" ] || [ "$real" = "$(dirname "$home")" ]; }; then
      echo 'the install path is the home folder'; return 1
    fi
    # By their English names, and by the names this desktop gave them. Each is followed to where
    # it really is, as $real was: Downloads can be a link to another disk.
    for name in Desktop Documents Downloads Movies Music Pictures Public Videos DESKTOP DOCUMENTS DOWNLOAD MUSIC PICTURES VIDEOS PUBLICSHARE; do
      case "$name" in
        Desktop|Documents|Downloads|Movies|Music|Pictures|Public|Videos) own="$home/$name" ;;
        *) own="$(command -v xdg-user-dir >/dev/null 2>&1 && xdg-user-dir "$name")" ;;
      esac
      own="$([ -n "$own" ] && cd "$own" 2>/dev/null && pwd -P)"
      [ "$real" = "$own" ] && { echo 'the install path is one of your own folders'; return 1; }
    done
  fi
  [ -f "$real/package.json" ] && [ -f "$real/server/server.js" ] \
    && grep -q '"name"[[:space:]]*:[[:space:]]*"xenon-edge-widget"' "$real/package.json" 2>/dev/null \
    || { echo "no Xenon package.json in it"; return 1; }
  return 0
}
