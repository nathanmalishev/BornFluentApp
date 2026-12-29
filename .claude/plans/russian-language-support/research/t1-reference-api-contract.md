# T1 — Reference Russian backend / mobile API contract

Reference repo: `/Users/nathan/coding/language_app/language_app` (branch `hotfix/russian`, HEAD `0737a55c`).
Research snapshot: 2026-12-30. Source code was not modified; only this evidence file was written.

## 0. Git state / scope of the Russian work

Recent Russian commits:

- `c09fc9fd Adding russian` — main language registry, Russian backend data, mobile API language parameter/media manifest, migration `20261228233133_add_language_support.exs`.
- `6ae075e1 fix`, `a2ac4b07 Russian` — Russian seed/dictionary/validator updates.
- `0737a55c russian` — web onboarding/`default_language`, `/welcome`, language routes, language settings.

Uncommitted changes relevant to this contract (current working tree):

- `lib/language_app/mobile_api/listening_clear_watermark.ex` (untracked) and `priv/repo/migrations/20261229144645_create_user_listening_clear_watermarks.exs` (untracked): per-user, per-language listening clear watermark.
- `lib/language_app/mobile_api/sync.ex`, `sync_revision.ex`: destructive listening-miss snapshots and clear watermarks are now language-scoped (new table).
- `lib/language_app/library/listening_misses.ex` + `listening_controller.ex`: `missed_counts/2` and focus IDs are language-filtered; mobile misses response uses language levels.
- `lib/language_app/custom_stories.ex` + `custom_story_controller.ex`: request list filters by language in SQL; word-list partition/parsing passes language.
- `lib/language_app/custom_stories/word_pool.ex` + `mobile_api/word_list_validation.ex`: Russian word regex now supports hyphenated/multi-word Cyrillic phrases.
- `lib/language_app_web/controllers/mobile/media_controller.ex`: `ru/seed/...` keys are public like `seed/...`.
- `lib/language_app_web/mobile_json.ex`: dictionary `audioKey` now derives from `ContentIds.word_audio_key/2` (language prefix) instead of hard-coded `seed`.
- `lib/language_app/release.ex`: Russian seed asset sync and word-audio linking use `ru/seed` prefix/root.
- `lib/language_app/backup.ex` + `test/language_app/backup_test.exs`: opens SQLite `:readwrite` for `VACUUM INTO`; test now verifies committed rows are present in the uploaded snapshot.
- `lib/language_app/content/*` (`listening_grader`, `pipeline`, `seed_manifest`, `speech`, tokenizer/validator Russian, `word_lookup`), `languages.ex`, `vocabulary.ex`, `practice/word_audio.ex`, `admin_routes.ex`, `language_hook.ex`, `router.ex`, LiveViews: supporting Russian fixes (details where mobile-visible below).
- Untracked `test/support/fake_russian_deepseek.ex` is a test adapter moved out of `russian_content_test.exs` (diff only, no new mobile contract tests).

---

## 1. Endpoints / query params / response fields for `language=zh|ru`

### 1.1 Shared language plumbing

- `lib/language_app_web/plugs/mobile_language.ex:13-40` is in both `:mobile_api` and `:mobile_api_auth` pipelines (`lib/language_app_web/router.ex:39-50, 265-298`).
  - Reads **query parameter** `language` only (`conn.query_params["language"]`).
  - Missing or empty `""` → `"zh"` (`lib/language_app_web/plugs/mobile_language.ex:14-20`).
  - Accepted aliases via `Languages.normalize/1` (`lib/language_app/languages.ex:73-88`): `zh`, `zh-cn`, `chinese`, `mandarin`, `ru`, `ru-ru`, `russian`, trimmed and case-insensitive.
  - Unknown string → `422 {"error":{"code":"validation_error","message":"Validation failed.","fields":{"language":["is not a supported language"]}}}` (`mobile_language.ex:29-33`).
  - Non-string/duplicated query (`language[]=...`) → `422 ... fields.language:["is invalid"]` (`mobile_language.ex:22-26`).
  - Sets `ContentIds.put_language(normalized)` in the request process (`lib/language_app/mobile_api/content_ids.ex:55-67`).
- Because the plug runs on all public/auth API routes, **even auth, `/me`, sync, custom, listening, practice endpoints reject an unknown `language` with 422**, even where the handler otherwise ignores language.
- `GET/HEAD /api/v1/media/*key` uses `:mobile_cors_only` (`router.ex:258-263`), **not** `MobileLanguage`; the `language` query param is ignored on media. The key prefix selects the namespace (`seed/...` vs `ru/seed/...`). The mobile catch-all also bypasses language validation (`router.ex:302-311`).
- Docs section for this parameter: `docs/MOBILE_API.md:106-108` ("Study language parameter"). It says all `/api/v1` endpoints accept optional `language` (`zh` default, `ru` supported), unknown → 422 `fields.language`, assessment disabled for Russian, media manifest returns language keys. (In implementation media fetch itself ignores the param; see above.)
- Default `zh` compatibility: missing/empty `language` gives Chinese behavior and IDs. `ContentIds` caches are keyed by language (`content_ids.ex:511-557`), and `CatalogCache`/`MediaManifest` caches are also per-language (`catalog_cache.ex:24, 56-104`; `media_manifest.ex:15-23, 65-99`).

### 1.2 Endpoint-by-endpoint matrix

Legend: "unchanged" means existing response keys are reused without an additive language field; Russian changes content/values or filtering.

