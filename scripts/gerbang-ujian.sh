#!/usr/bin/env bash
# Local and CI gate: lint · typecheck · unit tests (zero tests = fail) · build. Same command on the host and on Depot CI.
set -euo pipefail
cd "$(dirname "$0")/.."
step() { printf '\n== %s\n' "$*"; }

step "eslint"
npx --no-install eslint . --max-warnings 0

step "tsc --noEmit"
npx --no-install tsc -p tsconfig.json --noEmit

step "vitest run"
out=$(npx --no-install vitest run --reporter=dot 2>&1) || { printf '%s\n' "$out" | tail -60; exit 1; }
printf '%s\n' "$out" | tail -6
grep -Eq 'Tests +[1-9][0-9]* passed' <<<"$out" || { echo "gerbang-ujian: no passing tests found"; exit 1; }

step "build"
npm run build --silent

echo
echo "gerbang-ujian: OK"
