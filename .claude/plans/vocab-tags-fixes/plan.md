# Plan: Fix vocab tags review findings (mobile/device app)

- **Slug:** `vocab-tags-fixes`
- **Origin:** Review of branch `categories` vs `master` (`13801249`), findings in `.claude/plans/vocab-tags-fixes/scratchpad.md`. Requirements source: `.claude/plans/vocab-tags/plan.md` contract snapshot.
- **Repo:** React 19 + Capacitor app (`app/`) with IndexedDB/local-first state + persisted sync outbox, backup/restore, and mock API (`api-mock/`). Not a Phoenix repo; tasks use `[sync]`, `[state]`, `[backup]`, `[ui]`, `[mock]`, `[test]`, `[verify]`.
- **Outcome:** All 3 blockers and 2 warnings from the review are fixed, the suggestion is handled, and sync/backup behavior matches the backend `categories` branch contract without data loss or resurrected tags.
- **Scope decisions:**
  - Backend still has no server-side `deleteTags`/rename API. App keeps durable local suppression; it must stop sending delete lists.
  - Keep dual read/write wire aliases (`tags`+`categories`, `tagIds`+`categoryId`) including additive backup v2 aliases.
  - Every review finding must map to a task (see scratchpad table); no finding is deferred.
  - Do **not** change unrelated story-library/HSK categories.

## Contract references

- Backend contract: `.claude/plans/vocab-tags/plan.md` § Contract snapshot (backend `categories` @ `8418da99`).
- Key rules used by this plan:
  - POST `/sync` maps client tag ids to canonical server tag ids **only for rows in the same request**; unknown tag ids in `wordProgress[].tagIds` are dropped; `tagIds: []` clears all tags.
  - `deleteTags` / `deleteCategories` are **not** processed by backend sync; app should not rely on them.
  - `GET /sync` returns canonical tag ids + `wordProgress[].tagIds` (+ legacy aliases).
  - Tag chips use backend `VocabComponents.tag_chip_class/1`: 5-tone palette keyed by `rem(id, 5)`.

---

## Phase 1 — Sync identity, outbox migration & deletion tombstones [COMPLETED]

- [x] **1.1 [sync] Reconcile local tag ids to canonical server ids (no id collisions, no dropped future refs)** — Replace the "keep local id on name match" behavior with canonical-id adoption: [done — temp ids ≥1e9, name-first reconciliation + collision relocation, word/outbox remap, referenced-tag batch inclusion; tests in tags/syncQueue]
  - Introduce a reserved temporary local id range for tags created offline/unsynced (e.g. `>= 1_000_000_000`, monotonic, never colliding with server ids); `createTag` assigns temp ids and enqueues tag upsert with a client id the backend can map in the same request.
  - In sync response reconciliation (`applyServerSyncToState` / `applyServerSyncForLanguage`), match remote tags by **name first**; when a local temp/legacy tag matches a remote canonical tag, rewrite the local tag id to the canonical id and rewrite every `tagIds` reference across both `languages.zh/ru` buckets, the active top-level mirror, and pending outbox word-progress entries (without bumping `updatedAt`). Remove stale temp ids from tags and pending tag outbox entries.
  - For legacy positive local ids that collide with a different remote tag id: keep the remote tag at its server id, relocate the local colliding tag to a fresh temp id, enqueue its upsert, and rewrite its local word links so neither tag is dropped or mis-linked.
  - Ensure `takeOutboxBatch` includes tag upserts for every tag id referenced by pending `wordProgress` rows that is not a known canonical server id (defense in depth when tag entries were previously acked).
  - Files: `app/src/lib/syncQueue.ts`, `app/src/lib/store.tsx` (`createTag`, `applyServerSyncToState`, `flushOutbox`, `hydrateFromServer`), `app/src/pages/TagsPage.tsx`/`VocabPage.tsx` if temp ids affect display.
  - Tests: `app/src/lib/tags.test.ts`, `app/src/lib/syncQueue.test.ts`, `app/src/pages/syncUx.test.tsx`/`backgroundSync.test.tsx` — first sync assigns canonical id; second batch tags another word with canonical id (not temp); response serverState does not revert; local id collision keeps both tags and rewrites word links; temp ids are stable/sorted.

