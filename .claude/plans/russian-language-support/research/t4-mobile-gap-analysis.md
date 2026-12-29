# T4 — Mobile app architecture, language assumptions, and Russian gap analysis

Repository: `/Users/nathan/coding/language_device` (mobile app in `app/`; reference in `/Users/nathan/coding/language_app/language_app`).

Scope of this note: evidence from the **current mobile app** plus the minimum reference-contract cross-checks needed to recommend an architecture. T1 (API contract), T2 (web UI/parity), T3 (content/assets), and T5 (reference tests) remain authoritative for exact Russian wire/UI/data details.

---

## 1. Executive summary

The mobile app is a local-first React 19 + Capacitor 7 app with **one hardwired study language (Mandarin Chinese)**. There is no language/course registry, no language selector/onboarding, no language query parameter on API calls, no language-scoped persisted state, and no feature flags. Chinese assumptions are spread across:

1. **Content loading and build pipeline**: fixed `/content/catalog.json` and `/content/dictionary.json`; `scripts/build-content.mjs` reads `content/stories.json` + `content/hsk_words.json`; dictionary fields are `simplified`/`traditional`/`pinyin`/`hskLevel`; media keys live under `seed/…`.
2. **Domain logic**: HSK 1–9 validation/labels everywhere; pinyin tone parsing/colouring; simplified↔traditional conversion; Mandarin number conversion/audio; tone-guess curated Chinese pools; Chinese/pinyin/English listening grader; Han-only vocab import; Chinese punctuation pause detection.
3. **Store/persistence**: single `app-state-v1` blob, single sync outbox, global media cache/manifest/pack IDs, global activity log/daily-challenge/reminder keys. Dictionary entry IDs, story/chapter/sentence IDs are assumed to belong to one content set; reference Russian content has its own ID namespace, so progress MUST be language-scoped to avoid collisions.
4. **UI/branding**: `HSK ${n}` labels, pinyin/stress controls, tone colour/script controls, Pleco dictionary links, “Mandarin” copy, `zh-CN` speech synthesis, Chinese greeting `你好`, legal/attribution copy, and Chinese-only games (tone guess, listening, number games) linked from Library/Vocab.
5. **Tests/screenshot harness**: Chinese fixtures, unprefixed routes, Chinese greetings/HSK assertions, Chinese-only contract checks, 18 canonical Chinese screens.

Reference cross-check (for architecture; verify details in T1/T2):
- Reference has a language registry (`LanguageApp.Languages`) with `zh` and `ru`, features map (`reading_aid`, `reading_aid_label`, `tones`, `tone_colors`, `tone_guesser`, `number_games`, `listening_game`, `custom_stories`, `car_mode`, `assessment`), CEFR levels 1–6 (`A1`–`C2`) vs HSK 1–9, stress-marked reading aid instead of pinyin, and `ru/seed/...` media keys.
- Reference routes are literal `/zh/...` and `/ru/...` aliases plus `/welcome` onboarding; unprefixed routes default to Chinese (`LanguageHook`).
- Reference mobile API accepts optional `?language=zh|ru` on all `/api/v1` endpoints (default `zh`, unknown → 422); catalog/dictionary/community/custom/sync/listening-misses/media-manifest are language-scoped. Russian still uses the **same mobile wire field names** (`zhText`, `pinyin`, `hskLevel`, `simplified`, `traditional`, `titleZh`, `titleEn`) per `docs/MOBILE_API.md` / `mobile_json.ex`, just with Russian values; `traditional` is null, `pinyin` carries stress marks, `hskLevel` carries CEFR 1–6, `simplified` carries the lemma.
- Reference Russian feature flags: `reading_aid: true` (“Stress marks”), `tones: false`, `tone_colors: false`, `tone_guesser: false`, `number_games: false`, `listening_game: false`, `custom_stories: true`, `car_mode: true`, `assessment: false` (practice disabled for Russian). The mobile app additionally has mobile-only features (Cloze, Daily Challenge, Progress analytics, backup/restore) that are not in the reference feature map and need explicit Russian decisions (see §7).

---

## 2. Current mobile architecture (as-is)

### 2.1 Boot & content loading
- `app/src/main.tsx`: mounts `App`; sets `document.documentElement.dataset.platform`.
- `app/index.html`: static `<html lang="en">`, Mandarin meta description, boot splash; fonts imported in `app/src/styles/app.css` (`@fontsource-variable/inter`, `@fontsource-variable/noto-sans-sc`).
- `app/src/lib/catalog.ts`
  - `loadCatalogJson()` fetches fixed `/content/catalog.json` once (`catalogPromise`).
  - `loadDictionaryJson()` fetches fixed `/content/dictionary.json`.
  - `loadServerDictionaryEntries()` fetches `/api/v1/dictionary` with ETag; cache keys `bf:server-dictionary-etag`, `bf:server-dictionary-entries-v1`; merges delta into bundled dictionary.
  - `buildCatalogIndex` builds story/sentence/chapter maps and `levels` from `officialStories`; `buildDictionaryIndex` builds `byId`/`bySimplified`/`byKey`.
- `app/src/lib/store.tsx` `AppProvider` boot effect loads catalog, bundled dictionary, cached server dictionary, `app-state-v1`, sync outbox, media index, and activity events in parallel, then constructs indexes and marks booted. Background dictionary refresh runs after boot.
- `app/public/content/`: bundled `catalog.json` (~3 MB) and `dictionary.json` (~2.8 MB), built by `scripts/build-content.mjs`; `app/public/covers/*.svg`.
- `content/`: source seed copied from reference (`stories.json`, `hsk_words.json`, `seed/audio`, `seed/covers`).
- `app/vite.config.ts`: proxies `/api` and `/media` to `:8787`; `public/` copied into `dist/`; no language build config.
- Native builds: `cap sync` copies `dist/` into iOS/Android; `app/capacitor.config.ts` has no language settings; `app/scripts/patch-native-config.mjs` only registers native plugin classes. `npm run sync:native` required after content/public changes.

### 2.2 Routing & shell
- `app/src/App.tsx`
  - `BrowserRouter` (no basename) → `AppProvider` → `PlayerProvider` → `AppRoutes`.
  - All routes are unprefixed (`/`, `/stories/:id`, `/vocab/...`, `/practice...`, `/settings`, `/account`, `/progress`, `/custom...`, `/users/log-in`, `/users/register`, legal routes).
  - `routeLoaders` lazy-loads secondary pages and prefetches on hover/touch/idle; `routeLoaderForPath` maps paths without language prefixes.
  - `DeepLinkHandler` handles `bornfluent://open?path=...` and notification `extra.route`; passes path straight to router.
  - `ScreenshotBridge` (`VITE_SCREENSHOT_MODE=1`) handles `bornfluent://screenshot?action=login|logout|cacheStory|downloadVocab&then=...`; no language/settings action.
  - `RequireAuth` (`components/AuthGuard.tsx`) redirects to `/users/log-in?return_to=<current pathname+search>`.
- `app/src/components/AppShell.tsx`: bottom nav (Library/Vocab/Practice/Settings/Account), footer “BornFluent · Mandarin graded reader”, legal links, global media bar, sync conflict dialog, flashes. All `Link`s hardcode unprefixed routes.
- `95` route references across `src` are hardcoded unprefixed `to="/…"` / `navigate('/…')` (Library 12, Account 9, App 7, Flashcards 6, Vocab/Progress/Legal 5 each, etc.).

### 2.3 State, persistence, sync, backup, activity
- `app/src/lib/store.tsx`
  - `PersistedState` (`schemaVersion: 2`) stored at `STATE_KEY = 'app-state-v1'` in IndexedDB `kv`: `sessionToken`, `user`, `serverRevision`, `settings`, `wordProgress` keyed by `dictionaryEntryId`, `storyProgress` keyed by `storyId`, `categories`, `listeningMisses` keyed by `sentenceId`, `customDictionaryEntries`, `offline`, `retention`, `activity`, `lastSyncedAt`.
  - Single `bf:sync-outbox-v1` outbox (`lib/syncQueue.ts`) with settings/wordProgress/categories/deletedCategories/storyProgress/listeningMisses/deletedListeningMisses/suppression tombstones; online/foreground flush/pull.
  - `api.getSync/postSync` payload has no `language`.
  - Settings changes enqueue full `settings` snapshot; login/register `adoptSettings: true` from `/me` or sync.
  - logout resets state preserving `offline` + `customDictionaryEntries`; delete account clears activity/packs and resets default state (does not clear media cache).
- `app/src/lib/db.ts`: IndexedDB `bornfluent` version 2, stores `kv`, `media`, `blobs`, `activity` (autoIncrement id), `packs` (keyPath `packId`); in-memory fallback. No language field/index. `clearAllData()` clears all stores.
- `app/src/lib/backup.ts`: `BACKUP_VERSION = 1`, `BACKUP_APP = 'bornfluent'`; envelope `{version, exportedAt, app, data:{settings, wordProgress, storyProgress, categories, customDictionaryEntries, listeningMisses, retention}}`; no language/version scoping. `applyBackup` replace/merge; `store.applyBackupImport` uses collisions against current dictionary and enqueues sync.
- `app/src/lib/activity.ts`: local-only `ActivityEvent` (`type`, `storyId`, `hskLevel`, `score`, `count`, `durationMs`, local date/timezone) stored in IDB `activity`; `computeActivityAnalytics` buckets by `byHsk`; types include Chinese-only `tone_guess`, `number_game` plus `cloze`, `daily_challenge`.
- `app/src/lib/dailyChallenge.ts`: deterministic per `localDateKey + userId`; storage key `bf:daily-challenge-v1`; records keyed `${userId}:${dateKey}`; no language.
- `app/src/lib/reminders.ts`: `REMINDER_ID = 1001`, channel `daily_review`, meta key `bf:reminder-meta-v1`, `REMINDER_ROUTE = '/vocab/review'`; one reminder only.

