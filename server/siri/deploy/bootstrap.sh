#!/usr/bin/env bash
# One-time VM bootstrap. No cloud resources, firewall changes or paid services.
# Run from a trusted checkout as a dedicated, unprivileged Linux user.
set -Eeuo pipefail
umask 077
[[ $(id -u) != 0 ]] || { echo "Refusing root"; exit 1; }
HERE=$(cd -- "$(dirname -- "$0")" && pwd)
for cmd in git python3 flock systemctl; do command -v "$cmd" >/dev/null; done
systemctl --user show-environment >/dev/null
mkdir -p "$HOME/.config/systemd/user" "$HOME/.local/lib/ka-siri" "$HOME/.config/ka-siri"
envfile="$HOME/.config/ka-siri/env"
if [[ ! -e "$envfile" ]]; then
  printf 'SIRI_AUTHORIZED=no\n' > "$envfile"
fi
chmod 600 "$envfile"
install -m 700 "$HERE/update.sh" "$HOME/.local/lib/ka-siri/update.sh"
install -m 600 "$HERE/ka-siri.service" "$HERE/ka-siri-update.service" "$HERE/ka-siri-update.timer" "$HOME/.config/systemd/user/"
systemctl --user daemon-reload
"$HOME/.local/lib/ka-siri/update.sh"
systemctl --user enable ka-siri.service
echo "Local service prepared. The update timer is NOT enabled automatically."
echo "Enable the timer only after approving trust in the staging branch."
