# Scratchpad — Spanish review follow-ups

**Status:** PLAN READY
**Input:** `/skill:phx-review` follow-up review of the Spanish review-fixes worktree (vs `d6b6bec5`).
**Research note:** Planning from review — the review findings ARE the research (Iron Law #7). No additional research tracks were spawned.

## Concern-track checklist (planning from review)

- [x] Review findings captured with `path:line`, evidence, impact, and smallest correction
- [x] Requirements source recorded: conversation review verdict (`PASS WITH WARNINGS`: 1 WARNING + 1 SUGGESTION)
- [x] Completeness check: every finding mapped to a task (none deferred)
- [x] Split decision: single small follow-up plan (2 fix tasks + verification)
- [x] Verification commands identified (typecheck, targeted vitest, full app tests, api-mock tests, build, targeted Playwright, docs sync)
- [x] Breadboarding: N/A (React/Vite client app)

## Finding → task map

| Review finding | Severity | Task | Notes |
|---|---|---|---|
| Concurrent language pulls can overwrite shared settings/tags | WARNING | `[FIX-R1][sync]` | `store.tsx:2039-2095` + `store.tsx:880-890`; guard stale revisions in refresh/hydrate |
| Duplicate-variant suppression hides Chinese single-digit variants | SUGGESTION | `[FIX-R2][numbers-ui]` | `NumberListeningPage.tsx:636-642`; scope suppression to Spanish |

## Decisions locked for implementation

1. Keep Chinese and Russian behavior unchanged; only suppress Spanish duplicate variants.
2. Prevent stale shared-metadata application by revision comparison, while still merging per-language progress from older responses into the captured language bucket.
3. No deferred findings; full perf/native checks remain outside scope as documented.
