#!/usr/bin/env bash
# One full run. Run from the repo root after setup.sh and `npm run build --workspace=apps/cache`.
#   harness/run.sh <results.jsonl> [iterations]
set -euo pipefail

here="docs/research/2026-12-04-flutter-proxy-spike"
scratch="$here/scratch"
results="${1:?results path}"
iterations="${2:-10}"

PORT=7102 TRUSTED_ORIGINS=http://127.0.0.1:7101 MALLOC_ARENA_MAX=2 \
  node apps/cache/dist/index.js >"$scratch/proxy.log" 2>&1 &
proxy=$!
trap 'kill $proxy 2>/dev/null || true' EXIT
until curl -s -o /dev/null "http://localhost:7102/"; do sleep 0.2; done

node "$here/harness/bench-server.mjs" "$scratch/origin" "$results" "$iterations" \
  >"$scratch/bench-server.log" 2>&1 &
server=$!
until grep -q '^ready' "$scratch/bench-server.log" 2>/dev/null; do
  kill -0 $server || { cat "$scratch/bench-server.log"; exit 1; }
  sleep 0.2
done

# Through LaunchServices, so the window is shown and activated.
open -n "$scratch/app/build/macos/Build/Products/Release/spike.app"
wait $server
