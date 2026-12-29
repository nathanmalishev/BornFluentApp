# Russian Language Support + Language Switcher — Mobile Port Plan

**Status:** PENDING
**Depth:** deep (routing, offline content pipeline, persisted-state migration, sync/backup, feature gating, visual/screenshot parity)
**Goal:** Add complete Russian (`ru`) study-language support to the React/Capacitor app matching the reference BornFluent Russian experience, preserving all existing Mandarin (`zh`) behavior, IDs, routes, offline data, sync, and tests.

**Evidence:**
- `.claude/plans/russian-language-support/research/t1-reference-api-contract.md`
- `.claude/plans/russian-language-support/research/t2-reference-ui-parity.md`
- `.claude/plans/russian-language-support/research/t3-reference-content-assets.md`
- `.claude/plans/russian-language-support/research/t4-mobile-gap-analysis.md`
- `.claude/plans/russian-language-support/research/t5-reference-feature-matrix-tests.md`
- `.claude/plans/russian-language-support/research/ref-ru-screens/` (53 reference screenshots captured at 390×844, script `capture-ref-ru.mjs`)
- Reference repo: `/Users/nathan/coding/language_app/language_app` (branch with uncommitted Russian work; live web server verified on `:4011`)

---

## Locked Decisions (manager decisions — do not reopen during implementation)

1. **Two target study languages only:** `zh` (default, unchanged) and `ru`. UI chrome remains English (reference behavior); Russian UI is English chrome with Russian content, matching the reference screenshots.
2. **URL routing:** Literal `/zh/*` and `/ru/*` aliases for every study route. Internal links use `/ru/...` for Russian and unprefixed routes for Chinese (reference `language_path`: zh = unprefixed, ru = `/ru`). All existing unprefixed routes must continue to render **Chinese**, except `/` which may redirect to the persisted preference (see 4). Unknown single-segment language paths must not crash; invalid language shows a clear error/redirect.
3. **Onboarding `/welcome`:** Port the reference language chooser exactly (cards `#welcome-language-zh`, `#welcome-language-ru`, same copy/layout/no nav/no footer). Fresh installs with no persisted language choice route to `/welcome`. Existing persisted app state migrates to `zh` and skips onboarding so existing users/tests do not break; test harness defaults to legacy-chosen `zh` unless a test opts into fresh-install onboarding.
4. **Language preference is device-local:** Persist `defaultLanguage`/chosen-language locally (new store field/local key), not in mobile sync settings — reference mobile `/me`/sync exposes only 13 settings keys. `settings` remains the same 13-key wire object; `pinyinMode` is reused for Russian stress-mark mode. Login/logout preserve device language; `/` redirects to `/ru` only when the persisted choice/default is Russian (explicit `/zh/...` always wins). Language switching lives only in Settings (`#settings-language-section`, `#settings-language-zh`, `#settings-language-ru`) — no header switcher, matching reference.
5. **Content is bundled like Chinese (Tier B):**
   - Bundle Russian JSON + covers in `app/public`: `/content/ru/catalog.json` (~737 KB), `/content/ru/dictionary.json` (~68 KB), optional `/content/ru/forms.json` (~42 KB lookup map), `/covers/ru/*.svg` (19 covers).
   - Copy all Russian audio to `content/ru/seed/...` for `api-mock`/dev/R2-style serving; do **not** add ~29 MB of audio to the app bundle. Offline downloads use existing media manifest/cache with `ru/seed/...` keys.
   - Port reference data verbatim: 23 stories (including 4 coverless/no-audio text-only fixtures), 317 dictionary entries (A1–B1), 274 word-audio clips (43 missing), 2,135 forms. Handle `null` cover/audio/timings and missing word audio gracefully everywhere; do not invent data or call paid providers.
6. **Russian levels are CEFR:** integer `hskLevel` wire field stays for API compatibility, mapped `1=A1, 2=A2, 3=B1, 4=B2, 5=C1, 6=C2`; Chinese stays HSK 1–9. All UI labels/ranges/parsers use a language config helper, never hardcoded HSK.
7. **Russian feature capabilities (exact reference flags):**
   - Enabled: reading aid (`Stress marks`, modes `off|smart|full`), library, reader, vocab, flashcards, categories, custom stories, community, car mode, offline/backup/sync, mobile-only Cloze, language-aware Progress/Account.
   - Disabled/hidden with reference flash copy + redirect to `/ru`: Tone Guess (`This feature is not available for Russian yet.`), Listening Game (same), Practice/Practice Setup (`Pronunciation practice is not available for Russian yet.`), Number Listening & Spot (`Number games are not available for Russian yet.`).
   - Russian bottom nav has 4 items (Library, Vocab, Settings, Account); Practice hidden. No number-audio offline pack, no tone-color controls, no Traditional Chinese script controls, no Pleco links.
   - Mobile-only policy: **Cloze enabled** for Russian (uses target/reading/dictionary and CEFR labels). **Daily Challenge enabled** for Russian with a `cloze + meaning` mix only (no tone/listening questions); Chinese keeps its current mixed challenge. Progress/Account analytics filter to active language for language-specific vocab/story/weak-area breakdowns; streak/goals/retention remain account-global and count study in either language; activity events/tag daily records carry `language`.