### 2.4 Content/domain modules
- `lib/types.ts`: `DictionaryEntry {id, simplified, traditional, pinyin, definitions, hskLevel, pos, frequencyRank, audioKey}`; `Token {position, surface, pinyin, hskLevel, charStart, charEnd, startMs, endMs, dictionaryEntryId}`; `Sentence {id, position, zhText, pinyin, enText, speaker, audioKey, englishAudioKey, audioStartMs, audioEndMs, tokens}`; `Chapter {id, position, titleZh, titleEn, audioKey, audioDurationMs, sentences}`; `Story {id, slug, titleZh, titleEn, description, hskLevel, source, status, publishedAt, cast, coverKey, coverUrl, chapters}`; API `ApiUser` has no language; `SyncState` has no language.
- `lib/settings.ts`: `UserSettings` has 14 camelCase keys (`pinyinMode` off/smart/full, `showEnglish`, `toneColors`, `theme`, `fontSize`, `script` simplified/traditional, `playbackSpeed`, `autoScroll`, `continuousReading`, `flashcardMode`, `shadowReading`, `shadowPauseSeconds`, `repeatSentence`, `repeatPauseSeconds`), defaults, `normalizeSettings`, `validateSettings`. No language/reading-aid label.
- `lib/script.ts`: display-only Chinese simplified↔traditional conversion using dictionary pairs; `entryDisplay`, `tokenDisplay`, `sentenceDisplay`, `scriptCharMap`, `hasTraditionalForms`. Safe no-op when `script === 'simplified'`, but the preference/UI is Chinese-specific.
- `lib/readerHelpers.ts`: grapheme segmentation (`Intl.Segmenter`), token segment building/grouping, `tokenPinyin`, pinyin `toneOf` (diacritic map), `toneClass`, `showPinyin`, `speakerBadgeClass`, `fontSizeClass`, formatting, `normalizeDefinitions`, pause points. **Punctuation for sentence boundaries is Chinese-only** (`。！？…` + Chinese/ASCII closing quotes), with fallback at sentence end.
- `lib/catalog.ts` / `lib/api.ts`: content and API clients; API endpoints all language-free.
- `lib/mediaStore.ts`: key-addressed media cache (`CACHE_NAME='bornfluent-media-v1'`, native `Directory.Data/media/<key>`); `resolveMedia(key)` returns cached blob/file or `mediaUrl(key)`; `cacheStory`, `downloadVocabAudio`, `downloadOfflineLibrary`, pack helpers, quota, backup exclusion. Key-driven, so prefixed keys work automatically; clear clears everything (all languages).
- `lib/audio/*`: `clipPlayer.ts` (word/sentence/segment playback, preload), `engine.ts` (web HTMLAudio + MediaSession; native plugin), `PlayerProvider.tsx` (global queue). Language-agnostic except metadata/labels.
- `lib/packs.ts`: media manifest (`bf:media-manifest-v1`, TTL/ETag) + pack descriptors/install; `numberPackDescriptor` always derives Chinese number audio keys; `communityStoryPackDescriptor` uses story keys; pack IDs `numbers`, `community-story-<id>`.
- `lib/numberAudio.ts`: deterministic SHA-256 key `seed/audio/numbers/<hash(voice\0zh_text)[0..32]>.mp3`, `DEFAULT_NUMBER_VOICE='zh-CN-XiaoxiaoNeural'`.
- `lib/numbers.ts`: Mandarin number conversion/variants/parsing/pinyin + deterministic rounds/Spot.
- `lib/toneGuess.ts`: curated Chinese tone pools (easy/medium/hard/expert, 100 words each), pinyin tone pair rounds, sentence tone-contrast rounds, exact Erlang exsss PRNG, session helpers.
- `lib/listening.ts`: listening round selection (HSK 1–9), misses, offline grader scoring exact Chinese 100 / pinyin 85 / exact English 82 / token overlap capped 79.
- `lib/cloze.ts`: deterministic cloze rounds from official stories + dictionary; levels `CLOZE_LEVELS = 1..9`; distractors same-level/pos/length.
- `lib/dailyChallenge.ts`: mixes `cloze`, `meaning`, `tone`, `listening`; uses pinyin for tone options and dictionary entries.
- `lib/flashcards.ts`: SRS session helpers, level options 1..9, categories; strings “Show the Mandarin characters”.
- `lib/vocabImport.ts`: token split on commas/newlines; **requires `\p{Script=Han}`**; creates custom dictionary entries with `simplified=token`, `traditional=token`, `pinyin=''`.
- `lib/pleco.ts`: Pleco `plecoapi://` deep links + Chinese dictionary app store URLs.
- `lib/activity.ts`, `lib/backup.ts`, `lib/syncQueue.ts`, `lib/mediaStore.ts`, `lib/reminders.ts` as above.
- `components/games/speech.ts`: `speakZh` uses `SpeechSynthesisUtterance`, `lang='zh-CN'`, picks a voice starting with `zh`.

### 2.5 Pages/components (Chinese surfaces)
- Reader: `ReaderPage.tsx`, `components/reader/{SentenceList,WordSheet,readerModel,SettingsSheet,AudioPlayer,ReaderTopBar,ChapterTabs}.tsx`.
  - Uses `settings.pinyinMode`, `toneColors`, `script`; token spans show pinyin above characters; `font-cjk` class; `data-surface` etc.
  - Word sheet shows Pleco link, `HSK {n}`, pinyin, definitions; token click uses `dictionary.byId` and `tokenDisplay`.
  - `readerModel` maps `zhText/pinyin/enText/titleZh/titleEn`, computes `toneOf(pinyin)`, pause segments, timeline; `storyPageTitle` appends `HSK ${hskLevel}`.
- Vocab/Flashcards: `VocabPage.tsx`, `FlashcardsPage.tsx`, `components/vocab/vocabShared.tsx`.
  - HSK badge, Pleco link, pinyin display, `entryDisplay`/`sentenceDisplay`; import UI is “Chinese words”; search placeholder “Hanzi, pinyin, or English”; flashcard mode copy “Mandarin characters”; own `speak()` uses `lang='zh-CN'`; `FlashcardsPage` HSK level filters and `HskBadge`.
- Games:
  - `ToneGuessPage.tsx` + `lib/toneGuess.ts`: all-Chinese tone pools/pinyin, sentence tone contrasts; links from Vocab/Library.
  - `ListeningGamePage.tsx` + `lib/listening.ts`: HSK 1–9 levels, “Numbers only” hub links, `speakZh`, Chinese/pinyin answers copy; offline grader.
  - `NumberListeningPage.tsx`, `NumberSpotPage.tsx` + `lib/numbers.ts`, `lib/numberAudio.ts`: Chinese numerals/pinyin/zh audio, `data-audio-text=zhText`, `#spot-target-chinese`.
  - `ClozePage.tsx`: HSK 1–9 levels, `sentence.zhText`, `entryDisplay`, pinyin/English display, mobile-only.
  - `DailyChallengePage.tsx`: mixes cloze/meaning/tone/listening; `speakZh`; `chineseOptionDisplay`; pinyin display; mobile-only.
- Practice: `PracticePage.tsx`, `PracticeSetupPage.tsx`, `components/practice/*` (`practiceData.ts`, `practiceTypes.ts`, `PracticeResult.tsx`, `PitchChart.tsx`, `PracticeRecorder.tsx`, `PracticeMicSetup.tsx`, `f0.ts`, `mic.ts`).
  - `PRACTICE_LEVELS = 1..9`; HSK labels; word card shows simplified/pinyin/tone class; sentence card shows `zhText`/pinyin/enText; pitch chart/tone labels/`tone` dimensions are Mandarin/pronunciation assessment-specific; `practiceConfig` endpoint controls enabled state; API disabled state already handled in UI.
- Library: `LibraryPage.tsx`, `components/library/{model,params,search,StoryCard,styles,types}.ts`.
  - Greeting `你好，{username}` / `你好，reader`; copy “Mandarin story”; category tile “HSK 1–9 graded stories”; HSK level filters (`parseLevel` accepts 1..9); search placeholder “Search English, pinyin, or Chinese characters…”; search indexes Chinese + pinyin + definitions; `levelGradient`/`levelDotClass`/`levelOptions` only 1..9; card HSK badge; games actions (tone guesser, cloze, listening game) gated only by `signedIn`.
  - `LibraryPage` also community levels filter `1..9`, retention/daily links.
- Car Mode: `CarModePage.tsx`, `components/car/{queue,carUrl,carStories,CarSelectStep,CarOptionsStep,CarPlayStep}.tsx`.
  - Queue meta internal kinds `'zh' | 'en'`; labels/copy “Chinese” vs English; HSK labels/filter (`filterStories` searches `hsk ${level}`); displays `sentence.zhText`/pinyin; works with same wire fields for Russian, but labels and `English mode`/`Chinese` copy need language-neutral wording. `carUrl.ts` comments/params `english` etc are internal names.
- Community/Custom: `CommunityPage.tsx`, `CustomNewPage.tsx`, `CustomDetailsPage.tsx`, `CustomStoriesPage.tsx`, `components/community/*`.
  - HSK filters `1..9`, community level bounds `1..9`; custom word-list validation server-side; `DEFAULT_VOICE='zh-CN-XiaoxiaoNeural'` + fallback voices; HSK level select `length: 9`; HSK copy/placeholders Chinese; `customHelpers.parseLevel` 1..9; known-word counts `hskLevel <= 9` / `<= hskLevel`; custom request HSK badge.
