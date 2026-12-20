#!/usr/bin/env bash
# Starts the local LiveKit dev server and the fake Sheet in the background, then waits for both.
# Run from web/. Needs `livekit-server` on PATH. Logs go to $RUNNER_TEMP (or /tmp).
set -euo pipefail
LOGS="${RUNNER_TEMP:-/tmp}"
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"

livekit-server --dev --bind 127.0.0.1 --node-ip 127.0.0.1 >"$LOGS/livekit.log" 2>&1 &
node "$ROOT/docs/qa/qa-harness/fake-sheet.js" "$ROOT/apps-script/lib.js" >"$LOGS/fake-sheet.log" 2>&1 &

for port in 7880 3200; do
  for _ in $(seq 1 50); do
    if (echo >"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then continue 2; fi
    sleep 0.2
  done
  echo "nothing is listening on $port" >&2
  exit 1
done
echo "LiveKit (7880) and fake Sheet (3200) are up"