8. **Language-scoped local state because mobile IDs overlap:** content IDs are per-language namespaces (zh word `1` = 爱; ru word `1` = я). Persist `languages: { zh, ru }` buckets for `wordProgress`, `storyProgress`, `listeningMisses`, `customDictionaryEntries`, `activity` (tagged/queried per language), and per-language daily challenge records; keep shared `settings`, `categories`, `retention`, session/user. Migrate existing `app-state-v1` schema v2 → v3 with `zh` bucket populated and `ru` empty. Exposed `useApp()` fields continue to represent the active language so page code changes stay localized.
9. **Sync & tombstones are per language:** `api.ts` appends `language=ru` to every `/api/v1` request when active (omit for `zh` to keep default contract byte-compatible). Outbox is language-scoped (`bf:sync-outbox-v2` with per-language maps or separate keys; legacy `bf:sync-outbox-v1` migrates to `zh`), suppresses/flushes independently, and never sends Chinese IDs under `language=ru` or vice versa. Server `revision` is global per user; update it from every response. Categories/settings remain server-global, enqueued from active language outbox. Russian listening-misses endpoint returns 6 keys `"1".."6"`; clearing misses is per-language local/server watermark.
10. **Backups are multi-language v2:** New backup envelope v2 includes shared settings/retention/categories plus `languages: { zh?, ru? }` with per-language progress/misses/custom entries. Legacy v1 files import as `zh`. Export includes all local language buckets; replace replaces all included local languages; merge applies per-language LWW; custom-entry collision validation runs against the target language's dictionary. Existing `BackupRestore` UI stays compatible; add per-language counts/warnings.
11. **Visual parity + intentional copy fixes:** Match reference layout/classes/DOM IDs/config (including retained legacy IDs like `#hsk-filters`, `#pinyin-mode-*`, `#flashcard-hanzi`, `#word-sheet-pinyin`, `#car-current-zh-text`, `.font-cjk`) and reference Russian screenshots. Intentionally fix obvious reference leftover Mandarin copy for Russian (documented deviations): Library search placeholder/hint (Russian/stress/English), greeting punctuation `Привет, ` (not full-width comma), tagline `读故事` for ru → neutral English/Russian tagline, Settings “No pinyin” subtitle → “No stress marks” and hide Traditional Chinese note, Custom story `Chinese words`/Beijing placeholder → Russian wording, Car mode “Chinese” → “Russian”, Account “Pinyin…” → “Stress marks…”, hide Pleco. Keep all existing Chinese visible copy/IDs pixel-identical.
12. **Attribution/legal:** Add Russian attribution + provider notice (Azure AI Speech, DeepSeek) + license links (MIT, CC BY-SA 4.0, CC BY 4.0, CC BY 2.5, CC0) to `LegalPage` and add a `/attribution` route/footer link matching reference; bundle `content/ru/ATTRIBUTION.md` and keep Chinese attribution unchanged.
13. **Upstream server gaps are not mobile blockers:** Tolerate reference gaps (no `language` field in payloads, no feature endpoint, sync revision global, `ru/seed` non-immutable cache header) and keep local language metadata. `api-mock` must fully support Russian for local dev/tests/contract checks; no new production endpoints or database changes are introduced by this plan.
14. **Screenshots are a working verification tool:** Use the captured reference RU screenshots and add an automated reference-vs-mobile comparison in addition to the existing web/iOS/Android parity suite. Any visual deviation must be either pixel-identical or listed in an explicit intentional-deviations report.

---

## Phase 1 — Language foundation, routing, onboarding, API plumbing

