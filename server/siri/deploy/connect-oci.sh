#!/usr/bin/env bash
# One-time private Cloud Shell connection for the existing bus VM.
# Usage: prepare (Public/Service Network), install (temporary private network),
# close (Public/Service Network). No new VM, paid service or public SSH rule.
set -Eeuo pipefail
umask 077
[[ $# == 1 ]] || { echo "Use prepare, install or close"; exit 1; }
STATE="$HOME/.bus-oracle"
JOURNAL="$STATE/resources.txt"
REGION=il-jerusalem-1
EXPECTED=84.13.78.243
CIDR=10.79.1.0/24
TAG=ka-bus-private-staging
fail(){ echo "STOP: $*" >&2; exit 1; }
get(){ sed -n "s/^$1=//p" "$JOURNAL"; }
oci_j(){ oci --region "$REGION" "$@"; }
[[ -r "$JOURNAL" ]] || fail "Original resource journal missing."
[[ "$(get region)" == "$REGION" && "$(get public_ipv4)" == "$EXPECTED" ]] || fail "Unexpected deployment."
SL=$(get security_list); VM=$(get instance); SUB=$(get subnet); VNIC=$(get vnic)
[[ "$SL" == ocid1.securitylist.* && "$VM" == ocid1.instance.* && "$SUB" == ocid1.subnet.* && "$VNIC" == ocid1.vnic.* ]] || fail "Invalid journal."
read_list(){
  LIST=$(oci_j network security-list get --security-list-id "$SL")
  jq -e --arg v "$(get vcn)" '.data["display-name"]=="ka-bus-relay-egress-only" and .data["vcn-id"]==$v' <<< "$LIST" >/dev/null || fail "Unexpected security list."
  ETAG=$(jq -er '.etag' <<< "$LIST")
}
our_rule(){
  jq -e --arg c "$CIDR" --arg tag "$TAG" '.data["ingress-security-rules"] | length==1 and .[0].source==$c and .[0].description==$tag and .[0].protocol=="6" and .[0]["is-stateless"]==false and .[0]["tcp-options"]["destination-port-range"]=={"min":22,"max":22} and .[0]["tcp-options"]["source-port-range"]==null' <<< "$LIST" >/dev/null
}
case "$1" in
prepare)
  # Check the exact existing VM and subnet before changing only its ingress rule.
  instance=$(oci_j compute instance get --instance-id "$VM")
  jq -e '.data | .["display-name"]=="ka-bus-relay" and .["lifecycle-state"]=="RUNNING" and .shape=="VM.Standard.A1.Flex" and .["shape-config"].ocpus==1 and .["shape-config"]["memory-in-gbs"]==6' <<< "$instance" >/dev/null || fail "Unexpected VM."
  subnet=$(oci_j network subnet get --subnet-id "$SUB")
  jq -e --arg sl "$SL" --arg cidr "$CIDR" '.data | .["cidr-block"]==$cidr and .["security-list-ids"]==[$sl]' <<< "$subnet" >/dev/null || fail "Unexpected subnet."
  vnic=$(oci_j network vnic get --vnic-id "$VNIC")
  private=$(jq -er --arg ip "$EXPECTED" --arg sub "$SUB" '.data | select(.["public-ip"]==$ip and .["subnet-id"]==$sub) | .["private-ip"]' <<< "$vnic")
  [[ "$private" =~ ^10\.79\.1\.[0-9]{1,3}$ ]] || fail "Unexpected private IP."
  [[ -r "$STATE/ssh_key" ]] || fail "Original SSH key missing."
  printf '%s\n' "$private" > "$STATE/staging-private-ip"
  read_list
  if ! our_rule; then
    jq -e '.data["ingress-security-rules"] | length==0' <<< "$LIST" >/dev/null || fail "Existing ingress rules; no changes made."
    rules=$(jq -cn --arg c "$CIDR" --arg tag "$TAG" '[{description:$tag,source:$c,sourceType:"CIDR_BLOCK",protocol:"6",isStateless:false,tcpOptions:{destinationPortRange:{min:22,max:22}}}]')
    oci_j network security-list update --security-list-id "$SL" --if-match "$ETAG" --ingress-security-rules "$rules" --force >/dev/null
  fi
  echo PRIVATE_SSH_READY
  echo "Select temporary private network ka-bus-relay-vcn / ka-bus-relay-subnet, then run install."
  ;;
install)
  # The existing VM has internet egress; Cloud Shell itself does not need it here.
  private=$(cat "$STATE/staging-private-ip")
  [[ "$private" =~ ^10\.79\.1\.[0-9]{1,3}$ ]] || fail "Unexpected private IP."
  [[ -r "$STATE/ssh_key" ]] || fail "Original SSH key missing."
  echo "Connecting to the existing VM on its private address."
  trap 'echo "Return to Public/Service Network and run close, even if installation failed."' EXIT
  ssh -i "$STATE/ssh_key" -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=20 -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile="$STATE/staging-known-hosts" "opc@$private" 'bash -se' <<'REMOTE'
