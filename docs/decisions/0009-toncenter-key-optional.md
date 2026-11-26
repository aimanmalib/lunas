# ADR-0009: TON Center API key is optional (R8)

Date: 2026-11-26 · Status: accepted

Without a key the watcher keeps a global budget of 1 request per second (`watcher.rps_without_key`), with 10 when a key is present.
The demo works without a key; the key only adds headroom.
