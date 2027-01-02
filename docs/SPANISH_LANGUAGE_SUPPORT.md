# Spanish language support (zh + ru + es)

BornFluent now supports four study languages: Chinese (`zh`, unchanged default), Russian (`ru`), Spanish (`es`, CEFR A1–C2), and French (`fr` — see [FRENCH_LANGUAGE_SUPPORT.md](FRENCH_LANGUAGE_SUPPORT.md)). The UI chrome stays English, matching the reference app. Russian-specific behavior is documented in [RUSSIAN_LANGUAGE_SUPPORT.md](RUSSIAN_LANGUAGE_SUPPORT.md).

## Routes & onboarding

- Literal prefixes: `/zh/...`, `/ru/...`, and `/es/...` mirror every route (including `/welcome`, `/attribution`, legal, auth, settings, vocab, reader, etc.).
- Unprefixed routes remain Chinese (`/vocab`, `/settings`); only `/` redirects to `/es` (or `/ru`) when the persisted device preference is that language.
- Fresh installs with no persisted language choice route to `/welcome`, which now shows four cards: `#welcome-language-zh`, `#welcome-language-ru`, `#welcome-language-es`, and `#welcome-language-fr` (`Español · SPANISH · CEFR A1–C2 · Listening games, Spanish audio`).
- Language switching lives in Settings (`#settings-language-section`, 3-card grid) and is device-local (`preferredLanguage` + `languageChosen` in app-state-v4), not part of server sync settings.
- Unknown single-segment language paths render an “Unsupported language” page listing Chinese, Russian, Spanish, and French.

## Language config (`app/src/lib/languages.ts`)

- Levels: Spanish CEFR `A1–C2` mapped to the existing integer `hskLevel` wire field (1..6). All labels/parsing/ranges use `languageConfig` helpers.
- Features (mirrors backend `LanguageApp.Languages.Spanish`):
  - Enabled: reading aid (`Stress marks`, modes `off|smart|full`), library, reader, vocab, flashcards, tags, listening game, number games, custom stories, community, car mode, Cloze, Daily Challenge (cloze + meaning mix).
  - Disabled/hidden: tone guesser (`This feature is not available for Spanish yet.`), pronunciation practice (`Pronunciation practice is not available for Spanish yet.`), number games are enabled so their gate copy is unused for es, tone colors, traditional Chinese script controls, Pleco links, and the Traditional Chinese phase-2 note.
- Speech: `es-ES` voices — `es-ES-ElviraNeural` (default, “Elvira · warm female”), `es-ES-XimenaNeural` (“Ximena · clear female”), `es-ES-AlvaroNeural` (“Álvaro · friendly male”).
- Content paths: `/content/es/*` + `/covers/es/*` + `es/seed/*`.
- Aliases: `es`, `es-es`, `spanish`, `espanol`, `español`, `castellano`.

## Spanish content pipeline

- Source copied from the reference backend into `content/es/`:
  - `words.json` — 549 curated CEFR-tagged entries (A1 211, A2 200, B1 65, B2 29, C1 29, C2 15), 3,971 inflection forms (`{surface, reading}` objects), stress-marked `pinyin` reading aid (up to 6), English glosses.
  - `stories.json` — 37 stories (111 chapters, 573 sentences, 4,967 tokens; level 1 has 7 stories, levels 2–6 have 6 each). Pinned manifest order `es1-1..es6-3` then appended `es1-5..es6-6` (mobile story IDs 1–37).
  - `ATTRIBUTION.md` (also copied to `app/public/content/es/ATTRIBUTION.md`).
  - `seed/**` — 2,212 files: 37 SVG covers, 549 word clips, 369 number clips, 111 chapter MP3s, 573 Spanish sentence MP3s, 573 English sentence MP3s. All committed audio lives under `es/seed/...` keys.