- [x] `[R1-T1][languages]` Add `app/src/lib/languages.ts` registry/config and tests — done: zh/ru configs, levels/parsing, flags, voices, paths, copy, languagePath; languages.test.ts 10 tests pass
  - Types/callbacks: code, English/native names, level scheme/range/label/parse (`HSK 1–9` vs `A1–C2`, numeric + label parsing incl. `HSK 3`, `b2`, `5`, reject invalid), feature flags (`readingAid`, label/modes, `tones`, `toneColors`, `toneGuesser`, `numberGames`, `listeningGame`, `customStories`, `carMode`, `assessment`), speech (`locale`, default/female/male voices: zh Xiaoxiao/Yunxi, ru Svetlana/Dariya/Dmitry), content paths (`/content/*` vs `/content/ru/*`, covers, `seed` vs `ru/seed`), UI strings (greeting, target language name, brand/footer, language card copy/details), `languagePath(code, path)` (`ru` prefix, zh unprefixed), alias normalization (`zh`, `zh-cn`, `chinese`, `mandarin`, `ru`, `ru-ru`, `russian`), default `zh`, frame/fallback helpers.
  - Add `app/src/lib/languages.test.ts` covering registry, labels/parse, features, voices, paths, aliases/unknown.
- [x] `[R1-T2][routing]` Add onboarding `/welcome`, language routes, and navigation plumbing:
  - Add `app/src/pages/WelcomePage.tsx` matching reference template (`#welcome-page`, `#welcome-brand`, `#welcome-language-form`, `#welcome-language-zh`, `#welcome-language-ru`, no nav/footer, exact copy/classes); persist choice and navigate `/` or `/ru`.
  - In `app/src/App.tsx`: add literal `/zh/*` and `/ru/*` route trees for every route (including `/welcome`, `/attribution`), keep unprefixed routes as Chinese aliases, preserve lazy loaders/prefetch and `routeLoaderForPath` for prefixed paths; `/` redirects to `/ru` only when persisted preference is `ru`; fresh install with no chosen-language marker renders `/welcome`.
  - Persist `chosenLanguage`/`preferredLanguage` in store/device storage; migrate existing persisted state → `zh`; add `ScreenshotBridge`/`DeepLinkHandler`/`RequireAuth`/post-login/logout handling for `/ru` prefixes and a `setLanguage`/`resetLanguage` screenshot action for harness captures.
  - Update shared link generation (`AppShell`, `Brand`, AuthGuard, legal/account/vocab/library/reader/car/custom/community/progress/settings links, redirects) to use `languagePath` so Russian stays under `/ru` and Chinese links remain byte-identical.
  - Tests: onboarding route/first-run choice/reload, unprefixed default zh, `/ru` deep link, cross-link preservation, return_to, deep link/notification prefix. Update `app/src/test/utils.tsx` with `freshInstall`/`language` options defaulting to existing zh-selected behavior.
- [x] `[R1-T3][api]` Make `app/src/lib/api.ts` and `api-mock` language-aware:
  - Add `setApiLanguage('zh'|'ru')`/language-aware request builder; append `language=ru` to all `/api/v1` calls when active (including existing query params, `/me`, `/sync` GET/POST, `/catalog`, `/dictionary`, `/community/*`, `/custom/*`, `/listening/*`, `/practice/*`, `/media-manifest`); omit param for `zh` to preserve default contract. Media file URLs remain key-based (`ru/seed/...`) with no language query.
  - Extend `api-mock/src/*` to serve `?language=ru`: `/content/ru/catalog.json` + dictionary (or `/api/v1/catalog|dictionary` reading `app/public/content/ru`), ru/seed media + media-manifest keys, ru community/custom/options/word-list/listening grade/misses (6 keys 1..6)/practice config false/assess 503/sync language filtering + per-language misses; unknown language 422 `validation_error {fields:{language:...}}`; keep zh default responses unchanged.
  - Update `docs/MOBILE_API_PLAN.md` notes and `app/src/lib/api.test.ts` + `api.contract.test.ts` for query construction, media URL, unknown language, and Russian endpoint contracts.
- [x] `[R1-T4][store]` Make `AppProvider` language-aware with schema v3 migration:
  - Add language state/config exposure (`language`, `languageConfig`, `features`, `setLanguage`), route-driven language loading (boot + `/ru`/`/zh` transitions), separate catalog/dictionary/content promises/caches per language, cancel/ignore stale in-flight content/dictionary/sync loads.
  - Extend persisted state to `schemaVersion: 3`: shared `settings`, `categories`, `retention`, session/user/sync metadata, `languages: { zh, ru }` buckets for progress/misses/custom entries/activity/daily data; keep active-language view fields in `useApp()` so pages keep working. Migrate v2 `app-state-v1` into `zh` bucket with no data loss; logout/delete-account semantics per language/shared.
  - Add tests in `store`/`db` tests: migration v2→v3 byte-safe, same numeric IDs under zh/ru stay isolated, language switch reloads content/state without remount crashes, Chinese defaults unchanged.

