# Codebase evidence

- `app/src/pages/VocabPage.tsx`: `reviewAllPath = /vocab/review?category=${categoryFilter}&all=true`, link id `review-entire-category-link`.
- `app/src/pages/FlashcardsPage.tsx`: reveal branch renders `#flashcard-pleco`; session build passes `includeNotDue: reviewAll`.
- `app/src/pages/PracticePage.tsx`: `offlineSpeakingUnavailable = !online`; offline mode is not referenced, so toggling it does not disable assessment.
- `app/src/lib/settings.ts`: `UserSettings`, `DEFAULT_SETTINGS`, `SETTINGS_KEYS`, `normalizeSettings`, `validateSettings`; adding a field requires all four.
- `app/src/pages/SettingsPage.tsx`: `#traditional-note` is a locked Phase 2 card inside the reading settings section.
- `app/src/lib/types.ts`: `DictionaryEntry.traditional: string | null`; tokens have `surface`, `dictionaryEntryId`, `pinyin`.
- `app/src/components/reader/SentenceList.tsx`: sentence text from tokens (`segments.surface`) or `sentence.zhText`; token `aria-label`/`data-surface` use token surface.
- `app/src/lib/toneGuess.ts`: deterministic seeded RNG (`seedRng`, `seededShuffle`) and `listSentenceRounds`; reusable pattern for cloze.
- `app/src/pages/ToneGuessPage.tsx`: URL-persisted session state (`set`, `level`, `seed`, `q`, `ans`) and `recordActivity`.
- `app/src/lib/activity.ts`: `ActivityType` union, `computeActivityAnalytics`, `computeStreak`, `computeGoalProgress`; `ProgressPage.tsx` renders analytics + `#progress-*` test ids.
- `app/src/lib/db.ts`: `kvGet`/`kvSet` and IndexedDB `kv` store for local-only persistence.
- `app/src/lib/audio/clipPlayer.ts`: play/stop word/sentence clips; available for preload work.
- `app/package.json`: dependencies include Capacitor core/plugins; no haptics package.
- Verification commands: `npm run typecheck`, `npm test`, `npx playwright test`, `npm run perf:nav`, `npm run build`, Android gradle build.
