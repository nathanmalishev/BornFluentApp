# Plan: Migrate Vocabulary Categories → Tags (mobile/device app)

- **Slug:** `vocab-tags`
- **Upstream plan:** `~/coding/language_app/language_app__worktrees/categories/.claude/plans/vocab-tags/plan.md` (branch `categories`)
- **Repo:** React 19 + Capacitor 7 app (`app/`) with local-first IndexedDB state, persisted sync outbox, backup/restore, and mock API (`api-mock/`). Not a Phoenix repo; tasks use `[state]`, `[sync]`, `[ui]`, `[mock]`, `[test]`, `[verify]`.
- **Outcome:** The device app mirrors the backend/web migration from one category per word to zero-or-more tags:
  - Tags can be created/renamed/deleted; words carry `tagIds: number[]`.
  - Tag filters combine with ANY / ALL and include an "untagged" scope in `/vocab`, `/vocab/review`, car mode, and custom-story saved-word picking.
  - `/vocab/tags` is the canonical manager route; legacy `/vocab/categories` canonicalizes to it.
  - Sync, persisted state, outbox, backups, import, and API mocks stay backward-compatible with old payloads/storage during rollout.
- **Scope decisions:**
  - Tags are **user-global** (shared across language buckets), matching backend `vocab_tags` and existing `categories`.
  - **Dual read / dual write** the legacy `categories` + `categoryId` wire fields alongside `tags` + `tagIds` while the backend/web migration rolls out.
  - Keep the existing local-first delete behavior (client-side suppression of deleted names) because mobile sync deletes are not server-processed; track a backend follow-up for `deleteTags`.
  - Leave story-level "categories" (`library` official/community/mine, HSK car categories, F-Droid/store categories) untouched — they are unrelated to vocabulary tags.

## Contract snapshot (from backend `categories` branch @ `8418da99`, all plan phases complete)

Source of truth: backend `lib/language_app_web/mobile_json.ex`, `lib/language_app/mobile_api/sync.ex`, `lib/language_app/vocabulary.ex`, `docs/MOBILE_API.md` (updated upstream), web `tags_live.ex`, `vocab_live.ex`, `flashcards_live.ex`, `vocab_components.ex`, migration `20261231003822_migrate_vocab_categories_to_tags.exs`.

- **Schemas:** `vocab_tags(id, user_id, name, inserted_at, updated_at)` unique `(user_id, name)`, trimmed name 1–40 chars; `vocab_word_tags(user_word_progress_id, tag_id)` unique pair; `vocab_tag_tombstones(name, replacement_tag_id?, changed_at)`. Migration copies category ids/assignments/tombstones 1:1, then drops `user_word_progress.category_id` and old tables.
- **GET `/api/v1/sync`:**
  - `tags: [{id, name, createdAt, updatedAt}]` **and** `categories` with the same array (legacy alias).
  - `wordProgress[]`: adds `tagIds: number[]` (sorted tags) and keeps `categoryId: List.first(tag_ids)` (legacy alias, null when untagged).
  - `revision` now includes max `Tag.updated_at` and max `WordTag.updated_at`.
- **POST `/api/v1/sync`:**
  - Accepts `tags` (preferred) or legacy `categories`; each row `{id?, name, createdAt?, updatedAt?}`. Names trimmed, non-empty, ≤40; upserted per user by name; client id is mapped to canonical server tag id for rows in the same request. Tombstone reconciliation maps renamed names to `replacement_tag_id` and skips deleted names (returning mapped ids in `serverState`).
  - `wordProgress[].tagIds` semantics (final backend):
    - `tagIds: []` clears all tags; `tagIds: null` or key absent leaves tags unchanged (omit for legacy path); valid list sets exact set of mapped client tag ids (unknown ids dropped); malformed non-list skips the whole row instead of clearing.
  - Legacy `categoryId` (only read when `tagIds` key is absent): `null` clears all tags; unknown/deleted id leaves surviving tags unchanged; id already attached leaves tags unchanged (idempotent echo); new id on untagged word sets `[id]`; new id on tagged word replaces the lowest-id primary tag while keeping other tags; malformed non-integer skips the row.
  - Omit both keys to leave tags unchanged. Map tag names/ids after upserting `tags`/`categories`.
  - `deleteTags` / `deleteCategories` are **not** processed by sync (documented upstream); app never sends deletes.
  - Note: server uses `tags || categories`, and `[]` is truthy in Elixir — dual-write must always send identical `tags` and `categories` values.