---

## Phase 2 — Russian content pipeline, bundled assets, and test fixtures

- [x] `[R2-T1][content-copy]` Copy reference Russian source content/assets into repo:
  - Copy `priv/data/ru/words.json`, `priv/data/ru/ATTRIBUTION.md`, `priv/repo/seed_data/ru/stories.json` to `content/ru/{words.json,ATTRIBUTION.md,stories.json}`.
  - Copy all 992 reference `priv/static/uploads/ru/seed/**` files to `content/ru/seed/**` preserving exact `ru/seed/...` relative paths (19 covers, 278 word clips, 695 story/English MP3s, ~29.1 MiB).
  - Update `.gitignore`/README/content docs if needed; add a small validation script/test asserting counts (23 stories, 69 chapters, 367 sentences, 3,495 tokens, 317 dict entries, 2,135 forms, 19 covers, 992 files) and required attribution file.
- [x] `[R2-T2][content-build]` Generalize `app/scripts/build-content.mjs` for both languages:
  - Add `--language zh|ru` (default `zh`) or auto-run both; keep zh outputs at `app/public/content/{catalog,dictionary}.json` + `app/public/covers/` byte-identical.
  - Russian outputs: `app/public/content/ru/catalog.json` (~737 KB), `dictionary.json` (~68 KB), `forms.json` (normalized form→entryId lookup, ~42 KB), covers `app/public/covers/ru/*.svg`.
  - Map manifest→mobile wire shape: `titleZh`/`zhText`/`pinyin`/`enText`/`hskLevel` carry Russian/target/reading/English/CEFR values; `language:'ru'`; deterministic IDs per reference (story 1..23, chapter `story*100+idx+1`, sentence `chapter*1000+idx+1`, dictionary 1..317 file order); token dictionary IDs exact `(dictionary_simplified,dictionary_pinyin)` then optional normalized-form fallback; preserve `ru/seed/...` full audio/cover keys; handle 4 coverless/no-audio stories (`coverKey/coverUrl/audioKey` null-friendly or empty-safe) and null timings.
  - Compute dictionary `audioKey` via SHA-256 `simplified\0pinyin` first 24 hex under `ru/seed/audio/words/`, only when file exists (274 keys). Preserve stress marks U+0301 and `ё` in display values.
  - Add build verification summary/assertions (story/chapter/sentence/token/dict counts, mapped token counts, missing audio list, all referenced assets exist) and a test for the transform/IDs/keys.
- [x] `[R2-T3][content-loader]` Update client content/media loading for per-language content:
  - `app/src/lib/catalog.ts`: language-aware `loadCatalogJson(language)`, `loadDictionaryJson(language)`, `loadServerDictionaryEntries(language)` with language-scoped ETag/cache keys; add forms lookup loader/index; `CatalogIndex`/`DictionaryIndex` carry language metadata; no cross-language merge.
  - `app/src/lib/mediaStore.ts`/`packs.ts`: verify `ru/seed/...` key handling/cache; media manifest request gets active language; language-scoped manifest cache/pack IDs; hide/disable numbers pack for ru; community pack keys keep `ru/seed`; add tests for ru keys and missing audio/cover fallbacks.
- [x] `[R2-T4][fixtures]` Add Russian test fixtures + mock API support:
  - Extend `app/src/test/fixtures.ts` (or new `fixtures/ru.ts`) with Russian dictionary entries (e.g. `я/я́`, `мама/ма́ма`, forms `меня→я`, `по-русски`), story/chapter/sentence/token with stress marks, `ru/seed` keys, a coverless/no-audio story, duplicate-title story, CEFR levels 1–6, and deliberate zh/ru numeric ID collision (both word id `1` / story id `1`).
  - Extend `app/src/test/utils.tsx` fetch mock/defaultApiMock to handle `/content/ru/...` and `language=ru` endpoints returning ru fixtures/voices/6-key misses/practice-disabled/sync/community/custom; preserve default zh fixtures/behavior and existing test signatures.

---

## Phase 3 — Language-aware domain logic, Russian reading/writing, feature gating

- [x] `[R3-T1][levels]` Replace hardcoded HSK assumptions with language level helpers across domain/UI utilities:
  - Update `lib/flashcards.ts`, `lib/cloze.ts`, `lib/listening.ts`, `lib/dailyChallenge.ts`, `lib/activity.ts`, `components/library/{params,model,styles}.ts`, `components/vocab/vocabShared.tsx`, `components/community/customHelpers.ts`, `components/practice/practiceData.ts`, `components/car/carStories.ts`, and any `HSK ${n}`/`1..9`/`HSK 1–9` references to use `languageConfig.levelLabel/parseLevel/levels` while retaining internal field names/IDs and Chinese output exactly.
  - Add tests: zh HSK labels/ranges unchanged; ru A1–C2 labels, parse/validation 1..6, filter options/counts/empty states/activity buckets.
