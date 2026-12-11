#!/bin/sh
# Run before `apt-get update` on a GitHub Ubuntu runner. Some ubuntu-26.04 runners
# (image 20261207) ship an empty ubuntu.sources (actions/runner-images#15501): apt then
# reads only Microsoft's repository and no Ubuntu package can be installed. When the
# runner has no Ubuntu source at all, this writes the standard one back; otherwise it
# changes nothing.
set -eu

SOURCES=/etc/apt/sources.list.d/ubuntu.sources
[ -s "$SOURCES" ] && exit 0
grep -qs '^deb .*ubuntu' /etc/apt/sources.list && exit 0

. /etc/os-release
case "$(dpkg --print-architecture)" in
  amd64|i386) MAIN=http://archive.ubuntu.com/ubuntu; SECURITY=http://security.ubuntu.com/ubuntu ;;
  *) MAIN=http://ports.ubuntu.com/ubuntu-ports; SECURITY=$MAIN ;;
esac

sudo tee "$SOURCES" > /dev/null <<EOF
Types: deb
URIs: $MAIN
Suites: $VERSION_CODENAME $VERSION_CODENAME-updates $VERSION_CODENAME-backports
Components: main restricted universe multiverse
Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg

Types: deb
URIs: $SECURITY
Suites: $VERSION_CODENAME-security
Components: main restricted universe multiverse
Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg
EOF
echo "The runner had no Ubuntu apt source: wrote $SOURCES for $VERSION_CODENAME."