- Settings/Account/Progress/Legal:
  - `SettingsPage.tsx`: Reading section `Pinyin mode`, `Tone colors`, `Appearance` script `Chinese characters`/Simplified/Traditional; offline downloads copy “all vocabulary words”; sections Sync, Goals & reminders, Offline & downloads, Offline packs, Backup & restore. No language switcher.
  - `components/reader/SettingsSheet.tsx`: Pinyin/Tone colors controls.
  - `AccountPage.tsx`: “Words by HSK level”, analytics labels (tone guess average), settings link copy “Pinyin, theme…”, account section.
  - `ProgressPage.tsx`: HSK charts, “Vocabulary by HSK level”, HSK weak areas, tone guess average, activity labels.
  - `LegalPage.tsx`: “Mandarin Chinese graded-reading app”, HSK level data, TonePerfect, CC-CEDICT/HSK attribution.
  - `Brand.tsx`: tagline “Mandarin Graded Reader”; `AppShell.tsx` footer “BornFluent · Mandarin graded reader`.
  - `LoginPage.tsx`/`RegisterPage.tsx`/`AuthGuard.tsx`: routes unprefixed; login redirects to `/`; `return_to` is path-based.

---

## 3. Chinese-specific assumptions inventory (exhaustive by category)

### 3.1 Content/schema and pipeline
- Fixed content paths `/content/catalog.json`, `/content/dictionary.json` (`catalog.ts`); test fetch mock hardcodes same paths (`test/utils.tsx`).
- `scripts/build-content.mjs`:
  - hardcodes `content/stories.json` and `content/hsk_words.json`;
  - dedupes dictionary by `simplified + pinyin`; assigns `id = index+1`; computes word audio key via SHA-256 of `simplified \0 pinyin` → `seed/audio/words/<hash>.mp3`; sets `traditional`, `pinyin`, `hskLevel` from `hsk_level`;
  - links tokens via `token.dictionary_simplified` + `token.dictionary_pinyin` (fallback first `simplified`); maps manifest fields `zh_text`, `pinyin`, `en_text`, `title_zh`, `title_en`, `hsk_level`, `audio_url`, etc.; copies covers to `app/public/covers/<slug>.svg`; outputs `schemaVersion 1`;
  - does not read Russian data, `forms`/lemma fields, CEFR labels, `language`, or `ru/seed` media prefix.
- `content/` contains only Chinese seed (`stories.json`, `hsk_words.json`, 225 MB `seed/`).
- `app/public/content` only Chinese catalog/dictionary; `app/public/covers` only Chinese covers; `index.html` meta description says Mandarin HSK 1–9.

### 3.2 Levels / HSK
- `hskLevel` field is assumed numeric 1–9 and rendered as `HSK ${n}` in:
  - `components/vocab/vocabShared.tsx` (`hskLabel`, `HskBadge`, `hskLevelClass` 1..9), `components/library/styles.ts` (`levelGradient`, `levelDotClass` 1..9), `components/library/model.ts` (`New at HSK`), `components/library/params.ts` (`parseLevel` 1..9), `components/practice/practiceData.ts` (`PRACTICE_LEVELS 1..9`, `parseLevel` 1..9, `setSummary`), `components/community/customHelpers.ts` (`parseLevel` 1..9, `vocabLabel`), `lib/flashcards.ts` (`normalizeLevel` 1..9, `levelOptions` 1..9, `emptyStateTitle`), `lib/listening.ts` (`HSK_LEVELS 1..9`, `normalizeHskLevel`), `lib/toneGuess.ts` (`TONE_GUESS_LEVELS 1..9`), `lib/cloze.ts` (`CLOZE_LEVELS 1..9`), `lib/activity.ts` / analytics (`byHsk`, `WeakArea.hskLevel`), `lib/backup.ts` (`normalizeWordProgress` no range but `hskLevel` copied), `lib/dailyChallenge.ts` fallback `hskLevel <= 2`.
  - Pages: `LibraryPage` (`HSK 1–9 graded stories`, filters from `catalog.levels`), `VocabPage`, `FlashcardsPage`, `ToneGuessPage`, `ListeningGamePage` (`LEVELS 1..9`), `NumberListeningPage` (levels are easy/medium/hard not HSK but labels “Chinese”), `ClozePage` (`CLOZE_LEVELS`), `PracticePage`/`PracticeSetupPage` (`PRACTICE_LEVELS`), `CarModePage`/`carStories` (`hsk ${level}`), `CommunityPage` (`1..9` filter), `CustomNewPage` (`<= 9`), `CustomDetailsPage` (select `length:9`, hint text), `CustomStoriesPage` (`HSK`), `ProgressPage`, `AccountPage`, `SettingsPage` (no HSK but vocab copy), `LegalPage`.
- `Story`/`DictionaryEntry` fields named `hskLevel`; reference Russian wire keeps this name with CEFR 1–6, so the **field name can stay** but every label/range/parse must become language-aware.

### 3.3 Pinyin / reading aid / tone colours
- `settings.ts`: `pinyinMode` (`off|smart|full`), `toneColors` default true, `script` (`simplified|traditional`); `normalizeSettings`/`validateSettings` and backup/sync.
- `readerHelpers.showPinyin`, `toneOf` (Chinese diacritic map), `toneClass` (sky/emerald/amber/rose); `readerModel` sets `tone` from `toneOf`; `SentenceList` renders pinyin above token and applies tone class; `WordSheet` shows pinyin; `PracticePage`/`PracticeResult` use `toneClass`; `PitchChart` uses tone numbers/colours; `DailyChallenge` uses pinyin option labels; `ListeningGamePage`/`ToneGuessPage`/`ClozePage` show pinyin; `SettingsPage` labels “Pinyin mode”, “Tone colors (mā, má, mǎ, mà)”, `SettingsSheet` “Pinyin”, “Tone colors”; `CustomDetailsPage` voice labels.
- For Russian, reference exposes `reading_aid` as “Stress marks” with modes off/smart/full and `tones:false`, `tone_colors:false`; mobile needs dynamic aid label/modes and must hide tone colour/script controls. `toneOf` currently ignores U+0301 stress marks (returns null), which is harmless, but `toneColors` UI must be hidden/disabled; `pinyin` field can keep stress-marked reading text.

### 3.4 Simplified ↔ traditional script
- `lib/script.ts` (all functions), `SettingsPage` `SCRIPT_OPTIONS` (`简体`/`繁體`, `#script-simplified`/`#script-traditional`), `SentenceList`/`ReaderPage`/`WordSheet`/`VocabPage`/`FlashcardsPage`/`PracticePage`/`ClozePage`/`DailyChallengePage` calls to `entryDisplay`/`tokenDisplay`/`sentenceDisplay`; `test/fixtures.ts` traditional map; `ScriptPreference.test.tsx`; e2e script preference test.
- For Russian (`traditional: null`, Cyrillic), script preference should be hidden/ignored (default simplified no-op) to avoid confusing UI; keep Chinese behavior unchanged.

### 3.5 Dictionary fields, Pleco, definitions, vocab import/search
- `types.ts` `DictionaryEntry` has `simplified`, `traditional`, `pinyin`, `hskLevel`, `pos`, `frequencyRank`, `audioKey`; no `forms`, `language`, `lemma`, stress field.
- `lib/pleco.ts` + `components/PlecoLink.tsx` + usages in `WordSheet`, `VocabPage`, `FlashcardsPage` (Pleco Chinese dictionary URLs/store links). Should be hidden/feature-gated for Russian (Chinese dictionary).
- `lib/vocabImport.ts` `isValidImportToken` requires Han characters; `makeCustomDictionaryEntry` fills `simplified/traditional/pinyin=''`; `VocabPage` error/placeholder copy Chinese; `store.importWords` matches exact `simplified` only and custom entries have empty definitions/audio. Needs Cyrillic-aware validation (language-aware token rule), stress/lemma handling, and language-scoped custom entry IDs.
- `components/library/search.ts` indexes story title/description, sentence `zhText`/`pinyin`/`enText`, token surface/pinyin and dictionary simplified/traditional/pinyin/definitions; `normalizeSearchText` strips combining marks except ü (so Russian stress marks are stripped; Cyrillic lowercased). Missing dictionary `forms`/inflections and morphology search; `searchStoryMatches` snippet prefers `zhText`; `entrySearchHaystack` in `vocabShared.tsx` includes simplified/traditional/pinyin/definitions. `docs`/comments describe Chinese/pinyin search.
- `lib/backup.ts` custom dictionary normalization expects `simplified`; no language field.

### 3.6 Tokenization / token entry linking / reader offsets
- `scripts/build-content.mjs` links tokens by `dictionary_simplified` + `dictionary_pinyin`; reference Russian manifest uses `tokens[].lemma` / `dictionary_simplified` / `dictionary_pinyin` and surface inflections; Russian dictionary (`words.json`) has `forms` which the mobile `DictionaryEntry` discards. Need T3/tokenizer-aware linking (lemma→entry, maybe forms) and ensure token `dictionaryEntryId` resolution is language-specific.
- `readerHelpers.buildSegments`/`sentenceDisplay`/`ClozePage`/`DailyChallengePage` use grapheme offsets (`Intl.Segmenter` in `readerHelpers`, but some pages use `Array.from(text)` and `charStart/charEnd` directly). Russian combining stress marks (e.g. `е` + U+0301) are multiple UTF-16 code points but one grapheme; offsets from build/API must be grapheme-consistent or slicing breaks. Existing `graphemeIndexRange`/`Array.from` fallbacks are risky; test with stress-marked Russian tokens.
- `readerHelpers.sentencePauseSegments`/`sentencePausePoints` and `car/queue.sentenceTiming` detect sentence ends only on Chinese punctuation `。！？…`; Russian `. ! ? …` would not produce mid-sentence pause points (falls back to sentence end). Must extend terminal punctuation by language.
- `readerModel` reads `zhText/pinyin/enText/titleZh/titleEn`; Russian wire uses same keys per reference (`mobile_json.ex`), so keep field names for compatibility (add language-aware display helpers only if T1/T3 differ).
- `WordSheet`/`ReaderPage.handleTokenClick` uses token `surface` for canonical/Pleco and `entryId`; for Russian inflected token surface may differ from lemma; display should show token surface and/or lemma per T2/T3; don't pass to Pleco when Russian.

### 3.7 Media, audio, TTS, numbers, packs
- Media keys: Chinese `seed/...`; Russian reference uses `ru/seed/...` (verified in reference `MediaManifest`/`ContentIds`). Current `mediaStore` key-driven, `safeKey` accepts slashes, so `ru/seed/...` works; but `CACHE_NAME`/native path/clear are global (switching languages retains other language cache; `clearMediaCache` wipes both). `resolveMedia(key)` appends via `mediaUrl(key)` no language param (key prefix carries language).
- `packs.ts`: `MANIFEST_CACHE_KEY = 'bf:media-manifest-v1'`, `listAvailablePacks` unconditionally adds `numberPackDescriptor` (Chinese number clips), pack IDs `numbers`/`community-story-<id>`, no language. Needs language-scoped manifest/cache keys, query param on media-manifest, hide/disable numbers pack for Russian, include language in pack IDs/meta.
- `numberAudio.ts`: `DEFAULT_NUMBER_VOICE='zh-CN-XiaoxiaoNeural'`, key `seed/audio/numbers/...`; `numbers.ts` Chinese numeral conversion/pinyin/audio; pages display Chinese; only zh feature.
- TTS: `components/games/speech.ts` `speakZh` (`lang='zh-CN'`, voice startsWith `zh`); `FlashcardsPage.speak` duplicates `lang='zh-CN'`/zh voice; usages in `ListeningGamePage`, `ToneGuessPage`, `DailyChallengePage`. Russian needs `ru-RU` locale/voice (reference speech default `ru-RU-SvetlanaNeural`, voices `ru-RU-*`) and language-aware fallback; audio keys should be used first.
- `customHelpers.DEFAULT_VOICE='zh-CN-XiaoxiaoNeural'` + `FALLBACK_CUSTOM_OPTIONS` voice label; `CustomDetailsPage` default voice; fallback when API custom options fails must be language-specific (`ru-RU-SvetlanaNeural`).
- `test/utils.tsx` defaultApiMock custom options voices `zh-CN-XiaoxiaoNeural`/`Yunxi`.

