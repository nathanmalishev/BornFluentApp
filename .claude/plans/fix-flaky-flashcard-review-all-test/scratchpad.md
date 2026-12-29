# Scratchpad — fix flaky flashcard review-all test

Input: review finding from current session (`/skill:phx-review`).

## Selected concern tracks

- [x] **Review finding** — `app/src/pages/FlashcardsPage.test.tsx:187-220` expects `Reviewed 0 of 1` after rating the first card and switching to **Due only**. Route has no `seed`, so shuffle is random; when word `14` is first, rating it `good` removes the only due card and the due-only session renders the empty state.
- [x] **Reproduction** — confirmed intermittent failure across repeated isolated runs (1 failure in 11 runs) and in a combined targeted run.
- [x] **Test harness/context** — `renderApp` renders at the given route; `FlashcardsPage` uses `randomSeed()` when `seed` is absent (`app/src/pages/FlashcardsPage.tsx:378-386`).

## Design decision

- No production code change needed; behavior under test is correct.
- Make the test deterministic without depending on shuffle order: assert the **Due only** toggle before rating the first card (while word `14` is still due), or pin a seed verified to place a non-due card first. Prefer ordering the assertions before any rating so the test is independent of shuffle implementation.

## Dead ends / notes

- Adding an arbitrary fixed seed is deterministic but couples the test to the hash shuffle order; less clear than asserting due-only before mutating progress.
