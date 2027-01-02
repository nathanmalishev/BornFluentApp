# French language support (zh + ru + es + fr)

BornFluent now supports four study languages: Chinese (`zh`, unchanged default),
Russian (`ru`), Spanish (`es`, CEFR A1–C2), and French (`fr`, CEFR A1–C2). The UI
chrome stays English, matching the reference app. Russian and Spanish behavior is
documented in [RUSSIAN_LANGUAGE_SUPPORT.md](RUSSIAN_LANGUAGE_SUPPORT.md) and
[SPANISH_LANGUAGE_SUPPORT.md](SPANISH_LANGUAGE_SUPPORT.md).

## Routes & onboarding

- Literal prefixes: `/zh/...`, `/ru/...`, `/es/...`, and `/fr/...` mirror every route
  (including `/welcome`, `/attribution`, legal, auth, settings, vocab, reader, etc.).
- Unprefixed routes remain Chinese (`/vocab`, `/settings`); only `/` redirects to `/fr`
  (or `/ru`/`/es`) when the persisted device preference is that language.
- Fresh installs with no persisted language choice route to `/welcome`, which now shows four
  cards: `#welcome-language-zh`, `#welcome-language-ru`, `#welcome-language-es`, and
  `#welcome-language-fr` (`Français · FRENCH · CEFR A1–C2 · Listening games, French audio`).
- Language switching lives in Settings (`#settings-language-section`, 2×2 card grid) and is
  device-local (`preferredLanguage` + `languageChosen` in app-state-v4), not part of server
  sync settings.
- Unknown single-segment language paths render an “Unsupported language” page listing Chinese,
  Russian, Spanish, and French.

## Language config (`app/src/lib/languages.ts`)

- Levels: French CEFR `A1–C2` mapped to the existing integer `hskLevel` wire field (1..6).
  All labels/parsing/ranges use `languageConfig` helpers.
- Features (mirrors backend `LanguageApp.Languages.French`):
  - Enabled: library, reader, vocab, flashcards, tags, listening game, number games, custom
    stories, community, car mode, Cloze, Daily Challenge (cloze + meaning mix).
  - Disabled/hidden: reading aid (`readingAid: false`; no pinyin/stress overlay or settings
    control), tone guesser (`This feature is not available for French yet.`), pronunciation
    practice (`Pronunciation practice is not available for French yet.`), tone colors,
    traditional Chinese script controls, Pleco links.
  - Because reading aid is disabled, the reader forces `data-pinyin-mode="off"` and omits
    token/word-sheet/flashcard/cloze/listening/number/car/vocab pinyin display for French;
    Chinese, Russian, and Spanish keep their existing reading-aid behavior.
- Speech: `fr-FR` voices — `fr-FR-DeniseNeural` (default, “Denise · warm female”),
  `fr-FR-EloiseNeural` (“Eloise · clear female”), `fr-FR-HenriNeural` (“Henri · friendly male”).
  English clips use `en-US-AriaNeural`.
- Content paths: `/content/fr/*` + `/covers/fr/*` + `fr/seed/*`.
- Aliases: `fr`, `fr-fr`, `french`, `francais`, `français`.

## French content pipeline

- Source copied from the reference backend into `content/fr/`:
  - `words.json` — 520 curated CEFR-tagged entries (A1 271, A2 71, B1 54, B2 33, C1 47, C2 44),
    4,685 inflection forms (`{surface, reading}` objects), French orthographic `pinyin`
    reading field (same as the headword), English glosses.
  - `stories.json` — 19 stories (57 chapters, 285 sentences, 2,975 tokens; levels 1–6:
    4/3/3/3/3/3, slugs `fr1-1`..`fr6-3`), pinned manifest order (mobile story IDs 1–19).
  - `ATTRIBUTION.md` (also copied to `app/public/content/fr/ATTRIBUTION.md`).
  - `seed/**` — 1,535 files: 19 SVG covers, 520 word clips, 369 number clips, 57 chapter MP3s,
    285 French sentence MP3s, 285 English sentence MP3s. All committed audio lives under
    `fr/seed/...` keys.
