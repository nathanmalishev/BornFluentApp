# Progress — fix flaky flashcard review-all test

## 2026-01-01 — Task 1 started
- Scope: `app/src/pages/FlashcardsPage.test.tsx` all-review test.
- Decision: split the random-order-independent **Due only** toggle assertion from the rating assertion instead of relying on shuffle order. No production change needed.

## 2026-01-01 — Tasks 1-3 completed
- Split `FlashcardsPage.test.tsx` all-review coverage into deterministic tests: all-review rating (`Reviewed 1 of 4`) and due-only toggle (`Reviewed 0 of 1`) asserted before any rating.
- No fixed seed needed; test no longer depends on shuffle order.
- Verified: `npm run typecheck` passed; `npx vitest run src/pages/FlashcardsPage.test.tsx` passed 8/8 across 10 consecutive runs; `npm test -- --run` passed 409 tests, 11 skipped.
