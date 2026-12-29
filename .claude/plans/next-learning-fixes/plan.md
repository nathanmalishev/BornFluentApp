# Plan: Next learning features — review fixes

**Status:** COMPLETE (P6-T5 Android debug build BLOCKED — no Java runtime in environment)
**Goal:** Resolve every finding from the review of `.claude/plans/next-learning-features` without changing unrelated feature behavior.

**Scope:** Backup replace/sync durability and imported custom-entry collision, daily challenge URL recovery, Settings state after backup import, reader preload cancellation, and Cloze activity dedupe. No new server endpoints and no eager bundle imports.

**Execution order:** Phase 1 → Phase 2 → Phase 3 → Phase 4 → Phase 5 → Final verification.

---

## Phase 1 — Backup restore correctness (BLOCKER + imported ID safety)

**Result:** Replace restore survives server refresh; imported custom dictionary entries cannot shadow bundled entries.

- [x] `[P1-T1][backup]` Return removed keys from `applyBackup` (added `ApplyBackupResult.removed` with per-map key arrays; replace reports removals, merge empty; tests cover immutability) in `app/src/lib/backup.ts`:
  - Extend `ApplyBackupResult`/`BackupChangedKeys` (or add a `removed` key structure) with removed `wordProgress`, `storyProgress`, `listeningMisses`, and `categories` keys for `replace` mode.
  - Keep existing summary counts and merge-by-updatedAt behavior unchanged.
  - Add unit tests in `app/src/lib/backup.test.ts` asserting removed keys are returned, inputs are not mutated, and merge mode reports no removals.
- [x] `[P1-T2][backup-sync]` Reconcile the sync outbox (added persisted suppressed word/story tombstones, replace enqueues deletions/tombstones, server merge filters them, enqueue clears tombstone; integration test covers server pull + local re-add) for replace restore in `app/src/lib/store.tsx` and `app/src/lib/syncQueue.ts`:
  - For removed categories: enqueue `enqueueDeletedCategory` using the removed key/name; for removed listening misses: enqueue `enqueueDeletedListeningMiss(sentenceId)`.
  - For removed `wordProgress`/`storyProgress` (the sync API has no delete payload): add a persisted local suppression tombstone (in `SyncOutbox` or a dedicated local kv structure) so `applyServerSyncToState` filters those remote keys instead of resurrecting them on the next `refreshFromServer`/sync pull. Clear a key’s tombstone when that record is later created or updated locally. Normalize/persist tombstones safely alongside the outbox.
  - Add integration tests covering: replace with fewer records → outbox contains deletions/suppressions → simulated server sync pull does not restore removed categories/listening misses/word/story progress; re-adding a tombstoned key later makes it visible again.
- [x] `[P1-T3][backup-validation]` Prevent imported `customDictionaryEntries` (BackupRestore rejects collisions with a clear error; store defensively filters and reports skipped; bundled entries preserved) from shadowing bundled/server dictionary entries:
  - Validate in `app/src/lib/backup.ts` or filter in `app/src/lib/store.tsx:1713-1721` so imported custom entries whose IDs collide with non-custom dictionary entries are rejected/reported or skipped, rather than replacing bundled entries.
  - Add a unit/component test with a backup custom entry `id: 1` proving bundled entries remain intact and the preview/error behavior is clear.
- [x] `[P1-T4][verify]` Run `npm run typecheck` and targeted tests: `src/lib/backup.test.ts`, backup/sync tests, `src/pages/BackupRestore.test.tsx`; verify backup export/import and replace behavior on a signed-in state — passed (typecheck + 8 targeted test files, 64 tests) `src/lib/backup.test.ts`, backup/sync tests, `src/pages/BackupRestore.test.tsx`; verify backup export/import and replace behavior on a signed-in state.

---

## Phase 2 — Daily challenge invalid/stale URL recovery

**Result:** A `q` at/above `total` with incomplete answers never renders a dead-end blank screen.

- [x] `[P2-T1][daily]` Canonicalize daily challenge question index (added `canonicalDailyQuestionIndex`; stale q at/past total with incomplete answers redirects to first unanswered; completion guard requires all valid answers; unit + page tests added) in `app/src/pages/DailyChallengePage.tsx` (with a pure helper in `app/src/lib/dailyChallenge.ts` if useful):
  - When fewer than `total` answers are valid and the requested `q` is `>= total`, redirect/clamp to the first unanswered question (or to `q=0`), rather than leaving `question === null` while `status === "in_progress"`.
  - Ensure the effect at `DailyChallengePage.tsx:258-261` only completes when all answers are valid, and otherwise produces a recoverable UI with question/actions.
  - Add unit/page tests for `q=total` with missing answers, `q=999`, and stale URL canonicalization; verify normal resume and completion paths still pass.