- [x] `[R3-T2][reading]` Make reading aid/stress marks/graphemes language-aware:
  - `lib/readerHelpers.ts`: generic reading-aid helpers (`showReading`, `readingAidLabel/modes`), language-aware sentence terminal punctuation (Russian `. ! ? …` vs Chinese `。！？…`), grapheme-safe offsets with U+0301/ё/hyphenated words; keep Chinese `toneOf`/tone classes returning no classes for Cyrillic.
  - `lib/script.ts`: no-op for ru; `components/reader/*`, `ReaderPage`, `WordSheet`, `SettingsSheet`, `FlashcardsPage`, `VocabPage`, `ClozePage`, `DailyChallengePage`, `Practice` views: show stress-marked reading above tokens/word sheet/flashcard according to `pinyinMode` (off/smart/full), hide tone colors/traditional script/Pleco controls for ru, label “Stress marks”/“No stress marks”/“Full stress marks”; word sheet CEFR badge and stress reading; keep Chinese pinyin/tone/traditional/Pleco behavior identical.
  - Fix token/char slicing and sentence pause detection for Russian text/stress; test stress-mark/hyphen/ё grapheme ranges, pause points, smart-mode known-word behavior, Chinese regressions.
- [x] `[R3-T3][vocab-speech]` Russian speech/TTS, Cyrillic vocab import/search, voices:
  - Replace `speakZh`/hardcoded `zh-CN` in `components/games/speech.ts` and `FlashcardsPage`/`DailyChallengePage`/`ListeningGamePage` with `speakText(text, language)` using language locale/voice pool (`ru-RU`, pick `ru-*` voices); keep Chinese behavior for zh; use cached word audio first where present.
  - `lib/vocabImport.ts` + `store.importWords` + Vocab/Custom UI: language-aware token validity (Cyrillic words/forms/hyphens/multiword rules, Han for zh), custom entry creation preserving language, forms lookup for recognition, search indexes (Cyrillic/stress/English), custom dictionary entry IDs collision-safe per language; `components/PlecoLink` hidden for ru.
  - Custom options fallback voices from language config; `customHelpers` Russian placeholders/default voice `ru-RU-SvetlanaNeural`; tests for import validation, forms resolution, search, TTS locale/voice, Pleco hidden.
- [x] `[R3-T4][gating]` Capability-gate Chinese-only features and exact reference redirects:
  - Hide bottom-nav Practice for ru; hide Library/Vocab links/actions for Tone Guess, Listening Game, Number Listening/Spot; hide numbers offline pack/entry points; add direct-route guards in `ToneGuessPage`, `ListeningGamePage`, `NumberListeningPage`, `NumberSpotPage`, `PracticePage`, `PracticeSetupPage` redirecting to `/ru` with exact reference flash copy (`This feature is not available for Russian yet.`, `Pronunciation practice is not available for Russian yet.`, `Number games are not available for Russian yet.`).
  - Ensure Chinese routes/links/tests unchanged; add component/page tests for ru hidden links + redirects + Practice config disabled notice.
- [x] `[R3-T5][mobile-features]` Apply Russian policy to mobile-only features:
  - `lib/cloze.ts`/`ClozePage`: generalize levels/labels/reading aid to CEFR/Russian, keep deterministic rounds/URL state, handle Russian stress/offsets; enable for ru.
  - `lib/dailyChallenge.ts`/`DailyChallengePage`: language-aware question mix (`zh` full mix unchanged; `ru` cloze + meaning only, no tone/listening), language-scoped storage key/records, stress reading labels, Russian speech/locale; keep deterministic per user/date/language.
  - `lib/activity.ts`/`reminders.ts`: tag activity events with language (DB v3 migration/index), filter analytics/weak areas by active language, generic level labels, hide tone/number metrics for ru, language-aware reminder route `/ru/vocab/review` or `/vocab/review`; keep streak/goals account-global; add tests.

---

## Phase 4 — Language-scoped state, sync/outbox, backup, media/offline

