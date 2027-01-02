# French mobile language support — review summary

Reviewed the uncommitted French parity implementation against the Spanish implementation and
the reference backend French worktree.

Verification evidence:
- French content pipeline assertions and validator pass (`content/fr`, `app/public/content/fr`).
- Full app unit/component suite passes (including new French domain, persistence, UI, number
  game, pack, and language routing coverage).
- api-mock full suite passes (including new `api-mock/test/french.test.mjs`).
- Contract test against a fresh mock passes.
- Targeted French Playwright journey passes (9 tests).
- Existing zh/ru/es generated outputs remain byte-identical after `build-content --language all`.

Review findings addressed before completion:
- Fixed `parseFrenchNumberAnswer` so punctuation/symbol-only input returns `null` instead of `0`
  (`app/src/lib/numbers.ts`; regression assertions in `numbers.test.ts`).
- Corrected learner-facing French rules examples (`app/src/lib/rules/french.ts`: `ch` example and
  accent-table examples).
- Added French contract coverage in `api.contract.test.ts`, stricter French forms/token ID
  validation in `scripts/validate-content.mjs`, accented French grader unit coverage, api-mock
  empty French word-list + practice-assess 503 checks, and replaced the fixed e2e wait with a
  network-idle wait.

Result: PASS WITH WARNINGS RESOLVED (all warnings addressed; suggestions not required).

