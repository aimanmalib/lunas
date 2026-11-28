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
# The browser preview's lens canvas only: PAID, then READY with today's count and total.
ffmpeg -v error -y -ss "$(get total.from)" -t "$(get total.seconds)" -i "$src" \
  -vf "crop=$(get total.crop),scale=$(get total.out):flags=lanczos,tpad=stop_mode=clone:stop_duration=10,format=yuv420p" \
  -c:v libx264 -crf 16 -preset slow -an video/assets/preview-total.mp4
# Video v2 (JB3): the same recording, cropped so each panel fills at least 70 % of the 1920 px frame.
# zoom: the wallet half only, a slow pan following the form (address, amount, code) down to Confirm. Pan keys in video/assets.json.
pan=$(node -e '
const k=require(process.argv[1]).zoom.pan; let e=String(k[k.length-1][1]);
for (let i=k.length-2;i>=0;i--){const [t0,y0]=k[i],[t1,y1]=k[i+1];
  e=`if(lt(t,${t1}),${y0}+(t-${t0})*${((y1-y0)/(t1-t0)).toFixed(4)},${e})`;}
console.log(e)' "$PWD/$cfg")
ffmpeg -v error -y -ss "$(get zoom.from)" -t "$(get zoom.seconds)" -i "$src" \
  -vf "drawbox=x=$(get zoom.mask.x):y=$(get zoom.mask.y):w=$(get zoom.mask.w):h=$(get zoom.mask.h):color=$(get zoom.mask.color):t=fill:enable='lt(t,$(get zoom.mask.until))',crop=$(get zoom.w):$(get zoom.h):0:'$pan',scale=$(get zoom.out):flags=lanczos,format=yuv420p" \
  -c:v libx264 -crf 18 -preset slow -an video/assets/wallet-zoom.mp4
# lens: the browser preview's lens canvas from just after Confirm: WAITING, then PAID at 2.4 s into the cut.
ffmpeg -v error -y -ss "$(get lens.from)" -t "$(get lens.seconds)" -i "$src" \
  -vf "crop=$(get lens.crop),scale=$(get lens.out):flags=lanczos,format=yuv420p" \
  -c:v libx264 -crf 18 -preset slow -an video/assets/lens-zoom.mp4
# activity: the wallet's activity list, the screen a seller checks by hand today (problem scene); fiat estimate covered.
ffmpeg -v error -y -ss "$(get activity.from)" -t "$(get activity.seconds)" -i "$src" \
  -vf "drawbox=x=$(get activity.mask.x):y=$(get activity.mask.y):w=$(get activity.mask.w):h=$(get activity.mask.h):color=$(get activity.mask.color):t=fill,crop=$(get activity.crop),scale=$(get activity.out):flags=lanczos,format=yuv420p" \
  -c:v libx264 -crf 18 -preset slow -an video/assets/wallet-activity.mp4
# The hook frame: PAID in the Even Hub simulator after a TON testnet payment (docs/screens, made by scripts/sim.sh flow with
# LUNAS_SIM_CHAIN=toncenter). Copied so the video folder holds every file it loads.
cp docs/screens/paid.png video/assets/lens-paid.png
for f in preview-total wallet-zoom lens-zoom wallet-activity; do
  echo "video-assets: video/assets/$f.mp4 $(ffprobe -v error -show_entries format=duration -of csv=p=0 "video/assets/$f.mp4") s"
done
