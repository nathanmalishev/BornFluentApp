# Progress: next-learning-features

**Plan**: .claude/plans/next-learning-features/plan.md
**Started**: 2026-01-01
**Status**: IN_PROGRESS

## Session Log

### Phase 0 — Verify existing todo items

**Task**: Verify review-entire-category, Pleco from flashcard, offline speaking regression
**Result**: PASS
**Files**: none (verification only)
**Verification**: `npm run typecheck` PASS; `vitest run VocabPage.test.tsx FlashcardsPage.test.tsx PracticePage.test.tsx` PASS (36 tests). Settings offline copy states offline mode "does not change how the app works while you are online."
**Notes**: Existing evidence confirmed in `VocabPage.test.tsx:225`, `FlashcardsPage.test.tsx:79`, `PracticePage.test.tsx:487`.

### Phase 1 — Traditional Chinese display toggle

**Task**: settings + script helpers + Settings UI + reader/vocab/flashcards/practice display + tests + e2e
**Result**: PASS
**Files**: app/src/lib/settings.ts, app/src/lib/settings.test.ts, app/src/lib/script.ts, app/src/lib/script.test.ts, app/src/pages/SettingsPage.tsx, app/src/components/reader/SentenceList.tsx, app/src/components/reader/WordSheet.tsx, app/src/pages/ReaderPage.tsx, app/src/pages/VocabPage.tsx, app/src/pages/FlashcardsPage.tsx, app/src/pages/PracticePage.tsx, app/src/pages/ScriptPreference.test.tsx, app/src/test/fixtures.ts, app/e2e/features.spec.ts
**Verification**: `npm run typecheck` PASS; affected vitest suite 9 files / 88 tests PASS. Playwright spec listed (20 tests).
**Notes**: Canonical simplified preserved for search, Pleco URLs, audio keys and IDs. Character-map fallback picks lowest frequencyRank deterministically.

### Phase 2 — Cloze / fill-in-the-blank reading game

**Task**: cloze model + activity type + ClozePage + routing/links + tests + perf
**Result**: PASS
**Files**: app/src/lib/cloze.ts, app/src/lib/cloze.test.ts, app/src/lib/activity.ts, app/src/lib/activity.test.ts, app/src/pages/ClozePage.tsx, app/src/pages/ClozePage.test.tsx, app/src/pages/ProgressPage.tsx, app/src/App.tsx, app/src/pages/VocabPage.tsx, app/src/pages/LibraryPage.tsx, app/e2e/features.spec.ts
**Verification**: `npm run typecheck` PASS; cloze/activity/page tests 55 PASS across affected files; `npm run build` PASS; `npm run perf:nav` PASS (all bottom-nav budgets met). ClozePage lazy chunk 25.98 kB separate from primary bundle.
**Notes**: Deterministic mulberry32 seeded shuffle; single blank per round with 3–4 distinct options preferring same HSK level/POS/length. Activity recorded per answer with dedupe; URL params level/seed/q/answers/source; works offline; display honours script preference.

### Phase 3 — Daily challenge

**Task**: dailyChallenge model + activity type + DailyChallengePage + entry points/routing + tests + e2e
**Result**: PASS
**Files**: app/src/lib/dailyChallenge.ts, app/src/lib/dailyChallenge.test.ts, app/src/lib/activity.ts, app/src/lib/activity.test.ts, app/src/components/retention/useDailyChallengeRecord.ts, app/src/pages/DailyChallengePage.tsx, app/src/pages/DailyChallengePage.test.tsx, app/src/pages/ProgressPage.tsx, app/src/pages/LibraryPage.tsx, app/src/pages/VocabPage.tsx, app/src/App.tsx, app/src/test/utils.tsx, app/e2e/retention.spec.ts
**Verification**: typecheck PASS; 7 test files / 59 tests PASS; e2e retention flow added.
**Notes**: Deterministic 8–10 mixed questions seeded by localDateKey+userId; saved/due prioritized, listening only with audioKey; completion stored in `bf:daily-challenge-v1` scoped by userId:dateKey; duplicate completions don't record activity again; replay allowed with practice summary; in-progress URL state resumes; pure kv load/save.