- **Web URL contract (mirror these exactly):**
  - `/vocab/tags` canonical; `/vocab/categories` legacy route aliases it. Rename/edit driven by `?edit=<tagId>`; invalid/removed edit id canonicalizes away.
  - `/vocab`: query params `filter` (`all|needs_practice|learning|known`), `q` (search), `tags` (`untagged` or sorted comma-separated tag ids; any `untagged` token wins), `tag_match` (`any|all`, forced `any` unless ≥2 selected tags and not untagged), `edit_tags` (entry id whose tag editor is open; canonicalized away if not in saved words), `import` (import panel open state). Tag filter element IDs and copy follow backend `vocab_live.ex` (e.g. `#vocab-tag-filter-all`, `#vocab-tag-filter-<id>`, `#vocab-tag-filter-untagged`, `#vocab-tag-match-any|all`, `#vocab-manage-tags-link`, import `#vocab-import-tags`, `#vocab-import-tag-<id>`, `#vocab-import-new-tags`, `#vocab-import-add-existing`).
  - Word cards: `#vocab-tags-<entryId>`, `#vocab-tag-<entryId>-<tagId>`, `#vocab-edit-tags-<entryId>`, `#vocab-tag-editor-<entryId>`, `#vocab-tag-toggle-<entryId>-<tagId>`, `#vocab-new-tag-form-<entryId>`, `#vocab-new-tag-name-<entryId>`, `#vocab-new-tag-submit-<entryId>`.
  - `/vocab/review`: query params `tags`, `tag_match`, `level`, plus existing session params (`mode`, `seed`, etc.). Legacy `category` param read and canonicalized to tags. Element IDs: `#flashcard-tag-filters`, `#flashcard-tag-all`, `#flashcard-tag-<id>`, `#flashcard-tag-untagged`, `#flashcard-tag-match`, `#flashcard-tag-match-any|all`, `#flashcard-tag-labels`, `#flashcard-tag-label-<id>`, `#flashcard-tag-label-untagged`, `#flashcard-filter-reset`, `#flashcard-card-tags`, `#flashcard-card-tag-<id>`, `#review-all-tags`; mobile settings button `#flashcard-mobile-settings-button` with filter indicator dot.
  - Tags page IDs: `#tags-page`, `#tags-back-link`, `#tag-new-panel`, `#tag-new-form`, `#tag-new-name`, `#tag-create-submit`, `#tags-summary`, `#tags-list-section`, `#tags-count`, `#tags-empty`, `#tags-list`, `#tag-row-<id>`, `#tag-edit-form-<id>`, `#tag-edit-name-<id>`, `#tag-save-<id>`, `#tag-cancel-<id>`, `#tag-delete-<id>`, `#tag-name-<id>`, `#tag-word-count-<id>`, `#tag-due-count-<id>`, `#tag-edit-<id>`. Counts copy: "No words"/"1 word"/"N words", "Nothing due"/"1 due"/"N due". Summary shows Tags count + Tagged words `X/Y`. Delete keeps other tags or makes words untagged.
- **Tag chip styling:** deterministic tone from backend `VocabComponents.tag_chip_class/1` (5-tone palette keyed by `rem(id, 5)`); chips show hero-tag icon + name.
- **Custom stories:** backend custom-story create still ignores `category_id` (not in request attrs); device sends explicit `word_list_text`, so tag filtering for saved-word picking is client-side and `category_id` can be dropped from payloads.

---

## Open questions / risks (updated)

1. **Resolved — web URL params.** Exact web params are `tags` (`untagged` or comma-separated ids), `tag_match` (`any|all`), `filter`, `q`, `edit_tags`, `import`, and `edit` on `/vocab/tags`. Legacy `category=`/`category_filter=` must be read and canonicalized via replace so old links still work.
2. **Confirmed — mobile delete/rename.** Backend never processes `deleteTags`/`deleteCategories`; tags upsert by name (no rename on sync). Preserve current client-side deletion suppression and stop sending delete lists; document that mobile rename creates/reuses a new tag by name until backend adds rename/delete support. Do not lose other tag links on legacy sync echoes.
3. **Resolved — legacy cleanup.** Keep dual-read (`tags ?? categories`, `tagIds ?? [categoryId]`) and dual-write (`tags`+`categories` identical array, `tagIds`+legacy `categoryId` = first tag) through this migration so updated devices keep working against older backends and old devices against the new backend. Cleanup is out of scope for this plan.
4. **Persistence migration risk.** `app-state-v1`, outbox `bf:sync-outbox-v2`, and backup v2 files all contain `categories`/`categoryId`. Migrations must be idempotent, run on every load path (unit/component tests use `renderApp` helpers), and never drop word progress or tag assignments.
5. **Sync `tagIds: null` vs `[]`.** To clear tags from device, send `tagIds: []` (and legacy `categoryId: null`); never send `tagIds: null` for a clear (server treats null as no-op). When a word has tags and legacy backend is in play, dual-writing `categoryId = firstTagId` cannot express multi-tag removal by itself, which is fine because new backend prefers `tagIds`.

