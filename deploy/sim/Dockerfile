# lunas-sim: the Even Hub simulator, headless, for tests and screenshots (PRD §4.13).
# Build: scripts/sim.sh build (uses ~/bin/bina-imej.sh). Run: scripts/sim.sh up.
FROM node:22.23.1-bookworm-slim AS node

FROM ubuntu:24.04
ARG SIMULATOR_VERSION=0.9.5
# Package mirror. Empty = the image's own (archive/security.ubuntu.com). CI passes the Azure mirror the GitHub runners use, because
# archive.ubuntu.com was unreachable from the runners on 2026-11-29 and every CI run failed here.
ARG APT_MIRROR=
RUN if [ -n "$APT_MIRROR" ]; then \
      sed -i "s#http://archive.ubuntu.com/ubuntu/#$APT_MIRROR/#g; s#http://security.ubuntu.com/ubuntu/#$APT_MIRROR/#g" /etc/apt/sources.list.d/ubuntu.sources; \
    fi \
 && apt-get -o Acquire::Retries=5 update \
 && DEBIAN_FRONTEND=noninteractive apt-get -o Acquire::Retries=5 install -y --no-install-recommends \
      libwebkit2gtk-4.1-0 xvfb xauth libasound2t64 ca-certificates \
 && rm -rf /var/lib/apt/lists/*
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
 && npm install -g "@evenrealities/evenhub-simulator@${SIMULATOR_VERSION}" \
 && npm cache clean --force \
 && useradd --create-home --uid 10001 sim
COPY serve.mjs forward.mjs entry.sh /opt/lunas-sim/
RUN chmod 0755 /opt/lunas-sim/entry.sh
USER sim
WORKDIR /home/sim
ENV SIM_APP_PORT=5173 SIM_AUTOMATION_PORT=9898 SIM_PUBLISH_PORT=9899
EXPOSE 9899
ENTRYPOINT ["/opt/lunas-sim/entry.sh"]
