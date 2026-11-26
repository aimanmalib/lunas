#!/usr/bin/env bash
# Lens clips for the demo video (P4c): scripts/video-shots.ts drives the Even Hub simulator against an in-process server on the
# fake chain, then each scene's frames become one MP4 (frames held for their real capture time, scaled x3 without smoothing,
# lens green on black, last frame held). Output: video/assets/lens-<scene>.mp4. Needs the lunas-sim image (scripts/sim.sh build).
#   scripts/video-shots.sh            capture + clips
#   scripts/video-shots.sh clips      clips only, from the frames already in video/work/lens
set -euo pipefail
cd "$(dirname "$0")/.."
SHOTS="${LUNAS_VIDEO_SHOTS:-$PWD/video/work/lens}"
ASSETS="$PWD/video/assets"
SERVER_PORT="${LUNAS_SIM_SERVER_PORT:-18788}"
SCALE=3
HOLD_S=15   # last frame held this long, so a scene can stay on the final screen

clips() {
  mkdir -p "$ASSETS"
  for dir in "$SHOTS"/*/; do
    scene=$(basename "$dir")
    [ -f "$dir/frames.json" ] || continue
    # concat list: each frame lasts until the next one was captured (real time, not a fixed rate)
    node -e '
      const f = require(process.argv[1]).frames; const d = process.argv[2];
      const lines = f.map((x, i) => `file '\''${d}/${x.file}'\''\nduration ${((f[i + 1]?.t ?? x.t + 0.1) - x.t).toFixed(3)}`);
      lines.push(`file '\''${d}/${f.at(-1).file}'\''`);
      console.log(lines.join("\n"));' "$dir/frames.json" "${dir%/}" > "$dir/list.txt"
    ffmpeg -v error -y -f concat -safe 0 -i "$dir/list.txt" \
      -filter_complex "color=c=black:s=576x288:r=30[bg];[bg][0:v]overlay=shortest=1,fps=30,tpad=stop_mode=clone:stop_duration=${HOLD_S},scale=iw*${SCALE}:ih*${SCALE}:flags=neighbor,format=yuv420p" \
      -c:v libx264 -crf 16 -preset slow -an "$ASSETS/lens-$scene.mp4"
    echo "video-shots: $ASSETS/lens-$scene.mp4 $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$ASSETS/lens-$scene.mp4") s"
  done
}

if [ "${1:-}" != "clips" ]; then
  gateway=$(docker network inspect bridge -f '{{(index .IPAM.Config 0).Gateway}}')
  LUNAS_API_ORIGIN="http://host.docker.internal:${SERVER_PORT}" npm run build --silent -w apps/g2 >/dev/null
  export LUNAS_SIM_NAME="${LUNAS_SIM_NAME:-lunas-sim-video}" LUNAS_SIM_PORT="${LUNAS_SIM_PORT:-19897}"
  trap 'scripts/sim.sh down >/dev/null 2>&1 || true' EXIT
  # Server first, so the app never boots without it; the simulator starts once it answers.
  LUNAS_HOST="$gateway" LUNAS_PORT="$SERVER_PORT" LUNAS_VIDEO_SHOTS="$SHOTS" LUNAS_SIM_API="http://127.0.0.1:${LUNAS_SIM_PORT}/api" \
    node --import tsx scripts/video-shots.ts &
  shots=$!
  for _ in $(seq 1 80); do curl -fsS -m 1 "http://${gateway}:${SERVER_PORT}/api/health" >/dev/null 2>&1 && break; sleep 0.25; done
  scripts/sim.sh up
  wait "$shots"
fi
clips