---

## Phase 0 — Contract lock & mock parity

- [x] **0.1 [verify] Lock the API contract with the backend branch** — Re-read backend `mobile_json.ex`, `sync.ex`, `vocabulary.ex`, and updated `docs/MOBILE_API.md` (once P4-T4 lands); record exact GET/POST `/sync` tag shapes, mapping rules, and web URL params in a scratch note. Confirm whether `deleteTags`/custom-story tag support will land.
  - Files: `.claude/plans/vocab-tags/` notes; `docs/MOBILE_API_PLAN.md` after implementation.
  - Acceptance: no unresolved contract ambiguity for Phase 3; open questions above answered or explicitly deferred with a compatibility fallback.

- [x] **0.2 [mock] Extend `api-mock` sync + custom requests for tags** — Support `tags` and legacy `categories` in GET/POST `/sync` (upsert by name with client-id → server-id map, keep both response keys), `wordProgress.tagIds` + `categoryId` aliasing (absent preserves, `[]`/`null` clears), revision bumps on tag/link changes; keep legacy `categories` payloads working. Keep `category_id` accepted on custom requests as a legacy no-op.
  - Files: `api-mock/src/app.mjs`, `api-mock/test/api.test.mjs`, `api-mock/test/russian.test.mjs`.
  - Tests: tags round-trip; legacy categories payload still works; multi-tag assignment + clear semantics; mixed `tagIds` client-id mapping; GET returns both `tags` and `categories`.
  - Acceptance: `cd api-mock && npm test` green.

- [x] **0.3 [test] Update API contract test for tags** — Assert `GET /sync` exposes `tags` + legacy `categories` and `wordProgress[].tagIds` + `categoryId`; assert POST tag upsert/word tag assignment works against mock/backend.
  - Files: `app/src/lib/api.contract.test.ts`.
  - Acceptance: `API_BASE_URL=http://127.0.0.1:8787 npm run test:contract` green (mock), and runnable against the backend `categories` branch when available.

---

## Phase 1 — Domain types, persisted state & backup migration

- [x] **1.1 [state] Replace `Category` with multi-tag `Tag` types** — `Tag { id; name; createdAt; updatedAt? }`; `WordProgress.tagIds: number[]` (canonical, always sorted/unique) while retaining optional legacy `categoryId` only at hydration boundaries. Remove `Category`/`categoryId` from canonical runtime types.
  - Files: `app/src/lib/types.ts`, `app/src/lib/store.tsx` (`Category`, `WordProgress`, `PersistedState`), `app/src/lib/flashcards.ts` types.
  - Acceptance: `npm run typecheck` only fails on call sites to be migrated in later phases (tracked explicitly).

- [x] **1.2 [state] Migrate persisted local state (`app-state-v1`) to tags** — On load: `categories → tags`; for every language bucket and flat mirror, `wordProgress[key].categoryId → tagIds: [id]` (or `[]`), drop legacy field; bump state `schemaVersion` (current v3 → v4) and keep idempotent for already-migrated data. Tags remain global/shared; word progress stays per-language.
  - Files: `app/src/lib/store.tsx` (`loadPersisted`, `normalizeState`, `defaultState`, bucket helpers), `app/src/lib/db.ts` if kv shape helpers needed.
  - Tests: old v3 snapshot with categories/categoryId migrates without loss; v4 reload is stable; legacy flat zh mirror migrates; tags survive language switches; malformed rows drop safely.
  - Acceptance: existing persisted installs boot cleanly with assignments intact.

