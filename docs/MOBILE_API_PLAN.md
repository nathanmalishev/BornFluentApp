# Mobile API — Contract & Implementation Plan (for the Phoenix backend agent)

Status: **implemented in the mobile app and `api-mock/`; Phoenix backend tracks this contract**
(see the backend `docs/MOBILE_API.md` and `docs/STORE_PUBLISH_BACKEND.md`). This document is the
contract the BornFluent mobile app (`app/`) is written against. The local reference implementation
in `api-mock/` remains the executable specification used for development and tests.

The mobile app is **local-first**: reading content, the HSK dictionary, vocabulary state,
SRS scheduling, story progress, settings and offline downloads work with no network. The
endpoints below power the server-dependent features (accounts, community, custom-story
generation, listening grading, speaking assessment) and are used for optional progress backup
and catalog refresh.

---

## 1. Conventions

- Base path: `/api/v1`. All bodies are JSON (`application/json; charset=utf-8`) except the
  practice assessment upload (`multipart/form-data`).
- Auth: `Authorization: Bearer <token>` (opaque 32-byte random token, base64url encoded;
  only its SHA-256 hash is stored). Tokens live 30 days, are revoked on logout, and are
  separate from the web session cookie so the LiveView app is unaffected.
- Errors: `{"error": {"code": "snake_case", "message": "Human readable", "fields": {"field": ["msg"]}}}` with appropriate HTTP status (400/401/403/404/409/422/429/500/503).
- Rate limits: mirror the web limits (login 10/5min per IP, 5/5min per username; register
  5/5min per IP, 3/5min per username). Exceeded → `429` + `Retry-After` seconds.
- Media URLs: media responses accept `Range` and return `206` where relevant, with
  `Accept-Ranges: bytes`, `Content-Type: audio/mpeg` / `image/svg+xml`, and long cache headers.
  Official content media is public (no auth required). Custom-story media is private: the API
  embeds short-lived signed URLs in custom/community story payloads.
- CORS: allow the Capacitor origins (`capacitor://localhost`, `http://localhost`,
  `https://localhost`) and the dev web origin (`http://localhost:5173`).
- Add a new pipeline `:mobile_api` (accepts json, `fetch_current_scope_for_mobile_token`,
  no session/CSRF). Reuse existing contexts (`Accounts`, `Library`, `Vocabulary`, `Settings`,
  `CustomStories`, `Practice`, `Content.ListeningGrader`, `Library.ListeningMisses`) so
  behavior stays identical to the web app.

### Data shapes (shared with the app)

`User` — `{id, username, credits, terms_accepted_at, inserted_at}`.
`UserSettings` — all fields of `LanguageApp.Settings.UserSettings` in camelCase:
`{pinyinMode, showEnglish, toneColors, theme, fontSize, playbackSpeed, autoScroll,
continuousReading, flashcardMode, shadowReading, shadowPauseSeconds, repeatSentence,
repeatPauseSeconds}`.
`WordProgress` — `{dictionaryEntryId, status, dueAt, intervalDays, easeFactor, reps, lapses,
knownStreak, lastReviewedAt, tagIds, categoryId, referenceSentenceId}` (`tagIds` is the sorted
array of tag ids; `categoryId` is the legacy alias for the first tag or null).
`StoryProgress` — `{storyId, chapterId, sentenceId, percentComplete, completedAt, lastReadAt}`.
`Tag` — `{id, name, createdAt, updatedAt}` (legacy `categories` payloads/aliases use the same shape).
`ListeningMiss` — `{sentenceId, missCount, lastScore, lastMissedAt}`.
`Story` (mobile catalog shape — same as `app/public/content/catalog.json`):
`{id, slug, titleZh, titleEn, description, hskLevel, source, status, publishedAt, cast,
coverKey, coverUrl, chapters: [{id, position, titleZh, titleEn, audioKey, audioDurationMs,
sentences: [{id, position, zhText, pinyin, enText, speaker, audioKey, englishAudioKey,
audioStartMs, audioEndMs, tokens: [{position, surface, pinyin, hskLevel, charStart, charEnd,
startMs, endMs, dictionaryEntryId}]}]}]}`.
`DictionaryEntry` — `{id, simplified, traditional, pinyin, definitions, hskLevel, pos,
frequencyRank, audioKey}`.
`CustomStoryRequest` — `{id, title, kind, format, prompt, hskLevel, maxStoryTokens,
creditsCharged, vocabPreference, voice, wordList, status, error, storyId,
createdAt, updatedAt}`.

