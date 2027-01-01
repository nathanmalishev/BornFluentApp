# Progress — vocab-tags-rename-suppression

- [2026-01-11] Started P1-T1: add tombstone-only tag suppression helper, keep pending tag upserts, stop remapping tombstone ids.
- Completed P1-T1: added `suppressTag` tombstone-only helper; `applyTagSyncSideEffects` uses it; removed suppressedTags id remap from `remapOutboxTagIds`; pending tag upserts preserved. Verified `npm run typecheck` + vitest tags/syncQueue (33 passed).
- Completed P1-T2: regression tests for hydrate-before-flush rename preservation, tombstone id isolation across canonical adoption, suppressTag vs enqueueDeletedTag. Verified typecheck + vitest tags/syncQueue (33 passed).
- [2026-01-11] Started P1-T3: full verification loop (typecheck, targeted+full vitest, api-mock, build, E2E).
- Completed P1-T3: `npm run typecheck` PASS; targeted vitest (tags/syncQueue/syncUx/backgroundSync/TagsPage) 5 files / 50 passed; full `npm test` 76 passed + 1 skipped (617 passed / 13 skipped); `api-mock` 27 passed; `npm run build` PASS; targeted Playwright `e2e/tags.spec.ts e2e/sync.spec.ts` 3 passed against a fresh mock on :8791 (service :8787 was already occupied by a pre-existing mock). Evidence appended to `docs/VERIFICATION.md`.