| Endpoint | Auth | Language behavior / delta |
|---|---|---|
| `POST /api/v1/auth/register` | — | No language fields in user/token response. Plug still rejects invalid `language`. New user has no `default_language` initialized (schema/DB default `"zh"` on settings row when created). |
| `POST /api/v1/auth/login` | — | No language fields in response. Invalid `language` still 422. |
| `DELETE /api/v1/auth/session` | Bearer | No language behavior. |
| `GET /api/v1/me` | Bearer | Returns same `{user, settings}`. `settings` is the 13-key camelCase object (no `defaultLanguage`, no feature flags). `language` has no effect on shape/defaults. |
| `GET /api/v1/catalog` | — | `?language=` selects Russian manifest `priv/repo/seed_data/ru/stories.json` and published seed stories with `language_code == "ru"` (`catalog_cache.ex:109-151, 185-255`). Response `{version, stories:[Story]}` unchanged; Russian content reuses existing field names. ETag/304 unchanged. |
| `GET /api/v1/dictionary` | — | `?language=ru` loads `priv/data/ru/words.json`, emits Russian entries with existing keys (`content_ids.ex:69-85, 665-702`; `catalog_cache.ex:153-174`). Entry example: `{"id":1,"simplified":"я","traditional":null,"pinyin":"я́","definitions":["I"],"hskLevel":1,"pos":"pronoun","frequencyRank":1,"audioKey":"ru/seed/audio/words/<24hex>.mp3"}`. `audioKey` uses current-language prefix (`content_ids.ex:188-195`; `mobile_json.ex:135-181`). |
| `GET /api/v1/media-manifest` | — | `?language=ru` returns `{version, keys:[{key,bytes,sha256}]}` for Russian seed root (`priv/static/uploads/ru/seed`) with keys prefixed `ru/seed/...` (`media_manifest.ex:44-99`; `catalog_controller.ex:25-41`). Shared readiness gate: 503 `media_unavailable` + `Retry-After: 30` before `SeedReadiness.ready?`. |
| `GET/HEAD /api/v1/media/*key` | — | No language query semantics. `ru/seed/...` is always public alongside `seed/...` (`media_controller.ex:100-102`). Range/416/HEAD/traversal behavior unchanged. Note cache control: `seed/` gets immutable one-year cache; `ru/seed/` currently falls through to `public, max-age=300` (`media_controller.ex:329-330`). |
| `GET /api/v1/community/stories?level=` | optional Bearer | `?language=` filters custom stories by `story.language_code` (`community_controller.ex:23-49`; `custom_stories.ex:483-500, 1035-1036`). `liked` entries for same viewer also language-filtered. Response `{stories, liked}` unchanged. `level` parser still accepts only literal `1..9` (`community_controller.ex:123-148`), including 7–9 for Russian. |
| `GET /api/v1/community/liked?level=` | Bearer | Language-filtered via `list_liked_community_stories(..., language: ...)` (`community_controller.ex:51-66`). Response `{stories}`. |
| `GET /api/v1/community/levels` | — | Counts only published custom stories with `language_code == current`; output levels come from `Languages.levels(language)` (`community_controller.ex:68-90`). For `ru`: `{levels:[{level:1,count:n},...,{level:6,count:n}]}` (no 7–9). For `zh`: 1–9. |
| `POST /api/v1/community/stories/:id/upvote` | Bearer | `:id` decoded as custom story offset only (`community_controller.ex:92-121`); no language check on the target story. Response `{upvoted, upvotes_count}` unchanged. |
| `GET /api/v1/custom/options` | Bearer | Voices are language-scoped via `Speech.voice_options(language)` (`custom_story_controller.ex:17-37`); Russian returns `ru-RU-SvetlanaNeural` ("Svetlana · warm female"), `ru-RU-DariyaNeural`, `ru-RU-DmitryNeural` (`speech.ex:185-219`; `languages/russian.ex:78-92`). `max_story_tokens` and `credit_cost_per_token` unchanged. |
| `POST /api/v1/custom/word-list/validate` | Bearer | Passes language to `WordListValidation.validate(params, language: current)` (`custom_story_controller.ex:39-50`). Russian: split/recognize Cyrillic `Ёё`/hyphen phrases (`word_pool.ex:29-30, 134-146`; `word_list_validation.ex:14-15, 130-139`); `words[].level` / `hsk_level_hint.suggested` use Russian 1..6 levels; selected-level extraction uses `Languages.max_level` (`word_list_validation.ex:91-118`). Response keys remain `{recognized, unrecognized, hsk_level_hint}`; empty input → `{recognized:[],unrecognized:[],hsk_level_hint:nil}`. |
| `POST /api/v1/custom/requests` | Bearer | Controller puts `attrs["language_code"] = current` (`custom_story_controller.ex:141-191`). `word_list_text`/`word_list` parsed with current language (`custom_story_controller.ex:162-183`); Request validates `hsk_level` against language range 1..6 for ru (`custom_stories/request.ex:145-157`; `custom_stories.ex:138-167`). Defaults voice from `Languages.speech(language)[:default_word_voice]` (`custom_stories.ex:141-151`). `discard_unrecognized_words` uses language (`custom_stories.ex:852-865`). Response `{request: CustomStoryRequest}` unchanged (no `language_code`). Note controller `Params.parse_hsk_level` is hard-coded 1..9 (`params.ex:39-45`), so 7–9 reaches the changeset for ru and is rejected there with `fields.hsk_level`. |
| `GET /api/v1/custom/requests?limit=` | Bearer | Uncommitted change: filters DB query by request `language_code` (`custom_story_controller.ex:89-110`; `custom_stories.ex:191-207`). Response `{requests, credits}` unchanged. |
| `GET /api/v1/custom/requests/:id` | Bearer | Owner check only; **no language filter** (`custom_story_controller.ex:113-135`). Can read another language's owned request by id. |
| `POST /api/v1/listening/grade` | Bearer | Resolves `sentence_id` using current language `ContentIds`; requires story `status=="published"`, `source!="custom"` and `story.language_code == current_language` (`listening_controller.ex:134-151`). Sends payload `zh_text/pinyin/en_text` (Russian target in `zh_text`, stress reading in `pinyin`) and `language: current` to grader (`listening_controller.ex:87-98`). Russian grader uses Russian prompt pack and caps non-Cyrillic answers at 90 while Cyrillic answers can score 100/pass ≥80 (`content/listening_grader.ex:85-125`; `content/deepseek/client.ex:135-140, 293-294`). Response `{score, passed}` unchanged. |
| `GET /api/v1/listening/misses` | Bearer | Uncommitted change: `missed_counts` and focus IDs filtered by language (`listening_misses.ex:98-183`; `listening_controller.ex:54-85`). For `ru`, `missed_counts` has **only string keys `"1".."6"`**, not 1..9, because keys come from `Languages.levels(language)`; `focus_sentence_ids` are seed-only mobile sentence IDs in that language. Response keys remain snake_case `{missed_counts, focus_sentence_ids}`. |
| `GET /api/v1/practice/config` | — | `enabled = Practice.assessment_enabled?() and Languages.feature?(language, :assessment)` (`practice_controller.ex:63-73`). `ru` always `{"enabled":false}`; `zh` boolean from provider config. |
| `POST /api/v1/practice/assess` | Bearer | Validation order `kind` → `target_id` → `fetch_target` → `audio` → `ensure_enabled` → rate limit (`practice_controller.ex:75-101`). For `ru`, after basic fields pass, returns `503 {"error":{"code":"assessment_unavailable","message":"Speaking assessment is not configured."}}` (`practice_controller.ex:232-240`). `target_id` translation uses current language `ContentIds`; word/sentence target fetches do not explicitly check `story.language_code` (only published/non-custom) (`practice_controller.ex:147-170`). Response `{attempt_id, result}`; result IDs translated in current language. |
| `GET /api/v1/practice/attempts/:id` | Bearer | No language filtering; result IDs translated using current `ContentIds` language (`practice_controller.ex:107-121`). |
| `GET /api/v1/sync` | Bearer | Filters `wordProgress` by dictionary entry `language_code`, `storyProgress` by story `language_code`, `listeningMisses` by story `language_code` (`mobile_json.ex:398-452`). `settings`, `categories`, `votes` are not language-filtered (`mobile_json.ex:413-427, 454-464`). `revision` is per-user, not per-language (`sync_revision.ex:37-62`). Response keys unchanged. |
| `POST /api/v1/sync` | Bearer | Current language scopes ID resolution (`ContentIds`), listening-miss snapshot deletion (only current-language story misses), and clear watermark (`sync.ex:40-96, 544-670`). Settings acceptance has no language/default-language key (`sync.ex:179-207`). Response `{revision, applied, serverState}` unchanged. |
| `GET/HEAD /api/v1/media/*key` | — | See above; no language query. |
| `/api/v1/*` catch-all | — | 204 OPTIONS / JSON 404; no language parsing (`router.ex:302-311`). |