- [x] **1.3 [state] Migrate persisted outbox (`bf:sync-outbox-v2`) to tags** — Normalize `categories → tags` and `deletedCategories → deletedTags` (keeping entry seqs and values); preserve v1 legacy migration path into zh buckets. Define `tags`: `{ id, name, createdAt?, updatedAt? }`, deleted tag entries `{ id, name }`.
  - Files: `app/src/lib/syncQueue.ts` (`normalizeOutbox`, `normalizeMultiOutbox`, `createEmptyOutbox`, entry helpers).
  - Tests: legacy outbox v2 with pending categories/deletedCategories loads into tags; pending count/suppression still works; round-trip persistence.
  - Acceptance: pending local edits from pre-upgrade builds are not lost or duplicated.

- [x] **1.4 [backup] Backup/restore v2 compatibility for tags** — Add `tags: Tag[]` to `BackupData`; normalize imported backups that have `categories` and/or word-progress `categoryId`; normalize WordProgress `tagIds`. Keep envelope `version: 2` additive (no format break) or bump to v3 with v1/v2 import support — choose additive v2 if safe. Merge/replace summaries and preview counts use `tags`; update `BackupRestore.tsx` copy ("tags", per-tag counts).
  - Files: `app/src/lib/backup.ts`, `app/src/components/BackupRestore.tsx`, `app/src/lib/store.tsx` (applyBackup sync enqueue of tags), tests `app/src/lib/backup.test.ts`, `app/src/pages/BackupRestore.test.tsx`.
  - Tests: round-trip multi-tag backup; v2 backup with categories/categoryId imports into tags; merge preserves other tag links; invalid tags rejected; preview counts.
  - Acceptance: old backup files restore with assignments intact; new backups round-trip.

---

## Phase 2 — Store: tag CRUD, multi-tag words, filters & import

- [x] **2.1 [state] Tag CRUD actions + sync enqueue** — Replace `createCategory`/`createCategoryStrict`/`updateCategory`/`deleteCategory` with `createTag`, `createTagStrict`, `updateTag`, `deleteTag` (unique trimmed names per user, max 40 chars matching backend); local ids; enqueue tag upsert/delete in outbox; delete removes tag links from all word progress rows (words keep other tags or become untagged) and suppresses remote deleted names while pending. Keep `AppContext` API names consistent with web/context style.
  - Files: `app/src/lib/store.tsx`.
  - Tests: create duplicate rejection, rename validation, delete clears links across all language buckets, outbox enqueue/suppression, offline behavior.
  - Acceptance: same UX guarantees as old category CRUD, now with many-to-many links.

- [x] **2.2 [state] Multi-tag word assignment helpers + import** — Add `setWordTags(entryId, tagIds)`, `addWordTag(entryId, tagId)`, `removeWordTag(entryId, tagId)`, `toggleWordTag(entryId, tagId)`; extend `updateWordProgress` options from `categoryId` to `tagIds`; import accepts `tagIds?: number[]`, `tagNames?: string[]`, `addToExisting?: boolean` (backend P2-T4 semantics: append vs replace/move), creates missing tags by name, reports imported/updated/tags; fill-tag-first behavior uses first selected/new tag. Every word change touches `updatedAt` and enqueues word progress with `tagIds`.
  - Files: `app/src/lib/store.tsx`, `app/src/components/vocab/...` callers.
  - Tests: add/remove/toggle idempotence, dedupe/sort, unknown ids ignored, import with existing tags + new tag names, add-to-existing vs move, report shape.
  - Acceptance: words can hold zero/one/many tags and every change syncs.

- [x] **2.3 [state] Tag-aware selectors (due/filter/counts)** — Replace category filters with:
  - `tagScope(opts)` supporting `all`, `untagged`, and `{ tagIds: number[], match: 'any' | 'all' }`.
  - `dueWords`, `dueCount`, `dueLevelCounts` accepting tag scope; `dueTagCounts` counting per-tag due/total words plus `untagged` and `all`; `hasUntaggedWords`; `matchesTags` helper.
  - Legacy `'uncategorized'` callers mapped to `untagged` where still present in UI/params.
  - Files: `app/src/lib/store.tsx`, `app/src/lib/flashcards.ts` (`inCategoryScope` → `inTagScope`, `dueCategoryCounts` → `dueTagCounts`, normalizers, session parameter parsing, URL param encode/decode), `app/src/lib/srs.ts` if it reads `categoryId`.
  - Tests: ANY/ALL/untagged correctness with multi-tag words; counts per tag/level; empty-selection semantics (no tags selected = all); determinism/sorting.
  - Acceptance: all pure selector tests updated/added; no `categoryId` reads remain in selectors.

