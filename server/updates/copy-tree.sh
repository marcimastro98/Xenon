# shellcheck shell=bash
# copy_tree, loaded by update-apply.sh: copies the tree $1 into $2, merging, so
# nothing already in $2 is deleted. The rest are rsync --exclude patterns.
# rsync where there is one. A Linux without it (a minimal Arch, for one) copies
# with find and tar; there every update used to stop at its backup and roll back.
# find picks the files because it reads a pattern the same way everywhere, which
# tar's own --exclude does not: a name alone is that folder at any depth, a
# leading / the top of the tree only, any other path that path wherever it ends
# (rsync's meaning; a trailing / means a folder).
copy_tree() { # $1 = from, $2 = into, then the patterns to leave out
  local from="$1" into="$2" p
  shift 2
  local skip=()
  if command -v rsync >/dev/null 2>&1; then
    for p in "$@"; do skip+=(--exclude "$p"); done
    rsync -a ${skip[@]+"${skip[@]}"} "$from"/ "$into"/
    return
  fi
  for p in "$@"; do
    p="${p%/}"
    [ "${#skip[@]}" -eq 0 ] || skip+=(-o)
    case "$p" in
      /*)  skip+=(-path ".$p") ;;
      */*) skip+=(-path "./$p" -o -path "*/$p") ;;
      *)   skip+=(-name "$p") ;;
    esac
  done
  if [ "${#skip[@]}" -eq 0 ]; then skip=(-false); fi
  (cd "$from" && find . -mindepth 1 \( -type d \( "${skip[@]}" \) \) -prune -o -print |
    tar -cf - --no-recursion -T -) | (cd "$into" && tar -xpf -)
}
