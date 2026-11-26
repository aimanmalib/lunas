#!/usr/bin/env bash
# Even Hub packaging with the official CLI (PRD §4.12). No Even Realities account is needed for either command.
#   scripts/evenhub.sh pack [--offline|--write]  build apps/g2 for the public origin, stage the lens app only (no browser
#                                         preview), pack dist/ehpk/lunas.ehpk, run H9 (scripts/check-review.ts) on the staged folder
#                                         and the package; a failed check deletes the package
#   scripts/evenhub.sh qr                 write docs/qr-g2.png for the hosted lens app (Even app → Even Hub → developer → Scan QR)
# The CLI is installed per run at a pinned version and never committed (its licence allows installing it to build and submit
# Even Hub apps). The .ehpk is ignored by git; CI uploads it as an artifact and the GitHub release attaches it.
set -euo pipefail
cd "$(dirname "$0")/.."
CLI="@evenrealities/evenhub-cli@0.2.0"
OUT="dist/ehpk"
evenhub() { npx --yes "$CLI" "$@"; }
origin=$(sed -n 's/^public_origin = "\(.*\)"$/\1/p' config/lunas.toml)
[ -n "$origin" ] || { echo "evenhub.sh: links.public_origin missing in config/lunas.toml" >&2; exit 1; }

case "${1:-}" in
  pack)
    sdk=$(node -p 'require("./apps/g2/package.json").dependencies["@evenrealities/even_hub_sdk"]')
    env -u LUNAS_API_ORIGIN npm run build --silent -w apps/g2 >/dev/null
    rm -rf "$OUT" && mkdir -p "$OUT/stage/assets"
    cp apps/g2/dist/index.html "$OUT/stage/"
    # Only what index.html loads (and what that loads); the browser preview stays on the web, not in the package.
    for f in apps/g2/dist/assets/*; do
      case "$(basename "$f")" in preview-*) ;; *) cp "$f" "$OUT/stage/assets/" ;; esac
    done
    if grep -rlq 'preview' "$OUT/stage/index.html"; then echo "evenhub.sh: index.html references the preview" >&2; exit 1; fi
    evenhub pack apps/g2/app.json "$OUT/stage" --sdk-ver "$sdk" -o "$OUT/lunas.ehpk" >/dev/null
    shift
    npx --no-install tsx scripts/check-review.ts --stage "$OUT/stage" --ehpk "$OUT/lunas.ehpk" "$@" || { rm -f "$OUT/lunas.ehpk"; exit 1; }
    sha256sum "$OUT/lunas.ehpk"
    ;;
  qr)
    tmp=$(mktemp -d)
    trap 'rm -rf "$tmp"' EXIT
    # --external writes the PNG to the temp folder before trying to open a viewer (none on a server; that part is ignored).
    TMPDIR="$tmp" evenhub qr --url "$origin/g2/" --external --scale 8 >/dev/null 2>&1 || true
    png=$(find "$tmp" -maxdepth 1 -name 'qrcode_*.png' | head -1)
    [ -n "$png" ] || { echo "evenhub.sh: the CLI wrote no QR image" >&2; exit 1; }
    cp "$png" docs/qr-g2.png
    echo "evenhub.sh: docs/qr-g2.png → $origin/g2/"
    ;;
  *) sed -n '2,8p' "$0"; exit 64 ;;
esac
