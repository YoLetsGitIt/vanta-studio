#!/usr/bin/env bash
# Runs every browser test (scripts/*-smoke.cjs) against the built Studio in out/, except
# those in scripts/smoke-quarantine.txt. All server and sign-in calls are faked by the
# tests themselves. Exits non-zero when any test fails. Logs go to $SMOKE_LOGS.
set -uo pipefail
cd "$(dirname "$0")/.."
PORT="${SMOKE_PORT:-3019}"
LOGS="${SMOKE_LOGS:-smoke-logs}"
mkdir -p "$LOGS"
node scripts/serve-static.cjs out "$PORT" > "$LOGS/server.log" 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null' EXIT
for i in $(seq 1 50); do curl -sf "http://127.0.0.1:$PORT/" >/dev/null && break; sleep 0.2; done
export STUDIO_TEST_URL="http://127.0.0.1:$PORT" VANTA_STUDIO_TEST_URL="http://127.0.0.1:$PORT" PUBLIC_TEST_URL="http://127.0.0.1:$PORT" VANTA_PUBLIC_TEST_URL="http://127.0.0.1:$PORT"
export VANTA_PLAYWRIGHT_PATH="${STUDIO_PLAYWRIGHT_PATH:-}" PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH="${STUDIO_CHROMIUM_EXECUTABLE:-}" CHROMIUM_PATH="${STUDIO_CHROMIUM_EXECUTABLE:-}"
quarantined() { grep -qE "^$1([[:space:]]|$)" scripts/smoke-quarantine.txt; }
failed=()
run() {
  local name; name=$(basename "$1")
  if node "$1" > "$LOGS/$name.log" 2>&1; then echo "ok   $name"; return; fi
  # Browser tests can time out on a busy machine: one retry, and it's reported.
  if node "$1" > "$LOGS/$name.retry.log" 2>&1; then echo "ok   $name (passed on retry: possibly flaky)"; echo "$name" >> "$LOGS/flaky.txt"; return; fi
  echo "FAIL $name"; echo "$name" >> "$LOGS/failed.txt"
}
: > "$LOGS/failed.txt"; : > "$LOGS/flaky.txt"
pids=()
for f in scripts/*-smoke.cjs; do
  name=$(basename "$f")
  if quarantined "$name"; then echo "skip $name (quarantined)"; continue; fi
  run "$f" &
  pids+=($!)
  # Only the tests, never the server: a bare `wait` would wait for it forever.
  if (( ${#pids[@]} >= ${SMOKE_PARALLEL:-4} )); then wait "${pids[@]}"; pids=(); fi
done
(( ${#pids[@]} )) && wait "${pids[@]}"
if [[ -s "$LOGS/failed.txt" ]]; then
  echo; echo "Failed:"; while read -r name; do echo "── $name"; grep -vE '^[[:space:]]+at ' "$LOGS/$name.log" | tail -n 15; done < "$LOGS/failed.txt"
  exit 1
fi
[[ -s "$LOGS/flaky.txt" ]] && { echo "Passed only on retry:"; cat "$LOGS/flaky.txt"; }
echo "All browser tests passed."
