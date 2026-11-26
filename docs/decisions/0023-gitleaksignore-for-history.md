# ADR-0023: one `.gitleaksignore` line for the old prefs slot name in history

Date: 2026-11-27 · Status: accepted

## Context

ADR-0020 removed the plain slot name `"lunas.prefs.v1"` from the source, so the tree scan is clean. A full history scan
(`gitleaks git . --log-opts=--all`) still flags commit `ac1f96c` (`apps/g2/src/prefs.ts`, rule `generic-api-key`), because the
string sat there in plain form. It is a public storage name, not a credential. The repo will be made public for judging, and
the pre-release check runs the full history scan.

## Decision

- `.gitleaksignore` at the repo root holds exactly one fingerprint:
  `ac1f96c59c44ea05b219874b8ba0a8565d6f3080:apps/g2/src/prefs.ts:generic-api-key:15`.
- History is not rewritten. A fingerprint pins one commit, file, rule and line, so any new finding still fails the scan.

## Consequences

- `gitleaks git . --log-opts=--all` exits 0 in a clean clone.
- Undo: delete `.gitleaksignore` (the history scan then reports the same single finding again).