- [x] **2.4 [verify] Remove dead category-only helpers/fields** — Delete `Category` type/helpers, `categoryId` stores, `dueCategoryCounts`, old import category options after callers migrate; keep `categoryId`/`categories` only in legacy serialization/normalization adapters (API/sync/backup/URL params).
  - Files: `app/src/lib/store.tsx`, `app/src/lib/flashcards.ts`, `app/src/lib/types.ts`.
  - Acceptance: `rg 'categoryId|categories' app/src` shows only deliberate legacy adapters/comments and tests.

---

## Phase 3 — Sync, outbox, conflicts & offline compatibility

- [x] **3.1 [sync] API types and sync state for tags** — `SyncState` gains `tags: any[]` while keeping legacy `categories`; add typed `SyncWordProgressRow` with `tagIds?: number[]`, `categoryId?: number | null`. Read tags from `sync.tags ?? sync.categories ?? []`; read word tags from `tagIds` when present, else `categoryId != null ? [categoryId] : []`.
  - Files: `app/src/lib/api.ts`, `app/src/lib/store.tsx` (`hydrateFromServer`, `serverCategoriesToLocal` → `serverTagsToLocal`, `serverWordProgressToLocal`).
  - Tests: hydration from new payload; hydration from legacy payload; both present prefers tags/tagIds; sorted/deduped tagIds.
  - Acceptance: app syncs correctly against new backend and old payload fixtures.

- [x] **3.2 [sync] Outbox payload dual-write + response reconciliation** — Rename outbox collections to `tags`/`deletedTags` (migrated in 1.3). Batch payload sends `tags` **and** `categories` (identical array) plus word progress with `tagIds` **and** legacy `categoryId` = first tag id (or `null`); send `deleteTags`/`deleteCategories` legacy list only if currently sent (backend ignores; harmless). Coalescing/override/ack: add `tags` ack map, keep ack semantics from `pendingCategoryKeys` → `pendingTagKeys`, `pendingDeletedTagNames`. Ensure word progress updates always carry `tagIds` (so tag removals sync) and that tag upserts are included in the same batch whenever word rows reference local-only tag ids.
  - Files: `app/src/lib/syncQueue.ts`, `app/src/lib/store.tsx` (flush/hydrate/conflict actions).
  - Tests: batch shape for tags + word tagIds + legacy fields; empty tag list handling (`tags: []` + `categories: []` consistent); ack clears only acknowledged entries; word edits referencing new tags include those tags; remote tag id remap updates local word tagIds.
  - Acceptance: `syncQueue.test.ts` updated; zero data loss on mixed legacy/new responses.

- [x] **3.3 [sync] Conflict detection & UI copy** — `detectSyncConflicts` compares pending tags by id with `remoteTags` (legacy fallback), labels conflicts as tags; `SyncConflictDialog` and conflict resolution actions use tags and merge/update links; pending deleted tag names suppress re-adding pulled tags; banner counts include tags.
  - Files: `app/src/lib/syncQueue.ts`, `app/src/lib/store.tsx`, `app/src/components/SyncConflictDialog.tsx`, `app/src/pages/AccountPage.tsx`, `app/src/pages/MorePage.tsx` sync status copy if counts listed.
  - Tests: `app/src/lib/syncQueue.test.ts`, `app/src/pages/syncUx.test.tsx`, `app/src/pages/backgroundSync.test.tsx`.
  - Acceptance: conflict flows work for tags/word-tag edits; copy reads naturally ("tag" not "category").

- [x] **3.4 [sync] Verify rename/delete behavior against backend branch** — Document and test (manual or contract script) what happens when device renames/deletes a tag and syncs to backend `categories` branch; confirm client-side suppression prevents resurrection; file/add a task upstream if `deleteTags` or rename support is required.
  - Files: `.claude/plans/vocab-tags/` notes; `app/src/lib/api.contract.test.ts` optional scenario.
  - Acceptance: behavior documented; no silent data loss/duplication in a mixed web+mobile session.

---

## Phase 4 — Tags manager route & page

