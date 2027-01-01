# Scratchpad — vocab-tags-rename-suppression

Planning source: review of uncommitted vocab-tags fixes. One BLOCKER finding:

- Rename-suppression side effects (`store.tsx:957-970`, `store.tsx:1773-1775`) route through `enqueueDeletedTag` (`syncQueue.ts:369-387`), which removes pending `outbox.tags[key]`. Boot hydrates before flushing (`store.tsx:1559-1573`), so an offline rename can lose its pending tag upsert during hydrate.
- `remapOutboxTagIds` remaps `suppressedTags` ids (`syncQueue.ts:595-612`). After local id `2` adopts canonical id `3`, an old-name tombstone `{id:2, name:'Class 5'}` becomes `{id:3, ...}` and later suppresses remote tag id `3` ("Lesson 1") via `tombstoneIds.has(remote.id)` (`store.tsx:926-929`), filtering valid tag links out of remote words.

## Decisions

- Keep `enqueueDeletedTag` for actual local tag deletion (removing pending upserts is desired there).
- Add a tombstone-only helper for stale-server-name suppression that only writes `suppressedTags` and never touches `outbox.tags`.
- Tombstones refer to the old server row; do not remap their ids when local tags adopt canonical ids. Match by name and old server id.
- No screenshot/native work needed for this fix.

## Mapping

| Finding | Task |
|---|---|
| Rename suppression drops pending upsert + tombstone id remap suppresses canonical tag | 1.1 |
| Regression coverage for both failure modes | 1.2 |
| Verification loop | 1.3 |
