#!/usr/bin/env bash
# Headless Even Hub simulator in Docker (image lunas-sim, deploy/sim/Dockerfile). PRD §4.13.
#   scripts/sim.sh build                 build the image (~/bin/bina-imej.sh; BINA_IMEJ_LOKAL=1 builds on this host)
#   scripts/sim.sh up [url]              start; no url = serve apps/g2/dist inside the container
#   scripts/sim.sh shot <out.png>        save the 576 x 288 lens frame
#   scripts/sim.sh input <action>        click | double_click | up | down | long_press | long_press_release | context_menu
#   scripts/sim.sh console               print captured console entries (JSON)
#   scripts/sim.sh flow [url]            build apps/g2, start, run tests/sim, stop (exit code = tests)
#   scripts/sim.sh down                  stop and remove the container
# Env: LUNAS_SIM_PORT (host port on 127.0.0.1, default 19898), LUNAS_SIM_NAME (container name, default lunas-sim).
set -euo pipefail
cd "$(dirname "$0")/.."
IMAGE="lunas-sim:0.9.5"
NAME="${LUNAS_SIM_NAME:-lunas-sim}"
PORT="${LUNAS_SIM_PORT:-19898}"
API="http://127.0.0.1:${PORT}/api"

die() { echo "sim.sh: $*" >&2; exit 1; }

wait_ready() {
  for _ in $(seq 1 60); do
    curl -fsS -m 2 "$API/ping" >/dev/null 2>&1 && return 0
    sleep 1
  done
  docker logs "$NAME" 2>&1 | tail -20 >&2
  die "simulator did not answer /api/ping within 60 s"
}

up() {
  docker image inspect "$IMAGE" >/dev/null 2>&1 || die "image $IMAGE missing: run scripts/sim.sh build"
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  local args=(run -d --rm --init --cpus=2 --memory=2g --name "$NAME" -p "127.0.0.1:${PORT}:9899")
  if [ -z "${1:-}" ]; then
    [ -f apps/g2/dist/index.html ] || die "apps/g2/dist missing: run npm run build -w apps/g2"
    args+=(-v "$PWD/apps/g2/dist:/app:ro")
  fi
  docker "${args[@]}" "$IMAGE" ${1:+"$1"} >/dev/null
  wait_ready
  echo "sim.sh: up on $API"
}

down() { docker rm -f "$NAME" >/dev/null 2>&1 || true; }

case "${1:-}" in
  build) "$HOME/bin/bina-imej.sh" -t "$IMAGE" deploy/sim ;;
  up) up "${2:-}" ;;
  shot) curl -fsS -o "${2:?out.png}" "$API/screenshot/glasses" ;;
  input) curl -fsS -X POST -H 'content-type: application/json' -d "{\"action\":\"${2:?action}\"}" "$API/input"; echo ;;
  console) curl -fsS "$API/console"; echo ;;
  flow)
    npm run build --silent -w apps/g2 >/dev/null
    up "${2:-}"
    trap down EXIT
    LUNAS_SIM_API="$API" npx --no-install vitest run --config tests/sim/vitest.config.ts
    ;;
  down) down ;;
  *) sed -n '2,10p' "$0"; exit 64 ;;
esac