- [x] **4.1 [ui] Replace CategoriesPage with TagsPage and routes** — New/renamed `app/src/pages/TagsPage.tsx` at `/vocab/tags` (with language prefixes `/zh/vocab/tags`, `/ru/vocab/tags`). Register lazy loader and prefetch mapping in `App.tsx` (`tags`), redirect/canonicalize legacy `/vocab/categories` to `/vocab/tags` preserving query params (use replace), and update deep-link/path mappings (`languageRouting`). Copy: "Tags", "Tag words by class, topic, teacher, or anything else — then combine tags in review." Deleting a tag keeps words' other tags / makes them untagged.
  - Files: `app/src/pages/TagsPage.tsx` (rename `CategoriesPage.tsx`), `app/src/App.tsx`, `app/src/lib/languages.ts` if path helpers list routes, tests `app/src/pages/CategoriesPage.test.tsx` → `TagsPage.test.tsx`, `app/src/pages/languageRouting.test.tsx`, `app/src/pages/russianUi.test.tsx`.
  - Acceptance: `/vocab/tags` works; `/vocab/categories` redirects; no category route left in nav/tests.

- [x] **4.2 [ui] Tags manager parity with web TagsLive** — Create/rename/delete tags; pretty cards with word count + due count (or tagged-words summary matching backend TagsLive: total tags, tagged/untagged word counts); URL-driven rename (`?edit=<id>`), canonicalize invalid/removed edit ids; validation/errors/flashes; sorted tags; hero-tag icon/chips with deterministic tone classes shared with Vocab cards (see 4.3). Mirror web element IDs where practical so Playwright/screenshot parity is easy: `tags-page`, `tags-back-link`, `tag-new-panel`, `tag-new-form`, `tag-new-name`, `tag-create-submit`, `tags-summary`, `tags-list-section`, `tags-count`, `tags-empty`, `tags-list`, `tag-row-<id>`, `tag-edit-<id>`, `tag-delete-<id>`, `tag-edit-form-<id>`, `tag-edit-name-<id>`, `tag-save-<id>`, `tag-cancel-<id>`, `tag-name-<id>`, `tag-word-count-<id>`, `tag-due-count-<id>`.
  - Files: `TagsPage.tsx`, `app/src/components/vocab/` shared tag chip component/styles.
  - Tests: create/rename/delete flows, duplicate/invalid names, URL edit restore + canonicalization on reload, counts for multi-tag words and untagged.
  - Acceptance: `TagsPage.test.tsx` green; parity with backend `tags_live.ex` behavior.

- [x] **4.3 [ui] Shared tag chips/copy** — Add a reusable tag chip/selector component (deterministic tone from tag id, max 40 chars, accessible labels, `#vocab-tags-<entryId>`, `#vocab-tag-<entryId>-<tagId>` etc. matching backend `vocab_components.ex` where sensible). Update nav/links: Vocab "Manage tags" (`#vocab-tags-link` or keep legacy `#vocab-manage-categories-link` updated), back links, More/Account copy, Russian translations/tests where strings are asserted.
  - Files: `app/src/components/vocab/TagChip.tsx` (new), `app/src/pages/VocabPage.tsx`, `app/src/pages/TagsPage.tsx`, `app/src/pages/MorePage.tsx`, `app/src/pages/AccountPage.tsx`, `app/src/pages/russianUi.test.tsx`.
  - Acceptance: chips render/truncate consistently; no stale "category" copy on vocab/tag surfaces.

---

## Phase 5 — Vocab, Flashcards, car mode & custom stories multi-tag UX

- [x] **5.1 [ui] VocabPage tags UI + URL-driven filters** — Replace single category filter with multi-tag filters:
  - URL params (`tags`, `tag_match=any|all`, legacy `category` read/canonicalized to tags); status and search filters also URL-driven for parity with web P4-T2; reload/back restores state.
  - Filter UI: multi-select tag picker/chips + Any/All toggle + Untagged scope; counts; reset.
  - Word cards show multiple tag chips (`#vocab-tag-<entryId>-<tagId>`); per-word tag editor toggle (`#vocab-edit-tags-<entryId>`, `#vocab-tag-editor-<entryId>`, `#vocab-tag-toggle-<entryId>-<tagId>`, `#vocab-new-tag-form-<entryId>`, `#vocab-new-tag-name-<entryId>`, `#vocab-new-tag-submit-<entryId>`) to add/remove/create tags inline.
  - Import panel: multi-tag selection (existing tags multi-select), new tag name(s), add-to-existing vs move semantics, report copy (`Imported N words into <tags>`, moved), error copy for invalid tags. Update link to `/vocab/tags`.
  - Review links build `/vocab/review?tags=...&tag_match=...` (and untagged) plus "Review entire tag scope" link (`#review-entire-tag-link`; keep legacy id if useful).
  - Files: `app/src/pages/VocabPage.tsx`, tests `app/src/pages/VocabPage.test.tsx`.
  - Tests: multi-tag ANY/ALL/untagged filtering, URL canonicalization/restore, inline tag create/toggle, import with existing+new tags and add-to-existing, review link params, legacy `?category=` handling.
  - Acceptance: parity with web `VocabLive` once backend P4-T2 lands; all Vocab tests pass.