---

### Study language parameter (`language=zh|ru|es|fr`)

All `/api/v1` endpoints accept an optional `language` query parameter. Missing or empty means Chinese (`zh`, default, byte-compatible). Supported aliases: `zh`, `zh-cn`, `chinese`, `mandarin`, `ru`, `ru-ru`, `russian`, `es`, `es-es`, `spanish`, `espanol`, `español`, `castellano`, `fr`, `fr-fr`, `french`, `francais`, `français` (trimmed, case-insensitive). An unknown or duplicated value returns `422 validation_error` with `fields.language` (`["is not a supported language"]` / `["is invalid"]`). `/api/v1/media/*key` ignores the parameter — the key prefix (`seed/...`, `ru/seed/...`, `es/seed/...`, `fr/seed/...`) selects the namespace.

- **Catalog / dictionary:** `?language=ru` returns the bundled Russian catalog (9 playable stories, integer levels 3..6 = CEFR B1..C2, `language: "ru"`), dictionary (317 entries, stress-marked `pinyin`, `audioKey` under `ru/seed/audio/words/...`). `?language=es` returns the Spanish catalog (37 stories, levels 1..6 = CEFR A1..C2, `language: "es"`, `es/seed/...` audio/cover keys) and dictionary (549 entries, all with `es/seed/audio/words/...` audio keys, stress-marked `pinyin`). `?language=fr` returns the French catalog (19 stories, levels 1..6 = CEFR A1..C2, `language: "fr"`, `fr/seed/...` audio/cover keys) and dictionary (520 entries, all with `fr/seed/audio/words/...` audio keys; `pinyin` carries the French orthographic reading). Existing field names (`titleZh`, `zhText`, `pinyin`, `hskLevel`) carry target-language values for ru/es/fr.
- **Media manifest:** `?language=ru` lists `ru/seed/...` keys (992 files); `?language=es` lists `es/seed/...` keys (2,212 files); `?language=fr` lists `fr/seed/...` keys (1,535 files); `zh` lists `seed/...`. Media file URLs remain key-based with no language query.
- **Levels:** Chinese uses `hskLevel` 1..9 (`HSK n`); Russian, Spanish, and French use 1..6 (`A1`..`C2`). `GET /listening/misses` returns `missed_counts` keys `"1".."6"` for `ru`/`es`/`fr` (1..9 for `zh`); `GET /community/levels` returns levels 1..6 for `ru`/`es`/`fr`.
- **Community / custom:** stories, liked items and custom requests are filtered by the request language. `GET /custom/options` returns Russian voices (`ru-RU-SvetlanaNeural`, `ru-RU-DariyaNeural`, `ru-RU-DmitryNeural`) or Spanish voices (`es-ES-ElviraNeural` default, `es-ES-XimenaNeural`, `es-ES-AlvaroNeural`) or French voices (`fr-FR-DeniseNeural` default, `fr-FR-EloiseNeural`, `fr-FR-HenriNeural`); Russian word-list validation recognizes Cyrillic/hyphenated forms; Spanish and French word-list validation recognize Latin/accented single words and dictionary forms; custom requests validate `hsk_level` 1..6 and default to Svetlana (ru) / Elvira (es) / Denise (fr).
- **Listening / practice:** grading resolves sentence IDs in the current language namespace and uses the language's grader (Spanish/French: accent/punctuation/case-insensitive target match = 100, English answers capped at 90, pass ≥ 80). `GET /practice/config` returns `{enabled:false}` for Russian, Spanish, and French; `POST /practice/assess` returns `503 assessment_unavailable` after validation.
- **Sync:** `GET/POST /sync` filters `wordProgress`, `storyProgress` and `listeningMisses` by language. `revision`, `settings`, `tags` (legacy `categories`) and `votes` are global per user. Listening clear tombstones/watermarks are per language. `settings` remains the same 13-key wire object (no `defaultLanguage`); Russian/Spanish reuse `pinyinMode` for stress-mark mode; French keeps the same wire object (reading aid disabled in UI).
- **Local mock:** `api-mock` implements all of the above for local dev/tests (`api-mock/test/russian.test.mjs`, `api-mock/test/spanish.test.mjs`, `api-mock/test/french.test.mjs`).

