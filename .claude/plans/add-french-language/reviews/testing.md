# Test Review: uncommitted French (`fr`) language-support changes

## Summary

- Verified all new French test files pass locally: `app` Vitest 7 files / 58 tests; `api-mock/test/french.test.mjs` 7 tests.
- Existing zh/ru/es tests were **not weakened or removed**. The only edits are expectation updates required by adding a fourth language (`languages.test.ts:25-26`, `56-62`; `spanishPersistence.test.ts:167,207,494,516`; `languageRouting.test.tsx:298`). No `.skip`/`.only` added. Two stale spots remain (`spanishPersistence.test.ts:495` loop still `['zh','ru','es']`; `languageRouting.test.tsx:295` title still says "mentions Spanish").
- French production code reuses the Spanish/Latin branches almost everywhere; UI parity tests are broad. Main gaps are **persistence/sync isolation depth** (much thinner than Spanish), **api-mock sync/practice assertions weaker than their own titles**, and several **assertions too loose to catch the behavior changed** (especially reading-aid hiding).

## Iron Law Violations

No Elixir/Mox violations (TypeScript/Vitest/Node-test repo, no Sandbox/Mox applicable). One analog anti-pattern: fixed sleep in Playwright at `app/e2e/french.spec.ts:342` (`waitForTimeout(600)`) — copied from `spanish.spec.ts:384` but still flaky-prone; prefer waiting on the persisted state/UI signal.

## Issues Found

### Critical

- None (no removed/disabled tests; no untested new public API with zero coverage; core French flows are exercised).

### Warnings

- [ ] **French persistence coverage is far below the Spanish suite it claims to mirror** (`frenchPersistence.test.ts:5` says "Mirrors the Spanish persistence coverage", but has 6 tests vs 14 in `spanishPersistence.test.ts`). Untested French paths:
  - conflict id prefixing `fr:` (`spanishPersistence.test.ts:549-607` has no French equivalent; `syncQueue` conflict-id logic is language-parametrized production code)
  - backup `merge` **and `replace`** preserving local zh, and legacy v1 backup leaving `fr` out (`spanishPersistence.test.ts:376-416`, `417-489`; French test only checks v2 merge + preview at `frenchPersistence.test.ts:121-147`)
  - activity persistence through IndexedDB and in-memory fallback (`spanishPersistence.test.ts:782-830`; French only checks pure `filterActivityByLanguage` at `frenchPersistence.test.ts:180-188`)
  - shared/global `settings`/`tags`/revision with French active, and pending outbox with `zh` + `fr` together (`frenchPersistence.test.ts:149-166` only checks `['fr']` and `['zh']` separately; Spanish checks `['zh','es']` at `spanishPersistence.test.ts:546`).