- [x] `[R4-T1][state]` Finish language-scoped state separation in `store.tsx`/`db.ts`:
  - Ensure `wordProgress`, `storyProgress`, `listeningMisses`, `customDictionaryEntries`, `activity`/daily records are read/written in the active language bucket while shared settings/categories/retention stay global; update all mutators (`markWord`, `reviewWord`, `importWords`, `updateStoryProgress`, `recordListeningResult`, categories, backup import, logout/delete) to target the active language bucket and never cross-write.
  - `db.ts`: bump version/migrate IndexedDB for language-tagged activity/packs as needed, preserve existing records as `zh`; add tests for re-open/migration, cross-language isolation, language switch without data mixing.
- [x] `[R4-T2][sync]` Language-scoped outbox/sync:
  - Refactor `lib/syncQueue.ts`/`store.tsx` to persist outboxes per language (migrate `bf:sync-outbox-v1` → zh; keep suppression tombstones per language) and flush/pull with active `language` param; settings/categories global synchronization from active outbox; `applyServerSyncToState` filters only active-language rows/IDs and uses per-language pending/suppression sets; per-language listening clear/watermark/local misses handling (accept 6-key ru misses).
  - Update sync conflict keys/dedupe to include language; foreground/sync-now flushes all pending language outboxes; ensure no flush sends one language's IDs under another language.
  - Tests: outbox normalization/migration, ru sync GET/POST query + isolation, tombstones per language survive reload and re-add, listening clear only active language, zh sync regressions unchanged.
- [x] `[R4-T3][backup]` Multi-language backup v2 + UI:
  - Extend `lib/backup.ts` to `BACKUP_VERSION = 2` with shared settings/retention/categories + `languages: {zh?,ru?}` buckets; accept v1 as zh; validation/normalization per language; merge/replace semantics per language; custom entry ID collision check against target language dictionary; summary/preview counts per language.
  - Update `store.applyBackupImport` to apply all included language buckets/outbox/sync tombstones and reindex active dictionary; `components/BackupRestore.tsx` copy/filename/counts/error clarity; tests for v1 compat, v2 round-trip, replace/merge, collision per language, no data loss.
- [x] `[R4-T4][offline]` Language-aware offline downloads/packs/media:
  - Scope offline vocab download status/counts to active language; story cache/packs keys already `ru/seed`; media manifest/API uses active language; pack IDs/manifest caches include language; hide numbers pack for ru; community packs respect language; `clearMediaCache` semantics documented (all languages vs active; keep safe).
  - Handle coverless story placeholder and missing chapter/sentence/word audio gracefully in Reader/Car/Vocab/Flashcards/Daily (fallback TTS/error message, no crash); add tests for null cover/audio and ru/seed resolution.

---

## Phase 5 — Russian UI screens parity (exact reference layout/copy/IDs with decided copy fixes)

- [x] `[R5-T1][settings-reader]` Settings + Reader + Reader settings Russian parity:
  - `SettingsPage.tsx`: add Study language section matching reference IDs/copy/cards and switch/reload behavior; reading aid label `Stress marks`, options Off/Smart/Full with RU subtitles (`No stress marks` per decision), hide Tone colors + Traditional Chinese note/script controls for ru; keep Chinese controls/IDs unchanged. Add `WelcomePage` styling/layout matching reference screenshots.
  - `ReaderPage.tsx`/`components/reader/*`: load story only within active language (reject cross-language IDs with `Story not found.` + redirect to language home), render Russian title/chapter/sentences/stress reading/English, hide tone colors/script/Pleco, word sheet CEFR badge+stress reading, reading settings sheet RU labels/toggles, audio missing fallback, progress per language. Match reference IDs/classes; tests for ru reader/word sheet/settings/cross-language redirect/zh regression.
- [x] `[R5-T2][library-vocab-flashcards]` Library + Vocab + Flashcards Russian parity:
  - Library: greeting `Привет, ` (fixed comma), tagline/subtitle/target-language copy, CEFR level filters/pills/classes 1–6 (`#hsk-filters` IDs retained), search over Russian/stress/forms/English with Russian placeholder/hint (decided fix), continue hero/story progress filtered language, hidden game links, coverless placeholder, community shelf/counts language-scoped, `New at A1`, search/filter/page URL state preserved with `/ru`.
  - Vocab: CEFR badge/labels, ru import copy/placeholder/errors and Cyrillic validation, saved/due counts filtered current language while categories shared, Russian search placeholder, hidden tone/listening links/Pleco, hide missing definitions gracefully, mark actions language-scoped.
  - Flashcards: language-filtered deck/counts, CEFR header/filter/empty-state labels, reading aid display/stress marks, `ru-RU` speech/word audio, mode copy neutralized for ru, Pleco hidden, requeue/summary unchanged.
  - Tests/page coverage for all three + zh regression.