## 2. Authentication

| Method | Path | Auth | Request | Response |
|---|---|---|---|---|
| POST | `/api/v1/auth/register` | — | `{username, password, password_confirmation?, turnstile_token?}` | `201 {token, user}` |
| POST | `/api/v1/auth/login` | — | `{username, password}` | `200 {token, user}` |
| DELETE | `/api/v1/auth/session` | Bearer | — | `204` |
| GET | `/api/v1/me` | Bearer | — | `200 {user, settings}` |
| DELETE | `/api/v1/me` | Bearer | `{confirm: "DELETE"}` | `204`; `422 validation_error` with `fields.confirm` on missing/wrong confirm; deletes account/data and invalidates all tokens |

Implementation notes (historical backend guidance; see backend docs for current implementation):
- `Accounts.register_user/1` + `Accounts.authenticate_user/2` already exist. New migration:
  reuse `users_tokens` with `context: "mobile_api"` (it already supports arbitrary context and
  14-day validity — either bump to 30 days for this context or accept 14 days; token lookup via
  `Accounts.get_user_by_session_token/1` hashes with SHA-256 and checks `inserted_at`).
  Add `Accounts.generate_mobile_token/1`, `Accounts.get_user_by_mobile_token/1`,
  `Accounts.delete_mobile_token/1` or generalise the existing functions.
- Registration on web requires Cloudflare Turnstile (`LanguageApp.Turnstile`). For mobile,
  accept `turnstile_token` if configured; document that production mobile builds should enable
  Turnstile's mobile SDK and pass the token, or gate registration behind an allowlist/attestation.
  In dev/test (`Turnstile.verify` already stubbed) registration succeeds without it.
- Password rules: same changeset (min 8 chars for password when provided; username 3–30
  lowercase alnum + underscore). New signup credits: 150.
- `GET /me` must return the user's settings (create defaults if no row, without writing).
- `DELETE /me` deletes the account transactionally: authored stories, user-owned rows, and the
  user record, invalidating all mobile/web tokens; see `docs/BACKEND_LISTING_ENDPOINTS.md`.

---

## 3. Catalog & media

The app ships a bundled content snapshot (`catalog.json`, `dictionary.json`, covers) and boots
offline. These endpoints let it refresh content and fetch media.

| Method | Path | Auth | Response |
|---|---|---|---|
| GET | `/api/v1/catalog` | — | `{version, stories: [Story]}`; `ETag`/`If-None-Match` → `304`; `version` = manifest digest or `catalog_version` |
| GET | `/api/v1/dictionary` | — | `{version, entries: [DictionaryEntry]}` |
| GET | `/api/v1/media/*key` | — for official keys; signed/`t` token for custom | raw bytes, Range supported |
| GET | `/api/v1/media-manifest` | — | `{version, keys: [{key, bytes, sha256}]}` for the seed bundle (lets clients verify downloads) |

