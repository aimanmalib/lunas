#!/bin/sh
# Starts the simulator against $1, or against the app mounted at /app (served on 127.0.0.1:$SIM_APP_PORT).
set -eu
url="${1:-}"
if [ -z "$url" ]; then
  [ -f /app/index.html ] || { echo "lunas-sim: no URL given and /app/index.html is missing" >&2; exit 64; }
  node /opt/lunas-sim/serve.mjs /app "$SIM_APP_PORT" &
  url="http://127.0.0.1:${SIM_APP_PORT}/"
fi
node /opt/lunas-sim/forward.mjs "$SIM_PUBLISH_PORT" "$SIM_AUTOMATION_PORT" &
echo "lunas-sim: simulator -> $url (automation published on :$SIM_PUBLISH_PORT)"
# Not exec: xvfb-run waits for SIGUSR1 from Xvfb and hangs when it is PID 1.
xvfb-run -a evenhub-simulator "$url" --automation-port "$SIM_AUTOMATION_PORT" --no-glow
