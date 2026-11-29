#!/bin/bash
# Deploy Lunas to https://lunas.sasateguh.com (PRD §4.14), house pattern (compose + own route file + current/previous tag).
#   deploy/deploy.sh             build from a CLEAN tree (git archive HEAD) with ~/bin/bina-imej.sh (Depot), run, install route
#   deploy/deploy.sh --rollback  back to the previous image (deploy/PREVIOUS_TAG, held by the stopped `lunas-server-undur`)
#   deploy/deploy.sh --status    container, tags, rollback image, public /api/health
# Secrets stay in ~/lunas/state/secrets.env (bind mount, read only); CURRENT_TAG/PREVIOUS_TAG are host state (gitignored).
set -eu
cd "$(dirname "$0")"
NAMA=lunas-server
DC="docker compose -p lunas -f compose.yaml"
URL="${LUNAS_URL:-https://lunas.sasateguh.com}"
export LUNAS_UID LUNAS_GID
LUNAS_UID=$(id -u); LUNAS_GID=$(id -g)
[ -r ../state/secrets.env ] || { echo "../state/secrets.env tiada (mnemonik demo testnet) — PRD §4.9"; exit 1; }
mkdir -p ../data

# Prune on this host can drop a tag name even while the image is in use: the rollback image is held by ID in a stopped
# container labelled with its tag, and names are restored from it before they are needed.
lbl() { docker inspect -f '{{index .Config.Labels "sasateguh.tag"}}' "$1" 2>/dev/null || true; }
pulih_nama() {
  local ctr tag id
  while read -r ctr tag; do
    [ -n "$tag" ] && [ "$tag" != - ] || continue
    docker image inspect "$NAMA:$tag" >/dev/null 2>&1 && continue
    id=$(docker inspect -f '{{.Image}}' "$ctr" 2>/dev/null) || continue
    [ "$(lbl "$ctr")" = "$tag" ] && docker tag "$id" "$NAMA:$tag" && echo "nama dipulih: $NAMA:$tag ← $ctr"
  done <<EOF2
$NAMA $(cat CURRENT_TAG 2>/dev/null || echo -)
$NAMA-undur $(cat PREVIOUS_TAG 2>/dev/null || echo -)
EOF2
}
pegang() {  # $1 = image ID the replaced container ran: hold it so prune cannot delete the rollback image
  local prev id="${1:-}"
  prev=$(cat PREVIOUS_TAG 2>/dev/null) || { echo "nota: deploy pertama, tiada imej undur"; return 0; }
  [ -n "$id" ] || id=$(docker image inspect -f '{{.Id}}' "$NAMA:$prev" 2>/dev/null) || id=""
  [ -n "$id" ] || { echo "AMARAN: imej undur $NAMA:$prev TIDAK dipegang — --rollback akan gagal" >&2; return 1; }
  docker rm -f "$NAMA-undur" >/dev/null 2>&1 || true
  docker tag "$id" "$NAMA:$prev"
  docker create --name "$NAMA-undur" --network none --restart no --label sasateguh.peranan=undur \
    --label "sasateguh.tag=$prev" "$NAMA:$prev" >/dev/null
  echo "undur dipegang: $NAMA:$prev (${id:7:12})"
}

