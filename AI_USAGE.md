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

## In the product

None. No language model runs inside Lunas. Amounts come from configured presets, payments are matched by exact rules
(`packages/shared/src/matcher.ts`), and the glasses show only what the server's matcher recorded.