### 3.8 Audio queue / Car mode
- `components/car/queue.ts`: meta `kind: 'zh' | 'en'` (internal IDs/attrs) and comments; behavior itself is language-agnostic (target sentence audio + English clip + pauses). `isCarQueueMeta` requires kind zh/en; could keep internal tags for test/parity or rename with backward compat.
- `CarModePage.tsx`: `d.meta.kind === 'zh'` filters; `data` attrs; copy “Chinese” in `CarOptionsStep` (“Play each sentence in Chinese…”), `CarPlayStep` props `sentenceZh`/`sentencePinyin`, `carStories` `filterStories` includes `hsk ${level}`; `CarSelectStep` shows HSK labels.
- `CarModePage` resolves story/community cards and `storyIdsForLevel` (levels numeric; works for 1–6 but label copy is HSK).

### 3.9 Exercise/game UIs and mobile-only features
- **Tone Guess** (`ToneGuessPage`, `lib/toneGuess.ts`, links from `VocabPage` `#tone-guess-link`, `LibraryPage` `#library-tone-guess-link`): Chinese-only curated pools + pinyin tone parsing; must be hidden/gated for Russian (`tone_guesser:false`).
- **Listening Game** (`ListeningGamePage`, `lib/listening.ts`, links from Vocab/Library, numbers hub): HSK levels, answer copy Chinese/pinyin/English, offline grader Chinese/pinyin scoring, `speakZh`; gate for Russian (`listening_game:false`). Note reference Russian disables listening game; mobile-only `DailyChallenge` must not depend on it.
- **Number Listening / Spot** (`NumberListeningPage`, `NumberSpotPage`, `lib/numbers.ts`, `numberAudio.ts`, `packs.ts`, hub links in `ListeningGamePage`, links in Vocab? Number pages link to `/vocab/listen`, `#numbers-offline-pack-link`, `#spot-offline-pack-link`; `PackList` numbers pack): Chinese-only; hide/gate for Russian (`number_games:false`).
- **Cloze** (`ClozePage`, `lib/cloze.ts`, links from Vocab/Library; mobile-only): language-agnostic reading exercise if generalized: uses same wire fields, dictionary/distractors, HSK-level range/labels (needs 1..6 and label helper), grapheme offsets; likely can be enabled for Russian, but verify T2/T5 since reference has no Cloze feature.
- **Daily Challenge** (`DailyChallengePage`, `lib/dailyChallenge.ts`, `useDailyChallengeRecord`, links in Vocab/Library/Progress/StreakGoalCard; mobile-only): mixes `cloze`/`meaning`/`tone`/`listening`; tone/listening questions must be removed/feature-gated for Russian (leaving cloze/meaning), labels/HSK levels, storage key/records language-scoped. Decide with T2/T5 whether Russian gets a cloze+meaning daily challenge or is hidden.
- **Practice speaking** (`PracticePage`/`PracticeSetupPage`/`components/practice/*`, `PracticeRecorder`, `PitchChart`, `f0.ts`, `practiceData.ts`, `practiceTypes.ts`, `PracticeResult.tsx`): reference Russian `assessment:false`; API `GET /practice/config?language=ru` returns `{enabled:false}` and `assess` 503. Mobile already shows disabled state (`#practice-disabled-notice`), but `PracticePage`/`PracticeSetupPage` still enumerate HSK levels/display HSK copy and `pinyin`/tone/pleco-like pronunciation UI; for Russian either keep browse-only practice (reference maybe keeps practice pages? T2 verify) with level labels/stress aid, or hide practiced routes/UI. `practiceData.loadPracticeWords/Sentences` filters `hskLevel`; `parseLevel` 1..9; `setSummary` HSK; `attemptMatchesItem` compares `entry.simplified`/`sentence.zhText`; `PracticeResult` dimensions/syllable/pitch chart are Mandarin-specific; `PracticeRecorder`/`mic` mostly language-agnostic; `PitchChart` labels tone numbers/tone colours.
- **Retention/analytics** (`activity.ts`, `ProgressPage`, `AccountPage`, `StreakGoalCard`, `RetentionSettings`): activity types include `tone_guess`, `number_game`; analytics labels “Tone guess average”, “Listening average”, “Vocabulary by HSK level”; `hskLevel` field/buckets; daily challenge records; reminders route fixed `/vocab/review`. Needs language-aware labels/hiding and language-scoped events/analytics (or explicit combined behavior decision).

### 3.10 Branding/UI chrome/legal/fonts
- `Brand.tsx` tagline “Mandarin Graded Reader”; `AppShell.tsx` footer “BornFluent · Mandarin graded reader”; `LibraryPage` greeting `你好`, subtitle “next Mandarin story”, category “HSK 1–9 graded stories”; `Login/Register` layout maybe no Chinese text but redirect to unprefixed home; `LegalPage` Mandarin/HSK/TonePerfect/CC-CEDICT/HSK attribution; `index.html` meta description Mandarin; `styles/app.css` `--font-cjk: "Noto Sans SC Variable"…` applied via `.font-cjk` to Chinese/story/title text. Russian Cyrillic likely falls back through font stack; verify reference parity (reference also uses `font-cjk` on some Russian surfaces? T2) and consider language-specific font class or Inter/Cyrillic coverage.

### 3.11 Tests and fixtures
- `app/src/test/fixtures.ts`: Chinese dictionary/stories only, HSK levels, pinyin, `traditional` map, Chinese sentences; `test/utils.tsx` fetch mock intercepts fixed content paths and mocks Chinese voices.
- Unit tests encode Chinese assumptions: `settings.test.ts` exact default map, `script.test.ts`, `readerHelpers.test.ts`, `flashcards.test.ts`, `toneGuess.test.ts` (including bundled catalog sanity against `public/content`), `listening.test.ts` (HSK + Chinese grader), `numbers.test.ts`, `numberAudio.test.ts`, `cloze.test.ts`, `dailyChallenge.test.ts`, `activity.test.ts`, `packs.test.ts`, `api.contract.test.ts` (`seed/audio/words/`), `catalog.test.ts`.
- Component/page tests: `AuthSettings.test.tsx`, `ScriptPreference.test.tsx`, `ReaderPage.test.tsx`, `VocabPage.test.tsx`, `FlashcardsPage.test.tsx`, `ToneGuessPage.test.tsx`, `ListeningGamePage.test.tsx`, `NumberListeningPage/SpotPage.test.tsx`, `ClozePage.test.tsx`, `DailyChallengePage.test.tsx`, `PracticePage/SetupPage.test.tsx`, `CarModePage.test.tsx`, `LibraryPage.test.tsx`, `CommunityPage.test.tsx`, `CustomStory.test.tsx`, `ProgressPage.test.tsx`, etc.
- E2E (`app/e2e/*.spec.ts`): all login via `/users/log-in`; assert Chinese greeting `你好，reader/demo`, HSK filters `#filter-hsk-2`, `#cloze-level-1` + `HSK 1 · Stories`, `#practice-level-1`, reader token `我`, story 26 IDs, numbers, script toggle, offline/packs/sync/retention. Unprefixed routes/default zh must keep working.
- Screenshot harness: see §5.

---

## 4. Existing abstractions worth reusing (and limitations)

| Abstraction | Reuse for Russian | Caveats |
|---|---|---|
| `settings.ts` normalize/validate + `store.updateSettings` sync outbox | Single place to add/gate language-specific preference fields; reuse persistence/sync | No language field; `script`/`toneColors`/`pinyinMode` semantics Chinese; reference mobile settings serializer currently 13 keys (no `defaultLanguage`), confirm T1 before adding to sync. |
| `store.tsx` persistence + `mutate`/`persist`, IDB `db.ts` | Keep local-first pattern; add language namespace/migration | Single `app-state-v1`, single outbox, global activity/daily/reminder keys; IDs overlap across languages → must partition or scope. |
| `backup.ts` versioned envelope + validation + merge | Extend to language-aware backup (v2 or per-language snapshot) while preserving zh v1 import | Current v1 has no language; settings validation rejects unknown enum values if added carelessly; custom dictionary IDs collide across languages. |
| `syncQueue.ts` outbox + LWW/conflicts | Reuse per-language outbox; pass `language` on sync requests | No language in outbox/payload; server returns only active-language rows (`mobile_json.ex` filters by language) so mixing local states is dangerous. |
| `catalog.ts` index builders + server merge | Reuse; make content paths/cache keys language-scoped | Content promises, ETag key, dictionary merge are global; boot loads once. |
| `mediaStore.ts` key-addressed cache/resolve/download/pack helpers | Reuse directly because media keys already carry language prefix (`seed/…` vs `ru/seed/…`) | Cache name/native path/clear global; manifest cache global; packs include Chinese number pack. |
| `audio/*` (clipPlayer, PlayerProvider, engine) + native plugins | Language-agnostic; reuse for Russian chapter/sentence/word audio and Car mode | `QueueEntry` metadata labels generic; native plugin already supports arbitrary URLs/segments; `speakZh` fallback separate. |
| `script.ts` display-only pattern | Keep for zh; make no-op/hidden for ru; pattern useful if future transliteration/display preferences | Assumes `traditional` field; not needed for ru. |
| Deterministic game modules (`cloze`, `toneGuess`, `listening`, `dailyChallenge`, `numbers`, Erlang PRNG) | Reuse PRNG/URL-state/test patterns; gate zh-only modules; generalize cloze/daily | Hardcoded HSK ranges/labels/Chinese data in each. |
| `components/library/search.ts` Unicode normalization/index | Reuse for ru; stress marks already stripped by `normalizeSearchText` (combined marks removed except ü) | Missing morphology/forms; snippets/labels Chinese. |
| `components/practice/f0.ts` F0 extraction + recorder | Language-agnostic recording/F0; may still support browsing for ru | Pitch result/tone dimensions are Mandarin; assessment disabled for ru. |
| `activity.ts` local analytics/streak/goals | Reuse; add language scoping and generic level labels | Field `hskLevel`, `byHsk`, Chinese game types. |
| Screenshot harness (`scripts/screens.mjs`, capture-*.mjs, compare.mjs) and `ScreenshotBridge` | Highly reusable for Russian parity screens | Unprefixed route list, no language/settings actions/scroll, zh demo seeding. See §5. |
| Test harness (`src/test/AppProvider` render, fetch mock) | Extend fixtures/mock for ru and language routing | Exact content paths/API mocks currently zh-only. |

---

## 5. Screenshot harness capabilities & constraints

Files: `app/scripts/screens.mjs`, `app/scripts/screenshots/{capture-web,capture-ios,capture-android,compare}.mjs`, `screenshots/{web,ios,android,REPORT.md,report.json,index.html,device-insets.json,diffs}`, `app/scripts/perf-bottom-nav.mjs`.

