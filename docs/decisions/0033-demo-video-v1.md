# ADR-0033: Demo video v1 from real footage, narration adjusted to what is measured

Date: 2026-11-27 · Status: accepted · Slice: P4c (PRAHANTAR J8, storyboard §7)

## Context

The submission needs a video (official limit 180 s; our target 90–105 s) with the owner's cloned voice declared, burned-in
English captions and on-screen labels that say where each picture comes from. The storyboard (PRAHANTAR §7) was written before
two facts were measured:

- Gram Wallet web has no TON Connect entry; the recorded payments were made from its Send screen with the code as the comment
  (ADR-0026). No TON Connect payment from any wallet is measured yet.
- The Telegram receipt has been tested against a fake Bot API only; a receipt in a real chat is still pending (P3b).

## Decision

- Built with the hackathon video engine (`pakej video`: Hyperframes + `vp` owner voice + two-pass loudnorm). Sources:
  `video/skrip.json` (narration), `video/filem.json` (voice start times, on-screen numbers, panel timing), `video/index.tmpl`
  (scenes; `index.html` is generated).
- Every picture is real footage, labelled:
  - Hook: `docs/screens/paid.png`, the simulator frame after a TON testnet payment ("Even Hub simulator · a real payment on TON testnet").
  - Two taps, too little, late, no connection: `scripts/video-shots.sh` drives the Even Hub simulator against an in-process server
    on the fake chain, so the script can send the exact short and late transfers. These frames never include a PAID from the fake
    chain (that one carries `SIMULATED`). The card says "offline test chain" and points to the same cases as real testnet transfers
    in `docs/measured.md` (states block, 5/5). The charge life is the configured one, so the countdown reads 2:59 as in use.
  - Gram Wallet → PAID: one continuous cut of the J1 recording (payment 2, code `9EDZ`), wallet left, Lunas browser preview right.
    The wallet's fiat estimate of the testnet balance is masked. The on-screen stopwatch runs from Confirm (132.9 s) to PAID
    (136.0 s): 3.1 s, the figure in `docs/measured.md`.
- Narration changes from the storyboard: "pays from Gram Wallet, through TON Connect" → "pays from Gram Wallet on testnet: the shop
  address, the amount, and the code as the comment"; the receipt line is replaced by "The lens goes back to ready, and today's total
  goes up" (shown in the same recording). No "scans the code".
- `tests/unit/video-film.test.ts` ties the on-screen and spoken numbers (30/30, median, p90, Gram Wallet 3 of 3, 3.1 s, 5 of 5) to
  `docs/measured.md` and rejects originality claims, "TON Connect", "SIMULATED", the hint for the unbuilt voice input and "mainnet" in the film text.
- Committed: sources, generated `index.html`, footage cuts in `video/assets/`, voice files in `video/work/suara/`, `video/demo.mp4`,
  `video/JANA.json`. Not committed: the raw J1 recording (`dalaman/`), lens frame dumps (`video/work/lens/`), raw render (`video/out/`).

## Consequences

- When a TON Connect payment or a real-chat receipt is recorded, the two lines can return (edit `skrip.json`, `pakej video suara`,
  rebuild). Re-measuring H2 makes the test fail until the film's numbers match.
- Revert: delete `video/` and the two scripts; nothing in the product depends on them.