### 1.3 Content/reader story data (no separate reader endpoint)

Stories are delivered complete inside `GET /api/v1/catalog`, `GET /api/v1/community/stories`, `GET /api/v1/community/liked`, and custom-request `storyId` references via community payload (same `Story` serializer `MobileJSON.story/2`, `mobile_json.ex:196-268`).

Russian `Story` uses exactly the existing field names; there is **no additive `language`, `reading`, `stress`, or `levelLabel` field**:

- `titleZh` = Russian title; `titleEn` = English title; `hskLevel` = integer 1..6 (CEFR A1..C2 mapped to 1..6); `zhText` = Russian target sentence; `pinyin` = stress-marked Russian reading; `enText` = English; token `surface/pinyin/hskLevel/charStart/charEnd/startMs/endMs/dictionaryEntryId` unchanged. Token `lemma` is stored in DB but **not emitted** by `MobileJSON.token/1` (`mobile_json.ex:246-258`).
- `audioKey`/`englishAudioKey`/`coverKey` are raw storage keys, e.g. `ru/seed/audio/ru1-4/chapter-1.mp3`, `ru/seed/audio/ru1-4/chapter-1/sentence-1-en.mp3`, `ru/seed/audio/words/<24hex>.mp3`, `ru/seed/covers/ru1-4.svg`; `coverUrl` = `{base}/api/v1/media/{coverKey}` absolute (`mobile_json.ex:584-591`). Nullable values stay JSON `null`.
- Concrete Russian fixture (`priv/repo/seed_data/ru/stories.json`, story `ru1-4`): `cover_image_url:"ru/seed/covers/ru1-4.svg"`, chapter `audio_url:"ru/seed/audio/ru1-4/chapter-1.mp3"`, sentence `zh_text:"Это мой дом."`, `pinyin:"Э́то мой дом."`, `en_text:"This is my house."`, token `{surface:"Это", pinyin:"э́тот", hsk_level:1, char_start:0, char_end:3, start_ms:50, end_ms:400}`.
- Russian manifest stats (current file): 23 stories, 69 chapters, 367 sentences, levels `{1:7,2:4,3:3,4:3,5:3,6:3}`; 19 stories have cover+audio, 4 have `cover_image_url:null` and null audio fields (e.g. `ru1-1`, `ru1-2`, `ru1-3`). `ru/seed` currently has 19 SVGs, 278 `audio/words/*.mp3`, and 19 story audio directories (all stories except `ru1-1`, `ru1-2`, `ru1-3`, `ru2-1`; 973 mp3 total).
- Russian dictionary file: 317 entries (`priv/data/ru/words.json`), first entry `{"simplified":"я","traditional":null,"pinyin":"я́","definitions":["I"],"hsk_level":1,"pos":"pronoun","frequency_rank":1,"forms":[...]}`. `forms` is not exposed by mobile dictionary; only tokenizer/word-list DB uses `dictionary_forms`.

---

## 2. Exact JSON shapes and compatibility rules

### 2.1 Language selection / compatibility

1. **Default `zh`**: omitting `language` or `?language=` yields Chinese and byte-compatible existing shapes/IDs. `zh` aliases normalize to `zh`.
2. **Russian namespace is per-language, not globally unique numeric space**: `ContentIds` builds separate maps for `zh` and `ru`:
   - Dictionary mobile ID = 1-based index of first occurrence of `{simplified, pinyin || ""}` in the language's dictionary file (`content_ids.ex:665-702`; doc `docs/MOBILE_API.md:703-728`). Chinese example `你`=271, `谢谢`=410; Russian example `я`=1 (`я́`), and `привет` etc. follow file order. **ID 1 means `爱` in zh and `я` in ru.**
   - Story mobile ID = 1-based manifest story index; chapter = `story_id*100 + chapter_index + 1`; sentence = `chapter_id*1000 + sentence_index + 1` (`content_ids.ex:708-774`; `docs/MOBILE_API.md:717-725`). Russian story `ru1-1` → story `1`, first chapter `101`, first sentence `101001`.
   - Custom/community offsets are unchanged across languages: story `1_000_000 + db_id`, chapter `10_000_000 + db_id`, sentence `100_000_000 + db_id`, custom dictionary entry `1_000_000 + db_id` (`content_ids.ex:50-53, 340-420`).
   - Clients must treat IDs as **scoped by the `language` query parameter** and keep local progress/content separated by language.
3. **Unknown language** → 422 envelope with `error.code == "validation_error"` and `fields.language` (`mobile_language.ex:22-33`). Media fetch does not validate `language`.
4. **No additive payload fields for Russian**: all payloads use the same key names; `titleZh`, `zhText`, `pinyin`, `hskLevel` carry Russian values. If mobile needs the language, it must retain its selected language; responses do not carry a `language`/`languageCode` field.
5. `GET /api/v1/catalog` and `/dictionary` remain `{version, stories}` / `{version, entries}` with `ETag: "<version>"`, `Cache-Control: public, max-age=300`, `If-None-Match`/weak ETag → `304` (`catalog_controller.ex:47-78`; `catalog_cache.ex:109-174`). `version` is 16-hex SHA-256 prefix digest of the serialized payload (`catalog_cache.ex:130-139, 158-168, 280-284`).
6. `GET /api/v1/media-manifest` remains `{version, keys:[{key,bytes,sha256}]}`; version is first 16 hex of SHA-256 over `key:bytes:sha256` lines; ETag round-trip supported (`media_manifest.ex:89-99, 146-156`; `media_manifest_test.exs` tests).

### 2.2 Level fields / codes

- `hskLevel` (dictionary entry, story, token, custom request) remains the wire key for both languages.
- Chinese: `1..9`, labels `HSK 1`..`HSK 9`, parser accepts `1..9` / `HSK n` (`languages/chinese.ex:21-59`; `languages.ex:21-115`).
- Russian: `1..6`, mapping `1=A1, 2=A2, 3=B1, 4=B2, 5=C1, 6=C2`, parser accepts `1..6`/`A1..C2` (`languages/russian.ex:17-56`). API emits integers only; no `levelLabel` field.
- `GET /api/v1/listening/misses` and `GET /api/v1/community/levels` emit only language levels: ru 1..6, zh 1..9 (`listening_controller.ex:58-65`; `community_controller.ex:82-89`; test `language_test.exs:60-73`). **Docs §3.6 still claims `missed_counts` has 1..9 keys (`docs/MOBILE_API.md:524-535`); that is true for zh but not ru.** Clients must accept 1..6 for ru.
- `hsk_level_hint` key name is unchanged for Russian; `words[].level` is Russian 1..6; `suggested` is max level; selected-level extraction caps at `Languages.max_level/1` (6 for ru) (`word_list_validation.ex:46-77, 91-118`).
- Hard-coded 1..9 validators remain in `Web.Mobile.Params.parse_hsk_level/1` (`params.ex:39-45`) and community `@valid_levels` (`community_controller.ex:123`); Russian changeset enforces 1..6 later (`custom_stories/request.ex:145-157`).

