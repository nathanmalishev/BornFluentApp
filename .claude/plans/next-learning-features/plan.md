# Plan: Next learning features

**Goal:** Finish the remaining high-impact learning features on top of the existing reader/vocab/games foundation, without breaking offline-first behavior, sync, or the mobile performance budgets.

**Scope:** Traditional Chinese display, Cloze game, Daily challenge, Progress follow-ups, backup/restore, and polish. The three original `todo` items are already implemented in the current codebase — keep them as verification-only tasks, not new feature work.

**Execution order:** Phase 0 → Phase 1 → Phase 2 → Phase 3 → Phase 4 → Phase 5 → Phase 6. Each phase should end green (`typecheck`, unit tests, relevant e2e) before moving on.

---

## Phase 0 — Verify existing todo items (no new implementation expected) [COMPLETED]

- [x] `[verify]` Add/keep regression coverage and confirm in the built app — all three items verified green (typecheck + 36 targeted tests).
  - [x] Review entire vocab category bypasses cooldowns: verified `review-entire-category-link` → `/vocab/review?category=1&all=true` in `VocabPage.test.tsx`.
  - [x] Pleco opens from a revealed flashcard: verified `#flashcard-pleco` canonical word/pinyin href in `FlashcardsPage.test.tsx`.
  - [x] Offline mode does not disable speaking practice when the device is online: `PracticePage.test.tsx` passes; Settings copy matches behavior.
- [x] `[verify]` If any check fails, fix that regression before starting Phase 1; do not expand scope here — no failures.

---

## Phase 1 — Traditional Chinese display toggle [COMPLETED]

**Result:** Settings has a Simplified/Traditional preference; all Chinese content surfaces display the chosen script while search, audio, Pleco links, sync, and stored IDs remain canonical simplified.

- [x] `[settings]` Add `script: 'simplified' | 'traditional'` to `UserSettings` and `DEFAULT_SETTINGS` (`default: 'simplified'`), update `SETTINGS_KEYS`, `normalizeSettings`, and `validateSettings` in `app/src/lib/settings.ts`; update settings unit tests. — added SCRIPTS enum + script field in settings.ts, defaults/normalize/validate + tests
- [x] `[script]` Add `app/src/lib/script.ts` (pure, tested): — new lib/script.ts with entryDisplay/tokenDisplay/sentenceDisplay, memoized char map, exact token mapping; 12 unit tests
  - `entryDisplay(entry, script)` → `entry.traditional || entry.simplified` when traditional, otherwise `entry.simplified`.
  - `tokenDisplay(token, entry, script)` with safe fallback to token surface.
  - `sentenceDisplay(sentence, dictionary, script)` using token/entry mappings for tokenized sentences and a memoized simplified→traditional character map for non-tokenized text.
  - Build the fallback char map from bundled dictionary `simplified`/`traditional` pairs; prefer exact dictionary entries first; never mutate canonical data.
- [x] `[settings-ui]` Replace `#traditional-note` in `app/src/pages/SettingsPage.tsx` with an enabled segmented control using the existing `SegmentedGroup`/`OptionChip` style: — replaced #traditional-note with #script-simplified/#script-traditional SegmentedGroup; display-only copy
  - [x] IDs `#script-simplified` and `#script-traditional`; persist through `updateSettings`.
  - [x] Keep copy clear that it changes display only; audio and saved words stay the same.
- [x] `[reader]` Apply the script preference in reading surfaces: — SentenceList uses display tokens/non-token text; data-surface/aria-label match display; WordSheet shows display but Pleco uses canonical; reader passes dictionary
  - [x] `SentenceList.tsx` token surfaces and non-token `zhText`, keeping `data-surface`, `aria-label`, and word-sheet lookup consistent with what is displayed.
  - [x] `readerModel.ts` / `ReaderPage.tsx` pass the selected script/dictionary into sentence rendering without changing token IDs, timings, or stored progress.
  - [x] `WordSheet.tsx` shows traditional display surface when enabled; Pleco URL still receives the canonical word/pinyin.
- [x] `[vocab-flashcards-practice]` Apply display helper to: — Vocab/Flashcards/Practice use entryDisplay/sentenceDisplay; canonical IDs/haystacks/audio/Pleco inputs unchanged
  - [x] `VocabPage.tsx` word cards and `PlecoLink` label/children (canonical IDs and search haystack unchanged).
  - [x] `FlashcardsPage.tsx` front/revealed word and reference sentence text; add Pleco link copy to match displayed script where possible.
  - [x] `PracticePage.tsx` word cards/sentence prompts; keep audio/model words keyed by entry/sentence IDs.
