# BornFluent API mock

Local reference/dev mock for the BornFluent mobile API contract in
[`docs/MOBILE_API_PLAN.md`](../docs/MOBILE_API_PLAN.md) sections 2–8.

It is a zero-dependency Node 24 ESM server (`node:http` only) that serves the bundled
content files and writes mutable state (accounts, tokens, votes, custom requests, listening
misses, sync state) to `api-mock/data/store.json` (gitignored).

## Run

```bash
cd api-mock
npm start
```

Defaults:

- `HOST=0.0.0.0`
- `PORT=8787`
- Base URL: `http://localhost:8787`
- API base: `http://localhost:8787/api/v1`

Environment variables:

| Variable | Default | Meaning |
|---|---|---|
| `HOST` | `0.0.0.0` | Listen address |
| `PORT` | `8787` | Listen port |
| `PERSIST` | on | Set `PERSIST=0` for an in-memory store (no reads/writes) |
| `DATA_FILE` | `api-mock/data/store.json` | Store path override |

Health checks:

- `GET http://localhost:8787/health` → `{"status":"ok"}`
- `GET http://localhost:8787/ping` → `{"status":"ok","version":"0.1.0"}`

## Mobile app connectivity

- **Android emulator**: `http://10.0.2.2:8787` (the emulator's alias for host loopback).
- **iOS simulator**: `http://localhost:8787`.
- **Web / dev browser**: `http://localhost:8787` (CORS allows `http://localhost:*`,
  `https://localhost`, `http://127.0.0.1:*`, and `capacitor://localhost`).
- **Physical device on LAN**: `http://<your-machine-lan-ip>:8787` (the server binds
  `0.0.0.0`; CORS falls back to `*` for other origins).

## Seeded accounts and demo data

Idempotently seeded on startup (existing rows are preserved):

| Username | Password | Notes |
|---|---|---|
| `learner` | `password1234` | Fresh account: 150 credits, no terms accepted, default settings (read lazily, not persisted by `GET /me`) |
| `learner_active` | `password1234` | 150 credits, terms accepted, non-default settings (`pinyinMode: "full"`, `showEnglish: true`, `theme: "warm"`, `fontSize: "large"`, `playbackSpeed: 1.25`, `flashcardMode: "both"`, `shadowReading: true`, `shadowPauseSeconds: 5`, etc.) |
| `demo` | `password1234` | 150 credits, terms accepted, DEFAULT settings (`theme: "dark"` etc.), seeded vocabulary + story progress like `learner_active` |

API `user` objects use the mobile shape:
`{id, username, credits, termsAcceptedAt, createdAt}`.

`learner_active` and `demo` also have seeded server-side sync state (revision `0`)
available from `GET /api/v1/sync`:

- Word progress resolved from `dictionary.json`: `谢谢` known, `我们` learning (due now/past),
  `今天` needs_practice (due now/past), `学校` known, `朋友` learning after a good review
  (`reps: 1`, due in the future), `老师` saved.
- Story progress resolved from `catalog.json`: story `1` in progress 35% at chapter 101 /
  sentence 101001; story `2` completed 100% at chapter 201 / sentence 201011 with
  `completedAt` set.
- Empty `categories`, `listeningMisses`, and `votes` arrays (votes are populated from real
  community upvotes and listening misses from graded answers).

Also seeded:

- Community stories **9001** (from catalog story 1, author `demo_writer`) and **9002**
  (from catalog story 2, author `learner_active`); their chapters keep the original
  seed audio keys. Baseline upvotes come from synthetic voters so the toggle counts are
  non-zero without attributing votes to the seeded accounts.
- One published custom story request for `learner_active`: title `我的周末`, kind
  `word_list`, HSK level 2, `storyId: 9001`.

## What is mocked

All endpoints from the contract under `/api/v1`:

- **Auth**: `POST /auth/register`, `POST /auth/login`, `DELETE /auth/session`, `GET /me`.
  Opaque 32-byte base64url tokens, 30-day expiry, only SHA-256 token hashes persisted.
  Usernames are 3–30 lowercase `[a-z0-9_]`, passwords at least 8 characters.
- **Catalog/media**: `GET /catalog`, `GET /dictionary` (both with `ETag` / `If-None-Match`
  → `304`), `GET /media-manifest` (lazy scan of `content/seed`, cached in memory),
  `GET|HEAD /media/*key` streaming from `content/seed` after stripping the leading
  `seed/`, with `Range`/`206`/`416`, `Accept-Ranges`, and immutable cache headers.
  Path traversal and non-`seed/` keys return JSON 404 envelopes.
- **Sync**: `GET /sync` (Bearer required; returns seeded hydration state for `demo` and
  `learner_active`) and `POST /sync` merging/upserting word/story/category/listening/vote
  state with last-write-wins per record using `updatedAt`, settings updates, and a
  monotonically increasing server revision; both return the full sync state shape.
- **Community**: `GET /community/stories?level=`, `GET /community/liked?level=`,
  `POST /community/stories/:id/upvote`, `GET /community/levels`. Story payloads use the
  nested shape from the plan: `{story, author_username, word_list, upvotes_count,
  upvoted, created_at}`.
- **Custom stories**: `GET /custom/options`, `POST /custom/word-list/validate` (greedy
  longest-match over dictionary simplified forms; recognized/unrecognized/hint),
  `POST /custom/requests` (auth + terms + credits reserved = `max_story_tokens`; created
  requests stay `processing`), `GET /custom/requests?limit=`, `GET /custom/requests/:id`.
- **Listening**: `POST /listening/grade` (deterministic local grader: exact Chinese = 100,
  exact pinyin with/without tones/digits = 85, exact or all-significant-words English = 82,
  otherwise token overlap 0–79; pass ≥ 80) and `GET /listening/misses`.
- **Practice**: `GET /practice/config` → `{enabled:false}`; `POST /practice/assess` is
  bearer-authenticated multipart and validates `kind`, `target_id`, and `audio` (≤ 8 MB)
  before returning `503 {"error":{"code":"assessment_unavailable",...}}`.
  `GET /practice/attempts/:id` returns a JSON `404` (`attempt_not_found`) because
  assessment is disabled and no attempts can be created.

Errors always use `{"error":{"code","message","fields?"}}`. JSON bodies are limited to
1 MB; multipart practice uploads allow the 8 MB audio plus form overhead and reject
oversized audio with `422`.

## Local decisions / plan ambiguities

- **Community payload shape**: implemented the plan's nested
  `{story: Story, author_username, word_list, upvotes_count, upvoted, created_at}` shape
  literally.
- **Word-list validation**: splits input on whitespace/punctuation, recognizes exact
  dictionary headwords or phrases fully tokenizable by greedy longest-match, and reports
  non-recognized tokens in `unrecognized`. `hsk_level_hint` includes `suggested` (max HSK
  level of recognized words) and `words: [{word, level}]`; when a selected `hsk_level` is
  supplied it also includes the above-level words and a message.
- **Practice disabled behavior**: `GET /practice/attempts/:id` returns `404`
  `attempt_not_found` (the alternative allowed by the brief) rather than `503`; valid
  `POST /practice/assess` requests still validate auth/fields first and then return
  `503 assessment_unavailable`.
- **Rate limits**: the plan's section 1 login/register rate limits are not enforced by
  this local dev mock (sections 2–8 only); this keeps automated server-driven tests and
  repeated local logins from hitting 429s.
- **Custom request lifecycle**: created requests are persisted with status `processing`
  and never auto-published; the seeded `我的周末` request is already `published`.

## Language-scoped behavior

All `/api/v1` routes accept `language=zh|ru|es|fr` (aliases such as `fr-FR`, `french`, `français` are accepted; unknown/duplicate values return 422). Chinese remains the default; Russian, Spanish, and French serve their own bundled catalogs, dictionaries, media manifests (`ru/seed/...`, `es/seed/...`, `fr/seed/...`), community entries, custom voices/options, word-list validation, listening grading/misses, and language-scoped sync state. French uses the six CEFR levels 1..6 (A1..C2), French number/word matching, and the `fr-FR-DeniseNeural` default voice.

## Tests

```bash
cd api-mock
npm test
```

Uses `node:test` + `fetch` against a server started on an ephemeral port with
`PERSIST=0`, covering auth, `GET /me`, catalog/dictionary ETag/304, media full/Range/416/
traversal, manifest, community upvote toggle, custom validation/create/credits, listening
grading/misses, practice config/assess/auth errors, sync, and temp-file persistence.
