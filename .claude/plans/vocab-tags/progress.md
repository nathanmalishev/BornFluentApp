# Progress — vocab-tags (mobile/device app)

## Phase 0 — Contract lock & mock parity [COMPLETED]
- Locked final backend contract @ `8418da99` (docs/MOBILE_API.md, mobile_json.ex, sync.ex, vocabulary.ex, tags/vocab/flashcards LiveViews).
- Updated `api-mock` GET/POST sync for tags + legacy categories/tagIds/categoryId semantics; 27 mock tests pass.
- Extended `api.contract.test.ts` with tags/legacy payload round-trips; 13 contract tests pass against fresh mock.

## Phase 1 — Domain types, persisted state & backup migration [COMPLETED]
- `Tag` type, `WordProgress.tagIds`, shared store selectors; persisted state migration (`app-state-v1` schemaVersion 4) converts legacy categories/categoryId in flat + language buckets.
- Outbox migration (`bf:sync-outbox-v2`) categories/deletedCategories → tags/deletedTags.
- Backup v2 tags + legacy categories/categoryId import compatibility; BackupRestore UI copy/counts updated.

## Phase 2 — Store tag model & selectors [COMPLETED]
- Tag CRUD (`createTag/createTagStrict/updateTag/deleteTag`), multi-tag word helpers (`setWordTags/addWordTag/removeWordTag/toggleWordTag`), import with `tagIds`/`tagNames`/`addToExisting` and `updated` report.
- `dueWords`/`dueCount`/`dueLevelCounts` take `TagScope`; `dueTagCounts` returns `{all, untagged, tags}`; `dueTagCounts`/ANY-ALL-untagged covered by tests.

## Phase 3 — Sync, outbox, conflicts & offline compatibility [COMPLETED]
- Dual-read `tags ?? categories`, `tagIds ?? [categoryId]`; dual-write identical `tags`/`categories` and word `tagIds` + legacy `categoryId` (never `tagIds: null`).
- Tag outbox ack/coalescing/deletion suppression; conflict detection/UI copy for tags; fixed stale server tag row reverting local rename (regression test in `src/lib/tags.test.ts`).
- Documented backend has no `deleteTags`/rename sync endpoint; app keeps client-side suppression.

## Phase 4 — Tags manager route & page [COMPLETED]
- Replaced CategoriesPage with `TagsPage` at `/vocab/tags` (+ `/zh`, `/ru`), legacy `/vocab/categories` redirect preserving query params, App lazy loader/prefetch/deep links updated.
- Tags manager mirrors TagsLive IDs/copy: create/rename/delete, URL `?edit=`, validation, summary/counts, shared TagChip palette; updated More/Account/Legal copy.

## Phase 5 — Vocab, Flashcards, car mode & custom stories [COMPLETED]
- VocabPage: URL-driven `filter/q/tags/tag_match/edit_tags/import`, tag filter chips + ANY/ALL/untagged, per-word tag editor + inline create, multi-tag import with add-to-existing, review links.
- FlashcardsPage/flashcards.ts: tag-based session/params/counts, desktop + mobile tag picker, ANY/ALL/untagged, header labels/card chips, empty states, legacy `category=` canonicalization.
- Car mode: multi-tag selection/filter, `tagIds`/`tagNames` queue metadata, artist fallback.
- Custom stories: saved words filtered by tags (URL params), drop `category_id` payload reliance, copy updates.

## Phase 6 — Tests, E2E, docs & verification [COMPLETED]
- Full unit/component suite updated + new tags tests: `npm test` → 75 files passed / 1 skipped, 602 passed / 13 skipped.
- New `app/e2e/tags.spec.ts` + journey import update: Playwright 29 passed.
- Docs updated: MOBILE_API_PLAN, PORTING_GUIDE, RUSSIAN_LANGUAGE_SUPPORT, MISSING_FEATURES, BACKEND_LISTING_ENDPOINTS, APP_STORE_LISTING, VERIFICATION.
- Screenshot scripts remapped to `/vocab/tags` (legacy artifact names retained); native/web screenshot recapture deferred (requires capture pipeline/reference server).
- `npm run typecheck`, `npm run build`, `npm run perf:nav` PASS; contract 13 passed against fresh mock.