- `*key` is the storage key already stored in the DB, e.g.
  `seed/audio/hsk1-1/chapter-1.mp3`, `seed/audio/words/<hash>.mp3`, `seed/covers/hsk1-1.svg`.
  Serves seed assets from `priv/static/uploads` (Local storage) or proxies from R2 (prod) —
  prefer redirecting to the presigned R2 URL or streaming via `Storage.get/2` so the bucket
  stays private. Official seed media may be served publicly because it is committed demo
  content; custom/user media must require a valid session or signed URL.
- `catalog` returns stories rendered with the mobile catalog shape above (ids are the DB story
  ids; chapter/sentence/token ids are DB ids; audio keys raw storage keys). Map tokens to
  `dictionaryEntryId` via `tokens.dictionary_entry_id`.
- `dictionary` returns all dictionary entries including deterministic `audioKey`
  (`LanguageApp.Content.WordAudio.key(simplified, pinyin, "seed")` when the clip exists).

---

## 4. Local-first sync (optional backup)

The mobile app owns local state and works offline. When signed in and online it may push/pull
a snapshot. Conflict rule: last-write-wins per record using client `updatedAt` (ISO-8601 UTC).

| Method | Path | Auth | Request | Response |
|---|---|---|---|---|
| GET | `/api/v1/sync` | Bearer | — | `{revision, settings, wordProgress: [...], tags: [...], categories: [...], storyProgress: [...], listeningMisses: [...], votes: [...]}` |
| POST | `/api/v1/sync` | Bearer | `{baseRevision, settings?, wordProgress?: [...], tags?: [...], categories?: [...], deleteTags?: [id], deleteCategories?: [id], storyProgress?: [...], listeningMisses?: [...], deleteListeningMisses?: [sentenceId]}` | `{revision, applied: n, serverState: same as GET}` |

- Upserts are keyed like the DB unique indexes: word progress by `dictionaryEntryId`; story
  progress by `storyId`; tag by name (client tag ids are mapped to canonical server ids in the
  same response); listening miss by `sentenceId`.
  `deleteListeningMisses` removes cleared misses (sent when a listening answer passes).
- Tags: the device app dual-writes identical `tags` and legacy `categories` arrays and
  `wordProgress[].tagIds` plus legacy `categoryId` (first tag id / null). `tags` is preferred
  when both are present. `tagIds: []` clears tags, `tagIds: null` or absent leaves them
  unchanged; malformed values skip the row. The backend never processes `deleteTags`/
  `deleteCategories`; the device app never sends delete lists and instead keeps durable
  local-only suppression tombstones until a server delete API exists (re-creating/renaming a
  tag clears its tombstone).
- Local tag identity: locally created tags use a reserved temporary id range
  (`>= 1_000_000_000`) until the server assigns canonical ids. Sync responses adopt canonical
  ids by name (relocating legacy positive-id collisions), rewriting pending outbox word/tag
  references without changing `updatedAt`. Any tag referenced by a pending word row is re-sent
  in the same batch so the server can map client ids; the device never relies on client ids
  surviving across requests.
- Legacy outbox migration: pending `wordProgress` rows stored with `categoryId` are converted to
  `tagIds` (`[categoryId]` or `[]`) during outbox normalization, so pre-upgrade edits preserve
  assignments and never flush an accidental `tagIds: []` clear.
- Backup v2 export is additive: it writes `tags` + `tagIds` and legacy aliases `categories` +
  per-word `categoryId`; import accepts either shape.
- Recompute/augment word progress fields client-side with the same SRS algorithm
  (`Vocabulary.Srs`); server accepts final `status, due_at, interval_days, ease_factor, reps,
  lapses, known_streak, last_reviewed_at`.
- The mobile app keeps a persisted outbox of local mutations and flushes them to `POST /sync`
  asynchronously in the background (batched/coalesced per record, retried when offline and
  flushed on reconnect). Entering progress-backed screens (Vocab, Flashcards, Library, Reader,
  Account) triggers a background `GET /sync` + `/me` pull, merged last-write-wins by `updatedAt`
  with pending local edits always winning.

