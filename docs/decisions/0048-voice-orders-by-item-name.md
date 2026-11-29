# ADR-0048: Order by voice with the shop's own item names

Date: 2026-11-29 · Status: accepted · Builds on ADR-0046

## Context

ADR-0046 gave the lens spoken amounts ("five cents"). The Crypto and DeFi track asks for "order by voice and confirm with one
tap", and at a counter the seller thinks in items, not in cents: "two teh tarik". Sent as they are, Malay item names come back
from faster-whisper `base.en` as other words. Measured on 18 text-to-speech clips (three voices, six orders) through the hosted
path: "Two data rec.", "One echo PO.", "A day, Tariq, please.". About five of eighteen named the item.

The same clips through the same model with a prompt that names the menu ("Menu: Kopi O, Teh tarik, Roti bakar. Orders like two
kopi o, one teh tarik. Amounts …") came back spelled as on the menu in seventeen of eighteen. Two side effects were measured too:
the model sometimes repeats the menu after the words it heard ("Three kopi o, one teh tarik."), and once it misheard the
quantity word into another word ("Two data, Roti Bakar." with an earlier prompt). The twelve amount clips of H5 read the same
with and without the menu in the prompt.

## Decision

- The server builds the speech-to-text prompt per request from the shop's own presets (`orderPrompt`: the menu names, two
  example orders, then `[voice] amount_prompt`) and sends it to the sidecar in an `X-Stt-Prompt` header (percent-encoded,
  at most `STT_MAX_PROMPT_CHARS`, 400). Without the header the sidecar keeps its own prompt.
- `parseSpokenOrder` in `packages/shared` reads one menu item with an optional number word before it (one to ten, "a"/"an").
  A heard name matches when it is spelled like the menu name with spaces and hyphens ignored, one letter off for names of five
  to seven letters, two for longer ones; names shorter than five letters must match exactly.
- Only the first item named counts, because of the repeated menu. A number word that is not followed by an item name means part
  of the order was not understood: nothing is returned and the lens says "Didn't catch that". The demo range still applies.
- Words that say "menu", or name three or more different items, are the prompt read back rather than an order (the model can
  do this on noise): nothing is returned. The orders measured named one item, sometimes followed by one more from the prompt.
- No item named: the amount grammar of ADR-0046 reads the words as before.
- The lens shows what was named under the amount on `CONFIRM` ("Charge 0.06 test GRAM?" / "2 x Teh tarik") and one tap opens
  the charge, as for a spoken amount. Nothing is charged without that tap.
- `[voice] menu_orders = false` turns it off: amounts only, and the sidecar's own prompt.

## Consequences

- An order of several different items ("two teh tarik and one kopi o") charges only the first item; the lens shows which before
  the tap. Several items per order is not built.
- Items are matched in English spelling with Malay names as typed on the menu. A seller who adds an item with `/price` gets it in
  the prompt on the next request.
- Measured: `H5b` in `docs/measured.md` (orders, held-out voices) and `H5` (amounts, now with the menu prompt).