Capabilities:
- **Shared canonical list** `app/scripts/screens.mjs`: 18 screens `{name, route, auth}`; currently unprefixed routes, e.g. `/`, `/users/log-in`, `/stories/26`, `/vocab`, `/vocab/review`, `/vocab/tone-guess`, `/vocab/listen`, `/practice/setup`, `/practice?mode=words&level=1`, `/car-mode`, `/community`, `/custom`, `/custom/stories`, `/settings`, `/account`, `/terms`. All capture scripts loop this list, so adding screens/routes updates all three platforms automatically. `VIEWPORT = 393×852 @3x`.
- **Web capture** (`capture-web.mjs`): Playwright Chromium mobile context (`locale en-US`, `colorScheme dark`, `isMobile`, `hasTouch`), waits for boot splash gone + fonts + networkidle, screenshots top of page only (no scrolling). Signed-out screens first; signed-in logs in through real UI `demo`/`password1234`; no reset between screens except navigation; assumes mock API at `:8787`, preview at `:4173`. Can capture any URL route/query; no hook to set language in localStorage/IDB except adding URL or UI automation.
- **iOS capture** (`capture-ios.mjs`): reinstall app bundle from `app/build/ios/.../App.app` (requires `VITE_SCREENSHOT_MODE=1`, `VITE_API_BASE_URL=http://localhost:8787` build), cold-launch per screen via `BF_SCREENSHOT_URL` env / `bornfluent://open?path=...`; uses `bornfluent://screenshot?action=logout&then=/` first, `action=login&then=/` for demo; fixed waits; `simctl io screenshot`; screenshots app full screen including native status bar.
- **Android capture** (`capture-android.mjs`): installs APK (`VITE_SCREENSHOT_MODE=1`), `pm clear`, grants notification/audio permissions, overrides size/density `1179x2556 @480dpi`, cold-launches `bornfluent://open?path=...` / screenshot deep links, heuristic render wait, `adb screencap`.
- **Deep-link screenshot bridge** (`App.tsx` `ScreenshotBridge`, native `getScreenshotUrl`): only handles `action=login|logout|cacheStory|downloadVocab` and `open` route navigation. No `setLanguage`, no settings mutation, no scroll/segment capture. Adding a Russian screenshot flow needs either URL routes (`/ru/...`, `/welcome`) or extending bridge actions (e.g. `setLanguage=ru`/clear state/reset), and a clean-state/reset step per language.
- **Compare** (`compare.mjs`): loads `screens.mjs`; expects `screenshots/{web,ios,android}/<name>.png` for every screen and same dimensions (1179×2556). Masks chrome via `device-insets.json`; compares top `660 CSS px` of in-flow content + bottom nav strip `156px`; pixelmatch threshold `0.2`; PASS based on top region ≤ `MAX_DIFF_PCT=6.0%` (bottom informational ≤4%); writes `report.json`, `REPORT.md`, `index.html`, diffs. Current report: 18/18 PASS (worst top 5.798% `18-terms`). Adding screens requires recapturing all three platforms and regenerating docs; Cyrillic differences (notably iOS CoreText vs web/Android Skia) may affect thresholds and font fallback.
- **Other parity assets**: `screenshots/car-mode/{ref,app}` reference-vs-app screenshots (separate, not in compare). `docs/VERIFICATION.md` records baseline counts (243 unit, 14 e2e, 11 contract, screenshot 18/18); keep or update deliberately.
- **Constraints from docs**: `README.md` claims full reference route parity and screenshot PASS; `docs/PORTING_GUIDE.md` requires keeping markup classes/IDs (tests rely on ids like `#login-submit`, `#library-greeting`, `#cloze-level-1`, etc.), lazy routes/preload; `docs/MISSING_FEATURES.md` tracks future ideas; `docs/VERIFICATION.md` test matrix. `perf-bottom-nav.mjs` hardcodes `/` nav routes and content selectors + reads `public/content/dictionary.json` (Chinese IDs) for 1,000/3,000-word benchmark — will need update if language-prefixed nav/routes or content changes.

---

## 6. Recommended language-level state/config for mobile

Assumptions to confirm with T1/T2/T5; recommended design keeps **Chinese default and legacy behavior byte-for-byte compatible** while adding Russian.

### 6.1 Language registry/config (`app/src/lib/languages.ts`, new)
Define a single source of truth with no React/Chinese dependencies:
```ts
type LanguageCode = 'zh' | 'ru';
interface LanguageConfig {
  code; name; locale; levelRange: [min,max]; levelSystem: 'hsk'|'cefr';
  levelLabel(level): string; parseLevel(value): number | null;
  features: {
    readingAid: boolean; readingAidLabel: string; readingAidModes: readonly ('off'|'smart'|'full')[];
    tones: boolean; toneColors: boolean; toneGuesser: boolean;
    numberGames: boolean; listeningGame: boolean;
    customStories: boolean; carMode: boolean; assessment: boolean;
    // mobile-only decisions (T2/T5): cloze, dailyChallenge, backup...
  };
  speech: { locale; defaultWordVoice; voicePrefix; };
  content: { catalogPath; dictionaryPath; coverBase; storagePrefix };
  ui: { greeting; brandTagline; targetLanguageName; };
}
```
- `languages = { zh: {...}, ru: {...} }`; `DEFAULT_LANGUAGE='zh'`; `normalizeLanguage(value)` accepts `zh/zh-cn/chinese/mandarin`, `ru/ru-ru/russian` (match reference `Languages.normalize`), returns null for unknown.
- `levelLabel`: zh `HSK ${n}`; ru CEFR map `1→A1 … 6→C2` (match reference). `parseLevel`: zh 1..9; ru 1..6 or strings `A1`..`C2` where URL supports it (verify T1/T2).
- `features` for ru: reading aid true (“Stress marks”, modes off/smart/full), tones false, toneColors false, toneGuesser false, numberGames false, listeningGame false, customStories true, carMode true, assessment false. Keep Chinese flags true unchanged.
- Add `levelGradient`/`levelDotClass`/`hskLevelClass` defaults for 1..6 (or map Russian levels to existing 6 palette) and generic `levelLabel` helper; preserve existing Chinese class names/IDs.

### 6.2 Active language, onboarding, routing
- **Persisted local state**: store active/selected language separately from progress:
  - `activeLanguage` in persisted state or `bf:active-language-v1` / localStorage for pre-boot routing; default `'zh'` for existing users (migration: no language stored → zh; do not force `/welcome` on existing users if T2 permits; if exact reference onboarding is required for new installs, gate on absence of a local "onboarded" marker and preserve legacy behavior for existing data/deep links).
  - Add `/welcome` route + page (mirror reference `WelcomeController`: Chinese vs Russian cards with native labels/details, submit sets language & persists, navigates to `/<lang>/`; signed-in users update language preference if backend supports; verify T1/T2 for mobile settings exposure).
  - Settings language switcher `#settings-language-section`, `#settings-language-zh`/`#settings-language-ru` (reference IDs), switching updates persisted active language, navigates to `/<code>/...`, reloads content/state, and (if desired) updates signed-in user's server default language via existing settings/sync. Reference mobile settings serializer may not include `defaultLanguage`; don't send unknown field unless T1 confirms backend accepts it; otherwise keep local and/or `/me` extension T1.
- **URL routing**:
  - Add `/zh/*` and `/ru/*` routes (or route tree under `/:lang` with strict allowed languages) for all existing routes, plus `/welcome`; keep **unprefixed routes as aliases** for default/active language (Chinese default) so existing tests/deep links/legacy URLs never break. Reference web defaults unprefixed routes to Chinese; for mobile legacy app with stored Chinese data, unprefixed should remain effective `zh` (or active language for user-convenience; T2/T5 decide; safest: unprefixed = zh, language prefix = explicit, `activeLanguage` used for internal nav links after switching).
  - Add `languagePath(language, path)` and `useLanguagePath()` helper; update the ~95 hardcoded internal links (AppShell, Brand, ReaderTopBar, WordSheet, story cards, custom/community/account/progress/legal/reader/car links, redirects, notification route) to preserve `/ru` prefix when active. Keep Chinese URLs unprefixed/identical.
  - Update `routeLoaderForPath`/prefetch, `DeepLinkHandler` (strip/parse `/ru` prefix, route notification `extra.route`), `ScreenshotBridge` (parse language-prefixed paths), `RequireAuth` return_to, login/register post-login redirect, legal links.
  - Update `AppShell` bottom nav active detection and footer/brand text by language. Keep IDs/data attributes unchanged for tests/screenshot parity; add language-specific `data-*` only if needed.
- **Content lifetime**: `AppProvider` currently mounts once and loads one catalog/dictionary. Recommended: make language part of provider identity/state. On language change, reload `catalog`/`dictionary` for the language, reset/load language-scoped persisted state & outbox, clear/refetch content, and navigate to same path under new prefix (e.g. `/ru/settings`). A `key={language}` on provider or `loadLanguage(language)` effect; ensure old in-flight requests (dictionary refresh, sync, media downloads) are cancelled/ignored. Keep `booted` behavior and `data-boot-splash` for harness.

### 6.3 API layer
- Add module-level active language in `api.ts` (set by store) with `setApiLanguage(language)`; append `?language=ru` (or `&language=ru`) to every `request()` URL for non-zh (include existing query for community/requests; preserve default zh requests **without** param to keep contract byte-compatible). Also add `language` param to `mediaManifest()` query (required; reference manifest is language-scoped), and check whether `/api/v1/media/*` needs no language param because key prefix handles it (T1: media key requests likely no query needed). `apiUrl()`/`mediaUrl()` remain usable; if callers construct URLs directly (e.g. `mediaUrl` in PracticePage, `numberAudio`), keys already carry `ru/seed`; verify.
- Endpoints needing language: `/me`, `/sync` GET/POST, `/catalog`, `/dictionary`, `/community/*`, `/custom/*`, `/listening/*`, `/practice/config|assess|attempts`. For `/auth/login|register|logout` no language needed (or harmless query). Send `language` on sync so server filters rows by language; ensure outbox payload matches active language and switching languages owns separate outbox (see 6.4).
- `SyncState`/`CustomStoryRequest`/`CommunityStory` shapes unchanged (T1 confirms); settings still camelCase 13 keys unless T1 extends. Add API tests for `?language=ru`, 422 unknown language, media-manifest language keys, and update `api.contract.test.ts` with optional Russian checks (keep existing zh assertions).
- `catalog.ts`: `loadCatalogJson(language)` → `/content/${lang}/catalog.json` for ru, keep `/content/catalog.json` for zh; `loadDictionaryJson(language)`; cache ETag keys include language (`bf:server-dictionary-etag:ru`); `loadServerDictionaryEntries(language)` adds query; don't merge Russian server dictionary into Chinese index. `CatalogIndex`/`DictionaryIndex` may carry `language` metadata.

