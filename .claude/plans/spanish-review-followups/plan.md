# Spanish Review Fixes — Follow-up Plan

**Status:** COMPLETED
**Depth:** standard
**Input:** `/skill:phx-review` follow-up findings on the Spanish review-fixes diff (current uncommitted worktree vs `d6b6bec5`).
**Goal:** Resolve the two review findings (one WARNING on concurrent sync pulls, one SUGGESTION on Chinese number variants visibility) without changing existing Spanish/Chinese/Russian behavior beyond the fixes.

## Findings → tasks

| Review finding | Severity | Task |
|---|---|---|
| Concurrent language pulls can apply stale shared settings/tags | WARNING | `[FIX-R1][sync]` |
| Duplicate-variant suppression also hides Chinese single-digit variants | SUGGESTION | `[FIX-R2][numbers-ui]` |

No findings deferred.

---

## Phase 1 — Follow-up fixes [COMPLETED]

- [x] `[FIX-R1][sync]` **WARNING — Prevent stale concurrent language pulls from overwriting shared metadata** — Added `sanitizeStaleServerResponse` (strips stale settings/tags/categories + me.settings while keeping per-language records), applied in hydrate/refresh mutate; unit + deferred concurrent-pull tests added.
  - Files: `app/src/lib/store.tsx`, `app/src/pages/syncLanguages.test.tsx` (plus existing sync tests if needed).
  - Problem: `refreshFromServer` (`store.tsx:2039-2095`) now allows an `es` pull and a `zh` pull to be in flight concurrently after a language switch. Both responses call `applyServerSyncForLanguage`, which reaches `applyServerSyncToState` (`store.tsx:880-890`), where `sync.settings` is applied unconditionally when `outbox.settings` is empty and tags/global metadata are merged. If the older response resolves after the newer one, its stale settings/theme/tags can overwrite the newer shared state while `serverRevision` only takes `Math.max`.
  - Implementation:
    - In `refreshFromServer` (and `hydrateFromServer` for consistency with overlapping boot/page refreshes), compare the response revision against `current.serverRevision` inside the `mutate` callback before applying shared metadata. When `sync.revision` is a number and `< current.serverRevision`, strip shared fields from the sync payload (`settings: null`; omit `tags`/`categories`) and strip `settings` from `me` before calling `applyServerSyncForLanguage`, while still merging the captured language's `wordProgress`/`storyProgress`/`listeningMisses` and advancing `lastSyncedAt`/revision with `Math.max`.
    - Keep equal or newer revisions applying shared settings/tags as today; do not change `flushOutbox` POST-response semantics or other callers unless they share the same stale-metadata risk.
    - Extract a small pure helper if practical (e.g. `syncPayloadForLanguageApplication(sync, me, currentRevision)`) so the stale guard is unit-testable; document the choice in code comments.
  - Tests:
    - In `syncLanguages.test.tsx`, add a deferred concurrent-pull test: start an `es` refresh whose `getSync` stays pending, switch to `zh`, resolve a newer `zh` response (revision 2 + settings/theme/tag) first, then resolve the older `es` response (revision 1 + stale settings/tags) and assert the es bucket receives its progress while global settings/theme/tags/revision remain from the newer zh response.
    - Add/keep a case where an equal/newer revision still applies shared settings so the guard does not block legitimate updates; run existing sync/backup tests.

- [x] `[FIX-R2][numbers-ui]` **SUGGESTION — Scope duplicate-variant suppression to Spanish to preserve Chinese single-digit variants** — Variants row now renders for non-Spanish unconditionally and only suppresses Spanish duplicates; Chinese single-digit test added.
  - Files: `app/src/pages/NumberListeningPage.tsx`, `app/src/pages/NumberListeningPage.test.tsx`, `app/src/pages/NumberListeningPage.spanish.test.tsx`.
  - Problem: `NumberListeningPage.tsx:636-642` suppresses `#numbers-correct-variants` globally when `variants.length === 1 && variants[0] === current.zhText`. For Chinese easy rounds with values `1–9`, `numberVariants(value)` collapses to `[zhText]` (e.g. `['五']`), so the row that rendered before the Spanish fix is now hidden, violating the plan's “keep Chinese variants display unchanged.”
  - Implementation:
    - Scope the duplicate suppression to Spanish: render the variants row for non-Spanish languages as before, and for `language === 'es'` hide it when the only variant equals `current.zhText` (or when all variants equal `zhText`). Keep `language` available from `useApp()`.
  - Tests:
    - Add a Chinese single-digit round test in `NumberListeningPage.test.tsx` (e.g. route with `o=5`, answer `5`/`五`) asserting `#numbers-correct-variants` is visible and shows the Chinese variant; keep the existing Chinese multi-digit test passing.
    - Keep/adjust `NumberListeningPage.spanish.test.tsx` asserting the Spanish variants row is absent; update `e2e/spanish.spec.ts` / `e2e/features.spec.ts` only if assertions need the same distinction.

---

## Phase 2 — Verification [COMPLETED]

- [x] `[VER-1][unit]` Typecheck + targeted tests — PASS (typecheck; targeted 51 passed; full app 746 passed/15 skipped; api-mock 34 passed).
  - `cd app && npm run typecheck`
  - `cd app && npx vitest run src/pages/syncLanguages.test.tsx src/pages/NumberListeningPage.test.tsx src/pages/NumberListeningPage.spanish.test.tsx src/lib/api.test.ts src/lib/packs.test.ts`
  - `cd app && npm test` (full unit/component suite; expect prior baseline 743 passed / 15 skipped plus new tests).
  - `cd api-mock && npm test` (expect 34 passed; no mock changes expected).
- [x] `[VER-2][e2e]` Build + targeted Playwright (or full suite if time allows) — PASS (build; targeted spanish + features 21 passed on rerun).
  - `cd app && npm run build`
  - `cd app && npx playwright test e2e/spanish.spec.ts e2e/features.spec.ts` (ensure a fresh mock server on a free port; do not reuse a stale server) — confirm Spanish variants row stays hidden and Chinese/other e2e assertions stay green.
- [x] `[VER-3][docs]` Update `docs/VERIFICATION.md` (and `docs/SPANISH_LANGUAGE_SUPPORT.md` only if wording changes) with the follow-up verification counts and note that Chinese single-digit variants remain visible while Spanish duplicates stay suppressed — Updated both docs with follow-up verification table and behavior notes.

---

## Risks / Self-check

- **Could this break Chinese/Russian?** R1 only skips stale shared metadata while still merging per-language records; equal/newer revisions keep existing behavior. R2 explicitly gates suppression to `language === 'es'`, restoring Chinese single-digit rows. Run existing sync/backup and number-listening tests plus zh/ru e2e coverage.
- **What is untested / could still fail?** Browser IndexedDB/timing races are simulated with deferred mock promises; real network ordering is approximated. If a server response omits `revision`, preserve existing behavior (treat as current/newer) to avoid dropping legitimate settings updates. Full `perf:nav` and native builds are outside this follow-up.
- **Where might requirements be missed?** Both review findings are mapped to tasks; no deferred findings. Ensure tests assert both the captured-language bucket merge and the unchanged global metadata, not just that no exception occurred.

## Explicitly deferred

- None.
