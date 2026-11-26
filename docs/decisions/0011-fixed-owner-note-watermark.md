# ADR-0011: Fixed watermark for operator notes (R11)

Date: 2026-11-26 · Status: accepted

Operator instructions are read only from notes whose title starts with `lunas ` and that were created at or after the fixed time
`2026-11-17T17:00:00Z`. The watermark is a constant with a test, not "the first time the tool ran", so a late first run cannot skip
earlier valid notes.
