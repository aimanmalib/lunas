#!/usr/bin/env bash
# Lunas on your machine with Docker only (PRD H8). Offline: a fake chain inside the server, so every payment is SIMULATED
# and labelled so. Nothing here touches TON, Telegram or the hosted demo.
#   demo/run.sh          build the image and start it on http://localhost:8787 (LUNAS_DEMO_PORT to change the port)
#   demo/run.sh stop     stop and remove the container (the image stays; `docker image rm lunas-demo` removes it)
# Then open http://localhost:<port>/preview/ (lens preview + a demo shop) and the pay page it links to.
# Glasses or the Even Hub simulator: npx @evenrealities/evenhub-simulator http://localhost:<port>/g2/
set -euo pipefail
cd "$(dirname "$0")/.."

PORT="${LUNAS_DEMO_PORT:-8787}"
NAME="${LUNAS_DEMO_NAME:-lunas-demo}"
IMAGE="lunas-demo:local"
ORIGIN="http://localhost:${PORT}"
# Another builder with the same arguments as `docker build` can be swapped in (the maintainers' host uses a remote one).
read -r -a BUILD <<<"${LUNAS_DOCKER_BUILD:-docker build}"

die() { echo "demo/run.sh: $*" >&2; exit 1; }

if [ "${1:-}" = stop ]; then
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  echo "demo/run.sh: stopped"
  exit 0
fi
[ -z "${1:-}" ] || { sed -n '2,8p' "$0"; exit 64; }

command -v docker >/dev/null || die "Docker is required (https://docs.docker.com/get-docker/)"
docker info >/dev/null 2>&1 || die "Docker is installed but not running"

echo "demo/run.sh: building ${IMAGE} (first run takes a few minutes)"
"${BUILD[@]}" -f deploy/Dockerfile --build-arg "LUNAS_API_ORIGIN=${ORIGIN}" -t "$IMAGE" .

docker rm -f "$NAME" >/dev/null 2>&1 || true
# Fresh database in memory for every start; no secrets and no state folder, so the demo wallets and the bot stay off.
docker run -d --rm --name "$NAME" -p "127.0.0.1:${PORT}:8787" \
  -e LUNAS_CHAIN=fake -e LUNAS_HOST=0.0.0.0 -e TZ=UTC \
  --tmpfs /app/data --tmpfs /app/state --cpus=1 --memory=384m "$IMAGE" >/dev/null

for _ in $(seq 1 60); do
  if curl -fsS -m 2 "${ORIGIN}/api/health" >/dev/null 2>&1; then
    echo "demo/run.sh: running on ${ORIGIN} (fake chain: payments are SIMULATED)"
    echo "  lens preview + demo shop  ${ORIGIN}/preview/"
    echo "  glasses app (simulator)   npx @evenrealities/evenhub-simulator ${ORIGIN}/g2/"
    echo "  stop                      demo/run.sh stop"
    exit 0
  fi
  sleep 1
done
docker logs "$NAME" 2>&1 | tail -20 >&2
die "the server did not answer ${ORIGIN}/api/health within 60 s"
