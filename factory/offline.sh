#!/usr/bin/env bash
# Hosted CI disables unprivileged user namespaces. Only creation of the network
# namespace needs privilege. Execute the requested code as the original runner,
# with no capabilities, no privilege escalation, and no inherited credentials.
set -euo pipefail
test "$#" -gt 0
test "$(id -u)" -ne 0
exec sudo -n /usr/bin/unshare --net -- \
  /usr/bin/setpriv --reuid "$(id -u)" --regid "$(id -g)" --clear-groups \
  --no-new-privs --inh-caps=-all --ambient-caps=-all --bounding-set=-all -- \
  /usr/bin/env -i "PATH=$PATH" "HOME=$HOME" TZ=Asia/Tokyo ASTRO_TELEMETRY_DISABLED=1 CI=true \
  "$@"
