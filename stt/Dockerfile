# syntax=docker/dockerfile:1
# Lunas speech-to-text sidecar: faster-whisper (CTranslate2, int8, CPU) behind a stdlib HTTP server.
# The model is downloaded at build time, so the running container needs no network. It runs as a
# non-root user and works with a read-only root filesystem plus a tmpfs on /tmp.
FROM python:3.12.16-slim-trixie@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PIP_ROOT_USER_ACTION=ignore

# Exact pins: the full dependency closure, resolved for CPython 3.12 on manylinux x86_64 with
#   uv pip compile --python-version 3.12 --exclude-newer <date> (ctranslate2, huggingface-hub,
#   tokenizers, av, tqdm within faster-whisper's ranges).
# --no-deps keeps out faster-whisper's last requirement, onnxruntime: only its VAD filter imports
# it, and this service runs with vad_filter=False. PyAV (av) stays because faster_whisper imports
# it at load time, even though audio is decoded with numpy here.
RUN pip install --no-deps \
      faster-whisper==1.2.1 \
      ctranslate2==4.9.0 \
      numpy==2.5.4 \
      tokenizers==0.23.3 \
      av==19.0.2 \
      tqdm==4.70.1 \
      huggingface-hub==2.4.0 \
      hf-xet==1.8.0 \
      httpx2==2.16.0 \
      httpcore2==2.16.0 \
      truststore==0.10.5 \
      h11==0.16.0 \
      anyio==4.16.0 \
      idna==3.20 \
      click==8.5.1 \
      filelock==4.2.10 \
      fsspec==2026.9.0 \
      packaging==26.3 \
      pyyaml==6.0.3 \
      typing-extensions==4.16.0

# Bake the model into the image (Hugging Face cache layout under /models), then prove the stack
# works by loading it exactly as serve.py does and transcribing one second of silence.
ARG STT_MODEL=base.en
RUN HF_HUB_DISABLE_TELEMETRY=1 HF_HOME=/tmp/hf-build python -c "\
from faster_whisper import WhisperModel; import numpy as np; \
m = WhisperModel('${STT_MODEL}', device='cpu', compute_type='int8', download_root='/models'); \
list(m.transcribe(np.zeros(16000, np.float32), language='en', beam_size=1)[0]); print('model ok')" \
 && rm -rf /tmp/hf-build /root/.cache \
 && chmod -R a+rX /models

ENV STT_MODEL=${STT_MODEL} \
    STT_MODEL_DIR=/models \
    STT_PORT=8790 \
    HF_HUB_OFFLINE=1 \
    HF_HUB_DISABLE_TELEMETRY=1 \
    HF_HOME=/tmp/hf \
    HOME=/tmp \
    XDG_CACHE_HOME=/tmp/.cache

WORKDIR /app
COPY serve.py /app/serve.py

USER 10001:10001
EXPOSE 8790
HEALTHCHECK --interval=30s --timeout=3s --start-period=60s --retries=3 \
  CMD ["python", "-c", "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:%s/health' % os.environ.get('STT_PORT', '8790'), timeout=2)"]
CMD ["python", "/app/serve.py"]