### 2.3 Reading / stress fields

- There is **no separate stress/reading field**. Russian reading is carried in existing `pinyin` (dictionary entries, sentences, tokens) with acute accent U+0301 and `ё`, e.g. `я́`, `Э́то мой дом.`, `до́м`.
- `languages/russian.ex:63-65` exposes `reading_aid: true`, `reading_aid_label: "Stress marks"`, `reading_aid_modes: ~w(off smart full)` (Chinese `reading_aid_label: "Pinyin"`).
- Settings wire field is still `pinyinMode` with values `off|smart|full`; `toneColors` remains in the 13-key settings object although Russian has no tone colors (`mobile_json.ex:116-132`). Web UI uses `@language_features[:reading_aid_label]` for the label (`settings_live.ex:452-455`).
- Uncommitted Russian validator requires stress marks on multisyllabic words (`validator/russian.ex:296-307, 644-654`), and tokenizer now preserves dictionary headword pinyin vs inflected form pinyin (`tokenizer/russian.ex` diff; `pipeline.ex` token export `dictionary_pinyin`).

### 2.4 Audio / cover keys and media

- Chinese keys: `seed/...`; Russian keys: `ru/seed/...` (`languages.ex`/`languages/russian.ex:106-116` `storage_prefix: "ru/seed"`; `seed_assets.ex:92-98`).
- Dictionary word clip key algorithm is unchanged except prefix: `<prefix>/audio/words/<first 24 lowercase hex of sha256(simplified <> <<0>> <> to_string(pinyin))>.mp3` (`content/word_audio.ex:47-64`). With `current_language() == "ru"`, `ContentIds.word_audio_key/2` returns `ru/seed/audio/words/...` (`content_ids.ex:188-195`); `MobileJSON.dictionary_entry` now calls it (uncommitted `mobile_json.ex:135-143, 158-168`). `ru1-4` manifest `word_audio` confirms e.g. `{"simplified":"я","pinyin":"я́","audio_url":"ru/seed/audio/words/62653ddfeb4d3a53320e2709.mp3"}`.
- `coverUrl` is absolute `{base}/api/v1/media/{coverKey}` where base is `MOBILE_PUBLIC_BASE_URL` or request-derived/Endpoint URL (`mobile_json.ex:529-591`). `media_url` does not escape slashes.
- Media serving:
  - Public prefix whitelist: `"seed/..."` and `"ru/seed/..."` (`media_controller.ex:100-102`).
  - Other keys public only if referenced by a published story cover/chapter/sentence audio or a dictionary entry `audio_url` (`media_controller.ex:103-134`).
  - Local storage serves via `send_file` with Range/HEAD/416; production R2 redirects GET to presigned URL; HEAD uses metadata (`media_controller.ex:136-303`).
  - Cache-Control: immutable 1 year for `seed/`; `ru/seed/` currently gets `public, max-age=300` (`media_controller.ex:31-32, 329-330`). **This is an incomplete parity detail for Russian seed keys.**
- Media manifest:
  - `?language=zh` → scan `priv/static/uploads/seed` keys `seed/...`; `?language=ru` → scan `priv/static/uploads/ru/seed` keys `ru/seed/...`.
  - Overrides: app env `:mobile_media_manifest_root` (zh) and `:mobile_media_manifest_root_ru` (ru) (`media_manifest.ex:44-59`).
  - Cache is per-language + root; version digest as above. `warm/0` currently only warms `"zh"` (`media_manifest.ex:35-42`); ru manifest builds lazily on first request.

### 2.5 Settings, sync, backup shapes / versioning

- **Settings wire shape** (`mobile_json.ex:115-132`) has exactly 13 keys:
  `pinyinMode, showEnglish, toneColors, theme, fontSize, playbackSpeed, autoScroll, continuousReading, flashcardMode, shadowReading, shadowPauseSeconds, repeatSentence, repeatPauseSeconds`.
  Defaults: `pinyinMode:"smart"`, `showEnglish:false`, `toneColors:true`, `theme:"light"`, `fontSize:"medium"`, `playbackSpeed:1.0`, `autoScroll:true`, `continuousReading:true`, `flashcardMode:"read"`, `shadowReading:false`, `shadowPauseSeconds:3.0`, `repeatSentence:false`, `repeatPauseSeconds:3.0` (`settings/user_settings.ex:27-46`; `docs/MOBILE_API.md:1342-1358`; `me_controller_test.exs:13-51` asserts this exact map).
- **`default_language` exists server-side** in `user_settings` (`schema` field default `"zh"`, allowed `zh|ru`; migration `20261228233133:31-33`; `settings/user_settings.ex:32,53,127`) and is used by web onboarding/login/settings routes (`welcome_controller.ex:27-39,60-69`; `user_auth.ex:172-186`; `settings_live.ex:50-80`; tests `language_onboarding_test.exs`, `language_switching_test.exs:97-144`). It is **not** present in mobile `/me` settings JSON, not accepted by `POST /sync` settings (`sync.ex:179-207`), and not in `docs/MOBILE_API.md` settings table. Mobile reading mode is represented only by `pinyinMode`; there is no `readingMode`/`readingAid`/stress-mode field.
- **Sync GET/POST** (`docs/MOBILE_API.md:588-677`; `mobile_json.ex:394-452`; `sync.ex:40-96`):
  - GET `{revision, settings, wordProgress[], categories[], storyProgress[], listeningMisses[], votes[]}`.
  - POST request `{baseRevision?, settings?, wordProgress?, categories?, storyProgress?, listeningMisses?}`; response `{revision, applied, serverState}` where `serverState` is same shape as GET.
  - `revision`: durable monotonically increasing **per-user** integer (`sync_revision.ex:37-83`), lazily seeded from row timestamps; `baseRevision` must be an integer > 0 equal to current revision to authorize destructive listening-miss deletion; `baseRevision:0` is unauthorized (`sync.ex:50-52`; doc `docs/MOBILE_API.md:628-631`). No sync schema-version field.
  - `wordProgress`: rows filtered to current language (`mobile_json.ex:403-411`), IDs are mobile dictionary IDs; fields `dictionaryEntryId,status,dueAt,intervalDays,easeFactor,reps,lapses,knownStreak,lastReviewedAt,categoryId,referenceSentenceId,updatedAt`.
  - `storyProgress`: filtered by story language; fields `storyId,chapterId,sentenceId,percentComplete,completedAt,lastReadAt,updatedAt`.
  - `listeningMisses`: filtered by story language; fields `sentenceId,missCount,lastScore,lastMissedAt`; seed sentence IDs only in current language. Omitted/null `listeningMisses` is a no-op; explicit `[]` only clears when destructive authorized (`sync.ex:104-155, 544-575`; tests `sync_controller_test.exs`).
  - `categories`: global per user, fields `{id,name,createdAt}`; not language-scoped.
  - `votes`: list of custom story IDs for the user across all languages (not language-filtered) (`mobile_json.ex:454-464`).
