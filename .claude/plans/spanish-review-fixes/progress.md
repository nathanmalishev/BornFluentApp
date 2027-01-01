# Progress: Spanish Review Fixes

**Plan**: .claude/plans/spanish-review-fixes/plan.md
**Started**: 2026-01-21
**Status**: IN_PROGRESS

## Session Log

### 2026-01-21 — Task Started [FIX-F1]

**Task**: Show inflected token surfaces in Spanish Cloze and Daily Challenge
**Started**: 2026-01-21


### 2026-01-21 — Task Completed [FIX-F1]

**Task**: Show inflected token surfaces in Spanish Cloze and Daily Challenge
**Files Modified**: app/src/lib/cloze.ts, app/src/lib/dailyChallenge.ts, app/src/pages/ClozePage.tsx, app/src/pages/DailyChallengePage.tsx, app/src/lib/spanishDomain.test.ts, app/src/pages/spanishUiB.test.tsx
**Verification**: PASS (typecheck, targeted vitest 88 tests incl. cloze/daily/zh/ru)

### 2026-01-21 — Task Completed [FIX-F2]

**Task**: Fix Spanish forms precedence and mock level shadowing
**Files Modified**: scripts/build-content.mjs, scripts/validate-content.mjs, api-mock/src/content.mjs, app/public/content/es/forms.json, app/src/lib/spanishDomain.test.ts, api-mock/test/spanish.test.mjs, app/src/pages/spanishUiA.test.tsx
**Verification**: PASS (build-content es, validate-content, mock spanish test 7/7, typecheck, vitest 34)

### 2026-01-21 — Task Started [FIX-F3]

**Task**: Correct factual errors in Spanish rules content
**Started**: 2026-01-21


### 2026-01-21 — Task Completed [FIX-F3]

**Task**: Correct factual errors in Spanish rules content
**Files Modified**: app/src/lib/rules/spanish.ts, app/src/lib/rules/rules.test.ts
**Verification**: PASS (typecheck, rules tests 8)

### 2026-01-21 — Task Completed [FIX-F4]

**Task**: Scope number packs to active language in offline Settings
**Files Modified**: app/src/components/offline/PackList.tsx, app/src/components/offline/PackList.spanish.test.tsx
**Verification**: PASS (typecheck, PackList tests 9)

### 2026-01-21 — Task Completed [FIX-F5]

**Task**: Align mock Spanish custom-request validation with backend
**Files Modified**: api-mock/src/app.mjs, api-mock/test/spanish.test.mjs
**Verification**: PASS (api-mock spanish/api/russian 34/34)

### 2026-01-21 — Task Completed [FIX-F6]

**Task**: Make toneOf calls language-aware for Spanish
**Files Modified**: app/src/components/reader/readerModel.ts, app/src/components/reader/SentenceList.tsx, app/src/pages/PracticePage.tsx, app/src/components/practice/PracticeResult.tsx, app/src/lib/spanishDomain.test.ts, app/src/pages/spanishUiA.test.tsx
**Verification**: PASS (typecheck, reader/practice tests 89)

### 2026-01-21 — Task Completed [FIX-F7]

**Task**: Avoid duplicate Spanish answer in Number Listening result card
**Files Modified**: app/src/pages/NumberListeningPage.tsx, app/src/pages/NumberListeningPage.spanish.test.tsx
**Verification**: PASS (typecheck, number listening tests 11)

### 2026-01-21 — Task Completed [FIX-F8]

**Task**: Fix out-of-range dictionary IDs in perf scenarios
**Files Modified**: app/scripts/perf-bottom-nav.mjs
**Verification**: PASS (node --check)

### 2026-01-21 — Task Completed [FIX-F9]

**Task**: Align mock word-list validation aliases/hint shape with backend
**Files Modified**: api-mock/src/app.mjs, api-mock/src/content.mjs, api-mock/test/spanish.test.mjs
**Verification**: PASS (api-mock spanish/api/russian 34/34)

### 2026-01-21 — Task Completed [FIX-F10]

**Task**: Harden Spanish validation/contract/test assertions
**Files Modified**: scripts/validate-content.mjs, scripts/build-content.mjs, app/src/lib/api.contract.test.ts, app/src/pages/NumberListeningPage.spanish.test.tsx, app/src/lib/spanishDomain.test.ts
**Verification**: PASS (validate-content, typecheck, tests 31+)

### 2026-01-21 — Phase 1 Completed

All F1–F10 tasks completed; Phase 2 starting.


### 2026-01-21 — Task Completed [FIX-P1]

**Task**: Stop mutating global apiLanguage across outbox postSync await
**Files Modified**: app/src/lib/api.ts, app/src/lib/store.tsx, app/src/lib/api.test.ts, app/src/pages/syncLanguages.test.tsx
**Verification**: PASS (typecheck, api/packs/syncLanguages 36 tests)

### 2026-01-21 — Task Completed [FIX-P2]

**Task**: Apply server pull to the language that was requested
**Files Modified**: app/src/lib/store.tsx, app/src/pages/syncLanguages.test.tsx
**Verification**: PASS (typecheck, syncLanguages 7 tests)

### 2026-01-21 — Task Completed [FIX-P3]

**Task**: Merge backup import must not enqueue languages missing from backup
**Files Modified**: app/src/lib/store.tsx, app/src/pages/syncLanguages.test.tsx
**Verification**: PASS (typecheck, syncLanguages 7 tests)

### 2026-01-21 — Task Completed [FIX-P4]

**Task**: Pass captured language through getMediaManifest fetch
**Files Modified**: app/src/lib/api.ts, app/src/lib/packs.ts, app/src/lib/packs.test.ts
**Verification**: PASS (typecheck, packs tests)

### 2026-01-21 — Phase 2 Completed

All P1–P4 tasks completed; Phase 3 verification starting.


### 2026-01-21 — Task Completed [VER-1]

**Task**: Rebuild and validate content; confirm zh/ru outputs unchanged
**Verification**: PASS (`build-content --language all`, hashes identical, `validate-content.mjs` ok)

### 2026-01-21 — Task Completed [VER-2]

**Task**: Run app + mock test suites
**Verification**: PASS (typecheck; app 743 passed/15 skipped; api-mock 34 passed)

### 2026-01-21 — Task Completed [VER-3]

**Task**: Run mock-backed contract suite
**Verification**: PASS (15 passed vs fresh mock :8795)

### 2026-01-21 — Task Completed [VER-4]

**Task**: Build and run Playwright e2e full suite
**Verification**: PASS (`npm run build`; Playwright 40 passed incl. new Spanish assertions)

### 2026-01-21 — Task Completed [VER-5]

**Task**: Perf syntax + docs sync
**Files Modified**: docs/SPANISH_LANGUAGE_SUPPORT.md, docs/VERIFICATION.md, app/e2e/spanish.spec.ts
**Verification**: PASS (`node --check app/scripts/perf-bottom-nav.mjs`; full perf run not run, documented)

### 2026-01-21 — ALL TASKS COMPLETE

17/17 plan tasks completed across Phases 1–3. No blockers.
