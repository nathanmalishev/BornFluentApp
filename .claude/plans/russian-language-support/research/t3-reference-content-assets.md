# T3 — Reference Russian Content/Data/Assets Inventory, Schema & Licensing

Research date: 2026-12-30
Reference root: `/Users/nathan/coding/language_app/language_app`
Target root: `/Users/nathan/coding/language_device`

Read-only research. Only this evidence file was written in the target repo.

## Headline numbers

| Item | Value |
|---|---:|
| Russian dictionary entries (`words.json`) | **317** |
| Dictionary headwords by CEFR | A1=143, A2=122, B1=52 (**no B2/C1/C2 entries**) |
| Inflected surface forms in `words.json` | **2,135** (2,114 unique after normalization) |
| Russian stories in manifest | **23** (levels 1–6: 7/4/3/3/3/3) |
| Stories with complete audio/covers/timings/cast/word audio | **19** (`ru1-4`…`ru6-3`, all levels 1–6) |
| Text-only curated fixture stories (no cover/audio/timings/cast) | **4** (`ru1-1`, `ru1-2`, `ru1-3`, `ru2-1`) |
| Chapters / sentences / tokens (all 23) | **69 / 367 / 3,495** |
| Chapters / sentences / tokens (19 asset-backed) | **57 / 319 / 3,295** |
| RU seed assets on disk | **992 files, 30,510,212 bytes = 29.10 MiB** |
| RU covers | 19 SVG, 171,284 bytes (167 KiB) |
| RU story audio | 695 MP3, 27,190,944 bytes (25.93 MiB) |
| RU word audio | 278 MP3, 3,147,984 bytes (3.00 MiB) |
| `words.json` size | 124,369 bytes (pretty JSON) |
| `stories.json` size | 2,303,384 bytes (pretty JSON) |
| `ATTRIBUTION.md` size | 4,373 bytes |

**Important correction to the task premise:** the reference manifest has **23** Russian stories, not 19. Exactly **19** have audio/covers/timings/word audio and **4** are older text-only curated fixtures. All 19 asset-backed stories are complete; there are no missing referenced files. Details in §2–§3.

---

## 1. Dictionary data — `priv/data/ru/words.json`

Source: `/Users/nathan/coding/language_app/language_app/priv/data/ru/words.json`
(124,369 bytes; pretty-printed JSON array; 317 objects; 0 duplicates by `(simplified, pinyin)`; `RussianImport.prepare/1` reports 317 unique, 0 duplicate keys, 0 extra rows).

### 1.1 Record schema

Every one of the 317 records has exactly these 8 keys:

```json
{
  "simplified": "я",
  "traditional": null,
  "pinyin": "я́",
  "definitions": ["I"],
  "hsk_level": 1,
  "pos": "pronoun",
  "frequency_rank": 1,
  "forms": ["я", "меня", "мне", "мной", "мною"]
}
```

| Field | Type | Semantics / constraints in this dataset |
|---|---|---|
| `simplified` | string | Russian headword / expression in Cyrillic. Pipe mapped into legacy Chinese column name. 2 multiword entries (`до свидания`, `потому что`); all others single Cyrillic word; no Latin/Han. |
| `traditional` | `null` | Always `null` for all 317 entries. |
| `pinyin` | string | Stress-marked Russian reading. Acute is combining U+0301 placed after the stressed vowel (e.g. `я` = `я` + U+0301); `ё` is used where standard (5 words). All strings NFC. This maps into the legacy Chinese `pinyin` column and the mobile `DictionaryEntry.pinyin` field. |
| `definitions` | string[] | 1–3 concise English glosses, most common first. 202 entries have 1, 108 have 2, 7 have 3. |
| `hsk_level` | int 1..6 | CEFR mapping: `1=A1, 2=A2, 3=B1, 4=B2, 5=C1, 6=C2`. **Dataset only contains 1–3** (no B2–C2 dictionary entries). |
| `pos` | string | 11 values: noun 115, verb 82, adverb 41, adjective 28, pronoun 18, preposition 13, conjunction 6, numeral 5, particle 4, interjection 4, phrase 1. |
| `frequency_rank` | int | Dense contiguous ranks **1..317** (lower = more common); no nulls. |
| `forms` | string[] | Inflected surface forms (strings only; no `{surface, reading}` objects in this dataset). **2,135 total**, max 22 (`давать`), average 6.7; headword is present in every entry's forms (317/317). Forms are **unaccented** (0 with U+0301; 109 contain `ё`; e.g. `все`, `всё`). Normalized duplicates exist: 2 case-variant duplicates and 6 within-entry duplicates after `trim/lowercase/ё→е` (`нем`, `нее`, `все`, `свое`, plus `пустой`/`другой` patterns), yielding 2,114 unique normalized surfaces. 2 forms contain a space; 1 form is hyphenated. |

### 1.2 Stress / `ё` encoding

- 309/317 headword readings contain U+0301 combining acute accent after the stressed vowel.
- 5/317 use `ё` as the stress carrier (no acute in those strings): `ребёнок`, `тёплый`, `ещё`, `весёлый`, `лёгкий`.
- 3/317 have no stress mark because they are single-consonant prepositions: `в`, `с`, `к`.
- The Elixir validator rule (`Validator.Russian.missing_stress_marks?/1`): for every Cyrillic word run with **more than one vowel**, the reading must contain U+0301 **or** `ё`/`Ё`. Single-vowel / consonant-only words pass without a mark.
- Lookup normalization (`Tokenizer.Russian.normalize_form/1`): `trim` → `downcase` → replace `ё` → `е`. Display/reading preserves `ё` and combining accents. Do **not** strip U+0301 when displaying readings or comparing dictionary pinyin exactly for IDs.
- Import normalizes form surfaces with the same function; headword/forms key in DB: entries unique on `(language_code, simplified, pinyin)`, forms unique on `(language_code, normalized, dictionary_entry_id)`.

### 1.3 Auxiliary files and importer behavior

- `priv/data/ru/ATTRIBUTION.md` (4,373 bytes): starter fixture provenance + production licensing/attribution requirements. See §5.
- `lib/language_app/content/russian_import.ex`: idempotent importer; maps records to `dictionary_entries` with `language_code: "ru"`, upserts forms into `dictionary_forms`. Deterministic merge for duplicate `(simplified, pinyin)` keys: min level, min frequency rank, ordered definition union, first non-empty traditional/pos, forms union by normalized surface. `verify/1` checks all keys and per-level counts.
- `mix content.import_russian [--file path] [--no-verify] [--batch-size N]` exposes the importer and prints the attribution summary/path.
- `scripts/ru_morphology.py` (56 lines, optional `pymorphy3` MIT) is an **offline-only** helper: reads `words.json`, emits `{"simplified", "forms": [...]}` per headword from pymorphy3 lexemes. It is not used at runtime; the shipped `forms` arrays already cover the runtime tokenizer.

### 1.4 Field subset mobile actually needs

For the bundled mobile dictionary (`app/public/content/ru/dictionary.json`), mirror the existing Chinese shape plus Russian-specific needs:

```ts
interface RussianDictionaryEntry {
  id: number;                 // 1-based index in words.json (per-language namespace)
  simplified: string;         // Cyrillic headword
  traditional: null;
  pinyin: string;             // stress-marked reading (display)
  definitions: string[];      // 1-3 English glosses
  hskLevel: 1 | 2 | 3;        // CEFR int (UI should label A1/A2/B1, not HSK)
  pos: string | null;
  frequencyRank: number;
  audioKey: string | null;    // full key `ru/seed/audio/words/<hash>.mp3` or null
}
```

- `forms` are **not** required for rendering pre-tokenized stories; keep them only in a separate lookup artifact for client-side tokenization/word-list validation (see §4). If they are embedded into dictionary entries for convenience, 2,135 strings add little to the 68 KB compact dictionary, but a normalized map is cleaner.
- Mobile must use language-scoped dictionary IDs; reference `MobileAPI.ContentIds` uses 1-based index in `words.json` for RU (first occurrence of `{simplified, pinyin}`) and offsets custom entries by `1_000_000`. IDs collide with Chinese IDs (Chinese = 1..11,008); do not mix dictionaries in one index without a language key.

### 1.5 Word-audio key derivation and coverage

Reference key function (`Content.WordAudio.key/3`):

```
sha256(simplified <> "\0" <> pinyin)  → lowercase hex → first 24 chars
key = "ru/seed/audio/words/<24hex>.mp3"
file = priv/static/uploads/ru/seed/audio/words/<24hex>.mp3
```

`javascript` equivalent used by target `scripts/build-content.mjs`:

```js
crypto.createHash('sha256')
  .update(Buffer.concat([Buffer.from(simplified, 'utf8'), Buffer.from([0]), Buffer.from(pinyin || '', 'utf8')]))
  .digest('hex').slice(0, 24)
```

Observed coverage (exact):

- **278 files** on disk, total **3,147,984 bytes**; sizes 11,232–13,248 bytes (238 files are exactly 11,232 bytes; 48 kbps / 24 kHz / mono MP3, ~1.87 s typical).
- **276 unique `word_audio` pairs** referenced across the 19 asset-backed stories, all files present:
  - 272 pairs match current `words.json` `(simplified, pinyin)` exactly.
  - 4 words (`на`, `звать`, `о`, `у`) appear twice in manifests: with the stressed `words.json` pinyin (`на́`, `зва́ть`, `о́`, `у́`) **and** an extra unstressed variant (`на`, `звать`, `о`, `у`); both hash files exist. The unstressed variants are redundant for the dictionary (but tokens use the stressed `dictionary_pinyin`).
- **2 additional orphan files** match `words.json` hashes for entries not referenced in any story `word_audio`: `интересный` (`c0f47652cd22c90334d60c6b.mp3`) and `оставить` (`eea4e454ed545607f77f4216.mp3`).
- Therefore **274/317 words have a clip**; **43 words have no clip** (`мало`, `два`, `три`, `четыре`, `пять`, `пожалуйста`, `сестра`, `врач`, `машина`, `вода`, `плохой`, `ехать`, `сын`, `дочь`, `телефон`, `компьютер`, `игра`, `песня`, `фильм`, `мясо`, `рыба`, `сахар`, `соль`, `яйцо`, `обед`, `ужин`, `картофель`, `весёлый`, `лёгкий`, `отдыхать`, `петь`, `танцевать`, `праздник`, `новость`, `культура`, `причина`, `природа`, `здоровье`, `впечатление`, `выбирать`, `сложный`, `особенно`, `измениться`).
- **Build-script gotcha:** if RU mobile `audioKey` is derived only by hashing `(simplified, pinyin)` from `words.json`, it works for 274 entries (272 manifest-referenced + 2 orphans) but misses the 4 unstressed-variant files; the dictionary entries for `на/звать/о/у` still have stressed-hash files, so hashing the stressed `words.json` pinyin is correct and yields 274 audio keys. Do **not** expect all 317 entries to have audio. Also reference `WordAudio.link_seed_audio!/1` only links entries whose hash-file exists (274); manifest `word_audio` restoration for the 4 unstressed pairs is a no-op on exact `{simplified,pinyin}` lookup.
- Recommendation for parity: ship the **274 existing clips** (optionally include the 2 orphan files so all 274 are usable, drop the 4 redundant unstressed duplicates), set `audioKey: null` for the 43 missing words, and optionally regenerate those 43 later with `mix content.generate_word_audio --language ru --all` (requires Azure keys).

---

## 2. Story manifest — `priv/repo/seed_data/ru/stories.json`

Source: `priv/repo/seed_data/ru/stories.json` (2,303,384 bytes, pretty JSON, schema_version 1, language `ru`).

### 2.1 Top-level schema

```json
{
  "schema_version": 1,
  "language": "ru",
  "generator": "curated starter fixture",
  "generated_at": "2026-12-29T08:26:52Z",
  "attribution": "Curated Russian starter fixture; production data should use CC BY-SA OpenRussian/Wiktionary + permissive frequency lists (see priv/data/ru/ATTRIBUTION.md).",
  "story_count": 23,
  "stories_by_level": { "1": 7, "2": 4, "3": 3, "4": 3, "5": 3, "6": 3 },
  "stories": [ /* 23 story objects */ ]
}
```

Note: `stories_by_level` keys are **strings**; it includes levels 4–6 even though `words.json` has no B2–C2 dictionary entries.

### 2.2 Story-level schema

All 23 stories share these keys:

`slug`, `language` (`"ru"`), `hsk_level` (1–6 = CEFR), `title_zh` (**Russian title** — legacy field name), `title_en` (English title), `description` (English), `cover_image_url` (`ru/seed/covers/<slug>.svg` or `null`), `status` (`"published"` for all 23), `source` (`"seed"`), `published_at`, `cast`, `chapters`, `generation`, `verification`, `verification_notes`, `verification_status` (`"passed"` for all), `verified_at`.

19 asset-backed stories additionally have `word_audio: [{ "simplified", "pinyin", "audio_url" }]`. The 4 text-only stories omit `word_audio` and have `cover_image_url: null`, empty cast, and no audio fields.

`generation` for 19 stories: `model: "deepseek-flash"`, `prompt_version: "ru-story-gen-v1"`, `attempts` 1–4, `history[]`, `stats.total_tokens`. `verification`: `model: "deepseek-v4-pro"`, `prompt_version: "ru-story-verify-v1"`, `passed: true`, `score`, `issues: []`, `summary`. The 4 curated stories have `generation.model: "curated"`, `verification.model: "curated"`, `verification_notes: "Curated Russian starter fixture (offline seed); not provider-generated."`.

### 2.3 Cast schema (from `Content.Cast` and manifest)

For the 19 asset-backed stories, `cast` is:

```json
{
  "characters": ["мама", "папа"],
  "genders": { "narrator": "female", "мама": "female", "папа": "male" },
  "voices": {
    "narrator": "ru-RU-SvetlanaNeural",
    "мама": "ru-RU-DariyaNeural",
    "папа": "ru-RU-DmitryNeural"
  }
}
```

- `characters`: 1–3 Russian role nouns as **strings** in this manifest (Cast also accepts `{name, gender}` objects); `narrator` is implicit and never listed.
- `genders`: optional legacy-compatible map; present on all 19 asset-backed stories.
- `voices`: Russian Azure voice names: `ru-RU-SvetlanaNeural`, `ru-RU-DariyaNeural` (female), `ru-RU-DmitryNeural` (male). Some stories reuse a male voice for narrator + character (`ru2-4`, `ru3-3`, `ru6-1` etc.) — preserve values for parity.
- 4 text-only stories have `{"characters": [], "voices": {}}` and no `genders`.
- Valid speakers = `"narrator"` or a listed character; `Content.Cast` role lists are Chinese-only, so RU role gender must rely on explicit `genders` (present).