- [x] `[R5-T3][car-custom-community]` Car Mode + Custom Stories + Community Russian parity:
  - Car Mode: list only active-language official/community stories, CEFR category/level labels, Russian search/copy fixes (“Russian”, not Chinese), queue/audio `ru/seed` keys, missing English/chapter audio fallback, language-scoped path persistence (`/ru/car-mode`), 4 text-only stories tolerant.
  - Custom stories: `/ru` voices (Svetlana default/Dariya/Dmitry), CEFR level options default 1, Russian word-list validation/forms/hyphen/multiword recognition + unrecognized copy, placeholders (Moscow/привет…), request list/creation language-filtered and default voice ru, credits/tokens/terms gate unchanged, story URL prefixes `/ru/custom/...`.
  - Community: language-scoped list/liked/levels (1..6 for ru), CEFR labels, create link `/ru/custom`, upvote/liked behavior, empty states, copy/IDs match reference; tests for language isolation and Russian flows.
- [x] `[R5-T4][account-legal-meta]` Account/Progress/Categories/Legal/Attribution/Brand/Footer/Auth parity:
  - Active-language stats for vocab/story/analytics/weak areas, generic level labels/“Stress marks” settings link copy, hide tone/number metrics for ru; categories remain shared with active-language counts or documented decision; retention/streak cards language-aware links/labels but global goals.
  - `LegalPage.tsx` + new `/attribution` route/page: Chinese legal/attribution preserved; add Russian starter-fixture/provider/license sections and bundled `content/ru/ATTRIBUTION.md`; footer link `Attribution` matching reference; brand/footer tagline language-aware (`Mandarin Graded Reader` vs `Russian Graded Reader`; auth screens exact reference decision), `index.html`/document title/meta neutral or language-updated.
  - Add footer/brand/legal/account/progress tests; ensure Chinese legal tests unchanged.

---

## Phase 6 — Screenshots and visual verification harness

- [x] `[R6-T1][screens]` Extend screenshot screen list and capture bridge for Russian:
  - Update `app/scripts/screens.mjs` with RU screens (keep all existing 18 zh screens untouched): onboarding welcome, library ru anon/logged-in, reader ru (audio story + coverless/no-audio story), reader reading settings, word sheet, vocab ru + import panel, flashcards ru/revealed/deck settings, settings ru (language section top), custom step1/prompt/wordlist/stories, community ru, car mode select/options/play, account ru, categories ru, legal/attribution, unsupported-route redirects.
  - Extend `ScreenshotBridge`/capture scripts (`capture-web.mjs`, `capture-ios.mjs`, `capture-android.mjs`) with language reset/set actions and per-screen language setup; ensure clean IndexedDB/state per language group and preserve zh capture results.
- [~] `[R6-T2][visual-compare]` Add reference-RU baseline comparison + regenerate platform reports:
  - Add `app/scripts/screenshots/capture-reference-ru.mjs` (based on `research/ref-ru-screens/capture-ref-ru.mjs`) and `compare-reference.mjs` comparing target web RU screenshots against reference RU screenshots at a shared viewport/alignment, with masks/font tolerance and an explicit intentional-deviations file (decided copy fixes/null cover placeholders/fonts).
  - Run target web/iOS/Android captures (screenshots bridge build with mock API), compare all RU screens against reference + cross-platform, regenerate `screenshots/{web,ios,android}`, `REPORT.md`, `report.json`, `index.html`, `diffs/`; require zero unintended diffs above existing thresholds and no lost controls/features.
- [x] `[R6-T3][perf]` Update and run bottom-nav performance for both languages:
  - Update `app/scripts/perf-bottom-nav.mjs` for zh/ru routes and 4-item Russian nav, Russian fixture/dictionary (or synthetic 1k/3k ru vocab) and rerun budgets; preserve zh budgets.

---

## Phase 7 — Tests, docs, verification, APK

- [x] `[R7-T1][unit]` Complete unit/component test coverage:
  - New/updated files per evidence §5: `languages.test.ts`, `settings.test.ts`, `backup.test.ts`, `catalog.test.ts`, `contentIds`/content-build test, `russianTokenizer`/`forms` test, `russianContent.test.ts`, `api.test.ts` + `api.contract.test.ts`, `syncQueue.test.ts`/`sync.test.ts`, `packs/offline/mediaStore` tests, `readerHelpers.test.ts`, `vocabImport`/search tests, plus RTL tests for Welcome/Settings/Library/Reader/Vocab/Flashcards/Custom/Community/Car/Account/Progress/Legal/Cloze/Daily/redirects. Keep all existing zh tests green.
