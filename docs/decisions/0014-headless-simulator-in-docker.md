# ADR-0014: Headless Even Hub simulator in Docker

Date: 2026-11-26 · Status: accepted

## Context

The simulator binary for Linux needs WebKitGTK 4.1, which the build host does not have and cannot install (no root). Tests for
H1 (boot without setup) must drive the simulator without a screen.

## Decision

- Image `lunas-sim:0.9.5` (`deploy/sim/Dockerfile`): `ubuntu:24.04` + `libwebkit2gtk-4.1-0 xvfb xauth libasound2t64`, Node 22
  copied from the official `node:22.23.1-bookworm-slim` image, simulator `0.9.5` pinned. Runs as a non-root user.
- `xvfb-run` is not PID 1: it waits for `SIGUSR1` from Xvfb, and PID 1 does not get default signal handling, so the simulator
  never started. The entry script runs it as a child and the container runs with `--init`.
- The automation server listens on `127.0.0.1:9898` inside the container only. A 20-line Node TCP forwarder publishes it on
  `9899`, mapped to `127.0.0.1:<LUNAS_SIM_PORT>` on the host. No host networking, no port shared with other projects.
- With no URL, the container serves the built `apps/g2/dist` (mounted read-only) on `127.0.0.1:5173` inside the container.
- `scripts/sim.sh up|shot|input|console|flow|down`; `flow` builds the app, runs `tests/sim` and always stops the container.
  Limits: `--cpus=2 --memory=2g`.
- Simulator tests are not part of the default `vitest run` (they need Docker); they have their own config in `tests/sim/`.

## Observed

- Simulator 0.9.5 answers `/api/ping` about 2 s after the container starts. After `shutDownPageContainer(1)` it clears the
  lens (blank frame) rather than drawing an exit dialog; the frame still changes, which is what H1 asserts.

## Consequences

- One command (`scripts/sim.sh flow`) gives H1 on any machine with Docker. The public CI (later slice) installs the same packages
  on `ubuntu-24.04` instead of using the image.
- Undo: delete `deploy/sim/` and `scripts/sim.sh`; the app itself does not depend on them.