### Phase 4 — Progress screen and Account follow-ups

**Task**: Account full progress link + streak milestones + weekly recap + month grid mobile improvements + tests/e2e
**Result**: PASS
**Files**: app/src/pages/AccountPage.tsx, app/src/lib/activity.ts, app/src/lib/activity.test.ts, app/src/pages/ProgressPage.tsx, app/src/pages/ProgressPage.test.tsx, app/e2e/retention.spec.ts
**Verification**: typecheck PASS; activity + ProgressPage tests 21 PASS; e2e assertions added for milestones/recap/account link and 393x852 overflow.
**Notes**: Milestones 7/30/100 pure helper `computeStreakMilestones`; recap uses last7 reviews/minutes/active days/stories (with last30 stories subcopy) and a status-aware next step; month grid 7 cols on mobile with range + wrapping legend.

### Phase 5 — Export/import backup

**Task**: backup model + Settings Backup & restore UI + store import/outbox safety + tests/e2e
**Result**: PASS
**Files**: app/src/lib/backup.ts, app/src/lib/backup.test.ts, app/src/lib/store.tsx, app/src/components/BackupRestore.tsx, app/src/pages/SettingsPage.tsx, app/src/pages/BackupRestore.test.tsx, app/e2e/features.spec.ts
**Verification**: typecheck PASS; backup/restore tests 31 PASS across affected files; e2e export/import smoke added.
**Notes**: Versioned envelope `{version, exportedAt, app, data}` with whitelisted fields only; strips sessionToken/user/serverRevision/media/outbox; error codes invalid_json/invalid_payload/wrong_app/unsupported_version/missing_data/invalid_settings; merge-by-updatedAt vs replace; replace clears pending outbox for managed types then enqueues restored state; merge enqueues changed records; custom entries rebuild dictionary index; retention/custom entries local-only.


### Phase 6 — Polish: haptics, audio preload, accessibility

**Task**: @capacitor/haptics wrapper + integrations, reader idle audio preload, a11y/focus/reduced-motion/contrast polish, full verification
**Result**: PARTIAL — all implementation + web/iOS verification PASS; Android APK build BLOCKED (environment lacks Java runtime/Android SDK)
**Files**: app/src/lib/haptics.ts, app/src/lib/haptics.test.ts, app/src/components/AppShell.tsx, app/src/pages/FlashcardsPage.tsx, app/src/pages/ToneGuessPage.tsx, app/src/pages/ClozePage.tsx, app/src/pages/DailyChallengePage.tsx, app/src/pages/ListeningGamePage.tsx, app/src/lib/audio/clipPlayer.ts, app/src/lib/audio/clipPlayer.test.ts, app/src/pages/ReaderPage.tsx, app/src/pages/ReaderPage.test.tsx, app/src/pages/ProgressPage.tsx, app/src/pages/*.test.tsx, app/e2e/*.spec.ts, app/package.json/package-lock.json, ios/App/Podfile*, android/app/capacitor.build.gradle, android/capacitor.settings.gradle, api-mock/src/store.mjs
**Verification**: `npm run typecheck` PASS; `npm test` 57 files / 469 passed (11 skipped); Playwright retention/features/journey 19 passed; `npm run perf:nav` PASS; `npm run build` PASS; `npm run sync:native` PASS (haptics plugin listed for iOS+Android); iOS simulator xcodebuild BUILD SUCCEEDED.
**Blocker**: Android `./gradlew assembleDebug` cannot run in this environment: "Unable to locate a Java Runtime" (no JDK / Android SDK found). `npm run sync:native` already updated Android project to register `@capacitor/haptics`; run the Gradle build on a machine with JDK installed.
**Notes**: Haptics safe no-op on web/tests and respects prefers-reduced-motion; audio preload uses resolveMedia + idle callback + AbortSignal and cancels on stop/unmount; global CSS already honors prefers-reduced-motion; Cloze/Daily focus moves to Next after answer and first option after advancing; aria-live on progress/remaining/feedback; fixed stale journey settings e2e save-button expectation to match auto-save.