- Build: `node scripts/build-content.mjs --language fr` (or `--language zh|ru|es|fr|all`;
  zh/ru/es outputs stay byte-identical). Outputs:
  - `app/public/content/fr/catalog.json` (~555 KB; 19 stories, 57 chapters, 285 sentences,
    2,975 tokens, all 2,975 tokens mapped to dictionary entries; 3 multi-speaker stories with
    distinct Denise/Eloise/Henri casts and gender-matched voices).
  - `app/public/content/fr/dictionary.json` (~109 KB; 520 entries, all 520 with
    `fr/seed/audio/words/<sha256(simplified + NUL + pinyin)[0..24]>.mp3` keys).
  - `app/public/content/fr/forms.json` (~71 KB; 4,676 normalized form keys from 4,685 forms;
    normalization = trim + lowercase + NFC, accents preserved to match the backend French
    tokenizer, so `cote` and `côte` stay distinct). Build registers normalized dictionary
    headwords first in a two-pass map, then adds inflected surfaces only when absent.
  - `app/public/covers/fr/*.svg` (19 bundled covers) and
    `app/public/content/fr/ATTRIBUTION.md`.
- Validate: `node scripts/validate-content.mjs` asserts zh/ru/es/fr source + built counts,
  sequential story IDs, CEFR ranges 1..6, every token mapped, dictionary audio keys/files,
  covers, seed files, attribution (content equality for bundled `ATTRIBUTION.md`), every
  chapter/sentence French `audioKey` + `englishAudioKey`, forms headword equality/valid integer
  ids, and speaker/voice continuity against the whitelisted `fr-FR-DeniseNeural` /
  `fr-FR-EloiseNeural` / `fr-FR-HenriNeural` voices and declared genders.
- Missing data handling: the bundled French set is complete (every story has cover/audio, every
  dictionary entry has a word clip, every token maps to an entry); the UI still tolerates null
  cover/audio as for other languages.

## Reading & games

- Reading aid: disabled for French (no pinyin/stress overlay). French sentence/token/dictionary
  `pinyin` fields still carry the orthographic reading for data compatibility and grading/search,
  but the UI never renders it as a reading aid.
- Listening game (enabled for fr): CEFR level selection (1..6), French session copy, offline /
  API-mock French grader (accent-/punctuation-/case-insensitive exact target = 100; English
  answers capped at 90; passing ≥ 80), `fr-FR` speech fallback.
- Number listening + Spot Your Number (enabled for fr): exact port of
  `LanguageApp.Numbers.French` + the `Numbers` facade for French:
  - `toFrenchWords` for 0..99,999 (`zéro` … `quatre-vingt-dix-neuf mille neuf cent
    quatre-vingt-dix-neuf`), including `vingt et un`, `soixante-dix`, `quatre-vingts`,
    `deux cents`, `quatre-vingt mille`.
  - Answer parsing/matching accepts digits, thousands separators (`1.000`, `1,200`,
    `1 234`, narrow NBSP; `1.5`/`1,5` rejected), full-width digits (`１２３４`), and
    accent-/punctuation-insensitive French number words.
  - Round/spot shapes keep the existing data fields (`chinese`/`zh_text` hold French words,
    `pinyin` empty, variants `[words]`), French duration formula, and Spot Your Number result
    detail in French words.
  - Audio keys use the language default voice and prefix:
    `fr/seed/audio/numbers/<sha256(fr-FR-DeniseNeural + NUL + text)[0..32]>.mp3` (369
    pre-generated clips match the backend).
- Cloze / Daily Challenge: French candidates resolve inflected token surfaces to dictionary
  entries via `dictionaryEntryId` / normalized surface (accents preserved); `ClozeBlank` carries
  the inflected token `surface`/`reading` so the blank and correct option display `habite` etc.
  instead of the dictionary lemma (`habiter`), while option IDs/scoring stay keyed by lemma
  entry. Daily uses the non-Chinese `cloze + meaning` mix and language-scoped record keys/seeds.
- Vocab import / custom stories: Latin-letter tokens (accents, ligatures `œ` preserved;
  hyphens/apostrophes act as separators, matching backend `WordPool.parse/2`); custom entries
  carry `traditional: null`; custom story options default to CEFR level 1 and
  `fr-FR-DeniseNeural`, with French placeholders/copy (`Mon voyage à Paris`, `bonjour, mère,
  maison`, Paris prompt).
- Number Listening result card omits the variants row when it duplicates the main French answer;
  Chinese single-digit rounds keep their variants row unchanged.
- Rules page: `app/src/lib/rules/french.ts` provides a French cheat sheet (alphabet, accents,
  gender/articles, pronouns, present tense, negation/questions, passé composé vs imparfait).

