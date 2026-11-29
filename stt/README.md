# stt

Speech-to-text sidecar for spoken amounts. It takes raw 16 kHz mono PCM and returns English text.
It does not interpret numbers: the deterministic amount parser lives in `packages/shared`, and the
server calls this service over HTTP.

Python 3.12, stdlib `http.server`, [faster-whisper](https://github.com/SYSTRAN/faster-whisper) 1.2.1 with
the `base.en` model (CTranslate2, int8, CPU). The model is baked into the image, so the container
needs no network at runtime.

## Contract

`POST /transcribe`

- Body: raw PCM, signed 16-bit little-endian, mono, 16 kHz (`Content-Type: application/octet-stream`).
- `200`: `{"text": "five cents.", "ms": 1350, "seconds": 1.115}`. `ms` is the server's processing time,
  including any wait for the model. `seconds` is the length of the audio.
- Errors are JSON `{"error": "<code>"}`:

| Status | `error` | When |
|---|---|---|
| 400 | `empty_body` | no audio |
| 400 | `odd_length` | byte count is not a whole number of 16-bit samples |
| 400 | `bad_length`, `short_body` | invalid `Content-Length`, or the body ended early |
| 404 | `not_found` | any other path |
| 411 | `length_required` | no `Content-Length` (chunked uploads are not accepted) |
| 413 | `too_large` | body above `STT_MAX_BYTES`, refused before the body is read |
| 500 | `transcribe_failed` | the engine raised; the audio is never logged |
| 503 | `busy` | the model stayed busy for `STT_WAIT_S` |
| other | `http_<status>` | malformed request or unsupported method |

`GET /health` returns `{"ok": true, "model": "base.en"}`. The port opens only after the model is loaded
and warmed up, so a refused connection means the service is still starting.

## Environment

| Variable | Default | Meaning |
|---|---|---|
| `STT_PORT` | `8790` | listening port (all interfaces) |
| `STT_MAX_BYTES` | `192000` | largest accepted body (6 s of audio) |
| `STT_THREADS` | `2` | CTranslate2 `cpu_threads`; match the container's CPU limit |
| `STT_PROMPT` | `Amounts in cents or grams, for example: five cents, zero point zero five, point zero three.` | Whisper `initial_prompt`; set it to an empty string to turn it off |
| `STT_MAX_PROMPT_CHARS` | `400` | Longest `X-Stt-Prompt` header (percent-encoded UTF-8) a request may send to replace the prompt; the Lunas server sends the shop's menu items there (ADR-0048) |
| `STT_BEAM` | `1` | beam size (1 = greedy) |
| `STT_MAX_TOKENS` | `64` | new tokens per request; the prompt plus this must stay under 448 |
| `STT_WAIT_S` | `20` | how long a request waits for the model before `503 busy` |
| `STT_MODEL` | `base.en` | model name; must match the build arg of the same name |
| `STT_MODEL_DIR` | `/models` | where the model was baked (`download_root`) |

The image sets `HF_HUB_OFFLINE=1`, so the model is only read from `/models` and never downloaded at runtime.

## Engine settings and why

- `language="en"`, `temperature=0` (no fallback), `vad_filter=False`, `compute_type="int8"`, `device="cpu"`.
  PCM goes straight to numpy (`int16 / 32768`), not through PyAV. Calls to the model are serialized
  with a lock. While the response is built, the lazy segment generator is still consumed under that lock.
- **Beam size 1.** Measured on 12 synthetic clips of spoken amounts (three stock text-to-speech voices,
  American, British and Australian). Greedy decoding transcribed all 12 correctly. Beam 5 got 11:
  on "five cents" it looped the prompt's examples for about 5 s, and on low noise it returned the prompt
  word for word. Latency was the same within measurement noise, because the encoder dominates.
- **Prompt on.** Without it, 10 of 12 were correct ("six cents" became "Sixth Sense", and "five cents"
  looped), and a second of silence came back as "You". With it, silence and low noise return an empty string.
- **Token cap.** Repetition loops are the failure mode seen in testing. `STT_MAX_TOKENS` bounds how long one
  can hold the model. A truncated loop still fails the amount parser, which refuses instead of guessing.
- Whisper always encodes a 30-second window, so latency barely depends on clip length: about 1.1–1.6 s per
  request with 2 CPU threads on a shared host. Cold start to a healthy `/health` takes about 4–5 s.
- `onnxruntime` is not installed: faster-whisper only imports it for the VAD filter, which stays off.

## Build

```sh
docker build -t lunas-stt:dev stt/
```

The build context is only `Dockerfile` and `serve.py` (see `.dockerignore`). Every Python dependency is
pinned exactly in the Dockerfile. The base image is pinned by tag and digest. During the build the model
is downloaded, loaded exactly as `serve.py` loads it and run on one second of silence, so a broken
dependency set fails the build instead of shipping. Pass `--build-arg STT_MODEL=<name>` to bake another model.

## Run

```sh
docker run -d --name lunas-stt --cpus=2 -m 1g --read-only --tmpfs /tmp \
  -p 127.0.0.1:8790:8790 lunas-stt:dev
```

It runs as uid 10001 and works with a read-only root filesystem plus a tmpfs on `/tmp`. The image has a
`HEALTHCHECK` on `/health`, so Compose can use `depends_on: condition: service_healthy`. It exits cleanly
on `SIGTERM`. Resident memory is about 175 MB.

## Test

```sh
curl -s http://127.0.0.1:8790/health
ffmpeg -loglevel error -i clip.wav -f s16le -ac 1 -ar 16000 - \
  | curl -s -H 'Content-Type: application/octet-stream' --data-binary @- http://127.0.0.1:8790/transcribe
```