---

## Phase 3 — Settings page reflects externally imported settings

**Result:** Importing a backup while on Settings updates the visible controls without requiring a reload.

- [x] `[P3-T1][settings]` Synchronize `SettingsPage` local `pending` state (effect keyed on store settings ref, preserves invalid numeric fields, updates pause flags; component test imports backup and asserts controls update without remount) with store `settings` changes in `app/src/pages/SettingsPage.tsx:254`:
  - Add an effect/ref guard so when the store settings reference changes externally (e.g. `applyBackupImport`, server sync hydration), `pending` and pause-custom flags reinitialize from the new settings, while in-progress invalid numeric input edits still remain local and do not get clobbered.
  - Preserve existing auto-save behavior for local `patch()` updates.
  - Add a component test that renders Settings, imports a backup with different `script`/pinyin/theme/settings via `BackupRestore`, confirms, and asserts `#script-traditional` (and other controls) update immediately without remounting.

---

## Phase 4 — Audio preload cancellation is authoritative

**Result:** Stop/unmount cannot leave a late preloaded audio element behind.

- [x] `[P4-T1][audio]` Make cancellation authoritative in `app/src/lib/audio/clipPlayer.ts` (per-key in-flight operation cancellation + abort listener; post-resolve check; ReaderPage cancels on stop/unmount; deferred resolveMedia tests + ReaderPage unmount test added) and wire stop cleanup in `app/src/pages/ReaderPage.tsx:387-390`:
  - Track per-key cancellation/internal abort state inside `clipPlayer`; `cancelPreload`/`cancelAllPreloads`/`stopClip` must mark or abort in-flight tasks, and `preloadClipKey` must re-check cancellation after `resolveMedia` before creating/adding the `Audio` element.
  - Have `ReaderPage` stop handling abort the active preload controller (or rely solely on authoritative `cancelAllPreloads()` after fixing it).
  - Extend `app/src/lib/audio/clipPlayer.test.ts` with a deferred `resolveMedia` test proving `cancelAllPreloads()`/`stopClip()` during an in-flight preload stores no element and resolves false; add a ReaderPage test if wiring changes there.

---

## Phase 5 — Cloze activity dedupe across reloads

**Result:** Reloading an answered Cloze URL does not record another `cloze` activity event.

- [x] `[P5-T1][cloze]` Change recording in `app/src/pages/ClozePage.tsx` (records inside `answerOption` on user transition with dedupe key/window preserved; reload test with preserved IndexedDB proves idempotence and later answer increments once) to record only on the user answer transition (inside `answerOption`) rather than via an effect that fires for answered URLs loaded from state, while keeping the existing dedupe key/window.
  - Keep score/hskLevel payload semantics (`100` for correct, `0` otherwise).
  - Add a component test in `app/src/pages/ClozePage.test.tsx`: answer a question → one `cloze` activity event; re-render/reload the same answered URL → event count remains one; answer a later question → one additional event.

---

## Phase 6 — Final verification

- [x] `[P6-T1][verify]` Run `cd app && npm run typecheck` — passed
- [x] `[P6-T2][verify]` Run `cd app && npm test` (full suite) — 57 passed, 1 skipped; 481 passed, 11 skipped
- [x] `[P6-T3][verify]` Run `cd app && npx playwright test e2e/retention.spec.ts e2e/features.spec.ts e2e/journey.spec.ts` — 19 passed
- [x] `[P6-T4][verify]` Run `cd app && npm run perf:nav` and `cd app && npm run build` — perf all budgets PASS, production build passed
- [ ] `[P6-T5][verify]` [BLOCKED] iOS simulator build not required (no native/project files changed); Android debug build BLOCKED — `java -version` reports no Java Runtime in this environment.

---

## Risks / notes

- **Sync tombstones:** word/story progress has no server delete endpoint, so local suppression tombstones must be persisted/normalized with the outbox and must not block legitimate later local re-adds or conflict resolution. Add explicit tests around `applyServerSyncToState` merging.
- **Settings auto-save:** Do not reset `pending` while an invalid in-progress numeric input is being edited; only external store settings updates should resync local display state.
- **Preload cancellation:** Avoid leaking controllers/timers or aborting unrelated clips; keep `preloadClipKey` reusable for concurrent callers.
- **Daily challenge URL:** Keep seeded determinism and existing completion record semantics; only repair index canonicalization.
- **No new network dependency:** All fixes remain local-first/offline-safe.