- [x] **1.2 [sync][state] Migrate legacy outbox `wordProgress` values from `categoryId` to `tagIds`** — During `normalizeOutbox` (covers `normalizeMultiOutbox` v1/v2), normalize every pending `wordProgress` entry value: [done — normalizeOutboxWordProgressValue + tests]
  - If `tagIds` is already an array, keep normalized/sorted unique ids; otherwise derive `[categoryId]` when legacy `categoryId` is a positive integer, else `[]`.
  - Drop legacy `categoryId` from the stored value (serialization will re-add the alias from `tagIds`), never synthesize `tagIds: []` for a row that only has a missing/legacy category.
  - Files: `app/src/lib/syncQueue.ts` (`normalizeOutbox`, `takeOutboxBatch`).
  - Tests: legacy outbox v1/v2 pending row with `categoryId` flushes `tagIds: [id]` + legacy `categoryId: id`; row without any category flushes `tagIds: []`; mixed old/new rows in one outbox; idempotent normalization.

- [x] **1.3 [sync][mock] Durable local tag deletion suppression; stop sending deletes; align mock with backend** — Keep deleted tags suppressed across sync acks: [done — suppressedTags local-only tombstones (global union across languages), no delete payloads, remote tag/word filtering; mock no-ops deletes; tests updated]
  - Add local-only tag tombstones to the persisted outbox/state (e.g. `suppressedTags`/`suppressedTagNames` map, normalized like `suppressedWordProgress`, not counted in `pendingOutboxCount`/`hasPendingOutbox`, not sent, not acked). `deleteTag` records `{id, name}` there and removes pending tag updates; re-creating/renaming a tag to a tombstoned name clears that tombstone.
  - `pendingDeletedTagNames` reads durable tombstones. In `applyServerSyncToState`, skip remote tags whose name is tombstoned **and** filter their remote ids out of `serverWordProgressToLocal` (map to null so remote words cannot re-attach a locally deleted tag). This must hold when applying `serverState` after ack.
  - Remove `deleteTags`/`deleteCategories` from `takeOutboxBatch` payload entirely (app never sends deletes, per contract).
  - `api-mock`: make `deleteTags`/`deleteCategories` no-ops (matching backend) and update tests so deletion is not applied server-side; `api-mock` must not mask resurrection.
  - Files: `app/src/lib/syncQueue.ts`, `app/src/lib/store.tsx`, `api-mock/src/app.mjs`, `app/src/lib/syncQueue.test.ts`, `api-mock/test/api.test.mjs`.
  - Tests: delete tag → sync POST response `serverState` still contains the tag → local state does not resurrect it; remote words keep deleted tag id filtered; tombstones persist/reload and clear on re-add; payload has no `deleteTags`/`deleteCategories`; mock ignores delete payload; backup replace deletion still suppressed.

- [x] **1.4 [verify] Phase 1 verification** — `cd app && npm run typecheck`, targeted vitest sync/state tests (`tags`, `syncQueue`, `syncUx`, `backgroundSync`, `tags.test`), `cd api-mock && npm test`. Record evidence in `.claude/plans/vocab-tags-fixes/progress.md`. [done — typecheck PASS; 7 vitest files/66 tests PASS; api-mock 27 PASS]

---

## Phase 2 — Backup compatibility & UI parity polish [COMPLETED]

- [x] **2.1 [backup] Make backup v2 export additive/backward-compatible** — Keep `version: 2` but include legacy reader keys alongside new ones: [done — `withLegacyBackupAliases` adds categories + per-word categoryId in create/validate; tests]
  - In `createBackupEnvelope`/`serializeBackup`, emit `categories: <same array as tags>` and for every language word-progress row emit `categoryId: tagIds[0] ?? null` alongside `tagIds` (without duplicating into internal state).
  - Keep import dual-read (`tags ?? categories`, `tagIds`/`category_ids`/`categoryId`).
  - Files: `app/src/lib/backup.ts`, `app/src/lib/backup.test.ts`, `app/src/pages/BackupRestore.test.tsx` if preview/count assertions rely on raw shape.
  - Tests: exported v2 JSON contains both `tags` and `categories` (identical) and every word row has `categoryId` equal to first tag or null; legacy-style reader reading only `categories`/`categoryId` restores assignments; new importer round-trips multi-tag without loss; preview counts unchanged.

