# Scratchpad — vocab-tags-fixes

Planning source: read-only review of branch `categories` vs `master` (commit `13801249`). Findings are the research; no re-discovery needed.

## Findings → tasks mapping

| Review finding | Severity | Task |
|---|---|---|
| Local tag ids never reconciled to server canonical ids; later word tag updates dropped; id collision drops remote tag | BLOCKER | 1.1 |
| Legacy outbox `wordProgress.categoryId` discarded and serialized as `tagIds: []` (clears tags) | BLOCKER | 1.2 |
| Deleted tag resurrects after sync (tombstone acked, backend ignores deletes, mock deletes); app sends deletes against contract | BLOCKER | 1.3 |
| Backup v2 export only writes `tags`/`tagIds`; old builds reading v2 lose tags | WARNING | 2.1 |
| Tag chip palette has 8 tones instead of contracted 5-tone `rem(id,5)` | WARNING | 2.2 |
| Vocab search pushes one history entry per keystroke | SUGGESTION | 2.3 |

## Decisions

- Local-first tag creation must not assume client ids are canonical server ids. Use a reserved local temp-id range, adopt canonical server ids in the sync response, and rewrite all local references (tags, both language buckets, active mirror, pending outbox word rows).
- Deletion suppression must be local-only durable state (not ackable server work). Stop sending `deleteTags`/`deleteCategories`; align `api-mock` with the real backend (ignore deletes).
- Backup export stays envelope `version: 2` and becomes additive by writing legacy `categories` + word `categoryId` aliases alongside `tags` + `tagIds`.
- Tag tone parity: match backend 5-tone palette/order and `rem(id, 5)`.

## Verification baseline (from review)

- `app npm run typecheck`: PASS
- `api-mock npm test`: 27 PASS
- Targeted vitest (5 files): 58 PASS