### 2.4 Chapters / sentences / tokens

Chapter keys (all 69 chapters):
`position` (0-based), `title_zh` (Russian chapter title), `title_en` (English), `audio_url` (`ru/seed/audio/<slug>/chapter-<n>.mp3` or `null`), `audio_duration_ms` (int or `null`), `sentences[]`.

Sentence keys (all 367 sentences):
`position` (0-based), `speaker` (`narrator` or cast character), `zh_text` (**Russian target text**), `pinyin` (**stress-marked Russian reading of the whole sentence, preserving punctuation**), `en_text` (English translation), `audio_url` (`ru/seed/audio/<slug>/chapter-<n>/sentence-<m>.mp3` or `null`), `english_audio_url` (`.../sentence-<m>-en.mp3` or `null`), `audio_start_ms`, `audio_end_ms` (offsets inside chapter MP3; `null` in text-only stories), `tokens[]`.

Token keys (all 3,495 tokens):
`position`, `surface` (original casing/punctuation-free), `lemma` (dictionary headword string or `null`), `pinyin` (stress-marked word reading; `""` when unknown), `dictionary_pinyin` (entry reading or `null`), `dictionary_simplified` (dictionary headword or `null`), `hsk_level` (1–6 or `null`), `char_start`, `char_end` (0-based **grapheme** offsets into `zh_text`, end exclusive), `start_ms`, `end_ms` (relative to the **sentence** clip; `null` in text-only stories).

Timing contract (from `docs/CONTENT.md` and verified in manifest):
- Sentence `audio_start_ms`/`audio_end_ms` are absolute offsets within the chapter MP3.
- Token `start_ms`/`end_ms` are relative to the sentence clip; chapter offset = `sentence.audio_start_ms + token.start_ms`.
- `chapter.audio_duration_ms` equals the last sentence's `audio_end_ms` for all 57 asset-backed chapters (verified 0 mismatches).
- All 3,295 tokens in the 19 asset-backed stories have non-null `start_ms`/`end_ms`; the 200 tokens in the 4 text-only stories are all null. All 319 asset-backed sentences have non-null `audio_start_ms`/`audio_end_ms`; all 57 chapters have non-null `audio_duration_ms`.
- Token `char_start`/`char_end` match `zh_text` grapheme substrings exactly (verified 0 mismatches across 3,495 tokens).

### 2.5 Counts by level / story

| Slug | CEFR level | Title (RU / EN) | Chapters | Sentences | Tokens | Audio/cover/timings/cast | Word-audio entries |
|---|---:|---|---:|---:|---:|---|---:|
| ru1-1 | 1 (A1) | Моя семья / My Family | 3 | 12 | 47 | no (text-only) | 0 |
| ru1-2 | 1 (A1) | Мой день / My Day | 3 | 12 | 49 | no (text-only) | 0 |
| ru1-3 | 1 (A1) | В школе / At School | 3 | 12 | 46 | no (text-only) | 0 |
| ru1-4 | 1 (A1) | Мой день / My Day | 3 | 15 | 61 | yes | 33 |
| ru1-5 | 1 (A1) | Утро в семье / Morning in the Family | 3 | 17 | 58 | yes | 38 |
| ru1-6 | 1 (A1) | Утро в семье / Morning in the Family | 3 | 18 | 81 | yes | 45 |
| ru1-7 | 1 (A1) | Утро в семье / Morning in the Family | 3 | 18 | 100 | yes | 39 |
| ru2-1 | 2 (A2) | Новый друг / A New Friend | 3 | 12 | 58 | no (text-only) | 0 |
| ru2-2 | 2 (A2) | Новый друг / A New Friend | 3 | 18 | 107 | yes | 49 |
| ru2-3 | 2 (A2) | Новый друг / A New Friend | 3 | 15 | 100 | yes | 53 |
| ru2-4 | 2 (A2) | Ключ в парке / The Key in the Park | 3 | 15 | 79 | yes | 42 |
| ru3-1 | 3 (B1) | Ключ от новой жизни / The Key to a New Life | 3 | 16 | 189 | yes | 87 |
| ru3-2 | 3 (B1) | Новая жизнь в Москве / A New Life in Moscow | 3 | 18 | 184 | yes | 94 |
| ru3-3 | 3 (B1) | Новый ключ / The New Key | 3 | 16 | 138 | yes | 71 |
| ru4-1 | 4 (B2) | Потерянный ключ / The Lost Key | 3 | 18 | 158 | yes | 52 |
| ru4-2 | 4 (B2) | Потерянный ключ / The Lost Key | 3 | 18 | 180 | yes | 73 |
| ru4-3 | 4 (B2) | Потерянный ключ / The Lost Key | 3 | 16 | 197 | yes | 86 |
| ru5-1 | 5 (C1) | Забытый ключ / The Forgotten Key | 3 | 18 | 280 | yes | 90 |
| ru5-2 | 5 (C1) | Тёплый вечер / A Warm Evening | 3 | 15 | 241 | yes | 95 |
| ru5-3 | 5 (C1) | Тихий вечер в старом доме / A Quiet Evening in the Old House | 3 | 18 | 247 | yes | 94 |
| ru6-1 | 6 (C2) | Тихий вечер в старом доме / A Quiet Evening in the Old House | 3 | 16 | 262 | yes | 103 |
| ru6-2 | 6 (C2) | Книга в старом кармане / The Book in the Old Pocket | 3 | 16 | 295 | yes | 112 |
| ru6-3 | 6 (C2) | Тетрадь бабушки / Grandmother's Notebook | 3 | 18 | 338 | yes | 97 |

Counting notes:
- 4 text-only stories = 4 × 3 chapters = 12 chapters, 48 sentences, 200 tokens. 19 asset-backed = 57 chapters, 319 sentences, 3,295 tokens. Totals 69 / 367 / 3,495.
- 23 stories all have `status: "published"` and `source: "seed"`; the mobile library would show 23 Russian items if restoring the manifest verbatim. The 4 text-only stories will need null-cover/no-audio handling (or be excluded/given generated assets — see recommendations).
- Titles repeat across slots/levels (`Мой день`, `Утро в семье`, `Новый друг`, `Потерянный ключ`, `Тихий вечер в старом доме`); identify by slug/ID, not title.
- **Token dictionary linkage:** 2,857 tokens have non-null `dictionary_simplified`; every one resolves exactly to a `words.json` entry by `(simplified, pinyin)` (0 mismatches; `hsk_level` matches headword throughout). 638 tokens have `dictionary_simplified: null`; 8 of those match a dictionary form via `normalize_form(surface)` (headwords `готовый`, `пойти`, `внимательный`), leaving **630 unresolved tokens** (442 unique surfaces: names such as `Анна`, `Иван`, `Антон`, and above-A1–B1 vocabulary by level: L1 8, L2 31, L3 71, L4 107, L5 199, L6 214). Unique headwords actually referenced by `dictionary_simplified`: **276**. If mapping via forms, +3 headwords (`готовый`, `пойти`, `внимательный`) → 279 of 317; 38 dictionary entries never appear in seed stories.
- 1 token has `lemma: "Антон"` with null dictionary fields (proper-name artifact).
- Sentence reading stress: all 319 asset-backed sentences contain U+0301. 47 of the 48 text-only sentences use **unstressed** readings (e.g. `Это мой дом.`); 4 asset-backed sentences (`ru4-1`, `ru4-2`, `ru5-1`, `ru5-3`) trip the deterministic stress heuristic because of the clitic phrase `не́ было` (stress on `не́`, unstressed `было`), not a real missing stress. Preserve readings as-is; don't run the strict validator on manifest restore for these fixtures.