- [x] **5.2 [ui] FlashcardsPage multi-tag review picker** — Replace single category picker with multi-tag picker (desktop + mobile): ANY/ALL toggle, untagged option, counts; URL encode/decode (`tags`, `tag_match`, keep `all=true` review-all scope); canonicalize invalid/removed tags; reload restores session mode/selection; scoped queue uses tag filters; header/card tag chips; empty states and reset filters; "Review all words in …" copy uses tags.
  - Files: `app/src/pages/FlashcardsPage.tsx`, `app/src/lib/flashcards.ts` (params/session builder), tests `app/src/lib/flashcards.test.ts`, `app/src/pages/FlashcardsPage.test.tsx`.
  - Tests: normalize/parse/encode tag params + legacy `category`; ANY/ALL/untagged session building; picker interactions desktop/mobile; reload restore; empty state; reset filters; review-all-in-scope.
  - Acceptance: parity with web `FlashcardsLive` once backend P4-T3 lands; all flashcard tests pass.

- [x] **5.3 [ui] Car mode / VocabCar tags** — `VocabCarSelectStep` filter by multi-tag (reuse vocab tag scope) or single-tag selector; `VocabCarPage`/`vocabCarQueue` carry `tagIds`/tag names (replace `categoryId`/`categoryName`); queue metadata uses first tag name or "Vocabulary" as artist; tag chips in selection rows. Update `CarModePage` if it renders vocab categories.
  - Files: `app/src/pages/VocabCarPage.tsx`, `app/src/components/vocab/VocabCarSelectStep.tsx`, `app/src/components/vocab/VocabCarPlayStep.tsx`, `app/src/components/vocab/vocabCarQueue.ts`, tests `VocabCarPage.test.tsx`, `vocabCarQueue.test.ts`, `CarModePage.test.tsx`, `CarModeHomePage.test.tsx`.
  - Tests: queue metadata with multiple tags; filter scope; chips; existing car flows green.
  - Acceptance: car mode works offline with tags and existing queue/audio tests pass.

- [x] **5.4 [ui] Custom story saved-word picking by tags** — `CustomDetailsPage` (and `CustomNewPage` copy) group/filter saved words by tags (ANY/ALL/untagged or a single tag selector matching web if simpler) instead of one category; selected words still sent explicitly via `word_list_text`; drop reliance on `category_id` (keep sending a harmless legacy value only if needed for old backends, clearly marked). URL `?category=` parameter canonicalized to tag scope params; copy updates ("Pick tags…", "No saved words in …").
  - Files: `app/src/pages/CustomDetailsPage.tsx`, `app/src/pages/CustomNewPage.tsx`, tests `app/src/pages/CustomStory.test.tsx`.
  - Tests: saved-word counts/filtering by tags, empty-tag guard, payload includes selected words without requiring category_id, URL canonicalization.
  - Acceptance: custom story submission remains byte-compatible in fields the backend accepts; tests updated.

- [x] **5.5 [ui] Remaining surfaces audit** — Sweep remaining UI/test references (`ListeningGamePage`, `ToneGuessPage`, `ClozePage`, `ProgressPage`, `ScriptPreference`, `activityRecording`, `languageRouting`, `russianDomain`, `srs`, `listening` etc.) for category assumptions; update copy/tests only where vocabulary categories were meant. Leave story-library/HSK "categories" untouched.
  - Files: as found via `rg -i 'categor' app/src`.
  - Acceptance: no stale vocabulary-category UI remains; unrelated story categories still named categories.

---

## Phase 6 — Tests, E2E, docs, screenshot parity & verification