---

## 5. Community

| Method | Path | Auth | Request/query | Response |
|---|---|---|---|---|
| GET | `/api/v1/community/stories?level=` | optional Bearer | — | `{stories: [CommunityStory], liked: [CommunityStory] or []}` |
| GET | `/api/v1/community/liked?level=` | Bearer | — | `{stories: [CommunityStory]}` |
| POST | `/api/v1/community/stories/:id/upvote` | Bearer | — | `{upvoted, upvotes_count}` |
| POST | `/api/v1/community/stories/:id/report` | Bearer | `{reason: "spam" \| "offensive" \| "inaccurate" \| "harmful" \| "other", details?: string <= 1000}` | `201 {reported: true}`; `404 story_not_found`; `422` field errors |
| DELETE | `/api/v1/community/stories/:id` | Bearer (owner only) | — | `{deleted, story_id}`; `403 forbidden` for another user's story; `404 story_not_found` for unknown/non-community story |
| POST | `/api/v1/community/users/:username/block` | Bearer | — | `200 {blocked: true, username}` |
| DELETE | `/api/v1/community/users/:username/block` | Bearer | — | `200 {blocked: false, username}` |
| GET | `/api/v1/community/levels` | — | — | `{levels: [1..9 with counts]}` |

`CommunityStory` = `{story: Story, author_username, word_list: [word], upvotes_count,
upvoted: boolean, created_at}`. Backed by `CustomStories.list_community_stories/2`,
`list_liked_community_stories/2`, `toggle_upvote/2`. Only the author (`author_username`
matching the signed-in user) may delete a community story; deleted stories disappear from
community lists, liked lists, levels counts and upvote/report lookups. Report and block routes
require Bearer auth; blocked authors are hidden from the viewer's community and liked feeds
(anonymous requests are unaffected), and block/unblock are idempotent.
Custom story payloads must include `accept_terms` gating behavior identical to the web
(reading requires accepted terms; API returns the story regardless and the client gates on
`user.termsAcceptedAt`).

---

## 6. Custom stories

| Method | Path | Auth | Request | Response |
|---|---|---|---|---|
| GET | `/api/v1/custom/options` | Bearer | — | `{voices: [{id, label}], max_story_tokens: {min: 30, max: 500, default: 90}, credit_cost_per_token: 1}` |
| POST | `/api/v1/custom/word-list/validate` | Bearer | `{text}` | `{recognized: [word], unrecognized: [word], hsk_level_hint: {suggested: level?, words: [{word, level}]?, message?}}` |
| POST | `/api/v1/custom/requests` | Bearer | `{kind, format, title?, prompt?, word_list_text?, hsk_level, vocab_preference, voice, max_story_tokens}` (legacy `category_id` accepted/ignored) | `201 {request: CustomStoryRequest}` |
| GET | `/api/v1/custom/requests` | Bearer | `?limit=` | `{requests: [CustomStoryRequest], credits: n}` |
| GET | `/api/v1/custom/requests/:id` | Bearer | — | `{request: CustomStoryRequest}` |

- Validation uses `CustomStories.parse_word_list/1` + `word_list_breakdown/1` +
  `hsk_level_hint/2`; return the same recognized/unrecognized semantics as the wizard.
- Create uses `CustomStories.create_request/3` (checks terms acceptance, reserves credits,
  enqueues `GenerateStoryWorker`). Validation errors → `422` error envelope with `fields`.
- `kind: "known_words"` also accepts an optional `prompt` and a `word_list_text` containing the
  selected saved words (filtered client-side by tags in the app).
  Clients pick a story length preset (Short/Medium/Long/Super Long) and send the matching
  `max_story_tokens` budget; credits are reserved against that budget and rejected with
  `fields.credits` when the balance is insufficient.
- Status transitions `queued → processing → published | failed` are produced by Oban; the
  client polls `GET /custom/requests` (or `GET /custom/requests/:id`) every ~2.5s while any
  request is non-terminal. `published` requests include `storyId`.

