# Plan: Fix pending tag rename suppression and tombstone id remapping

- **Slug:** `vocab-tags-rename-suppression`
- **Origin:** Review of uncommitted vocab-tags fixes (`.claude/plans/vocab-tags-fixes/`); one BLOCKER finding.
- **Repo:** React 19 + Capacitor app (`app/`) with local-first IndexedDB state/persisted sync outbox + `api-mock/`. Not a Phoenix repo; tasks use `[sync]`, `[state]`, `[test]`, `[verify]`.
- **Outcome:** Hydrate/reconcile never drops a pending local tag rename; stale-name tombstones stay tied to the old server row and never suppress the canonical renamed tag on later pulls; actual tag deletion tombstones keep working.
- **Scope decisions:**
  - `enqueueDeletedTag` remains the actual-delete path (removing pending upserts for that id is intended).
  - Add a tombstone-only helper for stale-server-name suppression that does not touch `outbox.tags`.
  - Do not remap `suppressedTags` ids during canonical-id adoption; tombstones refer to the old server row and are matched by old id/name.

## References

- Finding evidence: `app/src/lib/store.tsx:957-970`, `app/src/lib/store.tsx:1773-1775`, `app/src/lib/syncQueue.ts:369-387`, `app/src/lib/syncQueue.ts:595-612`, boot order `app/src/lib/store.tsx:1559-1573`.
- Contract: `.claude/plans/vocab-tags/plan.md` (§ Contract snapshot).

---

## Phase 1 — Fix rename suppression mechanics & verify [COMPLETE]

- [x] **1.1 [sync] Add tombstone-only suppression helper; preserve pending tag upserts; stop remapping tombstone ids**
  - In `app/src/lib/syncQueue.ts`, add a helper (e.g. `suppressTag(outbox, userId, tag)`) that:
    - calls `prepareOutbox`,
    - clears existing tombstones with the same tag name (old-name collision),
    - writes `{id, name}` into `suppressedTags` with a new seq,
    - **does not modify `outbox.tags`**, and does not make `hasPendingOutbox`/`pendingOutboxCount` treat it as server work.
  - Keep `enqueueDeletedTag` unchanged in behavior for real deletion (removes matching `outbox.tags[key]` and records tombstone); have it delegate tombstone writing to the helper if convenient.
  - In `remapOutboxTagIds`, remove the `suppressedTags` id-remapping loop; return the existing `suppressedTags` map untouched when remapping word/tag ids.
  - In `app/src/lib/store.tsx` (`applyTagSyncSideEffects`), use the new tombstone-only helper for the `suppressedTags` collected from `suppressedByRename`, not `enqueueDeletedTag`.
  - Ensure `applyServerSyncToState` still suppresses remote old rows via name/id (`pendingDeletedTagNames`/`suppressedTagIds`) and filters deleted remote tag ids from remote word rows; pending local tag upserts stay in `outbox.tags` so boot's `hasAnyPendingOutbox` schedules the flush.
  - Files: `app/src/lib/syncQueue.ts`, `app/src/lib/store.tsx`.
  - Done: added `suppressTag` (tombstone-only, clears same-name tombstones, leaves `outbox.tags` untouched); `enqueueDeletedTag` still removes matching upsert; removed `suppressedTags` remapping from `remapOutboxTagIds`; `applyTagSyncSideEffects` uses `suppressTag`. Verified typecheck + tags/syncQueue vitest (33 passed).

- [x] **1.2 [test] Add regression tests for offline rename pull-before-flush and tombstone isolation**
  - `app/src/lib/syncQueue.test.ts`: new helper preserves pending `outbox.tags` entry while adding a tombstone; `enqueueDeletedTag` still removes a pending tag upsert; `remapOutboxTagIds` rewrites `wordProgress.tagIds`/`tags` ids but leaves `suppressedTags` `{id, name}` unchanged.
  - `app/src/lib/tags.test.ts`:
    1. **Hydrate-before-flush:** local tag `{id:2, name:'Lesson 1', createdAt:C2, updatedAt:new}` with pending outbox tag `{id:2, name:'Lesson 1'}`; sync returns stale remote `{id:2, name:'Class 5', createdAt:C2, updatedAt:old}` (no canonical Lesson 1 yet). Expect local tag stays `Lesson 1` id2, `onTagSuppressed` reports `{id:2, name:'Class 5'}`, and outbox still contains pending tag `2 → Lesson 1`.
    2. **Tombstone not remapped:** with tombstone `{id:2, name:'Class 5'}` present, apply sync response containing remote `{id:3, name:'Lesson 1'}` and word `tagIds:[3]`, invoking `onTagIdMap` then `remapOutboxTagIds` on outbox. Expect local tag adopts id3 Lesson 1, words map to `[3]`, tombstone stays keyed/id `2` name `Class 5`, and a subsequent sync with remote tags `{id:2 Class 5, id:3 Lesson 1}` + words `tagIds:[3]` keeps only Lesson 1 id3 and word `tagIds:[3]` (does not suppress id3).
    3. Actual `deleteTag` / `enqueueDeletedTag` deletion still suppresses old tag across sync acks (existing tests remain green).
  - Files: `app/src/lib/syncQueue.test.ts`, `app/src/lib/tags.test.ts`.
  - Done: added syncQueue tests for `suppressTag` preserving pending tags, tombstone-only not pending, `enqueueDeletedTag` deletion behavior, and tombstone ids not remapped; added tags tests for hydrate-before-flush rename preservation and canonical-id adoption with tombstone isolation across two syncs. Verified typecheck + tags/syncQueue vitest (33 passed).

- [x] **1.3 [verify] Verification loop** — Run and record evidence in `.claude/plans/vocab-tags-rename-suppression/progress.md` and `docs/VERIFICATION.md`:
  - `cd app && npm run typecheck`
  - targeted vitest: `src/lib/tags.test.ts src/lib/syncQueue.test.ts src/pages/syncUx.test.tsx src/pages/backgroundSync.test.tsx src/pages/TagsPage.test.tsx`
  - `cd app && npm test`
  - `cd api-mock && npm test`
  - `cd app && npm run build`
  - `cd app && npx playwright test e2e/tags.spec.ts e2e/sync.spec.ts`
  - Acceptance: all green; no regression to existing 612 unit tests / 27 mock tests / targeted E2E.
  - Done: typecheck PASS; targeted 5 files / 50 passed; full app suite 76 passed + 1 skipped (617 passed / 13 skipped); api-mock 27 passed; build PASS; targeted E2E tags/sync 3 passed against fresh mock :8791. Evidence recorded in `progress.md` and `docs/VERIFICATION.md`.

---

## Risks / notes

- Boot runs hydrate before flush (`store.tsx:1559-1573`); tests must cover pull-before-push, not just flush response ordering.
- Tombstones intentionally refer to old server rows; if backend later supports rename/delete, tombstone cleanup can be revisited separately.
- Do not alter existing deletion tombstone behavior for `deleteTag` or backup replace.
