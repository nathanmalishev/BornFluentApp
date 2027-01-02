# Russian language support (zh + ru)

BornFluent supports four study languages: Chinese (`zh`, unchanged default), Russian (`ru`), Spanish (`es` — see [SPANISH_LANGUAGE_SUPPORT.md](SPANISH_LANGUAGE_SUPPORT.md)), and French (`fr` — see [FRENCH_LANGUAGE_SUPPORT.md](FRENCH_LANGUAGE_SUPPORT.md)). This document covers Russian; the UI chrome stays English, matching the reference app.

## Routes & onboarding

- Literal prefixes: `/zh/...` and `/ru/...` mirror every route (including `/welcome`, `/attribution`, legal, auth, settings, vocab, reader, etc.).
- Unprefixed routes remain Chinese (`/vocab`, `/settings`, `/ru` is Russian); only `/` redirects to `/ru` when the persisted device preference is Russian.
- Fresh installs with no persisted language choice are routed to `/welcome` (language cards `#welcome-language-zh` / `#welcome-language-ru`, no nav/footer). Existing persisted state migrates as an already-chosen Chinese user and skips onboarding.
- Language switching lives only in Settings (`#settings-language-section`); the preference is device-local (`preferredLanguage` + `languageChosen` in app-state-v3), not part of server sync settings (13-key wire object unchanged).
- Unknown single-segment language paths render an “Unsupported language” page instead of crashing.

## Language config (`app/src/lib/languages.ts`)

- Levels: Chinese `HSK 1–9`; Russian CEFR `A1–C2` mapped to the existing integer `hskLevel` wire field (1..6). All labels/parsing/ranges use `languageConfig` helpers.
- Features: Russian disables tones/tone colors/tone guesser/number games/listening game/practice assessment; reading aid (`Pinyin`/`Stress marks` modes `off|smart|full`), library, reader, vocab, flashcards, tags, custom stories, community, car mode, Cloze, Daily Challenge (cloze + meaning only), offline/backup/sync remain enabled.
- Speech: `zh-CN` voices (Xiaoxiao/Yunxi pool); Russian `ru-RU` voices (Svetlana default, Dariya, Dmitry).
- Content paths: zh `/content/*` + `/covers/*` + `seed/*`; ru `/content/ru/*` + `/covers/ru/*` + `ru/seed/*`.

## Russian content pipeline

- Source copied to `content/ru/`: `words.json` (317 entries), `stories.json` (19 reference stories: 9 legacy stories first for stable mobile IDs, then 10 appended stories), `ATTRIBUTION.md`, and `seed/**` (992 files: 19 covers, 278 word clips, 695 story/English clips). The 10 appended stories whose speakers share a voice or whose quoted character speech is hidden inside narrator lines are excluded from the bundled catalog, leaving the 9 legacy stories. Every bundled story has cover art, playable audio, valid speaker labels, gender-matched voices, and a unique voice per speaker.
- Build: `node scripts/build-content.mjs --language ru` (or `--language zh|all`). zh outputs stay byte-identical. Random outputs:
  - `app/public/content/ru/catalog.json` (~412 KB; 9 playable stories, 27 chapters, 153 sentences, 2,062 tokens, 1,612 mapped / 450 unresolved tokens, CEFR levels B1–C2; story IDs 1–9 match the backend legacy manifest prefix)
  - `app/public/content/ru/dictionary.json` (~68 KB; 317 entries, 274 audio keys, 43 missing clips)
  - `app/public/content/ru/forms.json` (~42 KB; 2,114 normalized form keys from 2,135 forms)
  - `app/public/covers/ru/*.svg` (9 bundled covers; the 19 source-seed covers remain under `content/ru/seed/covers/`) and `app/public/content/ru/ATTRIBUTION.md`
- Validate: `node scripts/validate-content.mjs` asserts stories/chapters/sentences/tokens/dictionary/forms/covers/seed file counts plus attribution and media-key namespace.
- Missing data is handled gracefully (null cover/audio, zero timings, missing word clips → TTS fallback, cover placeholder).

## State, sync & backup

- Local state schema v3 (`app-state-v1`) has `languages: { zh, ru }` buckets for word progress, story progress, listening misses, custom dictionary entries, activity (tagged with `language`) and daily challenge records; shared settings/tags/retention remain global. Legacy v2 state migrates into `zh` with no loss.
- Sync outbox v2 (`bf:sync-outbox-v2`) is per language; legacy `bf:sync-outbox-v1` migrates to `zh`. Every `/api/v1` request appends `language=ru` only when Russian is active (zh omits it, keeping the default contract byte-compatible); outbox flush loops all pending language outboxes without mixing IDs. Server `revision` remains global.
- Backup envelope v2 (`languages: { zh?, ru? }` plus shared settings/retention/tags; legacy `categories`/`categoryId` backup fields migrate to tags) exports all local buckets, imports legacy v1 as `zh`, applies replace/merge per included language, and validates custom-entry ID collisions per target language. Preview shows totals and per-language counts.
- Offline media keys stay namespaced (`seed/...` vs `ru/seed/...`); manifests/pack IDs are language-scoped; Russian has no number pack; `clearMediaCache` clears the shared cache for all languages.

## API mock (`api-mock`)

All `/api/v1` routes accept `language=zh|ru` (aliases `zh-cn/chinese/mandarin/ru-ru/russian`; unknown → 422 `fields.language`). Russian serves the 9-story bundled catalog, 317-entry dictionary, 992-key `ru/seed` manifest/media, 6-key listening misses, community levels 1–6, Russian custom voices/word-list/levels 1–6, practice config disabled/assess 503, and language-filtered sync state. Tests: `api-mock/test/russian.test.mjs`.

## Screenshots & verification

- Screen list: `app/scripts/screens.mjs` keeps the 18 Chinese screens and adds Russian screens (welcome, library, reader, settings, word sheet, vocab/import, flashcards, custom, community, car mode, account, tags, attribution, gated redirects).
- Reference baseline: `.claude/plans/russian-language-support/research/ref-ru-screens/`; capture helper `app/scripts/screenshots/capture-reference-ru.mjs`; comparison `app/scripts/screenshots/compare-reference.mjs` (threshold `DIFF_THRESHOLD`, default 0.12). Intentional deviations: `screenshots/ru-intentional-deviations.json`.
- Perf: `npm run perf:nav` covers Chinese 5-item nav and Russian 4-item nav routes.
- Verification: `npm run typecheck`, `npm test`, `npx playwright test` (includes `e2e/russian.spec.ts`), `RUN_API_CONTRACT=1 npx vitest run src/lib/api.contract.test.ts`, `cd api-mock && npm test`, `node scripts/validate-content.mjs`, `npm run build`.

## Decision deviations from reference copy

Documented in `screenshots/ru-intentional-deviations.json`: Russian-specific search/import/car/custom/settings/account copy fixes, greeting comma `Привет, `, neutral library tagline, hidden Pleco/tone/script controls. Chinese visible copy/IDs are unchanged.