set -Eeuo pipefail
# First verify outbound IPv4. No SIRI calls are made.
cloud-init status --wait >/dev/null
actual=$(curl -4fsS --max-time 20 https://api.ipify.org)
echo "VM_OUTBOUND_IPV4=$actual"
[[ "$actual" == 84.13.78.243 ]]
sudo -n true
# Install only missing OS packages from the default Oracle Linux repositories.
if ! command -v git >/dev/null || ! command -v python3 >/dev/null || ! command -v flock >/dev/null; then
  sudo -n dnf -y install git python3 util-linux
fi
python3 -c 'import sys; assert sys.version_info >= (3,9)'
# Use a dedicated non-admin account. Never execute repository code as root.
if ! id ka-siri >/dev/null 2>&1; then
  sudo -n useradd --create-home --shell /sbin/nologin ka-siri
fi
[[ "$(getent passwd ka-siri | cut -d: -f6)" == /home/ka-siri ]]
uid=$(id -u ka-siri)
sudo -n loginctl enable-linger ka-siri
sudo -n systemctl start "user@$uid.service"
# Explicit bus variables are needed for a non-login systemd user session.
sudo -n -H -u ka-siri env XDG_RUNTIME_DIR="/run/user/$uid" DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/$uid/bus" bash -se <<'USER_SETUP'
set -Eeuo pipefail
umask 077
# Refuse to restart a live credential-bearing installation from this bootstrap.
envfile="$HOME/.config/ka-siri/env"
if [[ -e "$envfile" ]]; then
  [[ "$(cat "$envfile")" == "SIRI_AUTHORIZED=no" ]] || { echo "STOP: existing non-offline configuration"; exit 1; }
fi
src=$(mktemp -d "$HOME/bootstrap.XXXXXX")
trap 'rm -rf -- "$src"' EXIT
git clone --depth 1 --single-branch --branch siri/staging-infrastructure https://github.com/gilmilberg1/kiryat-ata-bus-concept.git "$src"
bash "$src/server/siri/deploy/bootstrap.sh"
# Check the local process is offline and has not contacted the Ministry.
python3 - <<'PY'
import json, urllib.request
with urllib.request.urlopen("http://127.0.0.1:8766/health", timeout=5) as response:
    h=json.load(response)
assert h["mode"] == "offline" and h["requests"] == 0, "not offline"
print("OFFLINE_HEALTH_OK", h["version"])
PY
# The owner explicitly approved opt-in updates from this development branch.
systemctl --user enable --now ka-siri-update.timer
systemctl --user is-active ka-siri.service
systemctl --user is-active ka-siri-update.timer
echo AUTO_UPDATES_ENABLED
USER_SETUP
REMOTE
  echo INSTALL_OK
  ;;
close)
  # Restore only our exact private ingress rule; never overwrite other rules.
  read_list
  if jq -e '.data["ingress-security-rules"] | length==0' <<< "$LIST" >/dev/null; then echo INGRESS_CLOSED; exit 0; fi
  our_rule || fail "Other ingress rules exist; refusing to overwrite."
  oci_j network security-list update --security-list-id "$SL" --if-match "$ETAG" --ingress-security-rules '[]' --force >/dev/null
  read_list
  jq -e '.data["ingress-security-rules"] | length==0' <<< "$LIST" >/dev/null || fail "Could not verify closure."
  echo INGRESS_CLOSED
  ;;
*) fail "Use prepare, install or close";;
esac
