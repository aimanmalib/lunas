#!/usr/bin/env bash
# Gram Wallet footage for the demo video (P4c), cut from the J1 recording (scripts/gram-wallet-web.py; payment 2, code 9EDZ,
# 3.1 s in docs/measured.md). The recording itself stays out of git (dalaman/); only these cuts go to video/assets/.
#   scripts/video-assets.sh <recording.mp4>
# Cut points and the mask live in video/assets.json (seconds in the recording); change them there, not here.
set -euo pipefail
cd "$(dirname "$0")/.."
src="${1:?recording.mp4 (dalaman/j1/gram-wallet-web-*.mp4)}"
cfg=video/assets.json
get() { node -e 'const c=require(process.argv[1]); console.log(process.argv[2].split(".").reduce((o,k)=>o[k],c))' "$PWD/$cfg" "$1"; }
mkdir -p video/assets
# Wallet + browser preview side by side. The wallet's fiat estimate of the testnet balance is covered: testnet coins have no value.
ffmpeg -v error -y -ss "$(get wallet.from)" -t "$(get wallet.seconds)" -i "$src" \
  -vf "drawbox=x=$(get wallet.mask.x):y=$(get wallet.mask.y):w=$(get wallet.mask.w):h=$(get wallet.mask.h):color=$(get wallet.mask.color):t=fill,format=yuv420p" \
  -c:v libx264 -crf 16 -preset slow -an video/assets/wallet-pay.mp4
# The browser preview's lens canvas only: PAID, then READY with today's count and total.
ffmpeg -v error -y -ss "$(get total.from)" -t "$(get total.seconds)" -i "$src" \
  -vf "crop=$(get total.crop),scale=iw*3:ih*3:flags=lanczos,tpad=stop_mode=clone:stop_duration=10,format=yuv420p" \
  -c:v libx264 -crf 16 -preset slow -an video/assets/preview-total.mp4
# The hook frame: PAID in the Even Hub simulator after a TON testnet payment (docs/screens, made by scripts/sim.sh flow with
# LUNAS_SIM_CHAIN=toncenter). Copied so the video folder holds every file it loads.
cp docs/screens/paid.png video/assets/lens-paid.png
for f in wallet-pay preview-total; do
  echo "video-assets: video/assets/$f.mp4 $(ffprobe -v error -show_entries format=duration -of csv=p=0 "video/assets/$f.mp4") s"
done
