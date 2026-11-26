# stt

Speech-to-text service for spoken amounts (Python 3.12, FastAPI, faster-whisper `base.en`, int8, CPU).
Empty on purpose until the voice slice. The server talks to it over HTTP; the amount parser itself is
deterministic and lives in `packages/shared`.
