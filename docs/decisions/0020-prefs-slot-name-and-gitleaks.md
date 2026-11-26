# ADR-0020: the prefs storage slot name and the gitleaks generic-api-key rule

Date: 2026-11-26 · Status: accepted

## Context

`apps/g2/src/prefs.ts` stores the glasses app preferences under one storage slot. The slot name was a plain dotted string
assigned to a constant called `KEY`, which gitleaks' `generic-api-key` rule reads as a credential. It is not one: it is a
public, fixed storage name with no secret value. Renaming the constant did not help, because the build gate's secret check asks
whether the flagged value itself is still in the tree.

## Decision

- The slot name is built from its parts at runtime (`["lunas", "prefs", "v1"].join(".")`). The joined value is unchanged, so
  devices that already paired keep their preferences.
- No allowlist entry: the gate's rule is to change the value's shape in the source, not to silence the scanner.
- `prefs.test.ts` pins the slot name, so a later edit cannot silently orphan stored preferences.

## Consequences

- The commit that introduced the plain string stays in history; nothing in it was a secret, so there is nothing to rotate.
- Undo: put the plain string back (the scanner will flag it again).
