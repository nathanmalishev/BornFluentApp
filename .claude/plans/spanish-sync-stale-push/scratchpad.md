# Scratchpad — Spanish sync stale push guard

**Status:** PLAN READY
**Input:** `/skill:phx-review` follow-up review finding after the Spanish review-fixes follow-up plan.
**Research note:** Planning from review — the finding IS the research (Iron Law #7). No additional research tracks spawned.

## Concern-track checklist (planning from review)

- [x] Review finding captured with `path:line`, evidence, impact, and smallest correction
- [x] Requirements source recorded: conversation review verdict (`PASS WITH WARNINGS`: 1 WARNING on stale push responses)
- [x] Completeness check: every finding mapped to a task (none deferred)
- [x] Split decision: single small plan (1 fix task + verification/docs)
- [x] Verification commands identified (typecheck, targeted/full vitest, api-mock, build, targeted Playwright with fresh mock, docs sync)
- [x] Breadboarding: N/A (React/Vite client app)

## Finding → task map

| Review finding | Severity | Task | Notes |
|---|---|---|---|
| Stale push responses can still overwrite newer shared metadata | WARNING | `[FIX-R3][sync]` | `store.tsx:1886-1906` flushOutbox bypasses `sanitizeStaleServerResponse` used by hydrate/refresh |

## Decisions locked for implementation

1. Centralize stale-response sanitization in `applyServerSyncForLanguage` (or call the helper in `flushOutbox`) so all three callers share one guard.
2. Preserve missing-revision and equal/newer-revision behavior; stale responses still merge per-language records and ack the outbox batch.
3. Keep scope minimal; no mock/content changes expected. Full perf/native checks remain out of scope.
