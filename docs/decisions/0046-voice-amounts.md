# ADR-0046: Say the amount: hold to speak on the lens, speech to text on our own server

Date: 2026-11-29 · Status: accepted · Supersedes the voice part of ADR-0024

## Context

The lens state machine has had `LISTEN` and `CONFIRM` since the first slices, and `packages/shared` has a fixed word grammar for
spoken amounts (`parseSpokenAmount`, 30 reference phrases). What was missing was the sound: no microphone capture, no speech to
text, so `[voice] enabled` stayed false and the lens never offered speaking (ADR-0024). The judging rubric asks for acting with
"a short phrase, one tap or the ring", and the Crypto and DeFi track asks for "order by voice and confirm with one tap".

## Decision

- **Gesture.** On G2, hold the touch pad or ring on `READY` and say the amount; release (or a pause of 0.8 s after speech, or
  `voice.max_seconds`) ends the recording. "Say amount" in the preset list starts the same recording without a hold. The lens
  then shows `CONFIRM` ("Charge 0.05 test GRAM?") and one tap opens the charge; swipe or double tap backs out. Nothing is charged
  without that tap.
- **Audio.** The G2 microphone through the SDK (`audioControl(true, Glasses)`, `audioEvent` chunks of 16 kHz mono signed 16-bit
  PCM); `app.json` now declares `g2-microphone`. The browser preview uses the browser's microphone and converts to the same PCM.
- **Speech to text on our own server.** `POST /api/voice` (device token, rate limited per device) forwards the PCM to the
  `lunas-stt` container (faster-whisper `base.en`, int8, CPU, model baked into the image, no network at runtime) and reads the
  amount from the words with the fixed grammar. No cloud speech service, no language model in the money path, and the audio and
  words are not stored or logged (only their length and the outcome).
- **Switch.** `config/lunas.toml [voice] enabled`. Off = no hold hint, no "Say amount" row, `/api/voice` answers 503, exactly the
  previous build.

## Measured (2026-11-29)

- H5: 12 of 12 text-to-speech clips (three voices) gave the right amount through the hosted `/api/voice`, median 1380 ms per
  request, slowest 1585 ms. The sidecar alone: about 1.3 s per request whatever the clip length, 172 MB of memory.
- Voice end to end in the browser preview: 3 of 3 runs went from Say amount to `CONFIRM` (about 4 s, including the clip, the
  pause and speech to text) to `PAID` on testnet, each with its transaction.
- The Even Hub reviewer checklist passes 7 of 7 on the 0.2.0 package: `g2-microphone` declared and used.
- Beam size 1 with the default prompt: beam 5 and no prompt were both worse on the same clips (the sidecar's README).

## Consequences

- Charging is still two taps by default; voice is an option for amounts that are not presets.
- Demo video v4 adds a 12 s voice scene at 80–92 s: the preview's lens in real time while its microphone plays the recorded
  "five cents" (Listening, the confirm question, the tap, `PAID` on testnet). The Telegram scene moves to 92–114 s; 132 s in all.
- English amounts only ("five cents", "zero point zero five", "point zero three"); Malay number words are not in the grammar.

## Reverting

Set `[voice] enabled = false` and deploy; the `lunas-stt` container can stay or be removed from `deploy/compose.yaml`.