---

## 7. Listening game grading

| Method | Path | Auth | Request | Response |
|---|---|---|---|---|
| POST | `/api/v1/listening/grade` | Bearer | `{sentence_id, answer}` | `{score: 0-100, passed: boolean}` |

Backed by `Content.ListeningGrader.grade/3` (DeepSeek), same rubric as the web (pass ≥ 80,
non-Chinese answers capped 90, 300-grapheme limit). Record the miss/clear server-side with
`Library.ListeningMisses.record_result/4` (passing score 80), and include `missed_sentence_ids`
or expose `GET /api/v1/listening/misses`:
`GET /api/v1/listening/misses` → `{missed_counts: {level: count}, focus_sentence_ids: [id]}`.
Errors from the provider → `503 {"error":{"code":"grader_unavailable",...}}`.

---

## 8. Speaking / pitch practice

| Method | Path | Auth | Request | Response |
|---|---|---|---|---|
| POST | `/api/v1/practice/assess` | Bearer | `multipart/form-data`: `kind` (`word`|`sentence`), `target_id`, `audio` file (≤ 8 MB; webm/ogg/mp4/m4a/wav/mp3) | `200 {attempt_id, result}` |
| GET | `/api/v1/practice/attempts/:id` | Bearer | — | `{attempt_id, result}` |
| GET | `/api/v1/practice/config` | optional | — | `{enabled: boolean}` |

- Port of `LanguageAppWeb.PracticeController.assess/2` but bearer-authenticated and
  returning JSON directly (the web route stays as is for LiveView). `result` is the payload
  from `Practice.result_for_attempt/2` (scores, characters, syllables, chart, tip, etc.).
- When assessment is not configured (no TonePerfect credentials),
  `GET /practice/config` → `{enabled: false}`; `assess` → `503 {"error":{"code":"assessment_unavailable"}}`.
  The app shows the same "assessment isn't configured" state as the web.

---

## 9. Implementation checklist (backend agent)

1. Migration: none strictly required if `users_tokens` is reused with `context: "mobile_api"`
   and its `inserted_at` expiry is extended to 30 days for that context. (Check token lookup
   code; otherwise add a `mobile_tokens` table mirroring `users_tokens`.)
2. `Accounts`: `generate_mobile_token/1`, `get_user_by_mobile_token/1`, `delete_mobile_token/1`.
3. Plugs/pipeline: `:mobile_api` + `fetch_current_scope_for_mobile_token` +
   `require_mobile_user`; JSON error envelope helper; rate limit using existing
   `LanguageApp.RateLimiter`.
4. Router: mount `/api/v1` scope with the endpoints above (keep existing `/practice/assess`
   and `/uploads/*` untouched).
5. Controllers: `MobileAuthController`, `MobileMeController`, `MobileCatalogController`,
   `MobileMediaController`, `MobileSyncController`, `MobileCommunityController`,
   `MobileCustomStoryController`, `MobileListeningController`, `MobilePracticeController`,
   plus a `MobileStorySerializer` that emits the shared catalog shape.
6. CORS plug for Capacitor/dev origins.
7. Tests: `test/language_app_web/controllers/mobile_*_test.exs` covering auth (happy + 401 +
   validation + rate limits), catalog/media (Range, ETag, 404), community upvote toggle,
   custom word-list validation + create/credits/status, listening grading (fake provider),
   practice assess (fake provider + disabled config), CORS preflight. Reuse `ConnCase` and
   existing fixtures. Do not regress web LiveView tests.
8. Contract tests: run the mobile app's API contract suite (`app/src/lib/api.contract.test.ts`)
   against the Phoenix server by setting `API_BASE_URL=http://localhost:4010` — see
   `app/README.md` → "API contract tests".
9. **Do not change** the existing web LiveView routes, session auth, media signing, or
   database schema semantics used by the web app.
