# Plan: Fix flaky flashcard review-all test

Fixes the single warning from the review of the offline-mode / Pleco / category-review changes.

## Tasks

- [x] 1. Update `app/src/pages/FlashcardsPage.test.tsx` ("reviews all words in a category when all=true, ignoring due dates and status") so the **Due only** assertion does not depend on which card the random shuffle selects first. Move the `flashcard-review-due-only` click and `Reviewed 0 of 1` assertion before reviewing/rating the first card, keeping the initial assertions proving all 4 category words are included (`All words`, `Reviewed 0 of 4`, `4 remaining`). Then re-enter all-words mode (or keep the rating assertion in a separate deterministic step/seed) and verify reviewing a card still advances to `Reviewed 1 of 4`. — Split into `reviews all words in a category when all=true, ignoring due dates and status` (rating assertion only) and `can switch from reviewing all words in a category to due-only cards` (due-only toggle asserted before rating); no order dependency remains.
- [x] 2. Consider adding a small deterministic seed to the route (`?category=1&all=true&seed=...`) only if the test still needs stable ordering for post-rating assertions. — Not needed after splitting the tests.
- [x] 3. Verify: `cd app && npm run typecheck`, run `npx vitest run src/pages/FlashcardsPage.test.tsx` repeatedly (e.g. 10x) to confirm no flake, then run the full `npm test -- --run`. — typecheck passed; FlashcardsPage.test.tsx 8/8 passed 10 consecutive runs; full suite 409 passed / 11 skipped (46 files passed, 1 skipped).
