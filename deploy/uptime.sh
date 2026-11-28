#!/usr/bin/env bash
# Uptime watch for lunas.sasateguh.com (cron LUNAS-JAGA */5, until 5 Dec 2026, then the cron line is removed; PRD §4.14).
# Three checks, each with its own state and the same rule: warn through ~/bin/notify.sh only on a state CHANGE and only after
# 2 bad runs in a row; recovery = info.
#   site  `/`, `/api/health`, and one watcher reading (`"online":true` = TON Center testnet answered recently)
#   lag   `/api/health` index_lag_s above [uptime] lag_warn_s (the TON Center index runs late; ADR-0035, ADR-0036)
#   pay   at most every [uptime] pay_every_s: a REAL testnet loop on the loop's own demo shop (POST /api/charges ->
#         POST /api/demo/pay -> GET /api/state until PAID); bad = not PAID, or slower than pay_warn_s after the transfer is accepted.
#         The loop's own shop at its daily demo cap = skip:rate_limited + new device + one retry, not bad (ADR-0038).
# Thresholds live in config/lunas.toml [uptime]. Cron PATH is /usr/bin:/bin: bash + curl + grep + awk only, no node.
# State (gitignored): deploy/.uptime-state = "<up|down> <bad runs in a row>", plus .lag, .pay, .pay-at, .pay-log and .device
# (the loop's demo device token, mode 0600; a demo token can only charge the demo shop it created).
# Test overrides: UPTIME_URL, UPTIME_STATE, UPTIME_NOTIFY, UPTIME_CTR, UPTIME_TAMAT_S (curl timeout), UPTIME_CONFIG, UPTIME_POLL_S.
set -uo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
URL=${UPTIME_URL:-https://lunas.sasateguh.com}; STATE=${UPTIME_STATE:-$ROOT/deploy/.uptime-state}
NOTIFY=${UPTIME_NOTIFY:-$HOME/bin/notify.sh}; CTR=${UPTIME_CTR:-lunas-server}; CONF=${UPTIME_CONFIG:-$ROOT/config/lunas.toml}
TAMAT=${UPTIME_TAMAT_S:-25}; POLL=${UPTIME_POLL_S:-1}
DEMO="lunas.sasateguh.com (demo entri Heads Up, juri boleh buka bila-bila)"

# conf <section> <key>: one scalar from config/lunas.toml (quotes and trailing comment removed).
conf() {
  awk -v s="[$1]" -v k="$2" '$0 == s { f = 1; next } /^\[/ { f = 0 }
    f && $1 == k { sub(/^[^=]*=[ \t]*/, ""); sub(/[ \t]*#.*/, ""); gsub(/"/, ""); print; exit }' "$CONF"
}
# nano <decimal GRAM>: integer nanograms, no floats ("0.01" -> 10000000).
nano() {
  local whole=${1%%.*} frac=""
  [ "$whole" != "$1" ] && frac=${1#*.}
  frac=${frac}000000000
  echo $((10#${whole:-0} * 1000000000 + 10#${frac:0:9}))
}
# keadaan <state file> <bad reasons, empty = good> <warn text> <recovery text>
keadaan() {
  local f=$1 buruk=$2 prev=up n=0
  [ -f "$f" ] && read -r prev n _ < "$f"
  [[ "${n:-}" =~ ^[0-9]+$ ]] || n=0
  if [ -z "$buruk" ]; then
    [ "$prev" = down ] && "$NOTIFY" "$4" info >/dev/null 2>&1
    echo "up 0" > "$f"; return
  fi
  n=$((n + 1))
  if [ "$prev" = up ] && [ "$n" -ge 2 ]; then
    "$NOTIFY" "$3" warn >/dev/null 2>&1
    echo "down $n" > "$f"
  else
    echo "$prev $n" > "$f"
  fi
}
json_str() { grep -o "\"$1\":\"[^\"]*\"" | head -n 1 | cut -d'"' -f4; }
json_num() { grep -o "\"$1\":[0-9]*" | head -n 1 | cut -d: -f2; }
now_ms() { echo $(($(date +%s%N) / 1000000)); }
api() { # api <method> <path> [json body]; prints body, then the HTTP code on the last line
  local auth=()
  [ -n "${TOKEN:-}" ] && auth=(-H "authorization: Bearer $TOKEN")
  curl -s -A 'lunas-uptime' -m "$TAMAT" -X "$1" "${auth[@]}" -H 'content-type: application/json' ${3:+--data "$3"} -w '\n%{http_code}' "$URL$2" || true
}

# --- site ---
buruk=""
c=$(curl -s -o /dev/null -w '%{http_code}' -A 'lunas-uptime' -m "$TAMAT" "$URL/" || true)
[ "${c:-000}" = 200 ] || buruk="$buruk /=${c:-000}"
badan=$(curl -s -A 'lunas-uptime' -m "$TAMAT" -w '\n%{http_code}' "$URL/api/health" || true)
kod=${badan##*$'\n'}
if [ "$kod" != 200 ]; then
  buruk="$buruk /api/health=${kod:-000}"
elif ! grep '"online":true' <<<"$badan" >/dev/null; then
  buruk="$buruk pemerhati-testnet=luar-talian"
fi
kontena=$(docker inspect -f '{{.State.Status}}/{{.State.Health.Status}}' "$CTR" 2>/dev/null) || kontena=tiada
if [ "$buruk" = " pemerhati-testnet=luar-talian" ]; then
  kenapa="laman hidup tetapi TON Center testnet tidak menjawab (kanta memapar NO CONNECTION)"
  buat="docker logs $CTR --since 30m | grep watcher; semak testnet.toncenter.com; biasanya pulih sendiri"
else
  kenapa="kontena $kontena"
  # shellcheck disable=SC2088 # a command for the reader of the alert, not run here
  buat="~/lunas/deploy/deploy.sh --status, kemudian --rollback jika deploy baharu punca"
fi
keadaan "$STATE" "$buruk" "$DEMO BERMASALAH:$buruk · $kenapa · buat: $buat" \
  "lunas: lunas.sasateguh.com PULIH (kontena $kontena) selepas amaran turun · tiada tindakan perlu"
[ -z "$buruk" ] || exit 0 # the site is down: lag and the pay loop would only repeat that

# --- lag ---
lag=$(json_num index_lag_s <<<"$badan"); had=$(conf uptime lag_warn_s)
buruk=""; [ -n "$lag" ] && [ "$lag" -gt "${had:-30}" ] && buruk="index_lag_s=$lag"
keadaan "$STATE.lag" "$buruk" \
  "$DEMO: indeks TON Center testnet lewat ${lag:-?} s (> ${had:-30} s) · kanta/laman memapar 'running late', caj ditahan, bayaran dibaca dari TON Center v2 (ADR-0036) · buat: tiada jika pulih sendiri; semak curl $URL/api/health (source) dan status testnet" \
  "lunas: indeks TON Center testnet kembali semasa (lag ${lag:-0} s) · tiada tindakan perlu"

# --- pay loop ---
every=$(conf uptime pay_every_s); last=0
[ -f "$STATE.pay-at" ] && read -r last _ < "$STATE.pay-at"
[[ "${last:-}" =~ ^[0-9]+$ ]] || last=0
[ $(($(date +%s) - last)) -ge "${every:-1800}" ] || exit 0
date +%s > "$STATE.pay-at"

TOKEN=""; SHOP=""; born=0
[ -f "$STATE.device" ] && read -r TOKEN SHOP born _ < "$STATE.device"
[[ "${born:-}" =~ ^[0-9]+$ ]] || born=0
baru_peranti() {
  TOKEN=""
  local r; r=$(api POST /api/devices '{}')
  [ "${r##*$'\n'}" = 201 ] || { echo "peranti=${r##*$'\n'}"; return 1; }
  TOKEN=$(json_str deviceToken <<<"$r"); SHOP=$(grep -o '"shop":{"id":"[^"]*"' <<<"$r" | cut -d'"' -f6)
  (umask 077; echo "$TOKEN $SHOP $(date +%s)" > "$STATE.device")
}
amaun=$(nano "$(conf demo min_amount)")
# cuba: one charge + demo transfer + wait. Prints "<seconds> PAID" or a reason; seconds from the accepted transfer to PAID.
# "cap:shop" = the loop's own shop is at [demo] pays_per_day_per_device (the caller rotates the device and tries once more).
cuba() {
  local r; r=$(api POST /api/charges "{\"amountNano\":\"$amaun\"}")
  if [ "${r##*$'\n'}" = 401 ]; then baru_peranti || return 0; r=$(api POST /api/charges "{\"amountNano\":\"$amaun\"}"); fi
  [ "${r##*$'\n'}" = 201 ] || { echo "caj=${r##*$'\n'}"; return 0; }
  local id; id=$(json_str id <<<"$r")
  r=$(TOKEN="" api POST /api/demo/pay "{\"shopId\":\"$SHOP\"}")
  local kod=${r##*$'\n'} err had; err=$(json_str error <<<"$r"); had=$(json_str limit <<<"$r")
  if [ "$kod" = 429 ] && [ "$err" = rate_limited ] && [ "$had" = shop ]; then echo "cap:shop"; return 0; fi
  [ "$kod" = 202 ] || { echo "demo-pay=$kod:$err${had:+:$had}"; return 0; }
  # Deadline in ms and the state read at least once: a whole-second deadline could expire before the first poll.
  local t0 tamat s; t0=$(now_ms); tamat=$((t0 + $(conf uptime pay_wait_s) * 1000))
  while :; do
    s=$(api GET /api/state)
    if grep -o "\"charge\":{\"id\":\"$id\"[^}]*\"status\":\"paid\"" <<<"$s" >/dev/null; then
      local ms=$(($(now_ms) - t0)); echo "$((ms / 1000)).$(((ms % 1000) / 100)) PAID"; return 0
    fi
    [ "$(now_ms)" -lt "$tamat" ] || break
    sleep "$POLL"
  done
  echo "tiada-PAID-dalam-$(conf uptime pay_wait_s)s"
}
# bayar: the loop's own shop at its daily cap is not an outage (ADR-0038): log skip:rate_limited, new device, one retry.
# Any other 429 (address or global cap) stays a bad run.
bayar() {
  if [ -z "$TOKEN" ] || [ $(($(date +%s) - born)) -ge "$(conf uptime device_max_age_s)" ]; then baru_peranti || return 0; fi
  local h; h=$(cuba)
  if [ "$h" = "cap:shop" ]; then
    echo "$(date -u +%FT%TZ) skip:rate_limited" >> "$STATE.pay-log"
    baru_peranti || return 0
    h=$(cuba); [ "$h" = "cap:shop" ] && h="demo-pay=429:rate_limited:shop-after-new-device"
  fi
  echo "$h"
}
hasil=$(bayar); warn_s=$(conf uptime pay_warn_s)
echo "$(date -u +%FT%TZ) $hasil" >> "$STATE.pay-log"
buruk=""
case "$hasil" in
  *" PAID") s=${hasil%% *}; [ "${s%%.*}" -ge "${warn_s:-30}" ] && buruk="caj->PAID ${s} s" ;;
  *) buruk="$hasil" ;;
esac
keadaan "$STATE.pay" "$buruk" \
  "$DEMO: gelung bayar sebenar testnet gagal 2 kali ($buruk; had ${warn_s:-30} s) · juri yang menekan 'Pay with demo wallet' mungkin menunggu lama · buat: curl $URL/api/health (lagging, source, demo.low); docker logs $CTR --since 1h | grep -i 'demo\\|watcher'; baki dompet demo" \
  "lunas: gelung bayar sebenar testnet pulih ($hasil) · tiada tindakan perlu"