- [ ] **api-mock sync test title overclaims what it asserts** (`api-mock/test/french.test.mjs:465` "…while revision/settings/tags stay shared"). The test only posts `wordProgress`/`storyProgress` and checks wordProgress isolation; it never asserts `tags`/`categories`, `revision` equality, settings sharing, storyProgress read-back, listening-miss tombstones, or the reverse direction (a zh post must not appear in fr). Compare `api-mock/test/spanish.test.mjs:573-647`.
- [ ] **api-mock practice gating misses `POST /practice/assess`** (`api-mock/test/french.test.mjs:383`, only `GET /practice/config` checked at `:461-462`). Spanish tests 503 after validation (`spanish.test.mjs:551-572`). Also the new French-only error branch in `api-mock/src/app.mjs:1845` (`add at least one French word`) has zero coverage — no `word_list` request with empty word list is submitted.
- [ ] **Offline French listening grader accent-insensitivity is untested** (`app/src/lib/frenchDomain.test.ts:170-203`). The test sentence `"J'habite dans une petite maison avec ma famille."` contains no accented characters, so the NFD accent stripping in `listening.ts:219-233` (claimed by docs `docs/FRENCH_LANGUAGE_SUPPORT.md`) is never exercised for French (e.g. `ecole` vs `école`, `tres` vs `très`). The test also duplicates the exact-English assertion (`:189-195`) and omits the below-80 failing-partial case present for Spanish (`spanishDomain.test.ts:204-217`).
- [ ] **Weak flashcard level assertion**: `app/src/pages/frenchUiA.test.tsx:263` `expect(card.textContent).toMatch(/A1|C2/)` passes for either level and cannot detect wrong CEFR mapping; assert the exact expected label (fixture entry 1 is A1, entry 11 C2).
- [ ] **Reading-aid hiding in vocab car mode is not really tested**. Production changes hide pinyin in `VocabCarSelectStep.tsx:462`, `VocabCarPlayStep.tsx:110`, and pass `showReadingAid` from `VocabCarPage.tsx:515`, but `frenchUiA.test.tsx:274-281` only checks `vocab-car-word-1` contains `bonjour`/`A1`. Because `testFrDictionary` sets `pinyin === simplified` (`app/src/test/fixtures.ts:807`), a regression that still renders pinyin would also display `bonjour` and pass. `VocabCarPlayStep` playback reading-aid suppression has no test.
- [ ] **Cloze option reading suppression not asserted**: `frenchUiB.test.tsx:168-185` only asserts `cloze-sentence-pinyin` is absent; it never asserts the option/answer reading line is hidden (production `ClozePage.tsx:556,676,719`). For daily cloze the only check is the brittle DOM count `correctOption.querySelectorAll('span').length === 1` (`frenchUiB.test.tsx:221`).
- [ ] **“loads fr catalog/dictionary/forms … and caches them” does not test caching** (`app/src/lib/frenchDomain.test.ts:546-587`). `requested` is only checked with `toContain`; no second call/call-count assertion verifies cache reuse or per-language cache isolation.
- [ ] **No unit routing test for French**: `languageRouting.test.tsx` covers es/ru deep links, persistence and settings switching (`:154-257`) but no `/fr` equivalent; French onboarding click/persist only appears in Playwright (`e2e/french.spec.ts:8-35`).
- [ ] **Global test state cleanup**: `frenchPersistence.test.ts:168-203` mutates `setApiLanguage` with reset at the end only (leaks if an earlier assertion fails); `:205-217` calls `installFetchMock` without restoring `globalThis.fetch` (unlike `frenchDomain.test.ts:566-583` which restores in `finally`).

### Suggestions

- [ ] Add a StreamData/property-style roundtrip over `0..99,999`: `parseFrenchNumberAnswer(toFrenchWords(n)) === n` and `frenchNumberMatches(n, toFrenchWords(n))`. Current tests use ~54 handpicked vectors and do not cover negative/out-of-range fallbacks (`numbers.ts:771`, `:788`).
- [ ] Add api-mock French word-list splitter cases analogous to Spanish `spanish.test.mjs:326-340`: hyphen/apostrophe/ligature input (`peut-être`, `l'école`, `sœur`) and non-Latin-only input; assert `hsk_level_hint` key set exactly.
- [ ] Test the default app fetch mock French branches (`app/src/test/utils.tsx:215-230, 274-328`). `frenchUiB.test.tsx:322-329` overrides `/api/v1/community/levels` locally, bypassing the new `isFr` branch, so that branch is only indirectly covered by api-mock tests.
- [ ] Extend `spanishPersistence.test.ts:495` loop to include `'fr'` and update the stale test name at `languageRouting.test.tsx:295`.
- [ ] Add a French test for un-inflated surface matching preserving accents in cloze (`cloze.ts:313-340`) mirroring `spanishDomain.test.ts:382-430` (`cote` ≠ `côte`), and a test that `ru`/`zh` grading/display branches remain unchanged when French branches were added (`spanishDomain.test.ts:220-239`, `515-524`).
- [ ] Remove the duplicated gating test across `frenchUiA.test.tsx:283-295` and `frenchUiB.test.tsx:242-254` (keeps one copy, easier maintenance).