case "${1:-}" in
  --status)
    pulih_nama; $DC ps
    echo "semasa $(cat CURRENT_TAG 2>/dev/null) · undur $(cat PREVIOUS_TAG 2>/dev/null) · pemegang $(lbl "$NAMA-undur")"
    curl -s -m 20 -o /dev/null -w "awam /api/health %{http_code}\n" "$URL/api/health"; exit 0 ;;
  --rollback)
    pulih_nama
    TAG=$(cat PREVIOUS_TAG 2>/dev/null) || { echo "tiada PREVIOUS_TAG"; exit 1; }
    docker image inspect "$NAMA:$TAG" >/dev/null || { echo "imej $NAMA:$TAG tiada di cakera"; exit 1; }
    [ -r CURRENT_TAG ] && cp CURRENT_TAG PREVIOUS_TAG ;;
  "")
    [ -z "$(git -C .. status --porcelain)" ] || { echo "tree kotor — komit dahulu (imej dibina dari HEAD)"; exit 1; }
    df -h / | awk 'NR==2 && $4+0 < 8 {print "cakera < 8G kosong, berhenti"; f=1} END {exit f}'
    TAG=$(git -C .. rev-parse --short HEAD)-$(date -u +%Y%m%d%H%M)
    ctx=$(mktemp -d); trap 'rm -rf "$ctx"' EXIT
    git -C .. archive HEAD | tar -x -C "$ctx"   # clean clone: ignored files (state/, data/, dalaman/) never reach the image
    "$HOME/bin/bina-imej.sh" -t "$NAMA:$TAG" -f "$ctx/deploy/Dockerfile" "$ctx"
    # The speech-to-text sidecar changes rarely: its tag is the last commit that touched stt/, built only when missing.
    STT_TAG=$(git -C .. log -1 --format=%h -- stt)
    docker image inspect "lunas-stt:$STT_TAG" >/dev/null 2>&1 || "$HOME/bin/bina-imej.sh" -t "lunas-stt:$STT_TAG" "$ctx/stt"
    [ -r CURRENT_TAG ] && cp CURRENT_TAG PREVIOUS_TAG ;;
  *) echo "guna: deploy.sh [--status|--rollback]"; exit 2 ;;
esac

lama_id=$(docker inspect -f '{{.Image}}' "$NAMA" 2>/dev/null || true)
python3 "$HOME/ops/rangkaian/semak-alias.py" >/dev/null 2>&1 || echo "nota: semak-alias.py tidak lulus — semak sebelum meneruskan" >&2
STT_TAG=${STT_TAG:-$(git -C .. log -1 --format=%h -- stt)}
if docker image inspect "lunas-stt:$STT_TAG" >/dev/null 2>&1; then
  LUNAS_STT_TAG=$STT_TAG LUNAS_TAG=$TAG $DC up -d lunas-stt   # recreated only when its image changed
else
  echo "nota: imej lunas-stt:$STT_TAG tiada — suara menjawab 503 sehingga ia dibina" >&2
fi
LUNAS_STT_TAG=$STT_TAG LUNAS_TAG=$TAG $DC up -d --force-recreate lunas-server
echo "$TAG" > CURRENT_TAG
docker cp lunas.traefik.yaml coolify-proxy:/traefik/dynamic/lunas.yaml
for _ in $(seq 30); do [ "$(docker inspect -f '{{.State.Health.Status}}' "$NAMA")" = healthy ] && break; sleep 3; done
tanpa_undur=0; pegang "$lama_id" || tanpa_undur=1
# Keep current + previous only; the host disk is shared, never touch other projects' images.
docker images "$NAMA" --format '{{.Tag}}' | grep -vxF -e "$TAG" -e "$(cat PREVIOUS_TAG 2>/dev/null || echo -)" \
  | sed "s/^/$NAMA:/" | xargs -r docker rmi >/dev/null 2>&1 || true
# A fresh route or certificate can take a while: wait and retry before declaring failure (house rule).
kod=000
for _ in $(seq 9); do
  kod=$(curl -s -m 20 -o /dev/null -w '%{http_code}' "$URL/api/health" || true)
  [ "$kod" = 200 ] && break; sleep 10
done
echo "tag $TAG · awam /api/health $kod"
[ "$kod" = 200 ] || { echo "AMARAN: laluan awam belum 200 — semak sijil LE/traefik; undur: deploy/deploy.sh --rollback"; exit 1; }
[ "$tanpa_undur" = 0 ] || { echo "laman hidup, tetapi TIADA imej undur (AMARAN di atas)"; exit 1; }