- [x] `[tests]` Unit tests for `script.ts` (exact dictionary entries, fallback punctuation/mixed text, missing traditional) and component tests proving the toggle changes reader/vocab/flashcard text and persists across reload. — lib/script.test.ts + pages/ScriptPreference.test.tsx (persist across simulated reload, reader/vocab/flashcard display, canonical Pleco)
- [x] `[verify]` Run `npm run typecheck && npm test`; add a Playwright assertion in a settings/reader/vocab flow for the script toggle. — typecheck + 88 affected tests PASS; added Playwright assertion in e2e/features.spec.ts

---
## Phase 2 — Cloze / fill-in-the-blank reading game [COMPLETED]

**Result:** A new `/vocab/cloze` game where learners read a sentence with one or more blanks and pick the correct word from contextual options. Works offline from bundled catalog/dictionary and saves activity locally.

- [x] `[model]` Add `app/src/lib/cloze.ts` (pure, deterministic, tested):
  - [x] Build rounds from published official story sentences; choose target tokens with dictionary entries.
  - [x] Generate 3–4 options per blank: correct entry + plausible distractors (same HSK level, similar length/POS when available; never duplicate surfaces).
  - [x] Support HSK level filter (`1–9`) and optional “my saved/due words” source; seeded shuffle with stable `questionKey` like `toneGuess.ts`.
  - [x] Session helpers: score, answered state, progress, summary, URL-param encode/decode (`level`, `seed`, `q`, `answers`), matching existing game patterns.
- [x] `[activity]` Add a distinct `cloze` activity type to `app/src/lib/activity.ts` (and labels/icons in `ProgressPage.tsx`), keeping backward compatibility for existing events/tests.
- [x] `[page]` Add `app/src/pages/ClozePage.tsx` at `/vocab/cloze`:
  - [x] Setup view: HSK level, source (stories / my words), start button; mirror Tone Guess visual language and ARIA.
  - [x] Game view: sentence with blanks, pinyin/English reveal as appropriate, option buttons, correct/incorrect feedback, next button, progress + score, replay/continue controls.
  - [x] Summary view: score, missed words, retry/new set; record `cloze` activity once per completed set and/or per answer with dedupe.
  - [x] URL state supports refresh/resume; invalid params canonicalize safely.
- [x] `[routing-links]` Register `/vocab/cloze` in `app/src/App.tsx` (lazy route + prefetch loader) and add an entry card/link on `VocabPage.tsx` next to Tone guess and Listening game; add a quick link on `LibraryPage` if the existing games block includes one.
- [x] `[tests]` Unit tests for round building/distractors/determinism/scoring/URL parsing; component/page tests for setup → answer → feedback → summary and activity recording; add an e2e flow in `e2e/features.spec.ts`.
- [x] `[perf]` Confirm game entry does not regress bottom-nav budgets (`npm run perf:nav` remains green; route lazy chunk preload does not block primary nav).

---

## Phase 3 — Daily challenge [COMPLETED]

**Result:** Signed-in learners get one short, deterministic daily mixed challenge that contributes to their streak/goal and gives the Progress screen a clear next action.

- [x] `[model]` Add `app/src/lib/dailyChallenge.ts` (pure, tested):
  - [x] Deterministic plan seeded by device-local date (`localDateKey`) + user id; 8–10 questions mixing saved/due vocabulary, cloze, tone/meaning, and listening where audio keys exist.
  - [x] Local completion record keyed by `bf:daily-challenge-v1` (or dedicated kv key), scoped by user id + date; stores completed, score, answered count, question keys.
  - [x] Helpers: `todayChallenge`, `loadDailyProgress`, `saveDailyProgress`, completion/streak eligibility; no server dependency.
- [x] `[activity]` Add `daily_challenge` activity type (or record a completion event with `count`/`score` through existing types if schema churn is not worth it); update analytics labels/icons and activity tests.
- [x] `[page]` Add `app/src/pages/DailyChallengePage.tsx` at `/vocab/daily`:
  - [x] Shows today’s challenge status (not started / in progress / complete, score, remaining).
  - [x] Reuses existing question UI pieces/patterns from cloze/tone/listening rather than duplicating game engines.
  - [x] Resume after reload; completing records activity + refreshes streak/goal; “completed today” state prevents duplicate farming while allowing replay for practice.
- [x] `[entry-points]` Link daily challenge from:
  - [x] `ProgressPage.tsx` streak hero (primary CTA, status-aware) and empty state.
  - [x] `LibraryPage.tsx` signed-in retention area or `StreakGoalCard` secondary action; keep card layout stable.
  - [x] `VocabPage.tsx` game links if it fits the existing grid without crowding.
- [x] `[routing]` Register `/vocab/daily` in `App.tsx` with lazy loading/prefetch; ensure `RequireAuth` and deep-link handling work.
- [x] `[tests]` Unit tests for date rollover/timezone, deterministic question generation, completion persistence, duplicate-day handling; component/page tests + e2e retention flow (complete daily → progress/streak updated → reload still complete).

---

## Phase 4 — Progress screen and Account follow-ups [COMPLETED]

