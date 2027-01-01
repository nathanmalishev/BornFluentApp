# Progress — vocab-tags-fixes

## Phase 1 — Sync identity, outbox migration & deletion tombstones [IN_PROGRESS]
- Started 1.1: canonical tag id reconciliation + temp local tag ids.
- Completed 1.1: reserved temp ids (`LOCAL_TAG_ID_BASE`), name-first canonical adoption + legacy collision relocation, state/outbox remap, referenced-tag upserts in batches. Verified: `npm run typecheck`; vitest tags/syncQueue/VocabPage/TagsPage/syncUx/backgroundSync → 59 passed.
- Completed 1.2: `normalizeOutboxWordProgressValue` migrates legacy `categoryId` → `tagIds`, drops legacy fields, idempotent. Verified: typecheck + syncQueue/tags vitest 27 passed.
- Completed 1.3: `suppressedTags` local-only tombstones (legacy deletedTags/deletedCategories migrated, not counted/acked/sent), global across language outboxes, remote tags/word tag ids filtered, re-add clears tombstone; mock ignores delete payloads. Verified typecheck + targeted 50 tests; mock 27.
- Completed 1.4 Phase 1 verification: typecheck PASS; vitest tags/syncQueue/syncUx/backgroundSync/VocabPage/TagsPage/BackupRestore → 66 passed; api-mock → 27 passed.
- Completed 2.1: backup v2 export writes legacy `categories` + per-word `categoryId` aliases in both create/validate paths; new/legacy round-trip tests pass.
- Completed 2.2: verified backend `vocab_components.ex` @ `8418da99` has 8 tones matching app (contract note said 5); kept parity, updated comment, added TagChip tests. Verified typecheck + TagChip test.
- Completed 2.3: Vocab search updates use `{ replace: true }`; test covers search + tag scope interaction. Verified typecheck + VocabPage 17 passed.
- Completed 3.1: MOBILE_API_PLAN documents temp/canonical tag ids, durable tombstones/no deletes, legacy outbox migration, additive backup aliases.
- Started 3.2: final verification loop.
- Completed 3.2: typecheck PASS; app npm test 76 files passed / 1 skipped (612 passed / 13 skipped); api-mock 27 passed; contract 13 passed vs fresh mock :8790; build PASS; targeted E2E tags/sync/features/journey 19 passed. Evidence recorded in docs/VERIFICATION.md.