## State, sync & backup

- Local state schema v4 (`app-state-v1`) has `languages: { zh, ru, es, fr }` buckets for word
  progress, story progress, listening misses, custom dictionary entries, activity (tagged with
  `language`) and daily challenge records; shared settings/tags/retention remain global.
- Sync outbox v2 (`bf:sync-outbox-v2`, `languages: { zh, ru, es, fr }`) is per language; legacy
  v1 migrates to `zh`. Every `/api/v1` request appends `language=fr` when French is active (zh
  omits it, keeping the default contract byte-compatible); conflict IDs are prefixed per
  non-zh language; outbox flush passes the batch language explicitly to `postSync` without
  mutating the global API language, so concurrent requests stay in the active language. Server
  pulls capture the requested language before awaiting and merge into that language bucket; the
  same stale-revision guard applies to shared settings/tags/revision.
- Backup envelope v2 (`languages: { zh?, ru?, es?, fr? }` plus shared settings/retention/tags)
  exports all local buckets, imports legacy v1 as `zh`, applies replace/merge per included
  language, and validates custom-entry ID collisions per target language. Merge/replace outbox
  enqueue only touches languages included in the backup. Preview lists Chinese, Russian,
  Spanish, and French counts.
- Offline media keys stay namespaced (`seed/...`, `ru/seed/...`, `es/seed/...`,
  `fr/seed/...`); manifests/pack IDs are language-scoped (`community-story-fr-<id>`); French has
  a language-scoped numbers pack (`numbers-fr`, 369 `fr/seed/audio/numbers/` clips) because
  number games are enabled; Settings filters packs by language so zh/es/fr never show or remove
  each other's pack. Manifest fetches pass the captured language through
  `api.mediaManifest` to avoid cross-language cache races; `clearMediaCache` clears the shared
  cache for all languages.
- `api-mock` also implements `language=fr`, French grading, French word-list validation (accented
  Latin tokens/forms; hint fields without `message`), French custom voices/options (default
  `fr-FR-DeniseNeural`; missing/invalid `hsk_level` → 422 `is invalid`), 6-key listening misses,
  community levels 1..6, practice disabled/assess 503, and language-scoped sync state. Tests:
  `api-mock/test/french.test.mjs`.

## Legal & attribution

- `/attribution` adds a “French vocabulary and stories” section matching the backend copy
  (original curated starter dictionary/stories; deterministic curated frequency ordering with no
  external frequency corpus; Azure AI Speech French neural voices `fr-FR-DeniseNeural`,
  `fr-FR-EloiseNeural`, `fr-FR-HenriNeural`; full notices in `priv/data/fr/ATTRIBUTION.md`; the
  bundled copy is `content/fr/ATTRIBUTION.md`).
- Terms/privacy copy names French alongside Chinese, Russian, and Spanish; `docs` and
  `ASSET_LICENSES.md` describe the French fixture and audio provenance.
- Bundled `content/fr/ATTRIBUTION.md` and `app/public/content/fr/ATTRIBUTION.md` are included in
  the app.

## Verification

- `cd app && npm run typecheck`
- `cd app && npm test` (includes `languages.test.ts`, `languageRouting.test.tsx`,
  `frenchDomain.test.ts`, `frenchPersistence.test.ts`, `frenchUiA.test.tsx`,
  `frenchUiB.test.tsx`, `NumberListeningPage.french.test.tsx`,
  `NumberSpotPage.french.test.tsx`, `PackList.french.test.tsx`, `packs.test.ts`)
- `cd app && npx playwright test` (includes `e2e/french.spec.ts`; keeps Russian/Spanish specs)
- `cd api-mock && npm test` (41 tests incl. `french.test.mjs`)
- `node scripts/validate-content.mjs`
- `cd app && npm run build`
- Contract test: `PERSIST=0 PORT=8795 node api-mock/src/server.mjs` +
  `RUN_API_CONTRACT=1 API_BASE_URL=http://127.0.0.1:8795 npx vitest run src/lib/api.contract.test.ts`

## Intentional deviations

French follows the reference backend copy and mirrors Spanish parity, with reading aid disabled
because French orthography already carries accents. Chinese, Russian, and Spanish visible
copy/IDs are unchanged; the only changes to those surfaces are additive (fourth language card in
Welcome/Settings, French attribution section, French rules link, French pack filtering, and
French v2 backup/outbox buckets).