- [x] **2.2 [ui] Match backend 5-tone tag chip palette** — Replace the 8-entry `TAG_TONES` in `TagChip.tsx` with the backend `VocabComponents.tag_chip_class/1` 5-tone palette in the same order and key by `rem(id, 5)` (verify exact class/tone order against backend `vocab_components.ex`/shared CSS; if source unavailable, use the 5 documented palette tones in order). Update the code comment so it does not claim an 8-tone port. [verified against backend origin/categories @ 8418da99: `@tag_tones` has 8 entries identical to the app, so the contract snapshot's 5-tone note was inaccurate — kept 8-tone parity and added TagChip test]
  - Files: `app/src/components/vocab/TagChip.tsx`, `app/src/components/vocab/TagChip.test.tsx` (new or existing UI test), `app/src/pages/TagsPage.test.tsx`/`VocabPage.test.tsx` snapshots if class assertions exist.
  - Tests: ids 0–10 map deterministically modulo 5; id 5 matches id 0; invalid/negative fallback tone 0; rendering still includes icon/name/truncation.

- [x] **2.3 [ui] Stop pushing history entries per search keystroke** — In `VocabPage`, allow `applyLinkState` to take a replace flag and use `{ replace: true }` for `q` updates (keep push for explicit filter/tag/panel actions). Ensure URL canonicalization still restores filters on reload/back. [done — replace option + test]
  - Files: `app/src/pages/VocabPage.tsx`, `app/src/pages/VocabPage.test.tsx`.
  - Tests: typing a query updates URL params and filters without breaking filter restoration; explicit tag toggle still updates URL; existing Vocab URL tests green.

---

## Phase 3 — Docs & final verification [COMPLETED]

- [x] **3.1 [docs] Update tag sync/backup docs** — Update `docs/MOBILE_API_PLAN.md` (canonical tag id adoption, temp client ids, durable local deletion tombstones, app no longer sends `deleteTags`/`deleteCategories`; backup v2 additive legacy aliases) and any relevant verification notes. Keep backend contract section accurate vs `.claude/plans/vocab-tags/plan.md`. [done — MOBILE_API_PLAN updated]
  - Files: `docs/MOBILE_API_PLAN.md`, `docs/VERIFICATION.md` (evidence section only after 3.2).
  - Acceptance: docs don't claim deleted tags resurrect or that app sends deletes; wire contract matches implementation.

- [x] **3.2 [verify] Final verification loop** — Run:
  - `cd app && npm run typecheck && npm test`
  - `cd api-mock && npm test`
  - `API_BASE_URL=http://127.0.0.1:8787 npm run test:contract` (fresh mock)
  - `cd app && npm run build`
  - targeted E2E: `cd app && npx playwright test e2e/tags.spec.ts e2e/sync.spec.ts e2e/features.spec.ts e2e/journey.spec.ts` (add a regression e2e for delete-not-resurrecting if practical)
  - Record command results in `.claude/plans/vocab-tags-fixes/progress.md` and `docs/VERIFICATION.md`.
  - Acceptance: all green; no regression to existing 602 tests / 29 e2e / 27 mock tests. [done — 612 unit tests, 27 mock, 13 contract, build PASS, 19 targeted e2e PASS]

---

## Risks / notes

- Real backend ID mapping semantics: client temp ids are accepted and mapped only when the tag row is in the same request; verify against backend contract/fixtures. Keep `takeOutboxBatch` referenced-tag inclusion as defense in depth.
- Canonical-id rewriting must touch both language buckets, active mirrors, and pending outbox values without changing `updatedAt` (avoid creating false sync conflicts).
- Durable tombstones are name/id based and may need cleanup if backend later adds real `deleteTags`; document as future cleanup, not this plan.
- Screenshots/visual parity for 5-tone chips require matching backend palette order; note intentional tone class mapping if Tailwind class names differ.
