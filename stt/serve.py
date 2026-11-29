"""Lunas speech-to-text sidecar.

POST /transcribe takes raw PCM (signed 16-bit little-endian, mono, 16 kHz) and returns
{"text", "ms", "seconds"}. An optional X-Stt-Prompt header (percent-encoded UTF-8) replaces the prompt for that request, so
the server can name the shop's menu items (ADR-0048). GET /health answers once the model is loaded and warmed up.
Every setting comes from the environment (see README.md); the code holds no tunable values.
"""

import json
import os
import signal
import sys
import threading
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import numpy as np
from faster_whisper import WhisperModel

SAMPLE_RATE = 16_000
BYTES_PER_SECOND = SAMPLE_RATE * 2
DEFAULT_PROMPT = "Amounts in cents or grams, for example: five cents, zero point zero five, point zero three."


def env_int(name: str, default: int, minimum: int) -> int:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    try:
        value = int(raw)
    except ValueError:
        sys.exit(f"stt: {name} must be an integer, got {raw!r}")
    if value < minimum:
        sys.exit(f"stt: {name} must be >= {minimum}, got {value}")
    return value


def env_flag(name: str) -> bool:
    return os.environ.get(name, "").strip().lower() not in ("", "0", "false", "no")


PORT = env_int("STT_PORT", 8790, 1)
MAX_BYTES = env_int("STT_MAX_BYTES", 192_000, 2)
THREADS = env_int("STT_THREADS", 2, 1)
BEAM = env_int("STT_BEAM", 1, 1)
WAIT_S = env_int("STT_WAIT_S", 20, 1)
# A spoken amount is well under 64 tokens; the cap stops a repetition loop from holding the model for seconds.
MAX_TOKENS = env_int("STT_MAX_TOKENS", 64, 8)
MODEL_NAME = os.environ.get("STT_MODEL", "base.en")
MODEL_DIR = os.environ.get("STT_MODEL_DIR", "/models")
# An empty STT_PROMPT turns the prompt off; an unset one uses the default.
PROMPT = os.environ.get("STT_PROMPT", DEFAULT_PROMPT).strip() or None
# Longest X-Stt-Prompt accepted, in characters after decoding; a longer one is refused rather than cut.
MAX_PROMPT_CHARS = env_int("STT_MAX_PROMPT_CHARS", 400, 16)

model: WhisperModel | None = None
model_lock = threading.Lock()


def log(message: str) -> None:
    print(f"stt: {message}", file=sys.stderr, flush=True)


def load_model() -> WhisperModel:
    return WhisperModel(
        MODEL_NAME,
        device="cpu",
        compute_type="int8",
        cpu_threads=THREADS,
        num_workers=1,
        download_root=MODEL_DIR,
        local_files_only=env_flag("HF_HUB_OFFLINE"),
    )


def request_prompt(raw: str | None) -> tuple[str | None, bool]:
    """The X-Stt-Prompt header decoded, or the default prompt when there is none. False = refused (too long or not text)."""
    if raw is None:
        return PROMPT, True
    try:
        text = urllib.parse.unquote(raw, errors="strict").strip()
    except UnicodeDecodeError:
        return None, False
    if len(text) > MAX_PROMPT_CHARS or any(ord(ch) < 32 for ch in text):
        return None, False
    return text or PROMPT, True


def transcribe(pcm: bytes, prompt: str | None = None) -> str:
    """Decode PCM with numpy (no PyAV) and run one greedy or beam pass. Caller holds model_lock."""
    audio = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768.0
    segments, _info = model.transcribe(
        audio,
        language="en",
        beam_size=BEAM,
        temperature=0.0,
        vad_filter=False,
        initial_prompt=prompt,
        max_new_tokens=MAX_TOKENS,
    )
    # transcribe() is lazy: decoding happens while the segments are consumed, so this stays under the lock.
    return "".join(segment.text for segment in segments).strip()


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"  # answers "Expect: 100-continue" instead of making clients wait for it
    server_version = "lunas-stt"
    sys_version = ""
    timeout = 15  # seconds a client may stall mid-request before its connection is dropped

    def send_json(self, status: int, payload: dict, close: bool = False) -> None:
        body = json.dumps(payload).encode()
        if close:
            self.close_connection = True
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if close:
            self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        if self.path == "/health":
            self.send_json(200, {"ok": True, "model": MODEL_NAME})
        else:
            self.send_json(404, {"error": "not_found"})

    def do_POST(self) -> None:
        # Every early refusal leaves the body unread, so the connection is closed rather than reused.
        if self.path != "/transcribe":
            return self.send_json(404, {"error": "not_found"}, close=True)
        raw_length = self.headers.get("Content-Length")
        if raw_length is None:
            return self.send_json(411, {"error": "length_required"}, close=True)
        try:
            length = int(raw_length)
        except ValueError:
            length = -1
        if length < 0:
            return self.send_json(400, {"error": "bad_length"}, close=True)
        if length > MAX_BYTES:
            return self.send_json(413, {"error": "too_large"}, close=True)
        if length == 0:
            return self.send_json(400, {"error": "empty_body"})
        if length % 2:
            return self.send_json(400, {"error": "odd_length"}, close=True)
        pcm = self.rfile.read(length)
        if len(pcm) != length:
            return self.send_json(400, {"error": "short_body"}, close=True)

        prompt, prompt_ok = request_prompt(self.headers.get("X-Stt-Prompt"))
        if not prompt_ok:
            return self.send_json(400, {"error": "bad_prompt"})
        started = time.monotonic()
        seconds = round(length / BYTES_PER_SECOND, 3)
        if not model_lock.acquire(timeout=WAIT_S):
            log(f"transcribe 503 busy audio={seconds}s")
            return self.send_json(503, {"error": "busy"})
        try:
            text = transcribe(pcm, prompt)
        except Exception as error:  # the audio is never logged, only the failure type
            log(f"transcribe 500 {type(error).__name__} audio={seconds}s")
            return self.send_json(500, {"error": "transcribe_failed"})
        finally:
            model_lock.release()
        ms = round((time.monotonic() - started) * 1000)
        log(f"transcribe 200 audio={seconds}s ms={ms} chars={len(text)}")
        self.send_json(200, {"text": text, "ms": ms, "seconds": seconds})

    def send_error(self, code, message=None, explain=None) -> None:
        # Malformed requests and unsupported methods get the same JSON error shape as everything else.
        self.send_json(int(code), {"error": f"http_{int(code)}"}, close=True)

    def log_request(self, code="-", size="-") -> None:
        pass  # /transcribe logs its own line above; health checks stay quiet

    def log_message(self, format: str, *args) -> None:
        log(format % args)


def main() -> None:
    global model
    # As PID 1 in a container, SIGTERM is ignored unless handled; exit promptly on `docker stop`.
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    started = time.monotonic()
    model = load_model()
    loaded = time.monotonic()
    with model_lock:
        transcribe(bytes(BYTES_PER_SECOND))  # warm-up on one second of silence, so the first caller is not slower
    warmed = time.monotonic()
    server = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    log(
        f"ready model={MODEL_NAME} port={PORT} threads={THREADS} beam={BEAM} max_tokens={MAX_TOKENS} "
        f"prompt={'on' if PROMPT else 'off'} "
        f"max_bytes={MAX_BYTES} load_ms={round((loaded - started) * 1000)} warmup_ms={round((warmed - loaded) * 1000)}"
    )
    server.serve_forever()


if __name__ == "__main__":
    main()