- [x] **6.1 [test] Full unit/component test migration + new tag coverage** — Update all category-based tests to tags and add focused coverage: state/outbox/backup migrations, multi-tag selectors ANY/ALL/untagged, tag CRUD, inline tag editor, multi-tag import, flashcards scoped sessions, car queue, api-mock, contract test.
  - Files: all test files found by `rg -l -i 'category|categories' app/src api-mock app/e2e`.
  - Acceptance: `cd app && npm test` and `cd api-mock && npm test` green.

- [x] **6.2 [test] E2E journeys for tags** — Update `e2e/journey.spec.ts` (import into new tag, rename/edit, filter), `e2e/features.spec.ts`, `e2e/sync.spec.ts`, `e2e/russian.spec.ts`; add flow: create tags → assign multiple tags to a word → filter ANY vs ALL vs untagged → review scoped queue → reload restores URL/session → sync payload/response round-trip with mock.
  - Files: `app/e2e/*.spec.ts`.
  - Acceptance: `cd app && npm run test:e2e` green.

- [x] **6.3 [docs] Update docs for tags** — Update `docs/MOBILE_API_PLAN.md` (types, sync payload, custom request notes, legacy aliases), `docs/RUSSIAN_LANGUAGE_SUPPORT.md` (shared tags), `docs/PORTING_GUIDE.md` (context API), `docs/VERIFICATION.md` (new run matrix/evidence), `docs/MISSING_FEATURES.md` wording; note parity with backend `docs/MOBILE_API.md` once upstream updates.
  - Acceptance: docs match implemented wire contract and behavior.

- [x] **6.4 [verify] Synchronize screenshots & parity checks** — Replace/extend category screens: `app/scripts/screens.mjs` route `/ru/vocab/categories` → `/ru/vocab/tags` (and `39-categories-ru` → tags naming or map), `capture-reference-ru.mjs`, `compare-reference.mjs` mapping; add a Vocab multi-tag filter screenshot if web has one. Re-run screenshot comparison after UI settles.
  - Files: `app/scripts/screens.mjs`, `app/scripts/screenshots/*.mjs`, `screenshots/*` report artifacts.
  - Acceptance: `cd app && npm run screens:compare` passes (or documented intentional deviations).

- [x] **6.5 [verify] Full verification loop** — Run:
  - `cd app && npm run typecheck && npm test`
  - `cd api-mock && npm test`
  - `API_BASE_URL=http://127.0.0.1:8787 npm run test:contract` (and against backend `categories` branch if available)
  - `cd app && npm run build && npx playwright test`
  - `cd app && npm run perf:nav` (bottom-nav budget still green)
  - `cd app && npm run sync:native` / native builds only if UI/native assets changed materially.
  - Acceptance: all green; record results in `docs/VERIFICATION.md` and `.claude/plans/vocab-tags/progress.md`.


---

## Completion summary (mobile/device app)

- **Implemented:** tags data model + persisting/outbox/backup migrations (`schemaVersion` 4, `bf:sync-outbox-v2` legacy migration, backup v2 legacy category import); tag CRUD, per-word multi-tag assignment, multi-tag import (`tagIds`/`tagNames`/`addToExisting`), ANY/ALL/untagged selectors; dual read/write sync contract (`tags`+`categories`, `tagIds`+`categoryId`, `deleteTags`+`deleteCategories`), conflict detection/dialog for tags, and stale-row protection so a local rename is not reverted by an older server row returned by name-upsert sync; `/vocab/tags` manager (legacy `/vocab/categories` redirect), multi-tag VocabPage, FlashcardsPage, car mode, custom-story saved-word picking by tags, docs, mocks, and tests.
- **Verification:** `npm run typecheck`; `npm test` → 75 files passed / 1 skipped, 602 tests passed / 13 skipped; `npm run build`; `npx playwright test` → 29 passed (incl. new `e2e/tags.spec.ts`); `api-mock npm test` → 27 passed; contract tests against fresh mock → 13 passed; `npm run perf:nav` → PASS.
- **Notes / follow-ups:** screenshot scripts were remapped to `/vocab/tags` and legacy artifact names retained; native/web screenshot recapture/parity run requires the capture pipeline + reference backend and was not run in this environment. Backend sync still has no server-side `deleteTags`/rename API (documented in `docs/MOBILE_API_PLAN.md`); the app keeps local deletion suppression and creates/reuses tags by name on rename.
