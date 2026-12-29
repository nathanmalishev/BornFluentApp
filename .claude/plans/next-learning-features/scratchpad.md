# Scratchpad — next learning features

## Research tracks

- [x] Existing todo items audit
  - Review entire category: implemented in `VocabPage.tsx` (`reviewAllPath`, `review-entire-category-link`) + `FlashcardsPage.tsx` (`reviewAll`, `includeNotDue`) + test in `VocabPage.test.tsx:225`.
  - Pleco link after flashcard reveal: implemented in `FlashcardsPage.tsx:921` (`PlecoLink id="flashcard-pleco"`) + test in `FlashcardsPage.test.tsx:79`.
  - Offline mode should not block practice: implemented via `PracticePage.tsx:65` (`online` is network connectivity, not `offlineMode`) + regression test `PracticePage.test.tsx:487`; `SettingsPage.tsx` copy already states offline mode does not change online behavior.
- [x] Traditional Chinese data/display audit
  - `DictionaryEntry.traditional` exists in `types.ts` and fixtures/dictionary.
  - Settings has a locked `#traditional-note` in `SettingsPage.tsx:431`; `settings.ts` has no script field.
  - Reader renders `TokenView.surface` / `sentence.zhText` in `SentenceList.tsx`; vocab renders `entry.simplified`; flashcards render `currentEntry.simplified`; word sheet uses `wordSheet.surface`; practice uses `entry.simplified`.
- [x] Existing game / analytics patterns
  - Tone guess sentence mode already has deterministic sentence blanks + tone-variant options (`lib/toneGuess.ts` sentence rounds); not a meaning/comprehension cloze.
  - Game URL/session and activity recording patterns in `ToneGuessPage.tsx`, `ListeningGamePage.tsx`, `NumberListeningPage.tsx`.
  - Progress screen exists at `/progress` with `ProgressPage.tsx`; Account analytics still separate in `AccountPage.tsx`.
  - Activity types/analytics in `lib/activity.ts`; local persistence via `kvGet/kvSet` in `lib/db.ts` and `store.tsx` outbox/sync.
- [x] Native/polish audit
  - No `@capacitor/haptics` dependency yet.
  - Audio clip helpers in `lib/audio/clipPlayer.ts` and reader audio in `PlayerProvider.tsx` / `engine.ts`.
  - Existing accessibility patterns: `aria-live`, `role=progressbar`, reduced-motion CSS in `styles/app.css`.

## Decisions / constraints

- Keep all learning features local-first/offline-capable; no new server endpoints.
- Preserve canonical simplified data for search, Pleco links, sync, and audio keys; script preference is display-only.
- Reuse deterministic seeded sessions/URL state pattern from tone guess for cloze and daily challenge.
- Add new activity types only where analytics needs a distinct breakdown; keep old persisted events compatible.
- Do not mark already-done todo items as implementation work — include verification/regression only.


## Dead-ends / environment blockers

- Android debug APK could not be built in this environment: no Java runtime (`/usr/libexec/java_home` fails, no Android Studio/JBR or `ANDROID_HOME`). `npm run sync:native` succeeded and registered `@capacitor/haptics` on both platforms; iOS simulator build succeeded. Build the APK on a machine with JDK/Android SDK.
- Playwright `journey.spec.ts` settings test referenced a removed `#save-settings-button`/flash from before settings auto-save; updated to assert auto-save + reload persistence.
- E2E tests that toggle settings or import backups must wait briefly for async IndexedDB persistence before a full `page.goto` reload; otherwise the reload reloads pre-change state.