- Build: `node scripts/build-content.mjs --language es` (or `--language zh|ru|es|fr|all`; zh/ru/es outputs stay byte-identical). Outputs:
  - `app/public/content/es/catalog.json` (~964 KB; 37 stories, 111 chapters, 573 sentences, 4,967 tokens, all 4,967 tokens mapped to dictionary entries; 4 multi-speaker stories with distinct Elvira/Ximena/Álvaro casts).
  - `app/public/content/es/dictionary.json` (~114 KB; 549 entries, all 549 with `es/seed/audio/words/<sha256(simplified + NUL + pinyin)[0..24]>.mp3` keys).
  - `app/public/content/es/forms.json` (~57 KB; 3,939 normalized form keys from 3,971 forms; normalization = trim + lowercase + NFC, accents preserved to match the backend Spanish tokenizer). Build registers all normalized dictionary headwords first in a two-pass map, then adds inflected surfaces only when absent, so headwords win collisions (`como` → 27, `pasado` → 125, `camino` → 139, `encuentro` → 300, `cambio` → 230).
  - `app/public/covers/es/*.svg` (37 bundled covers) and `app/public/content/es/ATTRIBUTION.md`.
- Validate: `node scripts/validate-content.mjs` asserts zh/ru/es source + built counts, sequential story IDs, CEFR ranges 1..6, every token mapped, dictionary audio keys/files, covers, seed files, attribution (content equality for bundled `ATTRIBUTION.md`), every chapter/sentence Spanish `audioKey` + `englishAudioKey`, forms headword equality/valid integer ids, and speaker/voice continuity against the whitelisted `es-ES-ElviraNeural` / `es-ES-XimenaNeural` / `es-ES-AlvaroNeural` voices and declared genders.
- Missing data handling: the bundled Spanish set is complete (every story has cover/audio, every dictionary entry has a word clip, every token maps to an entry); the UI still tolerates null cover/audio as for other languages.

## Reading & games

- Reading aid: Spanish sentence/token/dictionary `pinyin` fields hold stress-marked readings (e.g. `Soy úna mujér y vívo en úna cása pequéña.`); the reader shows them according to `pinyinMode` (off/smart/full) with labels `No stress marks` / `Smart` / `Full stress marks`. Tone colors and traditional-script conversion return no-op for Spanish.
- Listening game (enabled for es): CEFR level selection (1..6), Spanish session copy from the backend, offline/API-mock Spanish grader (accent-/punctuation-/case-insensitive exact target = 100; English answers capped at 90; passing ≥ 80), `es-ES` speech fallback.
- Number listening + Spot Your Number (enabled for es): exact port of `LanguageApp.Numbers.Spanish` + the `Numbers` facade for Spanish:
  - `toSpanishWords` for 0..99,999 (`cero` … `veintiún mil`, `treinta y un mil`).
  - Answer parsing/matching accepts digits, thousands separators (`1.000`, `1,200`; `1.5`/`1,5` rejected) and accent-/punctuation-insensitive Spanish number words.
  - Round/spot shapes keep the existing data fields (`chinese`/`zh_text` hold Spanish words, `pinyin` empty, variants `[words]`, Spanish duration formula).
  - Audio keys use the language default voice and prefix: `es/seed/audio/numbers/<sha256(es-ES-ElviraNeural + NUL + text)[0..32]>.mp3` (369 pre-generated clips match the backend).
- Cloze / Daily Challenge: Spanish candidates resolve inflected token surfaces to dictionary entries via `dictionaryEntryId` / normalized surface (accents preserved); `ClozeBlank` carries the inflected token `surface`/`reading` so the blank and correct option display `Soy`, `una`, `pequeña` etc. instead of the dictionary lemma (`ser`, `un`, `pequeño`), while option IDs/scoring stay keyed by lemma entry. Daily uses the non-Chinese `cloze + meaning` mix and language-scoped record keys/seeds.
- Vocab import / custom stories: Latin-letter tokens (accents, ñ, ü preserved; hyphens/apostrophes act as separators, matching backend `WordPool.parse/2`); custom entries carry `traditional: null`; custom story options default to CEFR level 1 and `es-ES-ElviraNeural`, with Spanish placeholders/copy.
- Clarified Spanish stress-reading copy in rules (llana example `joven`, esdrújula `jóvenes`, feminine suffix `la verdad`, `Espáña`, `lée`, correct `difícil`/`solución`/`fácil`), with no accent marks on monosyllables.
- Number Listening result card omits the variants row when it would duplicate the main Spanish answer; Chinese single-digit rounds keep their variants row unchanged.
- Rules page: `app/src/lib/rules/spanish.ts` provides a Spanish cheat sheet (alphabet, stress/accents, gender/articles, ser/estar/hay, present tense/reflexives, punctuation/prepositions, preterite vs imperfect).

