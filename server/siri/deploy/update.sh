#!/usr/bin/env bash
# Fetch the trusted staging branch, test a new release, then switch atomically.
# Run as the dedicated unprivileged service user, never as root.
set -Eeuo pipefail
umask 077
[[ $(id -u) != 0 ]] || { echo "Refusing root"; exit 1; }
BASE="$HOME/.local/share/ka-siri"
REPO="https://github.com/gilmilberg1/kiryat-ata-bus-concept.git"
BRANCH="siri/staging-infrastructure"
mkdir -p "$BASE/releases"
exec 9>"$BASE/update.lock"
flock -n 9 || exit 0
if [[ ! -d "$BASE/repo.git" ]]; then
  git init --bare "$BASE/repo.git"
fi
git --git-dir="$BASE/repo.git" fetch --no-tags "$REPO" "refs/heads/$BRANCH"
sha=$(git --git-dir="$BASE/repo.git" rev-parse FETCH_HEAD)
old=$(readlink "$BASE/current" || true)
[[ "$old" != "$BASE/releases/$sha" ]] || exit 0
if [[ -n "$old" ]]; then
  # Never silently deploy a branch rewind or force-push.
  git --git-dir="$BASE/repo.git" merge-base --is-ancestor "$(basename "$old")" "$sha"
fi
candidate="$BASE/releases/$sha"
if [[ ! -d "$candidate" ]]; then
  tmp=$(mktemp -d "$BASE/releases/.candidate.XXXXXX")
  trap 'rm -rf -- "$tmp"' EXIT
  git --git-dir="$BASE/repo.git" archive "$sha" | tar -x -C "$tmp"
  printf '%s\n' "$sha" > "$tmp/.release-sha"
  # The service credential file is not loaded during offline tests.
  (cd "$tmp/server/siri" && env -u SIRI_KEY -u SIRI_ENDPOINT -u SIRI_AUTHORIZED python3 -m unittest -v)
  mv "$tmp" "$candidate"
  trap - EXIT
fi
switch_to() {
  ln -s "$1" "$BASE/.next.$$"
  mv -Tf "$BASE/.next.$$" "$BASE/current"
}
switch_to "$candidate"
if systemctl --user restart ka-siri.service; then
  # Check actual release identity, not just an open socket.
  for i in {1..12}; do
    if python3 - "$sha" <<'PY'
import json, sys, urllib.request
try:
    with urllib.request.urlopen("http://127.0.0.1:8766/health", timeout=2) as response:
        assert json.load(response)["version"] == sys.argv[1]
except Exception:
    sys.exit(1)
PY
    then
      echo "Release healthy: $sha"
      exit 0
    fi
    sleep 2
  done
fi
echo "Release failed; restoring previous version" >&2
if [[ -n "$old" ]]; then
  switch_to "$old"
  systemctl --user restart ka-siri.service
else
  systemctl --user stop ka-siri.service || true
  rm -f "$BASE/current"
fi
exit 1
