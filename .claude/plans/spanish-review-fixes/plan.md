# Spanish Review Fixes — Mobile App Plan

**Status:** COMPLETED
**Depth:** deep (content pipeline, stored state/sync/backup, UI correctness, mock contract, validation)
**Input:** `/skill:phx-review` findings on the Spanish (`es`) language-support diff (base `d6b6bec5`) in this worktree.
**Goal:** Resolve every finding from the Spanish review — fixing broken Spanish Cloze/Daily exercises, forms precedence, rules content, offline pack visibility, mock contract drift, validation gaps, and pre-existing language-race issues extended to `es` — while keeping Chinese (`zh`) and Russian (`ru`) behavior, copy, IDs, and build outputs unchanged.

**Evidence:** This plan is derived directly from the completed code review (Iron Law #7). Evidence citations below come from the review; no additional research phase was required.

**Data-flow map (non-LiveView app):**
```
content/es/{words,stories}.json
  -> scripts/build-content.mjs -> app/public/content/es/{catalog,dictionary,forms}.json
  -> app/src/lib/catalog.ts -> store dictionary/forms indexes
  -> cloze.ts / dailyChallenge.ts -> ClozePage / DailyChallengePage (F1)
  -> store.importWords / customHelpers -> vocab import & custom stories (F2)
  -> api-mock/src/content.mjs loads same built JSON -> validation/hints (F2, F9)
app/src/lib/store.tsx <-> app/src/lib/api.ts (apiLanguage global) -> outbox/sync/pull (P1, P2)
backup.ts <-> store.applyBackupImport -> per-language outboxes (P3)
packs.ts (media manifest) + PackList.tsx (numbers packs) -> offline settings (P4, F4)
readerModel.ts -> toneOf -> SentenceList data-tone (F6)
```

---

## Phase 1 — Spanish correctness fixes (review findings F1–F10) [COMPLETED]

- [x] `[FIX-F1][cloze]` **BLOCKER — Show inflected token surfaces in Spanish Cloze and Daily Challenge** — Added optional `ClozeBlank.surface/reading` (es only), propagated through daily cloze options, ClozePage/DailyChallengePage display overrides; tests added in spanishDomain + spanishUiB.
  - Files: `app/src/lib/cloze.ts`, `app/src/lib/dailyChallenge.ts`, `app/src/pages/ClozePage.tsx`, `app/src/pages/DailyChallengePage.tsx`, tests (`app/src/lib/cloze.test.ts`, `app/src/lib/spanishDomain.test.ts`, `app/src/pages/spanishUiB.test.tsx`, or new page tests).
  - Problem: Spanish candidate matching uses `token.dictionaryEntryId` (`cloze.ts:318-333`), so inflected tokens (e.g. `Soy` → `ser`, `una` → `un`, `pequeña` → `pequeño`) are chosen as blanks, but `ClozePage.tsx:606-611,637-644` and `dailyChallenge.ts:277-281` / `DailyChallengePage.tsx:547-551,593-595` display `entry.simplified` (lemma) for the blank and options. 1,614/4,967 (32.5%) Spanish tokens are affected.
  - Implementation:
    - Extend `ClozeBlank` (`cloze.ts:31-38`) with optional `surface?: string` and `reading?: string` captured from `candidate.token.surface` / `tonePinyin`/token `pinyin` when the matched token's surface differs from the entry (or always for `es`, keeping zh/ru behavior unchanged).
    - In `sentenceCandidates`/`buildClozeRounds` (`cloze.ts:420-445`) store that surface/reading on the blank; keep `options` as `DictionaryEntry[]` and `entry` as the lemma for correctness/option IDs.
    - `ClozePage`: render the answered blank as the selected option if it is the correct entry, using `blank.surface ?? entryDisplay(selectedEntry, …)`; for option labels, when `option.id === blank.entry.id` and `blank.surface` exists show `blank.surface` (and `blank.reading ?? option.pinyin` as the reading). Update the fallback range lookup (`ClozePage.tsx:121`) to prefer `blank.surface` over `blank.entry.simplified`.
    - `dailyChallenge.ts:clozeQuestionFromRound` / `DailyChallengePage.tsx:chineseOptionDisplay` + blank render: apply the same correct-option surface override (correct option display = `round.blank.surface`, answered blank uses that for the correct selection; distractor choices keep dictionary display).
    - Ensure zh and ru output/rounds/UI remain identical (`surface` only used when language is `es`/when present; check existing cloze/daily snapshots/tests).
  - Tests:
    - Unit (`spanishDomain.test.ts`): round whose sentence contains `"Soy …"` exposes blank `surface: 'Soy'` / correct option display semantics.
    - Page/UI (`spanishUiB.test.tsx` or focused `ClozePage.spanish.test.tsx` + `DailyChallengePage.spanish.test.tsx`): Spanish cloze sentence replaces `Soy` with a blank and shows option text `Soy` (not `ser`), and after answering the sentence renders `Soy` (grammatical `"Soy una mujer…"`); daily cloze behaves the same. Existing zh/ru cloze/daily tests stay green.

- [x] `[FIX-F2][content]` **WARNING — Fix Spanish forms precedence and mock level shadowing** — build-content two-pass headword-first; regenerated es/forms.json (3939 keys, 9 collisions fixed); mock headword max-level + forms don't overwrite; validator headword/value assertions; tests added.
  - Files: `scripts/build-content.mjs`, generated `app/public/content/es/forms.json`, `api-mock/src/content.mjs`, `scripts/validate-content.mjs`, tests (`app/src/lib/spanishDomain.test.ts`, `app/src/lib/catalog.test.ts`, `api-mock/test/spanish.test.mjs`, vocab import test).
  - Problem: `build-content.mjs:600-608` inserts `[entry.simplified, ...forms]` source-order first-wins, so 9 headwords map to an earlier verb's form entry (`como→26 (comer)` instead of `27`; also `trabajo`, `pasado`, `camino`, `sentido`, `viaje`, `cambio`, `encuentro`, `limpio`). Backend `tokenizer/spanish.ex:116` `Map.merge(forms, index.by_surface)` lets headwords win. `api-mock/src/content.mjs:208-217` lets lower form levels overwrite headword levels (`pasado` 3→2, `camino` 2→1, `encuentro` 3→2, `cambio` 3→2). `store.tsx:3213-3221` falls back to forms for case-sensitive miss (`Como` → `comer`).
  - Implementation:
    - Refactor `buildSpanish` forms construction into two passes: first register all normalized `entry.simplified → id` headwords; then register normalized form surfaces only when the key is not already present (do not overwrite a headword). Keep formCount at 3,971 and unique key count unchanged (3,939) unless collisions change counts; update expected counts if needed.
    - `api-mock/src/content.mjs`: when loading dictionary entries, exact headword levels must take precedence (never let a form lower an existing headword level; for duplicate headwords prefer the highest level, mirroring backend `exact_levels`). Re-check `levelForWord`/`validateWordList` for `pasado`, `camino`, `encuentro`, `cambio`.
    - Regenerate `app/public/content/es/forms.json` via `node scripts/build-content.mjs --language es`; confirm zh/ru outputs byte-identical (`git diff --exit-code` on zh/ru built files).
    - Add validator assertion in `scripts/validate-content.mjs` (after `:403`): for every ES dictionary entry, `forms[normalize(entry.simplified)] === entry.id`; also assert every forms value maps to a valid dictionary id (if not already).
  - Tests:
    - `spanishDomain.test.ts`: assert `built.lookup('como') === 27` (not 26), `pasado`/`camino`/`encuentro`/`cambio` headword ids/levels.
    - Mock (`api-mock/test/spanish.test.mjs`): word-list validate for `'pasado camino encuentro cambio'` returns headword levels and suggested `3` (not 2); `hola casas` test adapts only if forms keys change.
    - Vocab import test: importing `Como` under `/es/vocab` resolves to dictionary entry `como` (id 27), not a new custom entry or `comer`.

- [x] `[FIX-F3][rules]` **WARNING — Correct factual errors in Spanish rules content** — Fixed llana/jóvenes rule, verdad example, Espáña/lée/reading stress errors, removed accented monosyllables, corrected difícil/solución/fácil spellings; guard test added.
  - File: `app/src/lib/rules/spanish.ts`; verify `app/src/pages/RulesPage.test.tsx` / `app/src/lib/rules/rules.test.ts`.
  - Fixes:
    - `:81` remove `jóvenes (JO-ve-nes)` from the llana rule; use a true llana example (e.g. `joven` → `JO-ven`) and mention `jóvenes` under esdrújulas/exceptions (or add `música`, `árbol`).
    - `:163` replace `la pared` (ends `-ed`) with a genuine suffix example such as `la verdad` (or `la canción, la nación, la ciudad, la virtud, la costumbre`).
    - `:59` fix reading `Españá` → `Espáña` (stress on `pa`).
    - `:49` fix `léé` → `lée` (or `le-e` style matching app convention; only one stressed syllable).
    - `:193` stop respelling `difícil→difísil`, `solución→soluzión`, `fácil→fásil`; keep correct spelling with stress marking only (`difícil` → `difícil`/`difícil` with marked stressed vowel per app convention, `solución` → `soluzión` is wrong; use `solución`, `fácil`).
    - Audit remaining `reading:` examples (`:54`, `:116-126`, `:182-187`, `:244-262`, `:370-380`, `:446-458`) and remove accent marks from monosyllables (`Lá`, `Ún`, `Múy`, `Óy`, `fuí`, `Ayér`, `pán`, etc.) to match the app's stress-reading convention used in `content/es` (`en`, `un` unmarked). Fix any other stress syllable errors found (`Vívo` is fine for `vivo`; `Lá lláve…` → `La lláve…`).
  - Tests: keep existing rules structural tests passing; add a small content guard test if practical (e.g. no reading contains `Españá`/`léé`/`difísil`/`soluzión`/`fásil` and no reading marks known monosyllables), otherwise rely on manual verification.

- [x] `[FIX-F4][packs-ui]` **WARNING — Scope number packs to the active language in offline Settings** — PackList derives pack language from meta/packId (legacy numbers→zh), filters numbers by active language; tests updated.
  - File: `app/src/components/offline/PackList.tsx`, test `app/src/components/offline/PackList.spanish.test.tsx`.
  - Problem: `PackList.tsx:93` filters `numbers` packs only by `features.numberGames` (true for both zh and es); installed `numbers-es` shows under zh Settings and legacy `numbers` shows under es Settings (duplicate titles; removing deletes the other language's pack).
  - Implementation: compute pack language:
    - `const packLanguage = status.descriptor.meta?.language ?? (status.packId === 'numbers' ? 'zh' : status.packId.startsWith('numbers-') ? status.packId.slice('numbers-'.length) : language);`
    - For `numbers`: `return features.numberGames && packLanguage === language;`
    - Keep `community-story` filter as-is; keep other types visible.
  - Tests: update/add `PackList.spanish.test.tsx`: installed `numbers-es` hidden under zh settings and visible under es; installed legacy `numbers` hidden under es and visible under zh; community filters unchanged; ru still hides numbers packs.

- [x] `[FIX-F5][api-mock]` **WARNING — Align mock Spanish custom-request validation with backend** — Removed es missing-level default, es invalid levels now `is invalid`; tests updated for missing/7/'7'/A1/1.
  - Files: `api-mock/src/app.mjs`, `api-mock/test/spanish.test.mjs`.
  - Problem: `app.mjs:1781-1790` defaults missing `hsk_level` to `1` for `es` (201) and returns `['must be between 1 and 6']` for invalid values. Backend `custom_story_controller.ex:218-233` returns `['is invalid']` for unparseable/out-of-range (e.g. `"7"`) and `custom_stories/request.ex:109-121` requires `hsk_level` (missing → 422); `create_request` does not default it.
  - Implementation: remove the `language === 'es'` missing-level default; compute `hskLevel` from `content.parseLevel(hskRaw)`; if missing or not an integer in range, set `fields.hsk_level = ['is invalid']` (matching controller validation path; backend missing/nil ends in required validation — assert 422 + `fields.hsk_level` presence rather than exact message for missing). Verify no other language changes.
  - Tests: update `spanish.test.mjs`: missing `hsk_level` → 422 with `fields.hsk_level`; `hsk_level: 7` → 422 `['is invalid']`; explicit `'A1'`/`1` still returns 201 and default voice `es-ES-ElviraNeural`. Verify mobile app still works (CustomDetailsPage always sends `hsk_level`; e2e custom flow remains valid).

- [x] `[FIX-F6][reader]` **SUGGESTION — Make `toneOf` calls language-aware for Spanish** — Threaded language into buildTokenView/toneOf, SentenceList/PracticePage/PracticeResult toneClass; tests assert es tone null/no data-tone.
  - Files: `app/src/components/reader/readerModel.ts`, `app/src/components/reader/SentenceList.tsx`, `app/src/pages/PracticePage.tsx`, `app/src/components/practice/PracticeResult.tsx` (and any other `toneOf`/`toneClass` caller), tests (`app/src/lib/readerHelpers.test.ts`, `app/src/lib/spanishDomain.test.ts`).
  - Problem: `readerModel.ts:179` calls `toneOf(tokenPinyinValue)` without language, so Spanish stress accents (`á` etc.) map to tone `2`, populating `TokenView.tone` and `data-tone` (`SentenceList.tsx:254`); currently masked visually by `features.toneColors` but wrong state/DOM and any future un-gated consumer would color Spanish accents.
  - Implementation: add `language: LanguageCode = 'zh'` parameter to `buildTokenView`, pass it from `buildSentenceBase` (`readerModel.ts:227-228`), and call `toneOf(tokenPinyinValue, language)`. Thread `language` through remaining `toneOf`/`toneClass` call sites (practice views) or ensure they only call for `zh`; verify `toneClass` receives `language` where available.
  - Tests: Spanish token with accent reading (e.g. `úna`) yields `tone: null` and no `data-tone`; Chinese token still yields expected tone/class; Russian unchanged.

- [x] `[FIX-F7][numbers-ui]` **SUGGESTION — Avoid duplicate Spanish answer in Number Listening result card** — Variants row only renders when >1 or differs from zhText; Spanish test asserts absence.
  - File: `app/src/pages/NumberListeningPage.tsx` (`:636-638`), test `NumberListeningPage.spanish.test.tsx` / existing page tests.
  - Problem: Spanish round has `variants = [words]` equal to `zhText`, so `#numbers-correct-variants` duplicates the main answer.
  - Implementation: render the variants row only when `current.variants.length > 1` or its only entry differs from `current.zhText` (keep Chinese variants display unchanged).
  - Tests: Spanish result has no duplicate variants row; Chinese result still shows variants.

- [x] `[FIX-F8][perf]` **SUGGESTION — Fix out-of-range dictionary IDs in perf scenarios** — Caps effective words to dictionary ids length, validates numeric ids, reports effective/requested words; node --check passes.
  - File: `app/scripts/perf-bottom-nav.mjs` (`:39-42`, `:131-136`, `:155-180`, `:302-303`).
  - Problem: `esDictionaryIds` has 549 entries but the es scenario uses `words: 1000`, so `dictionaryEntryId: ids[i]` is `undefined` for `i >= 549` (and pre-existing same for ru 1000/317).
  - Implementation: cap effective `words` to `Math.min(words, ids.length)` or synthesize unique positive ids for extra rows; ensure every emitted row has a numeric `dictionaryEntryId`; add an assertion `ids.length > 0` / log effective rows. Update scenario names/expectations if needed. Run `node --check app/scripts/perf-bottom-nav.mjs`.

- [x] `[FIX-F9][api-mock]` **SUGGESTION — Align mock word-list validation aliases/hint shape with backend** — Backend alias order with nil skipping, removed es hint message; tests added for camel alias/null fallback/shape.
  - Files: `api-mock/src/app.mjs` (`:153-157`, `:1735-1744`), `api-mock/src/content.mjs` (`:315-322`), `api-mock/test/spanish.test.mjs`.
  - Problem: mock reads selected level with `['hsk_level','hskLevel','selected_level','level']` and `firstDefined` stops on explicit `null`, ignoring `selectedLevel`; backend `word_list_validation.ex:88-105` uses `["selected_level","selectedLevel","hsk_level","hskLevel","level"]` and skips nil. Mock Spanish hint adds `message` (`content.mjs:320-322`) not returned by backend `hint/3` (`word_list_validation.ex:62-78`), and the test asserts it.
  - Implementation: use backend alias order and skip `undefined`/`null` (find first non-nil); keep zh/ru existing behavior intact (check existing tests); remove/stop emitting `message` from the Spanish hint (and if zh/ru mock tests rely on `message`, leave those branches untouched; Spanish must match backend fields: `suggested`, `words`, `selected_level`, `suggested_level`, `above_words`, `above_count`).
  - Tests: update `spanish.test.mjs` to assert backend fields only (no `message`), add case with `selectedLevel` camel alias and `{hsk_level: null, selected_level: 1}`; run full api-mock tests.

- [x] `[FIX-F10][validation]` **SUGGESTION — Harden Spanish validation/contract/test assertions** — Voice whitelist + reject unknown, per-chapter/sentence audio assertions, ATTRIBUTION comparison, forms id checks, strict contract audioKey, accented number test, snake normalization test.
  - Files: `scripts/validate-content.mjs`, `scripts/build-content.mjs`, `app/src/lib/api.contract.test.ts`, optionally `app/src/test/utils.tsx` / `NumberListeningPage.spanish.test.tsx`.
  - Fixes:
    - `validate-content.mjs:322-323,377-380` and `build-content.mjs:620-624,647`: `esVoiceGender` should return null only for unknown voices and the check must reject unknown/non-Spanish voices (`actual === null` fails) and require `expected === actual` when a gender is declared; whitelist `es-ES-ElviraNeural`, `es-ES-XimenaNeural`, `es-ES-AlvaroNeural`.
    - `validate-content.mjs:350`: assert every chapter has `audioKey`, every sentence has `audioKey` and `englishAudioKey` (not just `audioKeys.length > 0` for the story); keep existing checks.
    - `validate-content.mjs`: assert every forms key maps to an existing dictionary entry id and values are integers; compare bundled `app/public/content/es/ATTRIBUTION.md` content with `content/es/ATTRIBUTION.md` (not just existence).
    - `api.contract.test.ts:358-362`: assert every ES entry has a string `audioKey` starting with `es/seed/audio/words/` (no vacuous `!entry.audioKey ||`).
    - Optional but requested by review: fix `NumberListeningPage.spanish.test.tsx` title/coverage by adding an accented Spanish answer case (e.g. `veintidós` / `22`) so accent-insensitive matching is actually tested; check `defaultApiMock` Spanish word-list mock returns snake_case shape or document/test `normalizeWordListValidation` handles real snake response (add a unit test for snake `hsk_level_hint` normalization).
  - Verify scripts pass; increase counts only if tests added.

---

## Phase 2 — Pre-existing language-race / backup hardening (review P1–P4; can be cherry-picked independently) [COMPLETED]

- [x] `[FIX-P1][sync]` **PRE-EXISTING WARNING — Stop mutating global `apiLanguage` across the outbox `postSync` await** — request/postSync accept explicit language; flushOutbox uses per-call language with no global mutations; api + store concurrency tests added.
  - Files: `app/src/lib/api.ts`, `app/src/lib/store.tsx` (flushOutbox `:1823-1828`, `:1892-1894`, `:1934-1937`), tests (`app/src/lib/api.test.ts`, `app/src/lib/syncQueue.test.ts` or a new store/sync test).
  - Problem: `setApiLanguage(language)` mutates module-global `apiLanguage`; while an `es`/`ru` outbox batch awaits, concurrent requests (listening grade, community, custom, media manifest) inherit that language. Now that `es` adds a third outbox queue the race applies to Spanish too.
  - Implementation: add an explicit language option to `request`/`api.postSync` (e.g. `postSync(body, { language })` using `apiRequestUrl(path, language)`) and/or allow `request` to accept `language`; use it in `flushOutbox` without touching the global. Keep `setApiLanguage` behavior for active language and existing callers/tests. Restore/removal of per-iteration global mutations; keep `finally` restoring active language only if any global mutation remains (prefer none).
  - Tests: unit-test `withApiLanguage`/explicit-language request path; add a test that a flush of an `es` batch sends `?language=es` while a concurrent `zh` API call stays `zh` (can test request construction or mock fetch call URLs with deferred promises).

- [x] `[FIX-P2][sync]` **PRE-EXISTING WARNING — Apply server pull to the language that was requested** — hydrate/refresh capture requestLanguage before await, call me/getSync with it, merge into captured bucket; pull-in-flight keyed by language so new-language pulls aren't blocked; es↔zh deferred tests.
  - File: `app/src/lib/store.tsx` (`hydrateFromServer:1963-1990`, `refreshFromServer:2034-2060`), tests (`app/src/lib/spanishPersistence.test.ts` or page/store test).
  - Problem: `api.me()`/`api.getSync()` URLs are built with the global language at call time, but the merge uses `activeLanguageRef.current` read after the `await`; switching language while a pull is in flight merges stale language data into the new bucket. `pullInFlightRef` also blocks the new language's pull.
  - Implementation: capture `const requestLanguage = activeLanguageRef.current` before awaiting; pass explicit language to `api.getSync`/`api.me` (or accept URL language); after the await, if `activeLanguageRef.current !== requestLanguage`, either apply merge to `requestLanguage` bucket or discard and allow a fresh pull for the new language (prefer applying to captured language/outbox and not blocking new language pulls — document choice). Ensure tag/settings side effects still apply globally.
  - Tests: simulate deferred fetch + language switch (or extract pure helper) asserting es pull response is merged into es bucket, not zh, and vice versa; existing sync tests pass.

- [x] `[FIX-P3][backup]` **PRE-EXISTING WARNING — Merge backup import must not enqueue languages missing from the backup** — enqueue loop skips languages not included in backup (merge & replace); tests cover zh-only merge, v1 legacy, replace with es/ru untouched.
  - Files: `app/src/lib/store.tsx` (`:2734-2739`, `:2772-2795`), `app/src/lib/backup.ts` (`:795-808`), tests (`app/src/lib/spanishPersistence.test.ts`, `app/src/lib/backup.test.ts`).
  - Problem: For merge mode, missing language buckets are skipped in `applyBackup` without setting `languageChanged[code]`; the store loop's fallback `applied.changed.languages?.[code] ?? applied.changed` then reuses the top-level changed list from included languages, matching overlapping numeric IDs in the omitted language's local bucket and enqueueing spurious outbox rows. The loop was generalized to `supportedLanguageCodes()` so `es` is now exposed too.
  - Implementation: in the enqueue loop, `if (!included) continue;` (merge mode skip languages absent from backup); only read per-language changed/removed maps for included languages; keep replace mode deletion/enqueue semantics for included languages unchanged. For replace mode verify `applied.changed.languages?.[code]` exists for included languages; avoid top-level fallback where per-language maps exist (handle legacy callers if necessary).
  - Tests: in `spanishPersistence.test.ts` (or backup test): state with zh+es+ru local progress sharing numeric word ids; merge-import a zh-only backup with changed zh word; assert es/ru outboxes remain empty while zh enqueues; replace-import still enqueues/deletes included language rows; legacy v1 (zh-only) import doesn't touch es/ru outboxes.

- [x] `[FIX-P4][packs]` **PRE-EXISTING SUGGESTION — Pass captured language through `getMediaManifest` fetch** — api.mediaManifest accepts language, packs default fetcher passes captured language; mid-flight switch test added.
  - Files: `app/src/lib/packs.ts` (`:159-196`), `app/src/lib/api.ts` (`mediaManifest` around `:283-330`), tests (`app/src/lib/packs.test.ts`).
  - Problem: `getMediaManifest` captures `language` at entry and keys the cache by it, but the default fetcher calls `api.mediaManifest(...)` which builds the URL from the mutable global `apiLanguage` after awaits; a language switch/flush race can cache language B's manifest under language A's key for the 10-minute TTL.
  - Implementation: extend `api.mediaManifest(opts)` to accept an optional `language` (passing it to `apiRequestUrl('/api/v1/media-manifest', opts.language ?? language)` or directly building URL in `packs.ts` default fetcher with captured `language`); ensure ETag/304 handling uses same language.
  - Tests: `packs.test.ts` case where language changes between entry and default fetch (deferred `fetch`/mock) asserts es cache receives es manifest and zh cache receives zh manifest; existing manifest cache tests pass.

---

## Phase 3 — Verification and documentation [COMPLETED]

- [x] `[VER-1][content]` Rebuild and validate content; confirm zh/ru build outputs unchanged — PASS (all built content hashes identical before/after `--language all`; validate-content ok, es forms 3939 keys).
  - `node scripts/build-content.mjs --language all`
  - `git diff --exit-code -- app/public/content/catalog.json app/public/content/dictionary.json app/public/content/ru app/public/content/es/catalog.json app/public/content/es/dictionary.json app/public/content/ru/forms.json` (expect only `app/public/content/es/forms.json` changes from F2; `app/public/covers/ru`/zh unchanged)
  - `node scripts/validate-content.mjs` (new voice/forms/audio assertions pass).
- [x] `[VER-2][unit]` Run app + mock test suites — PASS (typecheck; app 743 passed/15 skipped across 84 files + 1 skipped; api-mock 34/34).
  - `cd app && npm run typecheck && npm test` (baseline 726 passed / 15 skipped + new tests)
  - `cd api-mock && npm test` (baseline 34 passed + new/updated Spanish tests)
- [x] `[VER-3][contract]` Run mock-backed contract suite — PASS (15/15 against fresh mock on :8795).
  - Start fresh mock: `cd <repo> && PERSIST=0 PORT=8795 node api-mock/src/server.mjs &`
  - `cd app && RUN_API_CONTRACT=1 API_BASE_URL=http://127.0.0.1:8795 npx vitest run src/lib/api.contract.test.ts` (baseline 15 passed, tightened audioKey assertion)
  - Kill mock server after.
- [x] `[VER-4][e2e]` Build and run Playwright e2e (full suite incl. Spanish/Russian) — PASS (build; 40/40 incl. 11 Spanish with new F1/F4/F7 assertions).
  - `cd app && npm run build && npx playwright test` (baseline 39 passed; update/add Spanish assertions for F1 cloze surface display, F4 offline pack visibility, F7 variants row)
- [x] `[VER-5][perf-docs]` Optional perf + docs sync — `node --check` PASS; updated docs/SPANISH_LANGUAGE_SUPPORT.md and docs/VERIFICATION.md with fixes/counts; full perf run not run (documented).
  - `node --check app/scripts/perf-bottom-nav.mjs`; optionally `cd app && npm run perf:nav` if budgets/time allow.
  - Update `docs/SPANISH_LANGUAGE_SUPPORT.md` (cloze uses inflected token surface; forms headword precedence; numbers pack scoping; validation guarantees) and `docs/VERIFICATION.md` with new test/verification counts and fixes. Record any deferred items (none) or known residual risks (offline grader approximation, ru perf scenario same out-of-range id behavior).

---

## Risks / Self-check (deep)

- **Could this break Chinese/Russian?** The main risk is F1's display override leaking into zh/ru rounds/UI, F2's forms regeneration altering zh/ru outputs, F4's PackList filtering hiding legacy zh numbers records, P1/P2/P3 changing shared sync/backup code paths. Mitigations: condition surface override on Spanish/blank presence only, keep generated zh/ru files byte-identical and diff-check them, treat legacy `numbers` pack as `zh`, and keep all existing zh/ru tests/e2e assertions green plus new regression tests for each changed shared helper. `zh`/`ru` existing test counts must not decrease.
- **What is untested / could still fail?** Browser IndexedDB concurrency for P1/P2 is hard to unit test; tests should extract/simulate with deferred fetch promises and assert URL/language mapping and outbox/bucket targets. Spanish rules content correctness has no automated linguistic validator — the task relies on a manual pass + small guard assertions for the known bad strings. Full perf run, live Phoenix contract, screenshot parity, and native builds are not covered in this plan (document as not run).
- **Where might requirements be missed?** Completeness check maps all 10 new findings + 4 pre-existing findings to tasks; no finding deferred. The review also noted minor items (hardcoded “Spanish words” copy for non-zh number games, daily fallback levels 1–2, mock `zh/seed` media namespace, test-mock camel/snake drift) — these are either latent-only (ru number games disabled) or low-value mock fidelity notes; they remain in residual risks and are not tasks unless the user wants them added. Content regeneration must be committed with the matching validator assertion so F2 cannot regress silently.

---

## Explicitly deferred

- None from the review; every finding F1–F10 and P1–P4 is mapped to a task above. (Optional cleanup notes listed under Risks were not review findings and are not scheduled.)
