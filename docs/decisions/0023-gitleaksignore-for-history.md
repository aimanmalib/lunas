# ADR-0023: the old prefs slot name in history is not allowlisted by the builder

Date: 2026-11-27 · Status: accepted (supersedes the first draft of this ADR, which added a `.gitleaksignore`)

## Context

ADR-0020 removed the plain slot name `"lunas.prefs.v1"` from the source, so the tree scan is clean. A full history scan
(`gitleaks git . --log-opts=--all`) still flags commit `ac1f96c` (`apps/g2/src/prefs.ts`, rule `generic-api-key`), because the
string sat there in plain form. It is a public storage name, not a credential, so there is nothing to rotate.

The first draft of this ADR silenced that finding with a one-line `.gitleaksignore`. The build fence (pagar) rejects any change to
`.gitleaksignore` or `.gitleaks.toml`: an allowlist for the secret scanner is the owner's decision, not the builder's.

## Decision

- No `.gitleaksignore` in the repo. History is not rewritten.
- The single history finding is left for the owner to accept as a recorded false positive (one value, one rule, one file), through
  the fence's own false-positive record or an accepted-loosening entry. Until then the full history scan reports exactly that one
  finding, and the HEAD tree scan stays clean.

## Consequences

- The pre-release history scan needs the owner's decision before it can exit 0.
- Undo: restore the one-line fingerprint file once the owner accepts it:
  `ac1f96c59c44ea05b219874b8ba0a8565d6f3080:apps/g2/src/prefs.ts:generic-api-key:15`.