### 6.4 Persisted state, IDs, offline separation, backup/sync
IDs for Russian content have their **own namespace** (reference `ContentIds` per language; story IDs may be deterministic per language, likely overlapping numeric ranges with zh). Therefore never mix:
- **Recommended**: namespace local storage by language:
  - `app-state-v1` remains zh legacy (migration reads it as zh); new keys `app-state-v1:<lang>` or one schema v3 with `languages: {zh: ..., ru: ...}`. Per-language state contains `settings` (or shared settings? Settings like theme/font/audio should likely be shared across languages; reading aid/pinyin/tone/script/language-specific prefs may be shared keys but semantics gated—decide with T2; simplest: keep shared `settings` while gating UI, and scope progress/content maps). **Progress**: `wordProgress`, `storyProgress`, `listeningMisses`, `categories`, `customDictionaryEntries` are language-scoped because entry/story/sentence IDs overlap. `activity`/retention/daily challenge: reference web seems per user settings with language context; recommend add `language` to activity events and scope streak/goal/daily records per language (or product decision with T2/T5; at minimum do not let Russian activity corrupt Chinese HSK analytics). `offline` downloads status/vocab download counts should be language-scoped; `mediaIndex` keys already prefixed.
  - `bf:sync-outbox-v1` → per-language outbox (`bf:sync-outbox-v1:<lang>`), because `takeOutboxBatch` sends active language and server sync state is filtered by language; never flush zh and ru rows together. On language switch, reset/acquire outbox for that user+language; flush pending before switch if online (best effort). `syncQueue` payload includes language query from api layer.
  - `bf:daily-challenge-v1`, `bf:reminder-meta-v1`, reminder route (`extra.route`), notification identity: language-scoped or at least route to active language's `/vocab/review` (multiple languages may need distinct notification IDs if both enabled; decide T2/T5; single reminder likely uses active language).
  - `media` cache: keys distinguish languages (`seed/…` vs `ru/seed/…`); `CACHE_NAME` can stay one cache or be language-scoped; `clearMediaCache` should clear active language only or clearly all; pack records/manifests language-scoped.
  - `packs`: `MANIFEST_CACHE_KEY` language-scoped (`bf:media-manifest-v1:<lang>`); `packId` include language (e.g. `ru:community-story-…` or meta.language); `listAvailablePacks` add numbers pack only when language supports number games; `getMediaManifest(language)`.
  - `db.ts`: bump `DB_VERSION` if adding `language` index/field to stores (e.g. activity/packs) or use composite keys; preserve v2 upgrade paths/tests. `clearAllData` test helper should remain global.
- **Backup**:
  - `BACKUP_VERSION = 1` is currently language-less; keep accepting it as zh (or legacy current) for Chinese compatibility. Recommended v2 envelope includes `language` (or `dataByLanguage`) and language-specific data; export active language with `language` field; import validate language/IDs against that language's dictionary; reject/migrate mismatched-language backups clearly. If single backup should cover both languages (best UX), version 2 with `languages: {zh?: BackupData, ru?: BackupData}` and migration of v1 → `zh`; `applyBackupImport` applies active or all sections with per-language dictionary collision checks. Update `BackupRestore` UI copy/counts/filename (`bornfluent-backup-<lang>-<date>.json` or combined), `getBackupSnapshot(language?)`, store sync enqueue per language. Ensure privacy exclusions unchanged (no token/media/outbox).
- **Settings sync**: if adding `defaultLanguage`/language to settings, extend `settings.ts` normalize/validate + backup + sync; otherwise keep active language local and don't disrupt 13-key contract. T1 must confirm whether mobile API exposes/accepts `defaultLanguage` (reference serializer currently emits 13 keys; user_settings has `default_language` server-side for web).