## State, sync & backup

- Local state schema v4 (`app-state-v1`) has `languages: { zh, ru, es }` buckets for word progress, story progress, listening misses, custom dictionary entries, activity (tagged with `language`) and daily challenge records; shared settings/tags/retention remain global.
- Sync outbox v2 (`bf:sync-outbox-v2`, `languages: { zh, ru, es }`) is per language; legacy v1 migrates to `zh`. Every `/api/v1` request appends `language=ru` or `language=es` when that language is active (zh omits it, keeping the default contract byte-compatible); conflict IDs are prefixed per non-zh language; outbox flush passes the batch language explicitly to `postSync` without mutating the global API language, so concurrent requests stay in the active language. Server pulls capture the requested language before awaiting and merge into that language bucket; pull-in-flight tracking is per language so a language switch is not blocked, and a response older than the current server revision skips shared settings/tags while still merging its captured language records. The same stale-revision guard applies to outbox push (`POST /sync`) responses, not just pulls. Server `revision` remains global.
- Backup envelope v2 (`languages: { zh?, ru?, es?, fr? }` plus shared settings/retention/tags) exports all local buckets, imports legacy v1 as `zh`, applies replace/merge per included language, and validates custom-entry ID collisions per target language. Merge/replace outbox enqueue only touches languages included in the backup, so omitted es/ru buckets are never enqueued from overlapping numeric IDs. Preview lists Chinese, Russian, Spanish, and French counts.
- Offline media keys stay namespaced (`seed/...`, `ru/seed/...`, `es/seed/...`); manifests/pack IDs are language-scoped (`community-story-es-<id>`); Spanish has a language-scoped numbers pack (`numbers-es`, 369 `es/seed/audio/numbers/` clips) because number games are enabled; Settings filters number packs by language (legacy `numbers` is treated as Chinese) so zh/es never show or remove each other's pack. Manifest fetches pass the captured language through `api.mediaManifest` to avoid cross-language cache races; `clearMediaCache` clears the shared cache for all languages.
- `api-mock` also implements `language=es`, Spanish grading, Spanish word-list validation (backend alias order with nil skipping; Spanish hints return backend fields without `message`), Spanish custom voices/options (missing/invalid `hsk_level` → 422 `is invalid`), 6-key listening misses, community levels 1..6, practice disabled/assess 503, and language-scoped sync state. Tests: `api-mock/test/spanish.test.mjs`.

## Legal & attribution

- `/attribution` adds a “Spanish vocabulary and stories” section matching the backend copy (original curated starter dictionary/stories; frequency ranks from hermitdave/FrequencyWords Spanish list MIT; Azure AI Speech Spanish neural voices; full notices in `priv/data/es/ATTRIBUTION.md`).
- Terms/privacy copy names Spanish alongside Chinese and Russian; `docs`/`ASSET_LICENSES.md` describe the Spanish fixture and audio provenance.
- Bundled `content/es/ATTRIBUTION.md` and `app/public/content/es/ATTRIBUTION.md` are included in the app.

## Verification

- `cd app && npm run typecheck`
- `cd app && npm test` (includes `languages.test.ts`, `languageRouting.test.tsx`, `spanishDomain.test.ts`, `spanishPersistence.test.ts`, `spanishUiA.test.tsx`, `spanishUiB.test.tsx`, `NumberListeningPage.spanish.test.tsx`, `NumberSpotPage.spanish.test.tsx`, `PackList.spanish.test.tsx`, `syncLanguages.test.tsx`)
- `cd app && npx playwright test` (includes `e2e/spanish.spec.ts`; keeps `e2e/russian.spec.ts`)
- `cd api-mock && npm test` (34 tests incl. `spanish.test.mjs`)
- `node scripts/validate-content.mjs`
- `cd app && npm run build`
- Contract test: `PERSIST=0 PORT=8795 node api-mock/src/server.mjs` + `RUN_API_CONTRACT=1 API_BASE_URL=http://127.0.0.1:8795 npx vitest run src/lib/api.contract.test.ts`

## Intentional deviations

Spanish follows the reference backend copy. Chinese and Russian visible copy/IDs are unchanged; the only Chinese-facing changes are additive (third language card in Welcome/Settings, Spanish attribution section, and Spanish rules link).
