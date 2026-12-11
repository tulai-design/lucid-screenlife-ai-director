#!/usr/bin/env bash
set -euo pipefail

image="$1"
artifacts="$2"
shift 2

samples=/tmp/lucid-mp4-test-output
container=$(docker run -d --init -e DIRECTOR_STUDIO_PASSWORD=export-test-password \
  -e DIRECTOR_RENDER_BROWSER_LOG=1 -e LUCID_SMOKE_OUTPUT="$samples" "$image")

cleanup() {
  local status=$?
  if [[ "$status" != 0 ]]; then
    mkdir -p "$artifacts"
    docker cp "$container:$samples/." "$artifacts/" 2>/dev/null || true
    docker logs "$container" > "$artifacts/container.log" 2>&1 || true
    cat "$artifacts/container.log"
  fi
  docker rm -f "$container" >/dev/null || true
}
trap cleanup EXIT

docker cp .github/scripts/smoke-mp4.mjs "$container:/tmp/smoke-mp4.mjs"
docker exec "$container" node /tmp/smoke-mp4.mjs "$@"