### 2.6 Manifest → mobile catalog transform

Reference `MobileAPI.ContentIds` deterministic IDs (use the same to keep progress/sync IDs compatible):
- dictionary entry ID = 1-based index of first occurrence of `{simplified, pinyin}` in `words.json` (RU: 1..317).
- story ID = 1-based manifest index (1..23).
- chapter ID = `story_id * 100 + chapter_index + 1`.
- sentence ID = `chapter_id * 1000 + sentence_index + 1`.
- custom/community IDs use offsets `1_000_000` / `10_000_000` / `100_000_000`.

Target mobile catalog mapping (mirrors `scripts/build-content.mjs`):
- rename `hsk_level` → `hskLevel`; keep language metadata (`language: "ru"` recommended) and per-language file namespace.
- keep `zhText`/`pinyin`/`enText` property names for parity with existing mobile types, but document that for RU they contain Russian target/reading/English translation.
- preserve `audioKey` as the **full** key including prefix (`ru/seed/audio/...`); covers `coverKey` = `ru/seed/covers/<slug>.svg`, `coverUrl` = local bundled path (e.g. `/covers/ru/<slug>.svg`).
- tokens: map `dictionaryEntryId` by exact `(dictionary_simplified, dictionary_pinyin)` against `words.json` (**2,857** tokens, 0 missing); optionally fallback by normalized form (+8 tokens, 3 headwords) to reach **2,865** mapped / 630 null. Unknown tokens must keep `dictionaryEntryId: null`, `pinyin` as manifest value (`""` when unknown), and `hskLevel: null`.
- preserve timings; for the 4 text-only stories set missing audio keys to `null` and timings to `0` (matching build script's `?? 0`) so existing mobile audio code doesn't see `null` timings.
- estimated compact RU JSON outputs (from a real transform simulation, preserving field shape):
  - `app/public/content/ru/catalog.json`: **~737,449 bytes** (gzip ~110,695); 19-story-only variant ~693,052 bytes.
  - `app/public/content/ru/dictionary.json`: **~68,398 bytes** (gzip ~13,370).
  - optional `forms.json` lookup: **~41,999 bytes** as object map or **~46,227 bytes** as pair array (gzip ~8,224).
  - covers copy: 171,284 bytes (19 SVG).
  - Total JSON+covers ≈ **~1.0 MB** (vs Chinese 5.75 MB JSON + 1.4 MB covers).

---

## 3. Asset inventory, paths, completeness, and mobile bundling

### 3.1 Exact inventory by category

Root: `priv/static/uploads/ru/seed/`

| Category | Count | Bytes | MiB | Path convention |
|---|---:|---:|---:|---|
| Covers | 19 | 171,284 | 0.16 | `ru/seed/covers/<slug>.svg` → `priv/static/uploads/ru/seed/covers/<slug>.svg` |
| Chapter audio | 57 | 9,226,800 | 8.80 | `ru/seed/audio/<slug>/chapter-<n>.mp3` (n 1..3) |
| Sentence target audio | 319 | 9,226,800 | 8.80 | `ru/seed/audio/<slug>/chapter-<n>/sentence-<m>.mp3` (m 1-based) |
| Sentence English audio | 319 | 8,737,344 | 8.33 | `ru/seed/audio/<slug>/chapter-<n>/sentence-<m>-en.mp3` |
| Word audio | 278 | 3,147,984 | 3.00 | `ru/seed/audio/words/<24hex-sha256>.mp3` |
| **Total** | **992** | **30,510,212** | **29.10** | |

- File types: 973 MP3 + 19 SVG. No PNG/JPG/other images. No other JSON assets under uploads.
- All MP3s are 48 kbps / 24 kHz / mono MPEG-1 Layer III (Azure `audio-24khz-48kbitrate-mono-mp3` format). Word clips: 11,232–13,248 bytes (~1.87 s typical); sentence clips average 28,924 bytes (~4.8 s); English sentence clips average 27,390 bytes; chapter MP3s average 161,874 bytes.
- Largest file: `ru/seed/audio/ru6-3/chapter-3.mp3` = 291,744 bytes. Next largest: `ru6-1/chapter-3` 259,776; `ru6-3/chapter-2` 259,344; all assets are small (< 300 KB). No oversized assets.
- **Chapter audio is exact byte-for-byte concatenation of its sentence MP3s** (verified for all **57/57** chapters; e.g. `ru1-7/chapter-1.mp3` = concatenation of its 6 `sentence-*.mp3` files, 141,552 bytes; `ru6-3/chapter-3.mp3` = 291,744 bytes). Chapter `audio_duration_ms` equals the final sentence `audio_end_ms`. This means 8.80 MiB of chapter files are redundant bytes for mobile if the player can queue sentence clips; conversely it gives continuous chapter playback for free if kept.

### 3.2 Completeness / missing assets

Validated against the manifest:
- All 19 asset-backed stories have:
  - cover file present (19/19),
  - all 3 chapter audio files present (57/57),
  - all sentence target + English audio files present (319 + 319, 0 missing),
  - non-null chapter/sentence timings (all 57 chapters / 319 sentences),
  - non-null token timings for all 3,295 tokens.
- All `word_audio` references (276 unique pairs / 276 URLs) exist on disk.
- No missing referenced assets. 2 unreferenced-but-valid word files (`интересный`, `оставить`); 4 redundant unstressed-variant word files (`на`, `звать`, `о`, `у` appear in addition to stressed variants); 43/317 dictionary words have no word clip.
- The 4 text-only stories (`ru1-1`, `ru1-2`, `ru1-3`, `ru2-1`) have **no files at all**: `cover_image_url: null`, all chapter/sentence `audio_url` null, all timings null, no `word_audio`, empty cast. They are still published fixture content and their text/tokens are valid (with unstressed readings).
- Story audio directory tree has exactly 19 slug dirs (`ru1-4`…`ru6-3`); each has `chapter-{1,2,3}.mp3` plus `chapter-{1,2,3}/sentence-*.mp3` and `sentence-*-en.mp3`.

### 3.3 Existing Chinese packaging in `language_device` (comparison)

Current `language_device` strategy:

| Aspect | Chinese (`zh`) today | Russian (`ru`) target |
|---|---|---|
| Source in repo | `content/`: `stories.json` (~8.7 MB), `hsk_words.json` (~2.2 MB), `seed/` (234 MB = audio 232 MB + covers 1.4 MB) | propose `content/ru/`: `words.json` 124 KB, `stories.json` 2.30 MB, `ATTRIBUTION.md` 4 KB, `seed/` 29.1 MB |
| Bundled into app | `app/public/content/catalog.json` (2,980,225 bytes) + `dictionary.json` (2,769,517 bytes) + `app/public/covers/*.svg` (123 files, 1,225,645 bytes). No audio in `app/public`; `app/dist` 14 MB, Android `assets/public` 13 MB, iOS `public` 14 MB. Covers are duplicated from `content/seed/covers` to `app/public/covers`. | JSON ~0.81 MB + covers 0.17 MB = ~1 MB; audio optional 29.1 MB bundle (see below) |
| Build script | `scripts/build-content.mjs`: reads `content/*`, strips manifest metadata, assigns deterministic IDs, maps token dictionary IDs, derives word audio key by SHA-256 hash, checks file existence, copies covers to `app/public/covers`, writes `app/public/content/*.json`. | Extend/generalize for `ru/` (different hashes/prefixes, language field, CEFR values, missing audio handling). |
| Audio serving | `mediaUrl(key)` → `<apiBase>/api/v1/media/<key>`; dev `api-mock` serves from `content/seed` with range/HEAD; prod server `MediaController`/R2 supports `seed/...` and `ru/seed/...`. `api-mock` currently rejects non-`seed/` keys at `api-mock/src/app.mjs` (`!rawKey.startsWith('seed/')`). | Full keys `ru/seed/...` already valid in reference `MediaController` (`ensure_public_key("ru/seed/" <> _)`); dev mock must be extended if used. |
| Offline | `mediaStore.resolveMedia(key)` caches on native Filesystem (`Documents/media/<key>`) + IndexedDB index, or Cache Storage on web; `storyAudioKeys` includes chapter + sentence + english; vocab download iterates dictionary `audioKey`s (11,008). `mediaStore` accepts arbitrary keys containing slashes; `ru/seed/...` works unchanged for remote/offline downloads. Covers are local `app/public/covers`, not in media cache. | `ru/seed/...` keys fit existing `mediaStore`/`storyAudioKeys` unchanged; dictionary audio keys must be full `ru/seed/audio/words/...`. For true first-launch offline, add bundled-media branch to `resolveMedia` or pre-copy files. |
| Catalog/dictionary shape | Single global catalog/dictionary; TS types have no `language`; IDs 1..123 / 1..11,008; `DictionaryEntry` has `hskLevel`, `pos`, `frequencyRank`, `audioKey`. | Add per-language files/namespaces; RU `hskLevel` 1..3 (story levels up to 6), `traditional: null`, definitions 1–3 glosses, no `frequencyRank` gaps. |

### 3.4 Recommended Russian bundling / offline strategy

Two viable tiers; recommend **Tier A for guaranteed offline** because Russian assets are tiny compared to Chinese:

**Tier A (recommended for mobile offline/parity): bundle everything.**
1. Copy RU source into `content/ru/` (words, stories, attribution, full `seed/` tree).
2. Extend `scripts/build-content.mjs` (or add `scripts/build-content-ru.mjs`) to output:
   - `app/public/content/ru/catalog.json` (~0.70 MiB compact; 19 or 23 stories)
   - `app/public/content/ru/dictionary.json` (~67 KiB)
   - optional `app/public/content/ru/forms.json` (~41 KiB; §4)
   - copy 19 covers to `app/public/covers/ru/<slug>.svg` (~167 KiB)
   - copy MP3s to `app/public/media/ru/seed/...` (preserving `ru/seed` structure) **or** a language-specific asset dir mapped by key.
3. Size impact: JSON+covers ~1.0 MiB; full audio +29.1 MiB (or +20.3 MiB if chapter MP3s are omitted and the player queues sentence clips; 8.80 MiB chapter files are byte-concatenations of sentence clips). Even full bundle is ~29 MiB vs Chinese 234 MiB source / ~14 MiB current app shell → app `dist`/native public grows ~1 MB → ~30 MB (14 MB → ~44 MB uncompressed, less in store APK/IPA compression). Word audio alone is only 3.0 MiB; covers 0.17 MiB.
4. Make `mediaStore.resolveMedia` check a bundled local asset URL first (e.g. `/media/<key>` or Capacitor `capacitor://localhost/media/...`) before network/cache; keep existing cache path as fallback. For bundled covers, use `/covers/ru/...` or reuse `coverUrl`.
5. Bundle `ATTRIBUTION.md` and expose Russian attribution in `LegalPage.tsx` (§5).

**Tier B (server/R2 parity, minimum app size):**
- Bundle JSON+covers (~1 MB) like Chinese; keep audio in `content/ru/seed` for dev mock and sync to R2 (reference `Release.sync_all/1` already syncs `ru/seed` to R2 in background; production `MediaController` serves `ru/seed/...`; `MediaManifest.manifest("ru")` returns 992 keys).
- Extend `api-mock` to load `app/public/content/ru/*` and serve `ru/seed/...`; mobile offline mode downloads on demand via existing `mediaStore` (story audio total 25.93 MiB / word audio 3.0 MiB). This matches current Chinese behavior but does not work offline on first launch.
- If app-size-sensitive, Tier B + bundle word audio (3 MB) gives instant vocab audio offline while story audio downloads on demand.

Other recommendations:
- Preserve all `ru/seed/...` path strings exactly in catalog/dictionary/manifest so future regeneration/sync matches reference. Do not strip `ru/seed` prefix.
- Generate a deterministic RM media manifest for bundled/offline validation if needed (`ru/seed/_seed_assets_manifest.json` or a JSON list of 992 keys with bytes/sha256; reference `MediaManifest` computes same from root, 992 keys incl. covers). Note bundled audio means no need to download at runtime; still useful for cache validation.
- Address the 4 text-only stories explicitly: either (a) include them in catalog with `coverUrl: null`/`audioKey: null` and ensure UI handles missing cover/audio (parity with reference library, 23 stories), or (b) exclude them from the mobile RU catalog (19 stories) and document that 4 A1/A2 fixtures are reference-only. Do not silently generate audio; if full parity desired, regenerate assets for them in reference (`mix content.generate_stories --language ru --force` or equivalent) or accept text-only.
- Word audio gaps: ship 274 clips (`audioKey` null for 43 words) or regenerate missing 43 + normalize the 4 stress-variant duplicates in reference before copying.
- Keep audio format/keys compatible with `clipPlayer`/`PlayerProvider` (sentence clips preferred; chapter offsets fallback). Since chapter MP3 is concatenation, sentence-based playback can replace chapter file if removing duplicates, but keep `audioStartMs/audioEndMs` semantics (chapter offsets) unchanged for parity.

---

## 4. Russian morphology/tokenizer and TypeScript runtime implications

### 4.1 Elixir algorithm (`lib/language_app/content/tokenizer/russian.ex`)

- `normalize_form/1`: `String.trim` → `String.downcase` → `String.replace("ё", "е")`. Used for lookup keys and dictionary_forms uniqueness. Display values (`surface`, `simplified`, `pinyin`) are preserved.
- `cyrillic?/1`: `~r/^[\p{Cyrillic}Ёё]$/u`.
- `tokenize/2`:
  1. `String.graphemes(text)` to tuple (grapheme-indexed, not byte/code-point).
  2. Walk left to right; skip non-Cyrillic graphemes (spaces, punctuation, digits, Latin).
  3. On Cyrillic grapheme, `collect_word`: consume consecutive Cyrillic letters; allow internal `-` **only** when directly between Cyrillic letters (so `по-русски` is one token, leading/trailing hyphens break). No apostrophes.
  4. Look up normalized surface in index (`by_surface` = headwords + lemmas + `dictionary_forms`; forms override headwords via `Map.merge(forms, index.by_surface)`); fallback index by exact simplified for entries.
  5. Emit token even on miss: `surface`, `lemma: nil`, `pinyin: ""`, `dictionary_pinyin: nil`, `hsk_level: nil`, `dictionary_entry_id: nil`, `char_start/char_end` grapheme offsets.
  6. `char_start/char_end`: grapheme positions, end-exclusive; verified matches mobile `zh_text` substring logic.
- `load_index/1` loads `DictionaryEntry` where `language_code == "ru"` (optional `hsk_level <= level` filter); loads `dictionary_forms` rows joined to entries; form `reading` overrides entry pinyin if non-blank.
- `cyrillic_text?/1`: validates text contains only Cyrillic + punctuation/digits/spaces and at least one Cyrillic char.
- `Validator.Russian` uses the same tokenizer + `missing_stress_marks?/1`; tolerances default `max_out_of_level_tokens: 100`, `max_level_delta: 6`, `max_unknown_words: 100`, `max_missing_level_words: 50` (title/schema/chapter counts 3 chapters, 4–6 sentences each, min 2 tokens/sentence, min 24 tokens total). It also validates Cyrillic-only target, stress-marked reading, English translation, speakers/cast/genders, character usage.
- Offline morphology: `scripts/ru_morphology.py` uses `pymorphy3.MorphAnalyzer().parse(headword).lexeme` to emit surface forms; **not a runtime dependency**. Current words.json already ships curated forms (2,135).

### 4.2 Runtime implications for the TypeScript mobile app

- **Pre-tokenized catalog means no runtime tokenizer for reading.** If mobile only renders seed stories and opens dictionary entries via token `dictionaryEntryId`, the TS app does **not** need pymorphy3 or a stemmer; it only needs:
  - normalized form lookup table for: word-list validation/search, custom-story UI validation, any client-side tokenization/import, and resolving the 8 form-fallback tokens if desired;
  - display normalization helpers (lowercase/ё handling only for lookup; keep original for display).
- **Lookup artifact shape/size** (generated from `words.json`):
  - `forms.json` as object map `{ normalizedSurface: entryId }` from all forms + headwords: **2,114 entries**, ~41,999 bytes raw / ~8,224 bytes gzip; or as sorted pairs `[[normalized, entryId], ...]`: ~46,227 bytes raw. Generate it deterministically during build; do not ship full morphology data.
  - At runtime TS `Map<string, number>` built from that JSON; headword/lemma index maps headword → entry. To get entry metadata (pinyin, hskLevel, lemma), look up `dictionary.byId.get(id)`.
  - If wanting lemma display for forms, map to `entry.simplified` (reference tokenizer sets `lemma = entry.lemma || entry.simplified`; for RU entries there is no separate lemma field, so headword is lemma).
- **TS tokenizer port (if needed):**
  - Use `Array.from(text)` or `Intl.Segmenter('ru', { granularity: 'grapheme' })` for grapheme offsets; JS `String.length`/UTF-16 indices can differ when combining U+0301 appears, though `zh_text` target text in this manifest has 0 acute marks (only `ё` precomposed), so BMP Cyrillic is 1 code unit each. Still compute offsets on `Array.from` to match Elixir grapheme contract and test against manifest offsets.
  - Regex: `/^[\p{Script=Cyrillic}Ёё]$/u` for char test; collect runs with Cyrillic + internal hyphen; normalize with `.trim().toLowerCase().replace(/ё/g, 'е')` (for display preserve original).
  - On miss emit token with null entry/pinyin/level/lemma and empty string pinyin (match reference token shape).
  - `intl`/regex Unicode property escapes are supported in Hermes/modern WebView/Vite target es2020; no dependency needed.
- **Fallback strategy (recommended):**
  1. exact normalized surface lookup in `forms` map;
  2. if miss, normalized headword lookup;
  3. if miss, try `lemma`/known headword;
  4. if still miss, emit unknown token (`dictionaryEntryId: null`, keep surface, no pinyin/level) and allow it in word-list validation/report as unrecognized (mirrors reference `allow_unknown_words`/import behavior). Do **not** add ad-hoc stemming (would diverge from reference dictionary forms).
  5. For manifest token mapping at build time, prefer exact `(dictionary_simplified, dictionary_pinyin)`; fallback `dictionary_simplified`; optionally normalized form fallback (+8 tokens). Never invent dictionary IDs for the 630 unresolved tokens.
- **Manifest token mapping stats to preserve:** 2,857 exact mapped + 8 optional form fallback = 2,865; 630 null (unique 442). The 4 asset-backed stress-heuristic sentences (`не́ было`) and 47 unstressed text-only sentences do not require special runtime logic, just don't enforce validation on restored content.
- **CEFR vs HSK:** UI must label RU levels A1–C2; `hskLevel` field is reused as integer CEFR code (1–6). Words dictionary only covers A1–B1 (levels 1–3), while stories extend to C2; 630 unknown tokens largely reflect this gap. If mobile word lookup/vocab needs C2 vocabulary, dictionary needs production expansion (see licensing) or unknown tokens show no dictionary entry.

---

## 5. Licensing / attribution requirements that must appear in mobile app

### 5.1 Bundled starter dataset (current)

`priv/data/ru/ATTRIBUTION.md` states:
- `words.json` is an **original, curated starter vocabulary fixture** created for development/testing (hand-written headwords, stress marks, glosses, forms), **not** a bulk export of any dictionary/morphology/frequency corpus.
- **No third-party attribution is required to ship this starter file**, but "Keep this document with the fixture if it is distributed separately."
- It is intentionally small and not a production dictionary; supports offline seeding without network or Python morphology dependency.
- `stories.json` top-level attribution says: `Curated Russian starter fixture; production data should use CC BY-SA OpenRussian/Wiktionary + permissive frequency lists (see priv/data/ru/ATTRIBUTION.md).`
- Covers: deterministic SVG generated by reference `LanguageApp.Content.Cover` (no third-party art/image API); original generated art.
- Audio: 48 kbps mono MP3s match Azure AI Speech output format and cast voices `ru-RU-SvetlanaNeural` / `ru-RU-DariyaNeural` / `ru-RU-DmitryNeural`. Reference `/attribution` page says story/word audio is synthesized with Azure AI Speech under app operator's Azure account; story generation/verification uses DeepSeek. **No explicit audio license/attribution string exists in the repo**; record provider note in mobile Legal page (reference wording below) and confirm Azure/DeepSeek terms before redistribution. Docs claim "no paid-provider audio" for RU in `docs/CONTENT.md`, which conflicts with the 19 stories having `generation.model: deepseek-flash` and Azure-format audio — treat the manifest/audio as generated content and include the provider notice.

### 5.2 If/when production Russian dictionary data is substituted

`priv/data/ru/ATTRIBUTION.md` and reference attribution page require:
- Dictionary/morphology sources (suggested OpenRussian, Wiktionary, Kaikki): **CC BY-SA 4.0** (`https://creativecommons.org/licenses/by-sa/4.0/`). Must:
  1. credit upstream source, authors, publisher with link (e.g. "Russian dictionary data derived from Wiktionary / OpenRussian via Kaikki, licensed under CC BY-SA 4.0");
  2. include license link;
  3. **indicate changes** (filtered, reformatted JSON, stress normalized, glosses trimmed/deduped, forms attached, frequency ranks merged);
  4. **share-alike** for derivative dictionary data (`definitions`, `forms`, normalized morphology) under CC BY-SA 4.0 + make license available to recipients;
  5. do not imply endorsement.
- Frequency lists: Leipzig Corpora Collection **CC BY 4.0**, Leeds **CC BY 2.5**, DetCorpus **CC0**; attribution required for first two (credit + license link + changes/merge rule), recommended for CC0.
- Offline tooling: `pymorphy3`/`razdel`/`Natasha` (MIT; `pymorphy3` actually MIT per script docstring), RUAccent (MIT code) if used; avoid CC BY-NC/ND sources (UD Russian models, MeloLingua data) per `docs/CONTENT.md`.
- Reference `RussianImport.attribution_summary/0` and `attribution_path/0` expose the short summary/path; importer/mix task print it.

### 5.3 Required mobile changes

Reference attribution page `/attribution` (`lib/language_app_web/controllers/legal_html/attribution.html.heex`) already includes:
- Russian vocabulary/stories notice: starter dictionary is original curated fixture; production intends OpenRussian/Wiktionary/Kaikki CC BY-SA 4.0 + frequency lists + tooling MIT; full notices in `priv/data/ru/ATTRIBUTION.md`.
- Audio/generation notice: Azure AI Speech neural voices under operator's Azure account; DeepSeek for story generation/verification; see docs/CONTENT.md.
- License links: MIT, CC BY-SA 4.0, CC BY 4.0, CC BY 2.5, CC0.

Target `app/src/pages/LegalPage.tsx` currently only mentions Chinese/CC-CEDICT/HSK attribution (lines ~307–313) and has no Russian section, no audio notice, no license links. Must add:
1. Russian attribution section with the starter-fixture statement + production-source/license plan and a link/path to bundled `ATTRIBUTION.md` (ship `ATTRIBUTION.md` in app assets or render its contents in Legal/About; reference `docs/CONTENT.md` notes MVP notice lives in `priv/data/ru/ATTRIBUTION.md`, "make available in product before public launch").
2. If production data is later imported, the full CC BY-SA 4.0 credit/license link/changes/share-alike notice **and** frequency-list attribution; do not ship such data without it.
3. Audio/AI provider note (Azure AI Speech + DeepSeek) matching reference wording.
4. License links block (MIT, CC BY-SA 4.0, CC BY 4.0, CC BY 2.5, CC0).
5. Keep Chinese attribution section materially unchanged for parity.
6. Optional: include `ATTRIBUTION.md` in `app/public/content/ru/ATTRIBUTION.md` so it is bundled with the fixture and available offline (small 4.4 KB).

---

## 6. Concrete files to copy/transform/generate, scripts, and gotchas

### 6.1 Copy from reference (source-of-truth inputs)

| Source (reference) | Size | Target (suggested) | Notes |
|---|---:|---|---|
| `priv/data/ru/words.json` | 124,369 B | `content/ru/words.json` | 317 curated entries; keep pretty JSON or minify; source for dictionary + forms |
| `priv/data/ru/ATTRIBUTION.md` | 4,373 B | `content/ru/ATTRIBUTION.md` and `app/public/content/ru/ATTRIBUTION.md` | Keep with fixture; surface in Legal page |
| `priv/repo/seed_data/ru/stories.json` | 2,303,384 B | `content/ru/stories.json` | 23 stories, 69 chapters, 367 sentences, 3,495 tokens |
| `priv/static/uploads/ru/seed/covers/*.svg` | 19 files, 171,284 B | `content/ru/seed/covers/` (and built to `app/public/covers/ru/`) | preserve filenames `<slug>.svg` |
| `priv/static/uploads/ru/seed/audio/words/*.mp3` | 278 files, 3,147,984 B | `content/ru/seed/audio/words/` | optional: drop 4 redundant unstressed variants; keep/identify 2 orphans |
| `priv/static/uploads/ru/seed/audio/<slug>/**/*.mp3` | 19 dirs, 695 files, 27,190,944 B | `content/ru/seed/audio/<slug>/` | 57 chapter + 319 sentence + 319 sentence-en |

Total copy: 992 asset files + 3 data/meta files = ~30.6 MB.

### 6.2 Transform/generate in target

Create `scripts/build-content-ru.mjs` (or generalize `scripts/build-content.mjs` with a language argument):
1. Read `content/ru/words.json` → dedupe/order (317 unique), assign IDs 1..317; build `app/public/content/ru/dictionary.json` with camelCase fields (`simplified`, `traditional`, `pinyin`, `definitions`, `hskLevel`, `pos`, `frequencyRank`, `audioKey`), plus language metadata.
2. Compute audio key for each entry using SHA-256(`simplified + \0 + pinyin`) prefix 24 chars; set `audioKey = ru/seed/audio/words/<hash>.mp3` only when file exists (expected 274/317; for the 4 unstressed-variant words the stressed hash file exists). Optionally map via manifest `word_audio` first if you want to include alternate references; do not point at missing files.
3. Generate optional `app/public/content/ru/forms.json`: `{ normalizedSurface: entryId }` for all 2,135 forms + headwords normalized (`trim/lowercase/ё→е`) → 2,114 keys (~42 KB).
4. Read `content/ru/stories.json`:
   - map stories/chapters/sentences/tokens to mobile camelCase catalog shape (see §2.6);
   - deterministic IDs per reference (`story = 1..23`, `chapter = story*100 + idx + 1`, `sentence = chapter*1000 + idx + 1`);
   - map token `dictionaryEntryId` by exact `(dictionary_simplified, dictionary_pinyin)` (expected 2,857 mapped; optional normalized form fallback → 2,865; 630 null);
   - preserve all audio keys with full `ru/seed/...` prefix and all timings; map missing null timings to 0 for text-only stories (or keep null if mobile type updated);
   - set `language: "ru"` and `coverKey` / `coverUrl` (`ru/seed/covers/<slug>.svg` + local `/covers/ru/<slug>.svg` or `/covers/ru-<slug>.svg`).
5. Copy 19 covers to `app/public/covers/ru/` (or chosen local path). Optionally copy all audio MP3s to `app/public/media/ru/seed/` if using Tier A bundled offline audio; otherwise keep only `content/ru/seed` for dev mock/R2-style serving.
6. Print a verification summary asserting counts: 23/19 stories, 69/57 chapters, 367/319 sentences, 3495/3295 tokens, 317 dictionary entries, mapped tokens 2857, audio missing list 43, all referenced files exist.
7. Add optional `ru/seed/_seed_assets_manifest.json`/media key list (992 keys with bytes + sha256) if the mobile needs a bundled-media index; reference `MediaManifest.manifest("ru")` produces this on the server.

Expected output sizes (measured by simulation):
- `catalog.json` ~737 KB (23 stories) / ~693 KB (19 only); gzip ~111 KB.
- `dictionary.json` ~68 KB; gzip ~13 KB.
- `forms.json` ~42 KB; gzip ~8 KB.
- covers 171 KB; audio optionally 29.1 MiB (or 20.3 MiB without duplicate chapter MP3s).

### 6.3 Other integration touchpoints implied by content/assets

- `scripts/build-content.mjs` currently hardcodes Chinese paths (`content/stories.json`, `content/hsk_words.json`, `seed` prefix, `/covers/<slug>.svg`); `wordAudioKey` returns `seed/audio/words/...`. Generalize with language prefix (`ru/seed`), language-specific source filenames, and cover output dir.
- `api-mock/src/content.mjs` / `src/app.mjs`: currently only loads `app/public/content/{catalog,dictionary}.json` and `content/seed`, and rejects media keys not starting with `seed/`. If Tier B/server path is used in dev, extend for `content/ru` + `ru/seed` and `?language=ru`; also `/api/v1/media-manifest?language=ru` should return RU keys (reference server already does).
- Mobile types/catalog (`app/src/lib/types.ts`, `catalog.ts`, `store.tsx`): no `language` field/namespace today; adding RU catalog/dictionary requires separate language-scoped indexes or a composite namespaced loader; dictionary IDs (RU 1..317) collide with Chinese 1..11,008. Reference `MobileAPI.ContentIds` isolates per-language IDs; progress/sync should be language-scoped (T1/T4).
- Mobile `mediaStore.ts`: already accepts arbitrary `ru/seed/...` keys for remote/cache; add bundled-local resolution branch if Tier A audio is under `app/public/media`. `storyAudioKeys` will include chapter+sentence+english keys; for RU this would cache both the 8.8MB chapter files and sentence clips if downloaded via Tier B; consider deduping or accepting 2x story audio.
- Mobile `LegalPage.tsx`: add RU attribution + audio/AI notice + license links (§5.3). Reference legal text can be copied from `attribution.html.heex`.
- `app/public/content` Chinese catalog/dictionary remain untouched; keep zh contracts byte-identical. Do not overwrite Chinese `catalog.json`/`dictionary.json`; use `ru/` subdir.

### 6.4 Reference scripts/tasks/tests (for provenance/regeneration)

- `scripts/ru_morphology.py` — optional offline `pymorphy3` form generator (not runtime). Already reflected in shipped `forms`.
- `scripts/azure_tts_timing.py` — Azure TTS + WordBoundary timings used by content pipeline; `scripts/README_AZURE_TTS.md` documents format/flow. Required to regenerate RU audio/timings (needs `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION`).
- `lib/mix/tasks/content.import_russian.ex` — `mix content.import_russian`.
- `lib/mix/tasks/content.generate_stories.ex` — supports `--language ru` (levels 1–6 default); `SeedGenerator` uses `RussianImport`, RU prompts/validator/tokenizer, `ru/seed` prefix, slug prefix `ru`.
- `lib/mix/tasks/content.generate_word_audio.ex` — supports `--language ru`, default prefix from `Languages.data("ru").storage_prefix` = `ru/seed`; can fill 43 missing word clips.
- `lib/mix/tasks/content.publish.ex`, `content.import_authored` etc. support `--language ru` where relevant.
- `priv/repo/seeds.exs` — imports RU dictionary and restores RU manifest only if files exist; calls `WordAudio.link_seed_audio!(root: SeedAssets.default_root("ru"), prefix: "ru/seed")`.
- `lib/language_app/release.ex` — `sync/1` language `ru` uses `repo/seed_data/ru/stories.json` + `data/ru/words.json`; `sync_all/1` includes RU when packaged; `sync_seed_assets/0` syncs `ru/seed` and links RU word audio.
- `lib/language_app/content/seed_assets.ex` — `default_root("ru")` → `priv/static/uploads/ru/seed`; keys prefixed `ru/seed`; `SeedManifest.default_path("ru")` → `priv/repo/seed_data/ru/stories.json`.
- `lib/language_app/mobile_api/media_manifest.ex` — `manifest("ru")` scans `ru/seed` with key prefix `ru/seed`; reference `MediaController` allows `ru/seed/*` public; `CatalogController` language param. `MobileAPI.ContentIds` RU dictionary/manifest paths and ID rules.
- Tests/specs: `test/language_app/content/russian_content_test.exs`, `test/language_app/content/russian_import_test.exs`, `test/support/fake_russian_deepseek.ex`, `test/language_app/mobile_api/content_ids_test.exs`; `docs/CONTENT.md` §6, `docs/MOBILE_API.md` (language param, §media), `docs/DEPLOYMENT.md` (RU media in R2).
- `lib/language_app/content/prompts/russian.ex` — RU prompt pack/versions `ru-story-gen-v1`, `ru-story-authored-v1`, `ru-story-verify-v1`, `ru-word-lookup-v1`, `ru-listening-grade-v1`; CEFR level guidance 1–6. `validator/russian.ex`, `tokenizer/russian.ex`, `languages/russian.ex` (`features` flags: tones/tone_guesser/listening_game/number_games/assessment false; reading_aid true; custom_stories/car_mode true).

### 6.5 Gotchas checklist

- [ ] 23 vs 19 stories: don't assume 19 total; decide inclusion of 4 text-only fixtures and handle `coverUrl: null`, `audioKey: null`, zero timings.
- [ ] Dictionary only A1–B1 (1–3); stories through C2; 630 tokens have no dictionary entry, 638 null `dictionary_simplified` (8 form-resolvable). Preserve nulls or resolve via forms; don't assign fake IDs.
- [ ] Stress marks use U+0301; `ё` encodes stress in 5 words; 3 consonant prepositions unmarked. Normalize `ё→е` + lowercase for lookup, preserve display; don't strip stress when matching dictionary pinyin or building word audio hashes.
- [ ] Word audio mapping: 43/317 entries have no clip; 4 words have redundant unstressed-variant files in addition to stressed files; 2 extra orphan clips match dictionary hashes. Use hash-from-words (274 keys) or manifest mapping; never emit keys to nonexistent files.
- [ ] Chapter MP3 == exact concat of sentence MP3s (all 57); 8.8 MiB duplicate if bundling both; sentence offsets/token timings contract must remain intact.
- [ ] All asset keys are `ru/seed/...` full strings; existing `mediaStore`/`mediaUrl` support them, but `api-mock` currently only permits `seed/...` and Chinese files; if bundling locally add local resolution before network.
- [ ] `stories.json` uses `title_zh`/`zh_text`/`pinyin` legacy field names for Russian; map to mobile `titleZh`/`zhText`/`pinyin` with documented semantics; add `language: "ru"` and language-scoped IDs/search/indexes.
- [ ] `stories_by_level` keys strings; dictionary `hskLevel` must be labeled CEFR A1–C2 in RU UI.
- [ ] 47 text-only sentences have unstressed readings; 4 generated sentences trip the `не́ было` heuristic; don't run strict validator on restored fixtures.
- [ ] Licensing: keep `ATTRIBUTION.md` with fixture and surface it in mobile Legal page; starter data requires no third-party credit but production CC BY-SA/frequency attribution and Azure/DeepSeek provider notice must be added; Chinese attribution must remain.
- [ ] Do not modify Chinese `catalog.json`/`dictionary.json`/cover paths; add `ru/` namespace so zh behavior/contracts stay byte-identical.