- **Listening clear watermark / tombstones**:
  - New per-user/per-language global clear watermark `user_listening_clear_watermarks(user_id, language_code default "zh", cleared_at, timestamps)` unique `[user_id, language_code]` (`migration 20261229144645:4-14`; `listening_clear_watermark.ex:11-25`).
  - `SyncRevision.listening_cleared_at(user_id, language \\ "zh")` and `put_listening_cleared_at(user_id, language, cleared_at)` upsert that table (`sync_revision.ex:85-118`).
  - Destructive listening snapshot only deletes misses whose story `language_code == current_language`; an empty snapshot sets the watermark only for current language (`sync.ex:544-575, 640-670`). Effective cutoff per sentence is `max(language global watermark, per-sentence tombstone)` (`sync.ex:616-632`). Legacy `user_sync_revisions.listening_cleared_at` column (`migration 20261224023447:8`) still exists in schema (`sync_revision.ex:25`) but is no longer read/written by these functions; no backfill migration.
- **Backup** (`backup.ex`; `docs/DEPLOYMENT.md:137-140`):
  - Whole-database SQLite snapshot via `VACUUM INTO`, uploaded to `backups/db/language_app_<ISO timestamp with :/. replaced by ->.sqlite` (`backup.ex:32-39, 61-79`). No language field/version field; includes all language rows/tables (including new watermarks) when schema migrated. Uncommitted change opens DB with `mode: [:readwrite]` (`backup.ex:65`); `test/language_app/backup_test.exs:6` "run creates a WAL-safe SQLite snapshot and uploads committed database contents" verifies snapshot contains committed writer rows. Restore is operator/manual whole-file replacement (docs).
  - Russian seed media/DB sync on boot is separate from backup: `Release.sync_all` runs zh always and ru when packaged data/DB rows exist (`release.ex:275-316, 318-340`), importing `priv/data/ru/words.json`/`priv/repo/seed_data/ru/stories.json` (`release.ex:237-266, 392-411`), and `sync_seed_assets` uploads/link ru under `ru/seed` when root exists (`release.ex:75-117, 374-379`). This is server-side seed parity, not a mobile API change.

### 2.6 Error / status compatibility (unchanged)

- Error envelope `{"error":{"code","message","fields"?}}`; 422 `validation_error` with string-keyed `fields`; 401 `unauthorized`; 404 `not_found`; 429 `rate_limited` + `Retry-After`; 503 codes (`assessment_unavailable`, `grader_unavailable`, `practice_unavailable`, `media_unavailable`, `listening_unavailable`). Rate limits mirror web (auth 5/3 register, 10/5 login per IP/username; listening grade 30/5min; practice per provider config). See `mobile_json.ex:29-100`; `auth_controller.ex:18-23, 130-161`; `listening_controller.ex:25-27, 186-191`.

---

## 3. New DB tables / columns / migrations and mobile-visible semantics

### 3.1 `20261228233133_add_language_support.exs` (committed in `c09fc9fd`)

Exact changes (`priv/repo/migrations/20261228233133_add_language_support.exs`):

- `stories.language_code` string not null default `"zh"`; indexes `[:language_code]`, `[:language_code, :hsk_level]`, `[:language_code, :status]` (lines 5-11).
- `dictionary_entries.language_code` string not null default `"zh"`; drops old unique `[:simplified, :pinyin]`, adds unique `[:language_code, :simplified, :pinyin]` named `dictionary_entries_language_simplified_pinyin_index`, index `[:language_code, :hsk_level]` (lines 13-23).
- `custom_story_requests.language_code` string not null default `"zh"`, index (lines 25-29).
- `user_settings.default_language` string not null default `"zh"` (lines 31-33).
- `tokens.lemma` string nullable (line 36) — internal Russian lemma storage; **not emitted in mobile token JSON**.
- New table `dictionary_forms`: `language_code` default `"ru"`, `dictionary_entry_id` FK delete_all not null, `surface` not null, `normalized` not null, `reading`, `stress_index` integer, timestamps; indexes on `dictionary_entry_id` and unique `[:language_code, :normalized, :dictionary_entry_id]` named `dictionary_forms_language_normalized_entry_index` (lines 39-57).
- Mobile-visible semantics: all mobile catalog/dictionary/community/custom/queries are language-scoped by these columns; `ContentIds`/`CatalogCache`/`MediaManifest` filter by `language_code`; Russian content is isolated from Chinese. Existing rows default to `zh`, preserving Chinese behavior. `dictionary_forms` and `tokens.lemma` are used by Russian tokenizer/word-list validation, not exposed directly in mobile JSON.

### 3.2 `20261229144645_create_user_listening_clear_watermarks.exs` (uncommitted, untracked)

```sql
create table(:user_listening_clear_watermarks) do
  add :user_id, references(:users, on_delete: :delete_all), null: false
  add :language_code, :string, null: false, default: "zh"
  add :cleared_at, :utc_datetime, null: false
  timestamps(type: :utc_datetime)
end
create unique_index(:user_listening_clear_watermarks, [:user_id, :language_code])
```

- Model: `lib/language_app/mobile_api/listening_clear_watermark.ex` (`schema "user_listening_clear_watermarks"`, fields `user_id`, `language_code` default `"zh"`, `cleared_at`, changeset requires all + unique constraint).
- Mobile-visible semantics:
  - Empty `listeningMisses: []` in `POST /api/v1/sync?language=ru` with current `baseRevision` deletes only Russian-story misses and upserts `cleared_at` for `(user, "ru")`; it no longer affects Chinese misses (`sync.ex:544-670`; moduledoc in `listening_clear_watermark.ex:2-5`).
  - A stale or replayed Russian sync cannot restore misses before the Russian watermark; Chinese watermark is independent. Per-sentence tombstones (`user_listening_miss_tombstones`, migration `20261224023448`) still apply in addition via max cutoff.
  - Existing user's prior global `user_sync_revisions.listening_cleared_at` (migration `20261224023447`) is not copied into this table and the old column is unused; see gaps §5.

### 3.3 Existing tables whose semantics changed for mobile

- `user_listening_misses` rows are global per user/sentence, but mobile API GET/POST and counts filter them through sentence→chapter→story `language_code`; same sentence IDs cannot collide across languages because IDs are per-language mobile namespace (seed sentence IDs map to different DB rows per language).
- `user_story_progress` rows are keyed by story; mobile GET filters by story language, POST resolves mobile story IDs in current language for seed stories.
- `user_word_progress` rows are keyed by dictionary entry; mobile GET filters by dictionary entry language; POST resolves mobile dictionary IDs in current language.
- `custom_story_requests` language column filters `GET /custom/requests`; creation sets it from request language; story generation/verification uses request language. Mobile response still omits `language_code`.

---

## 4. Language feature capability flags and API gating/rejection

Flags live in the language modules and are **not exposed by any mobile JSON endpoint** (no `/features`, `/languages`, `/me` feature map, or catalog field). Source:

`lib/language_app/languages/chinese.ex:63-80`:

```elixir
%{code: "zh", label: "Chinese", locale: "zh-CN",
  reading_aid: true, reading_aid_label: "Pinyin", reading_aid_modes: ~w(off smart full),
  tones: true, tone_colors: true, tone_guesser: true, number_games: true,
  listening_game: true, custom_stories: true, car_mode: true, assessment: true}
```

`lib/language_app/languages/russian.ex:58-75`:

```elixir
%{code: "ru", label: "Russian", locale: "ru-RU",
  reading_aid: true, reading_aid_label: "Stress marks", reading_aid_modes: ~w(off smart full),
  tones: false, tone_colors: false, tone_guesser: false, number_games: false,
  listening_game: false, custom_stories: true, car_mode: true, assessment: false}
```

Where gates exist:

- **Practice assessment**: `GET /api/v1/practice/config` computes `Practice.assessment_enabled?() and Languages.feature?(language, :assessment)`; Russian returns `{"enabled":false}` (`practice_controller.ex:63-73`; test `language_test.exs:24-34`). `POST /api/v1/practice/assess` calls `ensure_enabled/0` after validating kind/target/audio and returns 503 `assessment_unavailable` for Russian (`practice_controller.ex:79-99, 232-240`). Web practice routes/links also hide/gate via features.
- **Listening game**: Russian feature flag is `listening_game: false`, **but mobile `POST /listening/grade` and `GET /listening/misses` do not check this flag**. They work for Russian with Russian content and grader; only web/sidebar feature links are hidden (`language_switching_test.exs:165-179`). This is an inconsistency/gap to flag for mobile parity (the mobile app should decide whether Russian listening game UI is hidden despite API support, or server should gate it).
- **Custom stories**: `custom_stories: true` for both languages, so no API rejection. Russian-specific constraints instead: `Request.validate_level_range` enforces 1..6, word-list parsing/validation uses Russian regex/dictionary, default voice is Russian. But `Request.validate_voice` calls `Speech.valid_voice?(voice)` with `language = nil`, which accepts ANY known zh/ru voice (`custom_stories/request.ex:159-176`; `speech.ex:142-154`), so a Russian request can submit a Chinese voice; `GET /custom/options` does return only Russian voices. Controller `parse_hsk_level` allows 1..9 before changeset rejects >6.
- **Chinese-only features** (`tones`, `tone_colors`, `tone_guesser`, `number_games`): no mobile endpoints; settings still has `toneColors` boolean and accepts true/false for Russian (`mobile_json.ex:120`, `sync.ex:183`). Web omits tone controls/links when false (`settings_live.ex:490`, `language_switching_test.exs:165-179`). `reading_aid` true for both, with different label only; mobile uses `pinyinMode` for both.
- **Unknown language rejection**: `MobileLanguage` returns 422 `validation_error` + `fields.language` before controllers run (`mobile_language.ex:22-33`). Internal `Languages.get!/1` raises for unsupported, so controllers rely on the plug.
- **Media namespace**: no feature gate; `ru/seed/...` public prefix in `MediaController`; release sync includes ru when packaged; `MediaManifest` accepts ru.
- **Speech voices** (`languages/russian.ex:78-92`): Russian default `ru-RU-SvetlanaNeural`, female `Svetlana/Dariya`, male `Dmitry`, locale `ru-RU`; Chinese default `zh-CN-XiaoxiaoNeural`, locale `zh-CN`. `GET /custom/options` returns the active language's voice list (`speech.ex:211-219`; `custom_story_controller.ex:21-24`).

---

## 5. Server changes NOT yet present (gaps / required for mobile parity)

Evidence-based list of gaps or inconsistencies in the reference mobile API:

1. **`default_language` not exposed/accepted by mobile API.** DB/schema/web support exists (`user_settings.default_language`, onboarding/login/settings), but `MobileJSON.settings/1` emits only 13 keys (`mobile_json.ex:115-132`), `Sync.valid_settings_attrs/1` omits it (`sync.ex:179-207`), and `docs/MOBILE_API.md:1342-1358` omits it. Mobile cannot read/persist the user's preferred study language via `/me` or `/sync`; if mobile parity requires server-persisted language choice, add `defaultLanguage` (camelCase) to `/me` settings, sync validation/response, and docs. Also mobile register creates no settings row/default language explicitly (DB default `"zh"` when settings row is later created).
2. **No mobile capability/feature endpoint or `language` metadata.** `Languages.features/1` is server/web-only. Mobile must hardcode zh vs ru flags/level ranges/labels (or add e.g. a feature map to `/me`/`/catalog`/language config if allowed). In particular Russian `listening_game: false` is not enforced by `/listening/*`, while `assessment: false` is enforced by `/practice/*`.
3. **Listening game inconsistency.** Feature flag says Russian listening game disabled, but `POST /listening/grade` and `GET /listening/misses` accept Russian and return Russian levels/IDs. Also `docs/MOBILE_API.md` §3.6 is Chinese-only: says non-Chinese answers capped at 90 and `missed_counts` keys 1..9; Russian implementation returns 1..6 keys and caps non-Cyrillic answers at 90 (Cyrillic can score 100). Need align product decision, docs, and mobile handling.
4. **Russian media caching / warmup**: `MediaController.cache_control/1` only treats `"seed/"` prefix as immutable; `ru/seed/...` returns `public, max-age=300` instead of immutable (`media_controller.ex:329-330`). `MediaManifest.warm/0` only warms `"zh"` (`media_manifest.ex:35-42`); first Russian manifest request may do the full scan (subject to readiness/shared seed sync). If parity requires immutable Russian seed media and fast manifest startup, extend both.
5. **Listening clear watermark migration has no legacy backfill / no tests.** New table `user_listening_clear_watermarks` does not migrate old `user_sync_revisions.listening_cleared_at` into per-language rows; old column is left unused (`sync_revision.ex:25`). Users with an existing global clear watermark may lose that cutoff (tombstones still protect individually tombstoned sentences). No tests reference `ListeningClearWatermark` or `listening_cleared_at` for `language=ru`; current sync tests are zh-only. Add backfill (`zh` from legacy column) if legacy deployments matter and add ru isolation tests.
6. **Sync revision is per-user, not per-language.** `user_sync_revisions.revision` is one integer for all languages (`sync_revision.ex:37-83`); `baseRevision` authorization for destructive listening snapshots is shared across zh/ru. Concurrent local-first snapshots for both languages can invalidate each other's base revision (safe but causes missed destructive sync) and `votes`/`categories` returned in `GET /sync` are not language-filtered (`mobile_json.ex:413-464`). Consider per-language revision or document client requirement to send latest global revision per language.
7. **Cross-language access checks missing in several handlers**:
   - `GET /custom/requests/:id` checks ownership only, not `language` (`custom_story_controller.ex:113-135`).
   - `POST /community/stories/:id/upvote` decodes any custom story ID; no language check (`community_controller.ex:92-121`).
   - `POST /practice/assess` sentence target checks published/non-custom but not `story.language_code == current_language` (`practice_controller.ex:154-170`), unlike listening grade (`listening_controller.ex:134-151`). Custom offset sentence IDs could cross language if supplied.
   - `CustomStories.Request.validate_voice` validates against all languages (`request.ex:159-176`); a Russian request can select a Chinese voice.
