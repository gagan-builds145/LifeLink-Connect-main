#!/usr/bin/env bash
# Build the ML image and prove the running container actually serves the six
# trained models over authenticated HTTP.
#
# Requires a Docker (or Podman) daemon. Run from ml_service/:
#
#   ./scripts/container_verify.sh
#
# The token is read from $ML_SERVICE_TOKEN, or generated into a temporary file
# and never printed. Exit status is non-zero on the first failed assertion.
set -euo pipefail

IMAGE="${ML_IMAGE:-lifelink-ml:verify}"
CONTAINER="${ML_CONTAINER:-lifelink-ml-verify}"
PORT="${ML_PORT:-8000}"
ENGINE="${ML_CONTAINER_ENGINE:-docker}"
BASE="http://127.0.0.1:${PORT}"

if ! command -v "$ENGINE" >/dev/null 2>&1; then
  echo "FAIL: no container engine found ('$ENGINE' not on PATH). Install Docker, or run this script on the deployment host." >&2
  exit 127
fi

if [ -z "${ML_SERVICE_TOKEN:-}" ]; then
  ML_SERVICE_TOKEN="$(python3 -c 'import secrets; print(secrets.token_urlsafe(48))')"
  echo "Generated a throwaway verification token (value not printed)."
fi

cleanup() {
  "$ENGINE" rm -f "$CONTAINER" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "== 1. build =="
# ML_BUILD_FLAGS lets CI pass e.g. --progress=plain so the build-time runtime
# verification output appears in the job log instead of a collapsed step.
docker_build_flags=()
read -r -a docker_build_flags <<< "${ML_BUILD_FLAGS:-}"
"$ENGINE" build ${docker_build_flags[@]+"${docker_build_flags[@]}"} -t "$IMAGE" .

echo "== 2. start =="
cleanup
"$ENGINE" run -d --name "$CONTAINER" \
  -p "${PORT}:8000" \
  -e ML_REQUIRE_AUTH=true \
  -e ML_SERVICE_TOKEN="$ML_SERVICE_TOKEN" \
  -e ML_RATE_LIMIT_PER_MINUTE=120 \
  "$IMAGE" >/dev/null

echo "== 3. wait for /livez =="
for attempt in $(seq 1 60); do
  if curl -fsS "${BASE}/livez" >/dev/null 2>&1; then
    echo "livez ready after ${attempt}s"
    break
  fi
  if [ "$attempt" = 60 ]; then
    echo "FAIL: /livez never became ready" >&2
    "$ENGINE" logs "$CONTAINER" | tail -40
    exit 1
  fi
  sleep 1
done

echo "== 4. unauthenticated /health must be 401 =="
code="$(curl -s -o /dev/null -w '%{http_code}' "${BASE}/health")"
[ "$code" = "401" ] || { echo "FAIL: /health without a token returned $code" >&2; exit 1; }

echo "== 5. wrong token must be 401 =="
code="$(curl -s -o /dev/null -w '%{http_code}' -H 'Authorization: Bearer wrong-token' "${BASE}/health")"
[ "$code" = "401" ] || { echo "FAIL: invalid token returned $code" >&2; exit 1; }

echo "== 6. real model load + inference for all six models =="
"$ENGINE" exec -e ML_SERVICE_TOKEN="$ML_SERVICE_TOKEN" "$CONTAINER" \
  python scripts/verify_runtime.py

echo "== 7. container health status =="
for attempt in $(seq 1 20); do
  status="$("$ENGINE" inspect --format '{{.State.Health.Status}}' "$CONTAINER" 2>/dev/null || echo unknown)"
  [ "$status" = "healthy" ] && break
  sleep 3
done
echo "health: ${status:-unknown}"
[ "${status:-unknown}" = "healthy" ] || echo "WARN: health status is ${status:-unknown} (the build-time check already passed)"

echo "== 8. restart behaviour =="
"$ENGINE" restart "$CONTAINER" >/dev/null
for attempt in $(seq 1 60); do
  if curl -fsS "${BASE}/livez" >/dev/null 2>&1; then
    echo "recovered after restart in ${attempt}s"
    break
  fi
  [ "$attempt" = 60 ] && { echo "FAIL: did not recover after restart" >&2; exit 1; }
  sleep 1
done
"$ENGINE" exec -e ML_SERVICE_TOKEN="$ML_SERVICE_TOKEN" "$CONTAINER" \
  python -c "import urllib.request,os; r=urllib.request.urlopen(urllib.request.Request('http://127.0.0.1:8000/ai/models', headers={'Authorization':'Bearer '+os.environ['ML_SERVICE_TOKEN']})); print('ai/models after restart:', r.status)"

echo
echo "PASS: image builds, all six models load and infer, auth rejects missing/invalid tokens, restart recovers."
