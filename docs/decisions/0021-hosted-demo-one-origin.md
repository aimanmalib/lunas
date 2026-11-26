# ADR-0021: the hosted demo on one origin

Date: 2026-11-26 · Status: accepted

## Context

PRD §4.1 and §4.14 put everything on `https://lunas.sasateguh.com`: the landing, the glasses app at `/g2/`, the API, the TON
Connect manifest and, from the pages slice, `/p/<shop>`, `/preview/`, `/privacy` and `/terms`. The host already runs other demos
with a house pattern: compose, an own traefik route file, `deploy.sh` with a current and a previous tag, an uptime cron.

## Decision

- One container `lunas-server` (`cpus: 1`, read-only root, `/tmp` tmpfs) serves the API and the built pages. `@fastify/static`
  serves `apps/web/dist` at `/` and `apps/g2/dist` at `/g2/`; a missing build is skipped, so API tests and a bare server start.
  HTML is `no-cache`; hashed `/assets/` are immutable. Cache ages and the manifest paths live in `config/lunas.toml [web]`.
- `/tonconnect-manifest.json` is built from `links.public_origin`, `[web]` and `locales/en.json app.name`, not a static file.
- Bind mounts only: `~/lunas/data` (SQLite) and `~/lunas/state` (secrets, read only). The container runs as the host user that
  owns them. No secret enters the image: the build context is `git archive HEAD`.
- Own traefik file for one host name (HTTP-01 fails every name of a router when one does not resolve). `compress` excludes
  `text/event-stream` so the stream is never buffered. DNS stays grey (PRD §4.14).
- `deploy/deploy.sh` keeps the previous image held by a stopped `lunas-server-undur` container so `--rollback` survives image
  pruning on the shared host. Public health is retried for 90 s before a deploy is called failed.
- `deploy/uptime.sh` (cron `LUNAS-JAGA`, every 5 minutes until 5 Dec 2026) checks `/`, `/api/health` and the watcher reading
  (`online`), and warns only after two failures in a row, naming a TON Center outage separately from a site outage.
- The landing in this slice is a short bilingual page (EN at `/`, BM at `/ms/`) built by Vite from one HTML template whose words
  come from `locales/`; the pages slice (P2b) replaces it with the full landing. Brand rasters (favicon, 180 px manifest icon,
  1200 x 630 link preview) are rendered from `brand/` by `brand/render.py` and committed.

## Undo

`deploy/deploy.sh --rollback` returns to the previous image. Removing the route file from `coolify-proxy` and the cron line takes
the demo down. If grey DNS misbehaves: PRD §4.14 undo (orange + `Cache-Control: no-transform` + SSE ping 15 s).