- [x] `[account]` Add a “Full progress” link (`#account-progress-link`) from Account’s analytics section to `/progress`; keep existing Account test IDs intact.
- [x] `[milestones]` Add streak milestones to `ProgressPage.tsx` (7 / 30 / 100 days) with earned/next milestone copy and a small milestone row; compute purely from `streak.longest`/`streak.current` and add tests.
- [x] `[recap]` Add a weekly recap card: reviews, minutes, active days, stories completed from `activitySummary.last7` + `last30`, plus one actionable next step (daily challenge/review).
- [x] `[progress]` Add month calendar / legend improvements if the 30-day grid needs clearer labels on small screens; verify 393×852 screenshot parity and no overflow.
- [x] `[tests]` Extend `ProgressPage.test.tsx` and `e2e/retention.spec.ts` for milestones, recap, and Account link.

---

## Phase 5 — Export/import backup [COMPLETED]

- [x] `[backup-model]` Add `app/src/lib/backup.ts` (pure, tested):
  - [x] Versioned JSON envelope (`version`, `exportedAt`, `app`), including settings, wordProgress, storyProgress, categories, customDictionaryEntries, listeningMisses, and retention preferences.
  - [x] Explicitly exclude session token, user credentials, media blobs, and sync server revision; validate and normalize imported payloads with useful error codes.
  - [x] Merge policies: replace local progress vs merge-by-updatedAt; keep pending outbox behavior safe.
- [x] `[ui]` Add “Backup & restore” section in Settings or Account:
  - [x] Export downloads/saves JSON (web Blob download; native via Filesystem to Documents + available share/open path; no new server endpoint).
  - [x] Import file picker validates first, shows preview/counts, confirms before applying, and surfaces errors via flash/alert.
- [x] `[tests]` Unit tests for round-trip, invalid JSON/version, merge vs replace, and privacy exclusions; component/e2e smoke for export/import.

---

## Phase 6 — Polish: haptics, audio preload, accessibility [IN_PROGRESS]

- [x] `[native]` Add `@capacitor/haptics` and `app/src/lib/haptics.ts` wrapper (safe no-op on web/tests):
  - [ ] Light impact on bottom-nav taps (`AppShell.tsx`), selection feedback on flashcard ratings, success/error notification on game completion.
  - [ ] Respect user/reduced-motion preferences where practical; run `npm run sync:native` and Android/iOS builds after adding the plugin.
- [x] `[audio]` Preload the next sentence/chapter audio in `ReaderPage.tsx` / `lib/audio/clipPlayer.ts` during idle time, reusing `resolveMedia` and offline cache paths; cancel on unmount/stop; add focused tests.
- [x] `[a11y]` Accessibility pass:
  - [ ] `aria-live` progress/feedback regions for cloze and daily challenge, remaining/score announcements, focus management after answer/next.
  - [ ] Keyboard support for option buttons and game controls; visible focus states.
  - [ ] `prefers-reduced-motion` disables unnecessary game/transition animations; contrast check for new progress/challenge badges.
- [ ] `[verify]` [BLOCKED: Android APK build — no Java runtime/Android SDK in environment; everything else verified] Run full verification: `npm run typecheck`, `npm test`, relevant Playwright specs (`retention`, `features`, `journey`), `npm run perf:nav`, production web build, Android debug APK, and iOS simulator build.

---

## Verification / Definition of done

- [x] `cd app && npm run typecheck`
- [x] `cd app && npm test`
- [x] `cd app && npx playwright test e2e/retention.spec.ts e2e/features.spec.ts e2e/journey.spec.ts` — 19 passed
- [x] `cd app && npm run perf:nav` (bottom-nav budgets remain green) — PASS
- [x] `cd app && npm run build`
- [ ] [BLOCKED] Android: `npm run sync:native` done; `cd android && ./gradlew assembleDebug` failed — no Java runtime / Android SDK installed in this environment. Copy APK to `builds/bornfluent-fly.apk` after building on a machine with JDK.
- [x] iOS simulator build from README — `xcodebuild ... build CODE_SIGNING_ALLOWED=NO` BUILD SUCCEEDED (CapacitorHaptics pod linked).

## Risks / notes

- **Script conversion ambiguity:** exact dictionary word mappings are reliable; single-character fallback can be ambiguous for simplified characters with multiple traditional variants. Prefer token/entry mapping everywhere and document fallback behavior; keep canonical simplified for audio keys, Pleco links, and sync.
- **Activity schema:** adding new `ActivityType` values must not break persisted events or analytics tests; normalize/ignore unknown old types gracefully.
- **Offline/sync:** daily challenge and backup must stay local-only; do not add network requirements or block API calls when `offlineMode` is enabled.
- **Performance:** keep game routes lazy/prefetched on intent, do not eagerly import large game chunks into the primary bottom-nav bundle, and re-run `npm run perf:nav` after Phase 2/3.