### 6.5 Feature gating & UI changes
Create route/UI gates based on `features`:
- `zh` unchanged: all existing routes/links/tests/IDs/visuals.
- `ru`:
  - Hide links/cards for Tone Guess, Listening Game, Number games (Vocab `#tone-guess-link`, Library `#library-tone-guess-link` and actions; Listening hub/numbers; Settings offline numbers pack; Progress/Account tone metrics; activity labels if events can't occur). Direct navigation to disabled routes should render an unavailable/redirect state (avoid 404/crash; catch route in `App.tsx`/page guard), and `vocab/listen`/`vocab/tone-guess`/`vocab/listen/numbers*` should not show zh content.
  - Hide tone colours and script controls in Settings & Reader SettingsSheet; rename Pinyin mode → `readingAidLabel` (“Stress marks”/“Reading aid”), descriptions dynamic; keep `pinyinMode` field/values wire-compatible; show stress marks in tokens/word sheet/flashcards/practice/cloze/daily when enabled.
  - Level labels/ranges: replace all `HSK ${n}`/`1..9`/`HSK 1–9` with `levelLabel(language, n)` and language level range; Russian CEFR 1–6; update Library filter tiles (`HSK 1–9` → dynamic “CEFR A1–C2 / HSK 1–9”), `parseLevel` in library params, community filters bounds, custom story select options, practice/cloze/daily levels, analytics labels (“Vocabulary by level” / A1–C2), car labels, `StoryCard`/`HskBadge` use `levelLabel`.
  - Hide `PlecoLink` for ru (word sheet, vocab, flashcards); ensure canonical/display surface logic still works; `WordSheet` shows stress-marked reading; `Vocabulary` import accepts Cyrillic (e.g. `\p{Script=Cyrillic}` + whitespace/comma/newlines; max length may need adjustment for Russian words; T5); search index supports Cyrillic; check `forms`/stress mark handling.
  - Speech: `speakText(text, language)`/`speakRu` using `ru-RU` locale/voice; replace `speakZh` calls in tone/listening/daily/flashcards; fallback custom voice from language config; use `entry.simplified` vs stress-marked reading per T2 (probably stress-marked or audio key first).
  - Practice: explicit gate for Russian (`assessment:false`, `practiceConfig` with language returns disabled; existing disabled notice works). Decide whether browse Practice remains (reference has `assessment:false`; likely browse remains with stress marks/CEFR labels; T2/T5). Hide/neutralize tone/pitch-specific result UI if assessment can't run; don't show HSK.
  - Car Mode: enable (reference `car_mode:true`), replace “Chinese” copy with target language name/Russian, level labels, stress reading display; keep internal queue `kind`/data attrs compatible or migrate carefully.
  - Custom stories/Community: enable (reference true), API language query drives voices/content/validation; fallback voice ru default; HSK labels → CEFR; placeholders/copy generic/Russian; `knownWordsCount`/hints use language levels; story ID namespace/language-specific custom request filtering (T1).
  - Cloze/Daily Challenge (mobile-only): decide with T2/T5. Recommended: generalize Cloze to language-aware levels/labels and enable for ru (uses reading + dictionary only); Daily Challenge filter out `tone`/`listening` question types for ru (only cloze/meaning) or hide if insufficient content; make all storage language-scoped. Keep Chinese mix unchanged.
  - Offline downloads/packs: download active language's official stories + active dictionary vocab; media keys `ru/seed/...`; hide numbers pack for ru; community packs include language; storage status copy language-aware (or clarify active/all).
  - Analytics/Progress/Account: labels generic/language-aware; hide tone/listening metrics for ru if no data; activity type labels; `byHsk`/`WeakArea` can keep property name internally for compatibility or add generic `level`; decide streak/goal per language.
  - Branding/legal: `Brand` tagline, `AppShell` footer, `LibraryPage` greeting (`Привет` for ru per reference `greeting`), subtitle, meta `index.html` (`document.title`/meta can be updated at runtime), `LegalPage` Russian/mandarin-neutral wording + Russian data attribution/licensing (T3; reference likely has attribution/details), privacy/terms mention language and third-party providers appropriately; keep existing IDs (`#privacy-page`, `#terms-page` etc.).

### 6.6 Content build/loading for Russian
- Keep zh outputs at existing paths (**backward compatible**). Add language-aware build config to `scripts/build-content.mjs` (e.g. `--language zh|ru` or auto-detect `content/ru/{stories.json,words.json,seed}`):
  - zh: current `content/stories.json` + `content/hsk_words.json` → `app/public/content/catalog.json` + `dictionary.json` + `app/public/covers/` (unchanged).
  - ru: source from `content/ru/stories.json` + `content/ru/words.json` (or reference export prepared by T3) → `app/public/content/ru/catalog.json` + `dictionary.json` + covers under `app/public/covers/ru/` (or unique `ru-` slugs); map source fields to mobile wire fields (`zhText`←`zh_text`/target text, `pinyin`←stress reading, `enText`←`en_text`, `titleZh`/`titleEn`, `hskLevel`←level 1..6, `simplified`←lemma, `traditional:null`, `definitions` English, `forms` maybe retain optional or discard only if tokenizer resolves); deterministic IDs per reference algorithm (do not reuse zh IDs); token linking needs lemma/forms-aware mapping; audio keys preserve `ru/seed/...` prefix (do not hash/re-prefix incorrectly); `coverUrl` `/covers/ru/<slug>.svg` or absolute; validate tokens/audio timings.
  - Update `content/` layout docs/README and native `cap sync` instructions (bundled public content increases app size; Russian may be small starter fixture or full port per T3).
- `catalog.ts` loads `/content/ru/...` for ru, `/content/...` for zh; tests mock both paths. Optional fallback if ru bundle missing: show unavailable/empty state with clear error, not crash.
- `Story`/`DictionaryEntry` TS fields can remain wire-compatible. Add optional language metadata to indexes (`CatalogIndex.language`) and helper `levelLabel` rather than renaming wire fields. If T1 exposes different Russian field names, add a normalization adapter in `catalog.ts` instead of changing all pages.

---

## 7. Open decisions / risks to resolve with other tracks

1. **Onboarding exactness**: Reference forces `/welcome` for new visitors; mobile existing installs have no language state. T2/T5 decide whether to gate new mobile installs and how to avoid breaking legacy users/deep links/screenshot tests.
2. **Mobile-only features in Russian**: Cloze, Daily Challenge, Progress analytics/streaks, backups are not in reference web feature flags. Recommended: Cloze enabled/generalized; Daily Challenge restricted to cloze/meaning (or hidden); analytics per language; backup v2 multi-language; confirm with T2/T5.
3. **Settings language sync**: Reference `user_settings.default_language` exists but mobile serializer exposes 13 keys. T1 decides whether mobile API extends settings or language remains local/query-only. If extended, update `UserSettings`, validation, backup, sync tests.
4. **URL policy**: Reference has unprefixed = Chinese default + `/zh`/`/ru` aliases; mobile should preserve unprefixed Chinese routes and tests, and use `/ru` prefix for Russian. Confirm whether unprefixed routes after choosing Russian should redirect to `/ru` or render active language (performance/deep-link/test impact).
5. **ID namespaces / sync**: Confirm Russian mobile IDs never collide with Chinese IDs; even if they do not, progress MUST be language-scoped because server sync filters by language and local keys are bare IDs. Confirm sync `language` query behavior and outbox separation (T1).
6. **Russian stress mark offsets / tokenizer**: confirm whether `charStart/charEnd` count graphemes including combining acute; align build script, tokenizer, `readerHelpers`, `readerModel`, `ClozePage`/`DailyChallengePage` slicing, tests (T3/T5).
7. **Content size / bundling**: Russian snapshot size/licensing/attribution (T3); whether bundle both languages or fetch ru from API on first use (offline-first requirement suggests bundled or downloadable content; mobile currently bundles only zh).
8. **Visual parity**: Cyrillic glyph rendering/font stack and line wrapping on iOS/Android vs web; update screenshot thresholds/screen set deliberately after reference parity capture.

---

## 8. File-by-file impact map

Legend: **P0** core architecture/blocking, **P1** language-aware behavior/gating, **P2** docs/tests/harness/verify.

### Core / infrastructure
| File / area | Impact | Priority |
|---|---|---|
| `app/src/lib/languages.ts` (new) | Language registry: codes, level labels/range/parse, feature flags, speech config, content paths/storage prefix, UI strings/helpers; used everywhere. | P0 |
| `app/src/lib/settings.ts` | Possibly add `defaultLanguage`/reading-aid naming (only if T1 confirms); keep 13-key zh contract; update `normalizeSettings`/`validateSettings` if extended; gate `script`/`toneColors` semantics via language UI. | P0/P1 |
| `app/src/lib/types.ts` | Keep wire-compatible fields (T1); add optional `language`/`lemma`/`forms`/`stress` only if needed; add `SyncState`/API settings types if language added. | P1 |
| `app/src/lib/api.ts` | Active language setter + append `?language=` on all requests; language on mediaManifest; preserve default zh (no param); verify media URL; tests. | P0 |
| `app/src/lib/catalog.ts` | Language-aware content paths (`/content/catalog.json` zh vs `/content/ru/...`), dictionary path, ETag/cache key namespacing, server dictionary query language; boot-time indexes per language. | P0 |
| `app/src/lib/store.tsx` | Active language state + switch/load action; language-scoped persisted state/outbox/activity/daily/media/offline; boot reload on language; sync API language; keep legacy zh state migration; expose `language`, `languageConfig`, feature helpers; adjust logout/delete/backup/import; settings sync; tests. | P0 |
| `app/src/lib/db.ts` | If adding language fields/indexes to activity/packs/media or composite keys: bump `DB_VERSION` 2→3 with migration; keep v1/v2 upgrade and test helpers; clear scope. | P0/P1 |
| `app/src/lib/backup.ts` | v2 language-aware envelope or active-language scoping; accept v1 as zh; validate settings per language; custom entry collision per language; preview/counts; tests. | P0 |
| `app/src/lib/backup.ts` + `components/BackupRestore.tsx` | UI language selection/copy/counts/filename; import language mismatch errors; preserve zh backup flows/tests. | P1 |
| `app/src/lib/syncQueue.ts` | Outbox per language (key or wrapper), language in flush (via api), conflict keys scoped; tests. | P0 |
| `app/src/lib/activity.ts` | Add language to events/retention/daily keys? Generic level labels/analytics; hide/report tone/number metrics for ru; tests. | P1 |
| `app/src/lib/mediaStore.ts` | Key-driven works with `ru/seed/...`; verify `safeKey`, cache/origin names, clear scope, manifest/pack helpers language param; test `ru/seed` keys. | P1 |
| `app/src/lib/packs.ts` | Language-scoped manifest cache/query, pack IDs/meta, hide numbers pack for ru, community story keys `ru/seed/...`; tests. | P0/P1 |
| `app/src/lib/dailyChallenge.ts` | Feature-gate tone/listening questions for ru; language-scoped storage key/records; generic level/setting; tests. | P1 |
| `app/src/lib/activity.ts` / `reminders.ts` | Reminder route language-aware (`/${lang}/vocab/review` or active); meta/ID scoping if multiple languages; tests. | P1 |
| `app/src/lib/readerHelpers.ts` | Language-aware sentence terminal punctuation; expose generic reading-aid helpers; `toneOf` stays zh-only; tests for Russian punctuation/graphemes. | P0/P1 |
| `app/src/lib/script.ts` | Gate/no-op for ru; keep zh tests unchanged. | P1 |
| `app/src/lib/pleco.ts` + `components/PlecoLink.tsx` | Hide Pleco link for ru; keep zh behavior/tests. | P1 |
| `app/src/lib/vocabImport.ts` | Language-aware import token validation (Cyrillic / word chars) while keeping Han rule for zh; custom entry IDs language-scoped; tests. | P1 |
| `app/src/lib/flashcards.ts` | Level range/labels generic; `Mandarin characters` copy; tests for ru levels/labels. | P1 |
| `app/src/lib/listening.ts` | Keep zh grader; gate for ru; generic level range if reused; tests. | P1 |
| `app/src/lib/toneGuess.ts` | Keep zh; hide feature for ru; no runtime change needed beyond gating/tests. | P1 |
| `app/src/lib/numbers.ts`, `numberAudio.ts` | Keep zh; gate number games/pack for ru; no ru usage unless future; tests. | P1 |
| `app/src/lib/cloze.ts` | Generalize levels/labels (1..6) and language config input; scripts no-op; ensure offsets with stress marks; tests. | P1 |
| `app/src/lib/pleco.ts`, `components/games/speech.ts` | Language-aware TTS (`speakText`/`speakZh`/`speakRu` or locale param), `ru-RU` voice selection; tests. | P1 |
| `app/src/lib/audio/{engine,clipPlayer,PlayerProvider}.ts` | Likely no change (URL/segment driven); verify metadata/artwork/labels and media keys; tests. | P2 |
| `app/src/lib/backup.ts` / `syncQueue.ts` / `db.ts` interactions | Ensure backup import reindexes language dictionary and outbox correctly. | P0 |
| `app/scripts/build-content.mjs` | Multi-language build (ru source path, dictionary dedupe/IDs, token linking lemma/forms, audio key prefix, covers path, CEFR/field mapping); keep zh outputs identical; add tests/validation. | P0 |
| `app/public/content/*`, `app/public/covers/*` | Add ru catalog/dictionary/covers (or generated at build) without overwriting zh; confirm app size/offline. | P0 |
| `app/vite.config.ts` | Likely no change (static public + proxy); if adding ru content root ensure served; tests/alias. | P2 |
| `app/index.html` | Meta description/title language-aware or neutral; boot splash; fonts/Cyrillic stack. | P2 |
| `app/src/styles/app.css` | Verify Cyrillic font fallback/`font-cjk`; possibly language font class; keep zh visuals unchanged. | P2 |
| `app/src/App.tsx` | Add `/welcome`, `/zh/*`/`/ru/*` routes + language-aware loaders/prefetch; language switch navigation; `DeepLinkHandler` parse language; `ScreenshotBridge` language action/paths; keep legacy routes. | P0 |
| `app/src/main.tsx` | Maybe apply language/dir/lang attr pre-render; no major change. | P2 |
| `app/src/components/AppShell.tsx` | Language-aware nav hrefs, footer tagline, brand; keep IDs/layout. | P1 |
| `app/src/components/Brand.tsx` | Tagline dynamic (“Mandarin Graded Reader” vs “Russian Graded Reader”); `to` language-aware. | P1 |
| `app/src/components/AuthGuard.tsx` | `return_to`/login redirect preserve language prefix and active language. | P1 |
| `app/src/components/GlobalMediaBar.tsx` | Mostly generic; verify metadata/labels/artwork URLs for ru; no Chinese assumptions except none. | P2 |
| `app/src/components/SyncStatus.tsx`, `SyncConflictDialog.tsx` | Copy generic; conflict keys language-scoped via store/syncQueue; test ru sync. | P2 |
| `app/src/components/backup/BackupRestore.tsx` (actually `components/BackupRestore.tsx`) | Language-aware export/import UI, copy, preview, collision checks, filename. | P1 |
| `app/src/components/offline/PackList.tsx` | Hide numbers pack for ru, language-scoped manifest/community packs, labels/copy. | P1 |
| `app/src/components/retention/*` | Generic copy/level labels; daily challenge link/status; reminder route; tests. | P2 |
| `app/src/components/library/*` | Level labels/ranges/gradients (`styles.ts`, `model.ts`, `params.ts`, `StoryCard.tsx`, `search.ts`), greeting/copy, language search/morphology, HSK filters; tests. | P0/P1 |
| `app/src/components/vocab/vocabShared.tsx` | `hskLabel`→language `levelLabel`, badges/colors 1..6, `entrySearchHaystack`; keep zh tests. | P0/P1 |
| `app/src/components/reader/*` | Level labels, reading-aid label, hide tone colors/script/pleco for ru, stress marks/grapheme offsets, punctuation pause, SettingsSheet labels, WordSheet/ReaderPage token handling; tests. | P0/P1 |
| `app/src/components/practice/*` | Level/labels/reading-aid; hide tone/pitch-specific UI for ru or gate assessment; `practiceData` generic levels; `PracticeResult`/`PitchChart` tone dimensions; tests. | P1 |
| `app/src/components/car/*` | Language-neutral copy (“Chinese”→“target language”/Russian), level labels, queue meta internal naming; car tests. | P1 |
| `app/src/components/community/*` | Custom helpers fallback voice/language, HSK→level labels, custom request copy/validation; terms; tests. | P1 |
| `app/src/components/games/format.ts`, `speech.ts` | Format definitions generic; speech locale-aware. | P1 |
| `app/src/pages/LibraryPage.tsx` | Greeting `你好`/`Привет`, Mandarin copy, HSK filters/levels, category tile labels, games links gated by features, community levels bounds, daily/cloze links, search copy; tests/e2e. | P0/P1 |
| `app/src/pages/ReaderPage.tsx` | Boot/load external story per language, level title, reading-aid/tone/script gates, Pleco/hidden word sheet, token display, pauses; tests. | P0 |
| `app/src/pages/VocabPage.tsx` | HSK badge/search placeholder/import copy/validation, Pleco link, tone/listen/cloze/daily links gating, category links with language prefix; tests. | P0/P1 |
| `app/src/pages/FlashcardsPage.tsx` | HSK filters/levels, Mandarin copy, `speak` locale, Pleco/script/reading-aid, reference sentence display; tests. | P1 |
| `app/src/pages/ToneGuessPage.tsx` | Hide/redirect for ru (`toneGuesser:false`), feature gate; keep zh unchanged. | P1 |
| `app/src/pages/ListeningGamePage.tsx` | Hide/redirect for ru (`listeningGame:false`), numbers hub gate (numberGames), copy; keep zh. | P1 |
| `app/src/pages/NumberListeningPage.tsx`, `NumberSpotPage.tsx` | Hide/redirect for ru (`numberGames:false`); zh audio/number labels; keep zh. | P1 |
| `app/src/pages/ClozePage.tsx` | Generic level/labels/reading aid/script no-op/offset handling; enable/disable per T2/T5. | P1 |
| `app/src/pages/DailyChallengePage.tsx` | Language-aware mix (remove tone/listening for ru), level labels, `speakZh`→locale speech, storage keys; decide feature. | P1 |
| `app/src/pages/PracticePage.tsx`, `PracticeSetupPage.tsx` | Language-aware levels/labels, stress aid, assessment disabled config, hide tone/pitch UI for ru, copy; tests. | P1 |
| `app/src/pages/CarModePage.tsx` | Copy/level labels/reading aid; language-aware story availability/labels; tests. | P1 |
| `app/src/pages/CommunityPage.tsx` | Language query, level filters/range (1..6), HSK labels, copy; tests. | P0/P1 |
| `app/src/pages/CustomNewPage.tsx`, `CustomDetailsPage.tsx`, `CustomStoriesPage.tsx` | Language query/voices/default voice, level labels/options range, Chinese placeholders/copy, known-word counts/HSK hints; tests. | P0/P1 |
| `app/src/pages/SettingsPage.tsx` | Add Study language section/switcher + route reload; dynamic reading aid label, hide tone colors/script for ru; offline copy/packs gating; backup language; keep IDs for zh tests. | P0 |
| `app/src/pages/AccountPage.tsx`, `ProgressPage.tsx` | Level labels, analytics labels/feature metrics, activity labels, links language-aware, HSK strings; tests. | P1 |
| `app/src/pages/LoginPage.tsx`, `RegisterPage.tsx`, `NotFoundPage.tsx`, `LegalPage.tsx` | Language-aware redirects/links; legal/copy/attribution; welcome redirect; keep IDs. | P1/P2 |
| `app/src/pages/CategoriesPage.tsx`, `CustomStoriesPage` etc. | Language-aware links mostly (via shared path helper) + copy; no core logic. | P2 |
| `app/public/*`, `app/index.html` | Ru assets/covers; verify naming; meta/description/attribution. | P1/P2 |
| `docs/MOBILE_API_PLAN.md`, `docs/PORTING_GUIDE.md`, `README.md`, `docs/MISSING_FEATURES.md`, `docs/VERIFICATION.md`, `docs/APP_STORE_LISTING.md` | Update contract docs (or point to reference `docs/MOBILE_API.md` language section), route/feature matrix, build steps, test matrix, screenshot report, legal/attribution. | P2 |
| `api-mock/*` | Not the target app, but contract/e2e/screenshot harness depends on it. Must add `language=ru` handling, ru catalog/dictionary/community/custom/media keys, language errors; otherwise `test:contract`/e2e/screenshot break when mobile sends `language=ru`. Coordinate with T1. | P0 (external dependency) |

### Tests and harness impacted
- **Unit/lib**: `settings.test.ts` (defaults/validation), `script.test.ts`, `readerHelpers.test.ts` (punctuation/ru graphemes), `catalog.test.ts` (ru paths/cache), `api.test.ts` + `api.contract.test.ts` (language params/ru checks), `flashcards.test.ts` (level range), `listening.test.ts`, `toneGuess.test.ts`, `numbers.test.ts`, `numberAudio.test.ts`, `cloze.test.ts`, `dailyChallenge.test.ts`, `activity.test.ts`, `backup.test.ts`, `syncQueue.test.ts`, `db.test.ts`, `packs.test.ts`, `offline.test.ts`, `numberAudio`/`number` tests, `vocabImport` tests (if any), `test/fixtures.ts` + `test/utils.tsx` (ru fixtures + language mock).
- **Component/page**: `ScriptPreference.test.tsx`, `AuthSettings.test.tsx`, `ReaderPage.test.tsx`, `VocabPage.test.tsx`, `FlashcardsPage.test.tsx`, `ToneGuessPage.test.tsx`, `ListeningGamePage.test.tsx`, `NumberListeningPage/SpotPage.test.tsx`, `ClozePage.test.tsx`, `DailyChallengePage.test.tsx`, `PracticePage/SetupPage.test.tsx`, `CarModePage.test.tsx` + `components/car/*.test`, `LibraryPage.test.tsx`, `library/search.test.ts`, `CommunityPage.test.tsx`, `CustomStory.test.tsx`, `ProgressPage.test.tsx`, `CategoriesPage.test.tsx`, `BackupRestore.test.tsx`, `backgroundSync/syncUx.test.tsx`, `retentionState/StreakGoalCard/reminderSettings`, `GlobalMediaBar.test.tsx`.
- **E2E**: `journey.spec.ts` (greeting `你好`, routes/HSK/reader/vocab/flashcards/settings), `features.spec.ts` (tone guess/listening/numbers/practice/car/community/custom/script/cloze/backup), `offline.spec.ts`, `packs.spec.ts` (numbers pack), `retention.spec.ts`, `sync.spec.ts`; add Russian flow (welcome/switch, `/ru/...`, hidden games/tone/pleco, CEFR labels, stress aid, custom/community, car, cloze/daily decision, offline ru media, sync ru) while leaving zh unprefixed tests green.
- **Screenshot harness**: `scripts/screens.mjs` add ru/welcome/settings-language screens (and maybe language-specific capture flows); `capture-web/ios/android` handle onboarding/language action or route, reset state per language, selectors/waits; `compare.mjs`/`screenshots/device-insets.json` verify Cyrillic/font thresholds; regenerate `screenshots/{web,ios,android}`, `REPORT.md`, `report.json`, `index.html`; `perf-bottom-nav.mjs` update if nav/routes/content changed.

---

## 9. Concrete recommended implementation order (for plan)

1. **T1/T2/T5 contract alignment**: confirm language query/error behavior, Russian wire fields/IDs/media manifest, onboarding/settings parity, mobile-only feature decisions, backup/sync language semantics. Update `docs/MOBILE_API_PLAN.md`/mock expectations.
2. **Foundation**: add `languages.ts` config; add active language state + `languagePath` helper; extend `api.ts`/`catalog.ts`/`store.tsx` for language query, content paths, state namespacing/migration; add language-scoped outbox/media/pack/backup scaffolding; keep all zh defaults/tests/IDs untouched.
3. **Content pipeline**: extend `build-content.mjs` for ru; generate/bundle `public/content/ru/*` + covers; verify deterministic IDs, token linking, audio keys `ru/seed/...`, offline media resolution; update test fixtures/mocks.
4. **Routing/UI shell**: `/welcome`, `/zh/*`/`/ru/*` aliases, update hardcoded links/prefetch/deep links/screenshot bridge; Settings language switcher; dynamic Brand/AppShell/legal/greeting.
5. **Feature gating & labels**: language-aware level labels/ranges in all pages/domain helpers; hide tone guess/listening/numbers/practice-assessment/tone-colors/script/Pleco for ru; reading aid “Stress marks”; TTS locale; Car mode copy; Custom/Community language voices/content; decide/generalize Cloze/Daily Challenge; analytics labels.
6. **State/media/backup/sync**: language-scoped progress/outbox/activity/daily/reminders/backup v2; offline active-language downloads/packs; media manifest language; conflict/retry UX unchanged.
7. **Tests/harness**: add ru unit/component/e2e coverage; update contract suite/mock; add ru screens + recapture/compare; regenerate docs/README/VERIFICATION; run typecheck, full Vitest, Playwright, contract, perf, native builds/sync.

---

## 10. Key evidence pointers (for reviewers)

- `app/src/lib/settings.ts` (14-key settings, no language; defaults/validation).
- `app/src/lib/catalog.ts:15` fixed content URLs; `:34-45` global dictionary cache keys; `:180-215` global indexes.
- `app/src/lib/store.tsx:202-290` `PersistedState`/`loadPersisted`; `:708` boot; `:1290+` sync; `:1560+` logout/delete; `:1700+` backup; `:2520+` value.
- `app/src/lib/api.ts:108-153` `request()` no language; `:219` media-manifest; `:244+` endpoints.
- `app/src/lib/mediaStore.ts:25-60` cache/native path; `:260` resolve; `:503+` downloads.
- `app/src/lib/packs.ts:83/119/237/261` manifest cache + numbers pack.
- `app/src/lib/readerHelpers.ts:500+` Chinese punctuation; `:260-330` pinyin tone map.
- `app/src/components/games/speech.ts` zh-CN TTS; `FlashcardsPage.tsx:69-91` duplicate zh TTS; `customHelpers.ts:17` zh default voice; `numberAudio.ts:10` zh number voice.
- `app/src/lib/vocabImport.ts:33` Han-only validation; `app/src/lib/cloze.ts:11` levels 1–9; `flashcards.ts:281` normalizeLevel 1–9; `practiceData.ts:15` levels 1–9; `library/params.ts:25` level 1–9; `customHelpers.ts:96` level 1–9; `listening.ts:125` HSK 1–9; `toneGuess.ts:1218` levels 1–9; `dailyChallenge.ts:337+` tone/listening mix.
- `app/src/pages/SettingsPage.tsx:348-500` reading/appearance Chinese controls; `LibraryPage.tsx:439-445,602,804,905-929` greeting/Mandarin/HSK/search; `LegalPage.tsx:47,88,310`; `Brand.tsx:38`; `AppShell.tsx:69`.
- `app/src/App.tsx:1-92` loaders/unprefixed mapping; `:193-295` deep links/screenshot bridge; `:340-505` routes.
- `app/scripts/screens.mjs`, `app/scripts/screenshots/*.mjs`, `screenshots/REPORT.md`, `docs/VERIFICATION.md`.
- Reference contract cross-check: `/Users/nathan/coding/language_app/language_app/docs/MOBILE_API.md` §2.1.1; `lib/language_app/languages/{chinese,russian}.ex`; `lib/language_app_web/router.ex`; `lib/language_app_web/controllers/welcome_controller.ex`; `lib/language_app_web/mobile_json.ex` (language-filtered sync); `lib/language_app/mobile_api/media_manifest.ex` (`ru/seed` prefix); `priv/repo/seed_data/ru/stories.json` / `priv/data/ru/words.json` (wire-compatible Russian fields).
