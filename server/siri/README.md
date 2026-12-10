# Direct SIRI staging infrastructure — v0.2

This is a staging-only successor to the previously prepared Python v0.1
prototype. It is deliberately separate from the deployed website, Worker and
weekly timetable job. It never changes the live application's default relay.

## Architecture and safety

* One sequential collector requests the authorized SIRI 2.8 JSON active-trip
  snapshot with onward calls. At least 35 seconds after each completed
  successful request; exponential backoff and Retry-After on failure.
* Explicit SIRI_AUTHORIZED=yes plus the approved HTTPS endpoint and key are
  required. Without authorization the service starts offline, sends zero SIRI
  requests and reports its status locally. No secrets in Git or client URLs.
* A single VM/service instance must own the approved key/IP. Do not run two
  collectors or activate this until the Ministry confirms the exact endpoint,
  authorization, request cadence and permitted redistribution.
* The local GET /?stops=41650,47329 endpoint matches the existing Worker
  contract (at, visits, errors, stale; at most eight stop codes).
  The mapping uses the app's existing GTFS-derived data.js line_ref values.
  Unmapped routes are omitted and counted; missing fields are never invented.
  The old client labels GPS up to four minutes as live, so the adapter
  deliberately suppresses GPS coordinates older than 45 seconds or on a
  failed snapshot. ETA remains a separate field. A failed/old snapshot
  returns 503, not a misleading successful empty result.
* GET /health reports upstream errors, request counts, snapshot age,
  mapped/unmapped trips, fresh/old/missing GPS, and deployed commit identity.
  Health 200 means the local process is up, not that SIRI is healthy.
* Both endpoints bind to loopback only. There is no public HTTP listener,
  public ingress, TLS gateway, cloud creation or automatic publication.
  The current client can later use its existing ?relay= override for an
  approved HTTPS staging endpoint. It cannot call this loopback VM endpoint
  from a user's phone. Do not change the default until acceptance tests pass.

## Offline verification

From the repository root:
```sh
# Run synthetic tests; no Ministry calls.
(cd server/siri && python3 -m unittest -v)
bash -n server/siri/deploy/bootstrap.sh server/siri/deploy/update.sh
```

For a local smoke test, start python3 server/siri/server.py with no SIRI
environment variables. GET http://127.0.0.1:8766/health should report offline
and zero upstream requests. Stop it before installing the service.

## VM bootstrap (not yet executed)

First verify billing, existing VM capacity, and the VM's outbound IP. Use
Oracle's authorized instance Run Command or a temporary private SSH session;
no public SSH ingress is needed. The VM must have Python 3.9+, Git, flock
and a working systemd user manager. Use a dedicated non-root account. User
services need an active user manager (linger may need a one-time administrator
setup to survive logout/reboot). This repository cannot authorize or execute
Oracle operations by itself.

On a trusted checkout of siri/staging-infrastructure:
```sh
# Installs only local user services and starts the offline relay.
bash server/siri/deploy/bootstrap.sh
```
The timer is disabled by default. Once the owner approves automatic execution
of code from this branch, enable it locally:
```sh
# Fetches the trusted branch and deploys only after offline tests.
systemctl --user enable --now ka-siri-update.timer
```
The updater checks for fast-forward commits, runs tests before activating,
switches a release symlink atomically, restarts and verifies the exact release
through /health; it rolls back on a failed start. Old releases are retained
for inspection; monitor disk use and prune inactive releases manually.
The bootstrap installs a stable updater; updates to updater/units require
separate review and re-bootstrap. Only trusted maintainers should have branch
write access; the VM deliberately trusts code from that branch. The updater
does not have Oracle credentials and never opens inbound ports.

## Approval and acceptance gates

1. Receive the Ministry's approval, exact endpoint, format and cadence.
2. Verify existing account billing and reserved outbound IP; do not create
   additional resources or enable a paid service.
3. Bootstrap offline; check local health and test restart/rollback on VM.
4. Store authorized credentials in the VM-local 0600 environment file
   ~/.config/ka-siri/env via a secure session; never send them to GitHub.
   Set SIRI_AUTHORIZED=yes only after approval. Restart the service once.
5. Inspect a real response in memory: validate schema, ID mapping, response
   size, GPS ages, ETA accuracy and observed request limits. Stop the service
   on persistent authorization errors. Do not publish raw national data.
6. Confirm redistribution terms and design an approved HTTPS delivery route
   without new paid resources. Validate the existing app using its override
   and fix its silent archive fallback before switching production.
7. Explicit owner approval before merging or changing the live default.

Known limitations: actual SIRI payload and credentials have not been tested;
route mapping is limited to the existing local GTFS dataset and may not cover
every stop-board line. The app's old fallback behavior remains unchanged.
The proposed deployment has not yet been run on Oracle. No public endpoint
has been provisioned and no automatic updater is currently installed there.

Specification: MoT SIRI SM ICD 28.32, sections 7.12–7.18 and 9–10:
https://www.gov.il/BlobFolder/generalpage/real_time_information_siri/he/ICD_SM_28_32.pdf
