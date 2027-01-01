# Spanish Sync — Stale Push Response Guard Plan

**Status:** COMPLETED
**Depth:** quick
**Input:** `/skill:phx-review` follow-up finding after `.claude/plans/spanish-review-followups/plan.md` (current uncommitted worktree vs `d6b6bec5`).
**Goal:** Close the remaining stale-response gap so an older `POST /api/v1/sync` (`flushOutbox`) response cannot overwrite newer shared settings/tags after a concurrent language pull.

## Findings → tasks

| Review finding | Severity | Task |
|---|---|---|
| Stale push responses can still overwrite newer shared metadata | WARNING | `[FIX-R3][sync]` |

No findings deferred.

---

## Phase 1 — Fix [COMPLETED]

- [x] `[FIX-R3][sync]` **WARNING — Apply stale shared-metadata guard to outbox push responses** — Centralized `sanitizeStaleServerResponse` inside `applyServerSyncForLanguage` (covers hydrate/refresh/flushOutbox); removed duplicate call sites; deferred push+pull test added.
  - Files: `app/src/lib/store.tsx`, `app/src/pages/syncLanguages.test.tsx`.
  - Problem: `sanitizeStaleServerResponse` is only called in `hydrateFromServer` and `refreshFromServer`. `flushOutbox` (`store.tsx:1886-1906`) still passes `res.serverState` directly to `applyServerSyncForLanguage` with `revision: revision ?? current.serverRevision ?? 0`. A delayed push response with an older revision can therefore overwrite newer `settings`/`tags` applied by a concurrent pull, while the revision update only takes `Math.max`.
  - Implementation:
    - Centralize the stale guard inside `applyServerSyncForLanguage` (compute `sanitizeStaleServerResponse(sync, opts.me, current.serverRevision ?? 0)` at the top before building the language view), so hydrate, refresh, and flushOutbox all share the same protection. Keep the explicit hydrate/refresh calls only if still needed for clarity; avoid double-stripping issues (sanitizer is idempotent).
    - Preserve existing behavior when `sync.revision` is missing/non-numeric (treat as current) and when the revision is equal/newer (apply shared settings/tags normally).
    - Verify `flushOutbox` still merges the pushed language's records and acks the batch correctly when its response is stale; do not change unrelated sync semantics.
  - Tests:
    - In `syncLanguages.test.tsx`, add a deferred push+pull test: seed an `es` outbox batch and defer `api.postSync`; start the push, switch to `zh`, resolve a newer pull (revision 2 with settings/theme/tags) first, then resolve the older `es` push response (revision 1 with stale `serverState` settings/tags and language records); assert the newer global settings/theme/tags/revision survive while the language records still merge and the outbox batch is acked.
    - Keep/extend the pure `sanitizeStaleServerResponse` tests and ensure existing sync/language tests stay green.

---

## Phase 2 — Verification [COMPLETED]

- [x] `[VER-1][unit]` Typecheck + tests — PASS (typecheck; targeted 6 files/70 passed; full app 747 passed/15 skipped; api-mock 34 passed).
  - `cd app && npm run typecheck`
  - `cd app && npx vitest run src/pages/syncLanguages.test.tsx src/lib/api.test.ts src/lib/packs.test.ts src/lib/syncQueue.test.ts src/pages/backgroundSync.test.tsx src/pages/syncUx.test.tsx`
  - `cd app && npm test` (expect prior 746 passed / 15 skipped plus new tests)
  - `cd api-mock && npm test` (expect 34 passed; no mock changes)
- [x] `[VER-2][e2e-docs]` Build, targeted e2e, docs sync — PASS (build; targeted sync/spanish/features 23 passed on fresh mock; docs updated with counts and push-guard wording).
  - `cd app && npm run build`
  - Start a fresh mock on `:8787` (`ENABLE_TEST_RESET=1 HOST=127.0.0.1 PORT=8787 PERSIST=0 node api-mock/src/server.mjs`) and run `cd app && npx playwright test e2e/sync.spec.ts e2e/spanish.spec.ts e2e/features.spec.ts` (do not reuse a stale server).
  - Update `docs/VERIFICATION.md` with follow-up counts/coverage and clarify in `docs/SPANISH_LANGUAGE_SUPPORT.md` that the stale-revision shared-metadata guard also applies to outbox push responses. Note full Playwright/perf/native checks if not run.

---

## Risks / Self-check

- **Could this break sync?** Centralizing the guard must not strip settings/tags on equal or newer revisions, and must keep merging per-language records plus acking the outbox when the push response is stale. Deferred push+pull test plus existing sync/backup/outbox tests cover both paths.
- **What is untested?** Response ordering is simulated with deferred promises; real network timing is approximated. Full `perf:nav` and native builds are outside scope.
- **Requirements coverage:** The one review finding is mapped to `[FIX-R3]`; none deferred.

## Explicitly deferred

- None.