8. **Hard-coded Chinese level bounds**: `Web.Mobile.Params.parse_hsk_level/1` 1..9 (`params.ex:39-45`), community `level_param` 1..9 (`community_controller.ex:123`), while Russian is 1..6. Custom create eventually rejects 7–9 via changeset, but community `?level=7..9` is treated as valid (empty result) rather than invalid/422; mobile should not rely on >6 for ru. `Response` currently doesn't include level labels (`A1..C2`), so mobile must map `hskLevel` 1..6 to CEFR labels locally.
9. **Russian seed data incomplete for some stories**: 4 of 23 Russian seed stories (`ru1-1`, `ru1-2`, `ru1-3`, `ru2-1`) have `cover_image_url:null` and null audio fields in `priv/repo/seed_data/ru/stories.json`, while 19 stories have `ru/seed/covers` and audio; 278 word clips for 317 dictionary entries. Mobile must tolerate null `coverKey`/`coverUrl`/`audioKey` and missing word audio; alternatively regenerate/attach media server-side. Not an API schema break, but a parity/data completeness issue.
10. **No `language` field in response payloads** (`Story`, `CustomStoryRequest`, dictionary entries, sync state). Mobile must keep language in local state/query; if a client caches community/request objects and switches language, objects lack an embedded language tag. Could be additive only if needed.
11. **Media endpoint ignores `language` query** despite docs saying all endpoints accept it; keys alone determine namespace. `GET /api/v1/media/*key?language=xx` returns 200/404 rather than 422. Usually harmless; document or enforce if contract tests expect uniform validation.
12. **Docs drift**: `docs/MOBILE_API.md:106-108` only mentions assessment disabled for Russian; §2.3/§3.6/§4.1/§B still describe Chinese-only field semantics, 13 settings, 1..9 levels. No Russian section for catalog/dictionary/community/listening/sync/media manifest examples beyond the one paragraph.

---

## 6. Concrete file / line references + key tests

### 6.1 Reference files (paths relative to `/Users/nathan/coding/language_app/language_app`)

- Language registry / features / level schemes:
  - `lib/language_app/languages.ex:55-168` (`all/default/get/normalize/features/levels/code_or_default`)
  - `lib/language_app/languages/chinese.ex:1-116` (levels 1..9, features 63-80, data 100-116)
  - `lib/language_app/languages/russian.ex:1-116` (levels 1..6, labels 17-56, features 58-75, speech 78-92, data 96-116)
- Migrations / schemas:
  - `priv/repo/migrations/20261228233133_add_language_support.exs:1-58`
  - `priv/repo/migrations/20261229144645_create_user_listening_clear_watermarks.exs:1-14`
  - `priv/repo/migrations/20261224023447_create_user_sync_revisions.exs:5-13` (legacy `listening_cleared_at`)
  - `priv/repo/migrations/20261224023448_create_user_listening_miss_tombstones.exs:4-14`
  - `lib/language_app/mobile_api/listening_clear_watermark.ex:1-26`
  - `lib/language_app/settings/user_settings.ex:27-142` (`defaults`, schema, allowed `default_language`, validation)
  - `lib/language_app/library/story.ex:38, 139-148`; `sentence.ex:23-64`; `token.ex:22-59`; `vocabulary/dictionary_entry.ex:24-68`; `custom_stories/request.ex:98-143, 145-176`
- Mobile plumbing / routes / serializers:
  - `lib/language_app_web/router.ex:21-50` (pipelines), `116-140` (public story session), `177-221` (`/zh`, `/ru` routes), `258-311` (mobile routes/catch-all)
  - `lib/language_app_web/plugs/mobile_language.ex:1-41`
  - `lib/language_app_web/plugs/mobile_cors.ex:21-39`; `fetch_mobile_user.ex:16-60`
  - `lib/language_app_web/mobile_json.ex:115-132` (13 settings), `134-190` (dictionary entry/audioKey), `196-268` (story/tree/token), `274-332` (community/custom request), `343-452` (progress/sync state), `529-591` (media URL)
  - `lib/language_app_web/controllers/mobile/catalog_controller.ex:12-78`
  - `lib/language_app_web/controllers/mobile/community_controller.ex:23-149`
  - `lib/language_app_web/controllers/mobile/custom_story_controller.ex:17-50, 89-191`
  - `lib/language_app_web/controllers/mobile/listening_controller.ex:29-191`
  - `lib/language_app_web/controllers/mobile/practice_controller.ex:63-121, 147-170, 232-240`
  - `lib/language_app_web/controllers/mobile/sync_controller.ex:14-43`
  - `lib/language_app_web/controllers/mobile/me_controller.ex:11-21`; `auth_controller.ex:25-128`; `params.ex:39-45`
- Mobile API internals:
  - `lib/language_app/mobile_api/content_ids.ex:55-88` (language scope/paths), `98-107` (reset), `188-195` (word audio prefix), `340-481` (offsets), `511-557` (per-language cache), `665-774` (dictionary/manifest load), `776-934` (DB maps)
  - `lib/language_app/mobile_api/catalog_cache.ex:24-174, 185-274`
  - `lib/language_app/mobile_api/media_manifest.ex:15-99, 146-156`
  - `lib/language_app/mobile_api/sync.ex:104-155` (payload validation), `179-207` (settings whitelist), `544-670` (listening snapshot/language), `672-720` (miss attrs)
  - `lib/language_app/mobile_api/sync_revision.ex:37-118` (revision + per-language watermark)
  - `lib/language_app/mobile_api/word_list_validation.ex:14-58, 91-148`
  - `lib/language_app/library/listening_misses.ex:44-183, 185-289`
  - `lib/language_app/custom_stories.ex:138-207, 321-387, 483-560, 852-865, 1018-1036`
  - `lib/language_app/custom_stories/word_pool.ex:29-30, 40-146`
  - `lib/language_app/content/listening_grader.ex:85-125`
  - `lib/language_app/content/speech.ex:110-219`
  - `lib/language_app/content/word_audio.ex:47-64, 219-287`
  - `lib/language_app/content/seed_assets.ex:92-98`
  - `lib/language_app/release.ex:75-117, 237-316, 374-411`
  - `lib/language_app/backup.ex:32-79`
  - `lib/language_app_web/controllers/mobile/media_controller.ex:100-134, 329-330`
- Docs:
  - `docs/MOBILE_API.md:106-108` (language param), `145-181` (casing), `187-214` (endpoint summary), `290-347` (catalog/dictionary/media manifest), `502-535` (listening Chinese assumptions), `588-677` (sync), `703-787` (ID algorithms/translation), `1342-1358` (settings table)
  - `docs/CONTENT.md:114-122` (Russian 317 entries / 23 stories / 69 chapters / 367 sentences, ru/seed namespace, assessment disabled)
  - `docs/DEPLOYMENT.md:137-140` (backup/restore; ru media sync)