- [x] `[R7-T2][e2e]` Playwright E2E + contract checks:
  - Add `app/e2e/russian.spec.ts` covering fresh onboarding choice + reload, Settings switch zh↔ru, `/ru` library/search/level filter/page state, Russian reader stress modes/word sheet/audio/cross-language redirect, vocab import/review, flashcards TTS/word audio, custom story word-list/Cyrillic flow, community/car mode, hidden routes/redirect flashes, mobile-only Cloze/Daily ru flow, offline ru media pack/backup round-trip, sync language isolation (mock API).
  - Update existing `features/journey/retention/offline/sync/packs` specs only where shared IDs/copy deliberately changed; add `RUN_API_CONTRACT=1` checks for ru endpoints against api-mock/reference where running; keep default zh contract suites unchanged.
- [x] `[R7-T3][docs]` Update project docs:
  - `README.md`, `docs/PORTING_GUIDE.md`, `docs/MOBILE_API_PLAN.md`, `docs/MISSING_FEATURES.md`, `docs/VERIFICATION.md`, content/attribution docs: document language routes/onboarding, feature matrix (ru hidden features/copy fixes), content counts/known gaps (317 A1–B1 dictionary, 4 text-only coverless stories, 43 missing word clips, 630 unresolved story tokens), build steps (`build-content --language`), offline/media keys, screenshot baseline/commands, intentional visual deviations, backup v2/sync language semantics, attribution.
- [x] `[R7-T4][verify]` Final verification and artifact:
  - Run `cd app && npm run typecheck`; `npm test` (full Vitest); `npx playwright test` full E2E; `RUN_API_CONTRACT=1 vitest run src/lib/api.contract.test.ts`; `npm run perf:nav`; `npm run build`; `cd api-mock && npm test`; screenshot captures/compare (web/iOS/Android + reference-RU report); native sync/Android debug APK build (Java 21 at `~/jdks/temurin-21/Contents/Home`, Android SDK `/opt/homebrew/share/android-commandlinetools`) and iOS simulator build if native/project files changed; copy production APK to `builds/bornfluent-fly.apk`; record task counts/blockers in plan/progress.

---

## Risks / Notes

- **ID collisions:** zh and ru numeric IDs overlap (`1` is both 爱 and я); any path that writes progress without language scoping silently corrupts data. Audit every store/media/outbox/backup/activity/daily/custom-entry path and test with colliding fixtures.
- **Unprefixed routes must stay Chinese:** reference web renders unprefixed `/vocab`, `/settings`, `/community`, `/car-mode`, `/custom` in zh even when session/user preference is ru; only `/` redirects to ru preference. Do not make unprefixed routes active-language for convenience or existing tests/deep links break.
- **Stress marks/graphemes:** U+0301 combining acute affects grapheme/UTF-16 offsets; use `Intl.Segmenter`/`Array.from` consistently in reader/cloze/daily/car slicing and test with stressed/hyphenated/ё fixtures. Display preserves accents/ё; lookup normalizes lower/trim/ё→е.
- **Content gaps:** dictionary has no B2–C2 entries and stories do; 630 tokens have no dictionary link; 4 stories have null covers/audio; 43 words lack clips. UI must not crash, and must not fabricate data or auto-generate paid content.
- **Screenshot fonts/layout:** Cyrillic through `font-cjk` fallback may differ across iOS/Android/web; capture reference at comparable viewport and record intentional deviations/threshold adjustments without masking real layout drift.
- **Sync/outbox migration:** old `bf:sync-outbox-v1` and `app-state-v1` must migrate without losing Chinese pending changes/tombstones; test reload/upgrade and dual-language sync.
- **Reference copy bugs vs parity:** decided deviations (Russian search/car/custom/settings/account copy, greeting punctuation) must be listed in the screenshot deviations report; do not “fix” Chinese screens.
- **Reference server gaps:** documented in T1/T5 (no feature endpoint/defaultLanguage, user-global sync revision, `ru/seed` cache header, missing cross-language checks, missing ru HTTP test coverage). Mobile must tolerate these; no production backend work is assumed in this plan.

---

## Explicitly Out of Scope

- Translating the app UI chrome into Russian (reference keeps English chrome; separate i18n plan).
- Paid-provider content/audio generation, expanding the Russian dictionary beyond the reference starter fixture, or adding C1/C2 dictionary entries.
- Russian pronunciation assessment/Practice implementation or TonePerfect/Azure PA adapter (disabled in reference v1).
- Production backend/Fly/R2 ops changes (already handled in reference repo plan); only local `api-mock` parity and mobile handling are in scope.
