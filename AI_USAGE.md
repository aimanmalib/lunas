# AI usage

How AI was used to make Lunas, so a reader can judge the work for themselves.

## In building it

- **Claude Code** planned and wrote the code, tests, measuring scripts and documents, working from a written plan made before
  the hackathon (no code existed before Nov 23; see the README).
- **The everything-evenhub skills** from Even Realities were used as the reference for the Even Hub SDK and simulator.
- Every number in the README and on the landing page is written by a script into `docs/measured.md`; nothing was estimated by
  a model. Each script is named in its block, so the numbers can be produced again.
- Design decisions are recorded in `docs/decisions/`, including the ones where a plan met reality and changed (for example
  ADR-0026, Gram Wallet web has no TON Connect entry).

## In the demo video

The narration is an AI clone of my own voice (ElevenLabs). Captions are generated from the same script.

## In the voice measurements

The 12 spoken-amount clips that H5 and the voice-preview block use were made with ElevenLabs text-to-speech in three stock
voices (Sarah, George, Charlie). The 18 order clips of H5b ("two teh tarik") and the voice-order block use three other voices:
two stock voices (Laura, Will) and an ElevenLabs clone of my own voice (Aiman). The first six order phrases were tried in the
H5 voices while building ADR-0048; the H5b voices were not. All are recorded speech, not live speakers, and the README says so.

## In the product

No language model. Amounts come from configured presets or, when the seller holds and speaks, from speech to text
(faster-whisper `base.en`, a speech recognition model running on the Lunas server) followed by a fixed word grammar
(`packages/shared/src/amount.ts`, or `order.ts` for an order of one menu item priced from the shop's menu; the speech-to-text
prompt names that menu); the seller confirms the amount with a tap. Payments are matched by exact rules
(`packages/shared/src/matcher.ts`), and the glasses show only what the server's matcher recorded.