- Web language behavior (`language_hook` / router / session):
  - `lib/language_app_web/language_hook.ex:20-101` (`:require_language`, `:from_session` now assigns `session_language_code`, `:default_language`, `:set_language`)
  - `lib/language_app_web/router.ex:67-74` (`/welcome`), `116-140` (public sessions; `/stories/:id` moved to `:public_story` without `require_language`), `177-221` (`/zh`/`/ru` literal prefixes with `PutLanguageSession`)
  - `lib/language_app_web/plugs/put_language_session.ex:8-12`
  - `lib/language_app_web/language_helpers.ex:12-115` (`/ru` prefix; zh unprefixed)
  - `lib/language_app_web/controllers/welcome_controller.ex:20-69` (session `language_code` + signed-in `default_language`)
  - `lib/language_app_web/user_auth.ex:172-192` (login restores persisted `default_language` into session; logout keeps device session language)
  - `lib/language_app_web/live/settings_live.ex:50-80, 235, 351-405, 452-490` (language cards, `default_language` persistence, reading-aid label from features)

### 6.2 Key tests asserting the contract

- `test/language_app_web/controllers/mobile/language_test.exs`:
  - `"dictionary defaults to Chinese and supports Russian via language param"` (lines 6-22): zh default; `?language=ru` contains `я`/`я́`, excludes `你`; `?language=xx` → 422 `error.fields.language`.
  - `"practice config is disabled for Russian and Chinese keeps provider availability"` (24-34): ru `enabled:false`, zh boolean.
  - `"Russian media manifest lists ru/seed keys separately"` (36-58): `ru/seed/audio/a.mp3`, version 16-hex.
  - `"community levels for Russian return CEFR levels 1..6"` (60-73).
- `test/language_app/languages_test.exs`:
  - `"registry exposes Chinese and Russian with defaults"` (7-19), `"level schemes and labels"` (21-32), `"feature capabilities"` (34-42: ru tones/tone_guesser/number_games/assessment false, reading_aid true), `"data paths and speech configs"` (44-54: ru paths/storage prefix/default voice).
- `test/language_app/content/russian_content_test.exs`:
  - `"imports Russian dictionary and resolves inflected forms"` (18-33)
  - `"Russian prompt pack and validator accept a Russian story"` (35-54)
  - `"pipeline generate_draft uses the Russian validator and prompt pack"` (56-81)
  - `"Russian speech config, SSML locale, and word audio key"` (83-93)
  - `"Russian seed manifest restores with language scoping and is idempotent"` (95-154)
  - `"Russian listening grading allows Cyrillic 100s and caps non-Cyrillic answers at 90"` (156-170)
  - `"Russian custom story request validates levels 1..6 and accepts A1 defaults"` (172-199)
  - `"Russian full pipeline stores ru/seed assets and restores generated tokens by lemma"` (201-263)
  - `"Russian tokenizer handles hyphenated words and common inflected forms"` (265-273)
  - `"Russian validator tolerates a small number of unknown or slightly out-of-level words"` (275+)
  - Note: uncommitted diff only replaces inline `FakeRussianDeepSeek` with `test/support/fake_russian_deepseek.ex`; no new assertions.
- `test/language_app/backup_test.exs`: `"run creates a WAL-safe SQLite snapshot and uploads committed database contents"` (line 6) — uncommitted; verifies `VACUUM INTO` snapshot contains a committed table row.
- `test/language_app_web/controllers/mobile/me_controller_test.exs`: `"returns user + default settings without writing a settings row"` (13-52) — asserts exact 13-key settings map (no `defaultLanguage`).
- `test/language_app_web/controllers/mobile/sync_controller_test.exs` (all zh default; no `?language=ru` tests):
  - `"returns full state in mobile shapes with translated IDs and no settings write"` (63+)
  - `"round-trips settings, categories, word/story progress, and listening misses"` (312+)
  - `"replaces listening misses as an authoritative snapshot and preserves absent word/story rows"` (612+)
  - `"explicit empty snapshot clears only with a current non-legacy baseRevision"` (848+)
  - `"stale snapshots cannot restore cleared misses, revert newer grades, or delete newer state"` (936+)
  - `"omitted or null listeningMisses preserves existing misses"` (825+)
  - `"timestamp-less listening misses are rejected and cannot restore after clear-all"` (1276+)
  - `"retains client updatedAt for LWW checks and serialization on word/story progress"` (1126+)
  - Revision tests `"revision is stable across reads and increases after updates"` (246+), `"revision stays monotonic after clearing all listening misses and repeated GET is stable"` (1000+).
- `test/language_app_web/controllers/mobile/contract_parity_test.exs`: whole Chinese contract (`"health, ping, auth lifecycle..."` 175, catalog/media 259, sync 321, community/custom 345, listening 422, practice 466).
- `test/language_app_web/controllers/mobile/custom_story_controller_test.exs`: options/voices (27), word-list validation (60-190), create/credits/terms (192-547), list limit (556-604), show (612+). All zh voices (`@voice "zh-CN-XiaoxiaoNeural"`); no Russian tests.
- `test/language_app_web/controllers/mobile/listening_controller_test.exs`: grade/misses behavior (58-513); no Russian/language tests.
- `test/language_app_web/controllers/mobile/media_controller_test.exs`: seed public/cache/HEAD/Range/416/traversal/dictionary audio/published custom/draft rejection (37-280); no `ru/seed` test.
- `test/language_app_web/controllers/mobile/media_manifest_test.exs`: manifest cache/version/readiness/ETag; no Russian HTTP test beyond `language_test`.
- `test/language_app_web/live/language_switching_test.exs`: switch routes/URLs (40), Russian reader rejects cross-language story ID (70), unknown path 404 (80), Russian-only feature redirect (84), signed-in `default_language` redirects `/`→`/ru` (97), attribution (108), settings cards persist `default_language` (117), session language update (135), no language toggle in library (151), Russian feature links omitted (165), CEFR A1 labels (181).
- `test/language_app_web/live/language_onboarding_test.exs`: first-run `/welcome` redirect/render (7,16), choose Russian/session survives reload (39), choose Chinese (62), invalid choice (76), signed-in persists `default_language` (89), login restores account language (104), logout keeps device language (119).
- `test/language_app/settings_test.exs:249-262`: `default_language` defaults `"zh"`, accepts `"ru"`, rejects `"fr"`.

### 6.3 Test coverage gaps observed

- No tests for per-language `user_listening_clear_watermarks` or Russian sync snapshots (`test/.../sync_controller_test.exs` only uses default zh; grep for `ListeningClearWatermark`/`listening_cleared_at` in `test/` returns none).
- No mobile controller tests for `?language=ru` on catalog/story payloads, listening grade/misses, sync scoping, custom validate/create/list, community stories/liked/upvote, or `GET /api/v1/media/ru/seed/...` behavior. Only `language_test.exs` covers dictionary/practice-config/media-manifest model/community-levels.
- No test for `ru/seed/` media cache-control or `MediaManifest.warm` ru behavior.
- No test for `defaultLanguage` in `/me`/sync because it is not implemented.
