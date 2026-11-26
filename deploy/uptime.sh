#!/usr/bin/env bash
# Uptime watch for lunas.sasateguh.com (cron LUNAS-JAGA */5, until 5 Dec 2026, then the cron line is removed; PRD §4.14).
# Checks `/`, `/api/health` and one watcher reading (`"online":true` in the health body = TON Center testnet answered recently).
# Warns through ~/bin/notify.sh only on a state CHANGE and only after 2 failures in a row; recovery = info.
# Cron PATH is /usr/bin:/bin: bash + curl + grep only, no node.
# State: deploy/.uptime-state = "<up|down> <fails in a row>" (gitignored).
# Test overrides: UPTIME_URL, UPTIME_STATE, UPTIME_NOTIFY, UPTIME_CTR, UPTIME_TAMAT_S (curl timeout).
set -uo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
URL=${UPTIME_URL:-https://lunas.sasateguh.com}; STATE=${UPTIME_STATE:-$ROOT/deploy/.uptime-state}
NOTIFY=${UPTIME_NOTIFY:-$HOME/bin/notify.sh}; CTR=${UPTIME_CTR:-lunas-server}
prev=up; gagal=0
[ -f "$STATE" ] && read -r prev gagal _ < "$STATE"
[[ "${gagal:-}" =~ ^[0-9]+$ ]] || gagal=0

buruk=""
c=$(curl -s -o /dev/null -w '%{http_code}' -A 'lunas-uptime' -m "${UPTIME_TAMAT_S:-25}" "$URL/" || true)
[ "${c:-000}" = 200 ] || buruk="$buruk /=${c:-000}"
badan=$(curl -s -A 'lunas-uptime' -m "${UPTIME_TAMAT_S:-25}" -w '\n%{http_code}' "$URL/api/health" || true)
kod=${badan##*$'\n'}
if [ "$kod" != 200 ]; then
  buruk="$buruk /api/health=${kod:-000}"
elif ! grep '"online":true' <<<"$badan" >/dev/null; then
  buruk="$buruk pemerhati-testnet=luar-talian"
fi
kontena=$(docker inspect -f '{{.State.Status}}/{{.State.Health.Status}}' "$CTR" 2>/dev/null) || kontena=tiada

if [ -z "$buruk" ]; then
  [ "$prev" = down ] && "$NOTIFY" "lunas: lunas.sasateguh.com PULIH (kontena $kontena) selepas amaran turun · tiada tindakan perlu" info >/dev/null 2>&1
  echo "up 0" > "$STATE"; exit 0
fi
gagal=$((gagal + 1))
if [ "$prev" = up ] && [ "$gagal" -ge 2 ]; then
  if [ "$buruk" = " pemerhati-testnet=luar-talian" ]; then
    kenapa="laman hidup tetapi TON Center testnet tidak menjawab (kanta memapar NO CONNECTION)"
    buat="docker logs $CTR --since 30m | grep watcher; semak testnet.toncenter.com; biasanya pulih sendiri"
  else
    kenapa="kontena $kontena"
    buat="~/lunas/deploy/deploy.sh --status, kemudian --rollback jika deploy baharu punca"
  fi
  "$NOTIFY" "lunas.sasateguh.com (demo entri Heads Up, juri boleh buka bila-bila) BERMASALAH:$buruk · $kenapa · buat: $buat" warn >/dev/null 2>&1
  echo "down $gagal" > "$STATE"
else
  echo "$prev $gagal" > "$STATE"
fi
