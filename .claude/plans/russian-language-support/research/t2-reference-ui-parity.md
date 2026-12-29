# T2 — Reference Russian Web UI/UX and Visual/Screenshot Parity Requirements

Reference repo: `/Users/nathan/coding/language_app/language_app` (branch `feature/russian`, HEAD `0737a55c` plus **uncommitted** changes; all line refs below are current working-tree lines at capture time).
Target: `/Users/nathan/coding/language_device` React/Capacitor mobile app.

**Important server correction (for future capture/verification):**
- `http://127.0.0.1:4000` is **not** the reference `language_app`; it is a different Phoenix app (`QrWeb`, cwd `/Users/nathan/coding/qr__worktrees/compliance-enabled`), returns `404` on `/ru`, and redirects `/welcome` to its own login.
- The reference `language_app` dev servers were actually listening on `127.0.0.1:4010` and `127.0.0.1:4011` (same cwd as reference repo). Both initially returned `503 PendingMigrationError` because untracked migration `20261229144645_create_user_listening_clear_watermarks.exs` had not been applied to `language_app_dev.db`. After running `MIX_ENV=dev mix ecto.migrate` (dev DB only, backup at `/tmp/language_app_dev_backup_t2.db`), `127.0.0.1:4011` served the app and was used for all screenshots.
- `http://127.0.0.1:8787` is the **device repo** mock API (`/Users/nathan/coding/language_device/api-mock/src/server.mjs`), not a reference web server.
- Screenshots were captured from the live server with the current uncommitted code (verified by the updated onboarding copy and layout fixes appearing in captures).

Reference dev DB content at capture time: 121 Chinese published stories, 16 Russian published stories (levels 1–6), 317 Russian dictionary entries (levels 1–3 only: 143/122/52), 11,008 Chinese dictionary entries; community gallery had 1 Chinese custom story and 0 Russian custom stories.

---

## 1. Screen-by-screen Russian UI inventory and Chinese comparison

Global visual system (both languages unless noted):
- Mobile-first app shell: `<Layouts.app>` (`lib/language_app_web/components/layouts.ex:73-195`), max-width `max-w-2xl` for most screens, `max-w-5xl` for Library (`library_live.ex:710`), fixed floating rounded bottom nav `#bottom-nav` with blur/backdrop and safe-area padding (`layouts.ex:148-193`), footer `#site-footer` links `Privacy · Terms · Attribution` and `BornFluent · {Language} graded reader` (`layouts.ex:126-145`).
- Themes: `light` (“White”), `warm`, `dark` daisyUI CSS tokens, soft white default; rounded cards `rounded-2xl`/`rounded-3xl`, `border-base-300/70`, primary rose accent (`assets/css/app.css:25-130`). No Russian-specific theme or CSS was added.
- Typography: `--font-sans: Inter, ...`; `--font-cjk: "Noto Sans SC", "PingFang SC", ...` and `.font-cjk` (`assets/css/app.css:384-403`). **Russian target text, story titles, token words, word-sheet surface, flashcard word, etc. still use `.font-cjk`** (CJK-first stack; Cyrillic falls back to system sans, so screenshots render fine but font metrics are not a dedicated Cyrillic stack).
- Top-level `assets/css/app.css`, `assets/js/app.js`, `priv/static/assets/*` are **unchanged** in the Russian work (`git status --short assets priv/static` empty). All language-specific JS is colocated in LiveViews (`flashcards_live.ex`, `car_mode_live.ex`, `reader_components.ex`, `library_live.ex`) or comes from `data-*` attributes on server markup. No `[data-language]` CSS/JS style hooks exist; only `flashcards_live` uses `data-language` for Web Speech.
- **There is no language switcher in the header or Library.** Language switching is only in Settings. Tests explicitly assert `#language-switch` and `#language-switcher-wrap` are absent from Library (`test/language_app_web/live/language_switching_test.exs:151-163`).
- Bottom nav: `#nav-library`, `#nav-vocab`, `#nav-practice` (only when `@language_features[:assessment]`), `#nav-settings`, `#nav-account` (`layouts.ex:156-191`). Russian `assessment: false` → **4 nav items**: Library, Vocab, Settings, Account. Chinese → 5 items including Practice. Labels/icons/active styles are identical where present.
- `brand` lockup (`layouts.ex:246-309`): “BornFluent” serif wordmark + optional tagline **“Mandarin Graded Reader”** shown by default for `:lg` (login/register auth pages) even when language is Russian; Welcome explicitly passes `tagline={false}` (`welcome_html/new.html.heex:10`). Root meta title/default description/OG alt remain Mandarin-centric (`layouts/root.html.heex:1-28`, `layouts.ex:202-216`).

### 1.1 Onboarding / language chooser — `GET/POST /welcome`

Screenshots: `01-onboarding-welcome.png`, `01b-onboarding-welcome-full.png`.

- Route/controller: `lib/language_app_web/router.ex:69-74`; `WelcomeController` (`controllers/welcome_controller.ex:1-93`); template `controllers/welcome_html/new.html.heex:1-71`.
- Layout: `hide_nav={true}`, `hide_footer={true}`, `main_class="mx-auto flex min-h-dvh w-full max-w-md flex-1 flex-col justify-center px-5 py-10 sm:px-6"` (`new.html.heex:1-6`). No `#bottom-nav` and no `#site-footer`.
- Structure/IDs:
  - `#welcome-page`, large centered brand `#welcome-brand` (`Layouts.brand size={:lg} tagline={false}`).
  - Eyebrow `WELCOME` (`uppercase tracking-[0.2em] text-primary`).
  - `<h1>` `Which language do you want to study?`
  - Subcopy (uncommitted latest wording, `new.html.heex:18-22`): `Pick one to get started. You can change this later in Settings after signing in.`
  - Form `#welcome-language-form` (`action="/welcome" method="post"`), two full-width submit buttons:
    - `#welcome-language-zh`, `name="language" value="zh"`: circular-ish 14x14 icon tile with `中`, native **中文**, uppercase English **CHINESE**, detail **`HSK 1–9 · Pinyin, tones, tone guesser, numbers`**, right arrow icon.
    - `#welcome-language-ru`, `name="language" value="ru"`: tile `Р`, native **Русский**, uppercase English **RUSSIAN**, detail **`CEFR A1–C2 · Stress marks, Russian audio`**, right arrow icon.
  - Cards: `rounded-3xl border border-base-300/60 bg-base-200/45 p-4`, hover primary border/scale, icon tile `size-14 rounded-2xl bg-primary/12 text-primary text-xl`.
  - Footer note: `Your choice is remembered on this device.` (`text-[0.7rem] text-base-content/45`).
- Behavior: `GET /welcome` with valid session language redirects to `language_path(code, "/")` (`/` for zh, `/ru` for ru); `POST` invalid/missing language re-renders `422` with flash `Please choose a supported language.` and sets no session language (`welcome_controller.ex:20-46`). Selecting a language stores session `"language_code"`, persists signed-in `user_settings.default_language`, and redirects to `/` or `/ru` (`welcome_controller.ex:34-38,60-69`).
- Chinese vs Russian: only the second card/strings and ordering differ; no visual structural difference. Same screen is shown to Chinese-choosing users.

### 1.2 Library / Home — `/ru`, `/zh`, legacy `/`

Screenshots: `02-library-ru-anon.png`, `02b-library-ru-anon-full.png`, `03-library-zh-anon.png`, `03b-library-zh-anon-full.png`, `10-library-ru-logged-in.png`, `10b-library-ru-logged-in-full.png`, `36-library-zh-prefix.png`.

- Source: `lib/language_app_web/live/library_live.ex:1-1450`; cards `components/library_components.ex:1-220`; tests `language_switching_test.exs:40-68,165-193`.
- Header:
  - `#library-header`, `#library-brand` (small brand, no tagline), separator, tagline **`读故事`** (`library_live.ex:719`) — **stays Chinese for Russian** (screenshot 02/10/36).
  - Right: `#library-sign-in` pill (`Sign in`) when signed out, or `#library-account-link` round icon button when signed in.
  - Greeting `#library-greeting` uses `greeting(language)`: `Привет` for ru, `你好` otherwise (`library_live.ex:696-698`), followed by **Chinese full-width comma `，`** in all languages: screenshot `Привет，reader` / `Привет，t2_reviewer` (`library_live.ex:748-750`) and `font-cjk`.
  - Subcopy: `Pick up where you left off, or find your next story.`
- Signed-in Continue hero `#library-continue-section` / `#continue-hero`: same layout for RU; shows cover, level pill (`A1`), title English + Russian subtitle, `Chapter 1 of 3`, `17%`, progressbar, `Resume`; `#continue-hero-*` IDs. Progress records are filtered to current story language (`library_live.ex:342-349`).
- Categories (`#library-categories`): “Browse by category” / “All in one place”; tiles:
  - `#library-category-library` `Library` / `Graded stories by level` / count (`16 stories` RU, `120 stories` ZH at capture).
  - `#library-category-community` `Community` / `Stories by learners` / count (`No stories` RU, `1 story` ZH).
  - `#library-category-mine` (signed in) `My stories` / `Your custom creations`.
  - Chinese: 3 tiles when signed in; anonymous 2 tiles. Same styling for RU (`category_tile_class`, primary selected border/bg).
- Action links `#library-actions` (flex wrap pills):
  - `#library-community-link` `Community`
  - `#library-custom-link` `Create story` (signed in only)
  - `#library-car-mode-link` `Car mode`
  - `#library-tone-guess-link` `Tone guesser` — `:if={not is_nil(@current_user) and @language_features[:tone_guesser]}` (`library_live.ex:994-1002`) → **hidden for RU**, present for ZH signed in.
  - `#library-listening-game-link` `Listening game` — conditional on `[:listening_game]` (`library_live.ex:1003-1011`) → **hidden for RU**, present for ZH signed in.
- Shelves:
  - `#library-new-shelf`: heading `New stories` when no target level, or **`New at A1`** etc when signed-in progress sets target level (`library_live.ex:467-473`); subcopy `Fresh stories picked for your reading level`; `#library-new-shelf-see-all` `See all →`.
  - `#library-community-shelf` only when community cards non-empty; heading `Community picks`; `Original stories from other learners`; `Explore →`. (RU empty at capture; ZH non-empty.)
- Browse section `#browse-stories`:
  - Heading `Browse stories`; subcopy `Search, filter, and find your next read`; count `#library-count` (`16 stories`).
  - Search form `#library-search-form`, input `#library-search-input` (`placeholder` **`Search English, pinyin, or Chinese characters…`** — **unchanged for Russian**, `library_live.ex:1115`; `aria-label="Search stories by word"`), clear button `#library-search-clear` (`aria-label="Clear search"`).
  - Hint `#library-search-hint`: **`Find stories by meaning, pinyin, or characters — ranked by how often the word appears.`** — unchanged for Russian (`library_live.ex:1139-1141`).
  - Search summary `#library-search-summary`: `Showing stories containing “q” · most frequent first` + rank label; query in URL `?q=`.
  - Category filters `#library-category-filters` (`aria-label="Filter by story category"`): `#filter-category-all` `All`, `#filter-category-official` `Library`, `#filter-category-community` `Community`, `#filter-category-mine` `Mine` (signed in). `aria-pressed`.
  - Level filters `#hsk-filters` (`aria-label="Filter by level"`; **ID remains `hsk-filters` for RU**): `#filter-hsk-all` `All levels` + `#filter-hsk-#{level}` with colored dot and `Languages.level_label(@language, level)` (`library_live.ex:1215-1242`). RU pills are **A1, A2, B1, B2, C1, C2** (no HSK); ZH HSK 1–9. Level pill colors are indexed by numeric level (1 sky, 2 emerald, 3 amber, 4 rose, 5 violet, 6 fuchsia, etc; `library_live.ex:667-695`), so RU uses the first 6 colors.
  - Story grid `#story-grid` (`phx-update="stream"`), 2 cols mobile / 3–4 larger; cards `#story-card-#{id}`, link `#story-link-#{id}`, cover `#story-cover-#{id}` or `#story-cover-placeholder-#{id}` gradient, level pill top-right (`A1`), title English `#story-title-en-#{id}`, target title `#story-title-zh-#{id}` (ID/class retain `zh`), meta `3 chapters`, `0% known`, continue/progress overlays. No HSK text appears for RU cards.
  - Pagination `#library-load-more` `Load more stories`; filters canonicalized `q`, `level`, `category`, `page` and patched with `library_base_path` preserving `/ru` or `/zh` literal base (`library_live.ex:615-631`; uncommitted fix).
  - Empty state `#library-empty`: title `No stories match these filters` / `No stories yet`; body `Try another level, category, or search term.` / `Published stories graded by level will appear here.`; button `#library-clear-filter` `Clear filters`.
- Chinese vs Russian: same structure/spacing; only greeting word, level labels, and hidden action links differ. Leftover Chinese-specific copy/IDs listed above and in §3.

### 1.3 Reader — `/ru/stories/:id`

Screenshots: `04-reader-ru.png`, `05-reader-ru-reading-settings.png`, `05b-...full.png`, `06-reader-ru-word-sheet.png`, `07-reader-zh.png`, `08-reader-zh-reading-settings.png`, `09-reader-ru-crosslang-redirect.png`.

- Source: `lib/language_app_web/live/reader_live.ex:1-1700`; components `components/reader_components.ex:1-2520`; helpers `components/reader_helpers.ex:1-400`.
- Route/mount: `ReaderLive.mount` loads `Library.get_published_story_with_content(story_id, language: socket.assigns.language_code)` (`reader_live.ex:55-65`). Wrong-language ID → flash `Story not found.` and redirect to `language_home_path` (`reader_live.ex:137-142`); test asserts `/ru/stories/#{chinese}` → `/ru` (`language_switching_test.exs:70-78`). Screenshot 09 shows the redirect landing on `/ru` (flash may be consumed during the two-step library redirect in some flows; direct LiveView test sees redirect).
- Layout: `Layouts.app` `hide_nav hide_footer`, `main_class="mx-auto w-full max-w-2xl flex-1 px-3 pb-44 pt-2 sm:px-5"`, `#reader-page` with data attrs `data-pinyin-mode`, `data-show-english`, `data-tone-colors`, `data-font-size`, `data-playback-speed`, `data-auto-scroll`, `data-continuous-reading`, `data-shadow-reading`, `data-shadow-pause-seconds`, `data-repeat-sentence`, `data-repeat-pause-seconds` (`reader_live.ex:1260-1278`).
- Top bar `#reader-top-bar` (`reader_components.ex:21-88`): `#reader-back-link` aria-label `Back to Library` → language home; `#chapter-prev-button` / `#chapter-next-button`; `#reader-progress-label` `1/3`; `#reader-chapter-position` `CHAPTER 1 / 3`; `#reader-settings-button` “Aa” aria-label `Reading settings`. Chapter tabs `#chapter-tabs` `role="tablist"` aria-label `Chapters`, buttons `#chapter-tab-#{chapter.id}` (`aria-selected`) showing `Chapter 1` etc (screenshot: `1 Chapter 1`, `2 Chapter 2`, `3 Chapter 3`). Chapter heading `#reader-chapter-title` uses `title_zh` (Russian `Первая часть`) + English subtitle `Chapter 1`.
- Sentence rendering: `#reader-content`; each `#sentence-#{sentence.id}` (`cursor-pointer`, current ring/primary tint), speaker chip if speaker not narrator/blank; tokenized sentence wraps flex tokens.
  - Token button `#token-#{token.id}` (`reader_components.ex:326-384`): `aria-label=#{surface}`, `data-pinyin=#{token.pinyin}`, `data-tone`, `data-status`, `data-entry-id`, `data-start-ms`, `data-end-ms`; word-status background tints: known `bg-success/10`, saved `bg-base-300/40`, learning `bg-primary/10`, needs_practice `bg-warning/15`; active `bg-primary/20 ring-primary/40`.
  - Reading aid element `#token-#{token.id}-pinyin` (`aria-hidden` toggled; `text-[0.4em]`, centered above word; hidden with `opacity-0` and not `select-none` when shown). **Russian uses the same `pinyin` data field/IDs for stress marks**; label changes only where reading aid is named. In full mode screenshot 04, accented readings appear above each token. Observed data: token surface is inflected form but displayed reading is dictionary-entry reading (`Это` → above `э́тот`, `живёт` → above `жи́ть`, `меня` → above `я`), i.e., reference shows lemma stress readings, not surface-conjugated stress. Smart mode hides reading for words marked known; Off hides all.
  - Tone colors for RU: `tone_of/1` only recognizes Chinese tone diacritics (`reader_helpers.ex:178-192`) and Russian stress is U+0301 combining acute, so `tone` is nil; tone-color background/classes do not apply. Tone-color toggle is hidden in settings sheet for RU (`reader_components.ex:759-760`, condition `Languages.tones?`). In screenshot 04, colored backgrounds on words (`Это`, `мой`, `меня`) are **word-status highlights**, not tone colors.
  - Sentence translation `#sentence-{id}-en` shown when `show_english` (our capture user had `show_english: true`; screenshot shows English under each sentence).
- Word bottom sheet `#word-sheet` (`role="dialog"` `aria-modal` `aria-labelledby="word-sheet-surface"`, `reader_components.ex:393-570`):
  - `#word-sheet-surface` (`font-cjk text-3xl`), `#word-sheet-pinyin` (shows stress reading, e.g. **`до́м`** for дом), `#word-sheet-hsk` badge shows **`A1`** for RU (`Languages.level_label`).
  - `#word-sheet-definitions` lines (`house`, `home`); `#word-sheet-status` (`NOT SAVED YET`, or Saved/Learning/Known/Needs practice); action buttons `#mark-learning-button` `Learning`, `#mark-known-button` `Known`, `#mark-needs-practice-button` `Practice`; `#word-sheet-close` aria-label `Close word details`; `#word-sheet-backdrop`. Signed-out variant `#word-sheet-sign-in` / `#word-sheet-sign-in-link`. No definition `#word-sheet-no-definition` `No definition available.`; missing entry `#word-sheet-no-entry` `This word isn't in the dictionary yet.`
- Reading settings sheet `#reader-settings-sheet` (`role="dialog"`, aria-label `Reading settings`, `reader_components.ex:677-1180`):
  - Header `Reading settings`, close `#reader-settings-close` aria-label `Close settings`.
  - Reading aid section heading for RU: **`Stress marks`**; current value **`Full stress marks`** (or `Smart`, `No stress marks`); group `aria-label="Stress marks mode"`; buttons `#pinyin-mode-off` `Off`, `#pinyin-mode-smart` `Smart`, `#pinyin-mode-full` `Full` (IDs remain `pinyin-mode-*`); `aria-pressed`.
  - `#tone-colors-toggle` section (`Tone colors` / `Color words by tone`) present only when `Languages.tones?` → **absent for RU**, present for ZH (screenshot 08).
  - `#show-english-toggle` (`Show English` / `Translation below each sentence`), `#auto-scroll-toggle` (`Auto-scroll` / `Follow the highlighted word while audio plays`), `#continuous-reading-toggle` (`Whole story` / `Read all chapters together and play straight through`).
  - Font size `#font-size-small/medium/large/xlarge` (`S/M/L/XL`); theme `#theme-light/warm/dark` (`White/Warm/Dark`); playback speed pills `#speed-option-*`; repeat sentence `#repeat-sentence-toggle` + `#repeat-pause-controls`; shadow reading `#shadow-reading-toggle` + `#shadow-pause-controls`; guest note `#reader-settings-guest-note` `Sign in to save these reading preferences.` (screenshot 05 shows top of sheet through repeat sentence).
- Audio player `#audio-player` (bottom fixed): play/pause `#audio-play-button` aria-label `Play audio`/`Pause audio`, prev/next line/word, speed, English toggle, progress, chapter info, `Audio isn't available for this chapter.` (`reader_components.ex:1199-1402`). Russian story 122 has no chapter audio, so screenshot 04 shows the unavailable message; RU story 123+ have audio.
- Reader labels from `reader_components.ex:2436-2451`: `reading_aid_label("ru")` = `Stress marks`; `pinyin_mode_label`: `"No stress marks"` / `Smart` / `Full stress marks`; zh: `Pinyin` / `No pinyin` / `Full pinyin`. Note heading/subtitle in settings screen (not sheet) still says “Show pronunciation above characters as you read.”
- Page title/SEO: `"{title_en} · {title_zh} · {level_label}"`; JSON-LD `inLanguage` `ru-RU`, `educationalLevel` `A1` etc (`reader_live.ex:70-125`).

### 1.4 Vocabulary — `/ru/vocab` and categories — `/ru/vocab/categories`

Screenshots: `11-vocab-ru.png`, `11b-vocab-ru-full.png`, `12-vocab-ru-import.png`, `12b-...full.png`, `30-categories-ru.png`.

- Vocab source: `lib/language_app_web/live/vocab_live.ex:1-819`; cards `components/vocab_components.ex:1-280`.
- Layout/header: `#vocab-page`; eyebrow `REVIEW`; h1 `Vocabulary`; subcopy `Words you've saved and marked while reading. Review them before they slip.`; action pills `#vocab-manage-categories-link` `Categories` and `#vocab-import-toggle` `Import`/`Close` with `aria-expanded`.
- Russian-specific import copy (`vocab_live.ex:799-818`):
  - instruction: **`Paste Russian words separated by commas and choose a category.`**
  - label: **`Russian words`**
  - placeholder: **`мама, папа, книга`**
  - invalid flash: **`No words were imported. Make sure each entry contains Cyrillic letters.`**
  - empty flash: **`Enter at least one Russian word separated by commas.`**
  - Success/other flashes stay English (`Imported N words...`, `Those words are already in your vocabulary.`, etc.). Chinese copy remains Chinese-specific (`Paste Chinese words...`, `Chinese words`, `苹果, 香蕉, 书`, Chinese characters).
- Import panel `#vocab-import-panel` / form `#vocab-import-form`: `Import words`; textarea `#vocab-import-words`; `#vocab-import-status` (`Status`: Saved/Learning/Known); `#vocab-import-category` (`Category`, prompt `No category`); `#vocab-import-new-category` (`Or create a new category`, placeholder `e.g. Lesson 1`); `#vocab-import-fill-category` checkbox `Fill Category First`; submit `#vocab-import-submit` `Import words`.
- Due summary `#vocab-due-summary`: `DUE TODAY`, `#due-count` (RU-only filtered count), message `Ready when you are — a quick session keeps your streak alive.` / `Nothing due right now. Nice work!`; `#start-review-link` `Start review` + `N due` or disabled `All caught up — nothing due`.
- **Chinese-only feature links hidden for RU**: `#tone-guess-link` (`Tone guess` / `Hear a word and swipe toward the tone you heard.`) gated by `:tone_guesser` (`vocab_live.ex:599-617`), `#listening-game-link` (`Listening game` / `Hear a sentence and write what you understood.`) gated by `:listening_game` (`vocab_live.ex:619-633`). Chinese screenshot/DOM would show both.
- Stats `#vocab-stats`: `#vocab-saved-summary` `Saved`, `#vocab-learning-summary` `Learning`, `#vocab-known-summary` `Known`; counts differ for RU because list is language-filtered (`vocab_live.ex:192-218`): our user had 12 RU saved vs 20 total (8 ZH).
- Filters `#vocab-filters`: `#vocab-filter-all/needs_practice/learning/known` (`aria-pressed`, counts); `#vocab-category-filter-form` / `#vocab-category-filter` `Filter by category` (`All categories`, `Uncategorized`, user categories — categories are user-wide/shared across languages); `#vocab-search-form` / `#vocab-search` label `Search saved words`, **placeholder still `Hanzi, pinyin, or English`** (`vocab_live.ex:746` — unchanged for RU).
- Word list `#vocab-list` stream; card `#vocab-word-{entry_id}` (`vocab_components.ex:21-97`): target word `font-cjk text-2xl`, reading `@entry.pinyin` (stress marks for RU), definitions (`house · home`), level badge `A1` via `Languages.level_label(@entry.hsk_level, entry.language_code)` (class/color index still named `hsk_badge` / `hsk_level_class`), status badge (`NEEDS PRACTICE`, `LEARNING`, `KNOWN`), due/interval labels (`Due now`, `Not scheduled`, etc), category chip, `#mark-known-{id}` `Known`, `#mark-practice-{id}` `Practice`. Card styling/IDs identical for both languages.
- Empty state `#vocab-empty` (`No saved words yet` / `No matching words`, `Show all words` `#vocab-reset-filters`).
- Categories page (`categories_live.ex:1-460`): totally language-neutral copy (`Vocabulary` / `Categories`, `Create, rename, or remove categories to keep your words organized.`, `New category`, `Category name`, `e.g. Lesson 1`, `Create`, `Your categories`, `No categories yet`, `Rename`, `Remove`, `Save`, `Cancel`); `#categories-page`, `#categories-back-link` goes to language-prefixed `/vocab`. Note `/vocab/categories` word counts use `Vocabulary.list_saved_words(status: :all)` **without language filter** (`categories_live.ex:194-203`), and categories themselves are shared across languages.

### 1.5 Flashcards / Review — `/ru/vocab/review`

Screenshots: `13-flashcards-ru.png`, `14-flashcards-ru-revealed.png`, `15-flashcards-ru-settings.png`.

- Source: `lib/language_app_web/live/flashcards_live.ex:1-1900`; shared `hsk_badge`/`status_badge` in `vocab_components.ex`.
- State is fully URL-driven (`mode`, `category`, `level`, `seed`, `card`, `revealed`, `completed`, `total`, rating counts, `requeue`, `order`); canonical URL patched via `scoped_path` so `/ru/vocab/review?...` preserves prefix (`flashcards_live.ex:93-225, 890-935`). Scoped to language via `Vocabulary.due_words/counts ... language:` and `in_language_scope?/2` (`flashcards_live.ex:93-165, 530-547`; uncommitted fix for requeued/ordered entries).
- Header: `#flashcards-page`, eyebrow `REVIEW`, h1 `Flashcards`, level pill `#flashcard-level-label` **`A1`** (icon academic cap; uses `Languages.level_label(@language, @selected_level)`, `flashcards_live.ex:1215-1222`), category pill `#flashcard-category-label` if filtered, mobile settings button `#flashcard-mobile-settings-button` aria-label `Deck settings`, back link `#flashcards-back-link` → `/ru/vocab`.
- Filters (desktop inline / mobile sheet): `#flashcard-filters`, `#flashcard-filter-reset` `Reset`, category select `#flashcard-category-select`, level nav `#flashcard-level-filters` aria-label `Filter by level` with `#flashcard-level-all` `All` + `#flashcard-level-{level}` pills using `A1`..`C2` for RU (`flashcards_live.ex:1128-1151`). Note `normalize_level/1` and `level_options/2` still accept 1..9 (`flashcards_live.ex:623-639`), but RU words only have levels 1–3/1–6.
- Study card `#flashcard-study` (`phx-hook=".FlashcardAudio"`, `data-language={entry.language_code || language_code}`, `data-text`, audio URLs/timings; uncommitted `data-language` addition `flashcards_live.ex:1403-1410`):
  - Progress `#flashcard-progress` `Reviewed 0 of 9`, `#flashcard-remaining` `9 remaining`.
  - `#flashcard` card: level badge `A1` (`hsk_badge`), status badge `NEEDS PRACTICE`, `Card 1`; word `#flashcard-hanzi` (`твой`, `font-cjk text-6xl/7xl`) — **ID says hanzi but displays Russian**; reveal button `#show-answer-button` `Show answer` / hint `Show the answer to check yourself`.
  - Revealed: reading `#flashcard-pinyin` (`тво́й`, primary text; **ID says pinyin**), definitions (`your (informal singular)`), rating buttons `#rate-again/hard/good/easy` labels `Again`, `Hard`, `Good`, `Easy` + interval previews (`10m`, `12h`, `1d`, `4d`), note `Rate honestly — cards you rate Again come back later in this session.`
  - Mode selector `#flashcard-mode` `role=group` aria-label `Card mode`; `#flashcard-mode-read/listen/both` labels `Read`, `Listen`, `Both`; tooltips/title from `mode_options` still say **`Show the Mandarin characters`**, `Play the audio and hide the characters until reveal`, `Show the characters and play the audio` (`flashcards_live.ex:955-974` — leftover Mandarin copy for RU).
  - Web Speech fallback (`flashcards_live.ex:1766-1780`, uncommitted): `data-language` starts `ru` → `utterance.lang = "ru-RU"` and selects first `ru` voice; otherwise `zh-CN`/`zh` voice. Rate 0.9.
  - Sentence-from-story block `#flashcard-sentence` only when reference sentence audio exists; `From the story`, `#flashcard-sentence-text`, `#flashcard-play-sentence` `Sentence`.
  - Modes/summary/finished IDs: `#flashcard-summary` `Review complete`, `You reviewed N words.`, `#summary-again-count` etc; `#flashcard-empty` with level-aware title `No A1 words due` etc (`flashcards_live.ex:658-679`); `#flashcards-summary-back-link`, `#flashcards-empty-back-link`, etc.
  - Deck settings mobile modal `#flashcard-settings-overlay` / `#flashcard-settings-modal` (`role=dialog`, aria-labelledby `flashcard-settings-title`): `Deck settings`, `Reset`, `Focus` / `Category` / `All categories 9`, `Level` pills `All 9` / `A1 9`, `Card mode` Read/Listen/Both, `Done`, close `#flashcard-settings-backdrop`/X. Screenshot 15.
- Chinese vs Russian: same UI/IDs/colors; only labels A1 vs HSK, target text/reading, and language-filtered counts differ. No pinyin-specific label is displayed on RU flashcard.

### 1.6 Settings — `/ru/settings`

Screenshots: `16-settings-ru.png`, `16b-settings-ru-full.png`, `18-settings-zh.png`, `18b-settings-zh-full.png`.

- Source: `lib/language_app_web/live/settings_live.ex:1-858`; option chip component `components/settings_components.ex:1-180`.
- Layout: `#settings-page`; header eyebrow `PREFERENCES`, h1 `Settings`, subcopy `Reading, audio and display preferences.`; bottom nav Settings active.
- Study language section `#settings-language-section` (always present, both languages):
  - heading `Study language`; helper `Choose what you are learning. This switches the app and saves your default language.`
  - `role="group" aria-label="Study language"`, 2-col grid; buttons `#settings-language-zh` and `#settings-language-ru` (`phx-click="set_language"`, `phx-value-language`), `aria-pressed` = `@language_code == option.code`.
  - Selected: `border-primary/60 bg-primary/10 shadow-sm` + filled primary check circle; unselected: `border-base-300/60 bg-base-200/45` + transparent check.
  - Card copy (`settings_live.ex:251-269`):
    - zh: `中文` / `CHINESE` / `HSK 1–9 · Pinyin, tones, tone guesser, numbers`.
    - ru: `Русский` / `RUSSIAN` / `CEFR A1–C2 · Stress marks, Russian audio`.
  - Screenshot 16/16b shows Russian selected; screenshot 18/18b (unprefixed `/settings`, Chinese UI) shows Chinese selected and `Pinyin mode` + `Tone colors`.
- Reading section:
  - heading `Reading`; helper `How target-language text and translations appear in the reader.`
  - Reading-aid heading `#pinyin-mode-label` = `{aid} mode` using `@language_features[:reading_aid_label]` → **`Stress marks mode`** for RU (`settings_live.ex:452-456`); subtitle still **`Show pronunciation above characters as you read.`** (`:458`).
  - Group `role=group aria-labelledby="pinyin-mode-label"`; chips `#pinyin-mode-off` (`Off` / `No pinyin`), `#pinyin-mode-smart` (`Smart` / `Tap to reveal`), `#pinyin-mode-full` (`Full` / `Always shown`) (`settings_live.ex:271-291, 466-475`). Note **“No pinyin” subtitle remains for RU** (seen in screenshot 16).
  - `#show-english-input` `Show English by default` / `Display English translations beneath each sentence.` (default on in our user; screenshot shows switch).
  - `#tone-colors-input` `Tone colors` / `Color pinyin syllables by tone (mā, má, mǎ, mà).` **rendered only if `@language_features[:tones]`** (`settings_live.ex:489-498`) → absent for RU, present for ZH (screenshot 18).
  - `#auto-scroll-input` `Auto-scroll while playing` / `Scroll the page to follow the highlighted word.`
  - `#continuous-reading-input` `Read the whole story on one page` / `Show all chapters together instead of one at a time, and play the audio straight through.`
  - Hidden native selects `#pinyin-mode-select`, etc. still in DOM.
- Appearance section: `Appearance` / `Choose a reading surface and text size that feels comfortable.`; theme chips `#theme-light/warm/dark` (`White`/`Blush`, `Warm`/`Paper`, `Dark`/`Low light`); font size chips `#font-size-small/medium/large/xlarge` (`Small`/`Compact`, `Medium`/`Default`, `Large`/`Comfortable`, `XL`/`Largest`).
  - **`#traditional-note` “Traditional Chinese” / “Phase 2” / “Simplified Chinese only for now. Traditional character display is coming later.” is NOT hidden for Russian** (`settings_live.ex:619-640`; visible in screenshot 16b RU full).
- Playback section: `Playback` / `Control narration speed and shadow-reading pauses in the story reader.`; `Audio speed` + presets `#playback-speed-preset-0-5` .. `-2-0` (labels `0.5×` etc) + custom `#playback-speed` (`Custom speed (0.5–2.0)`); `#shadow-reading-input`; `#repeat-sentence-input`; `Pause before repeating` presets `#repeat-pause-preset-2-0/3-0/5-0/8-0/custom` + `#repeat-pause-seconds` when custom; `Pause after each sentence` presets `#shadow-pause-preset-*`. Save `#settings-save` / `#save-settings-button` `Save settings`; helper `Saving applies your theme and reader preferences right away.`; save flash `Settings saved.`
- Set-language event behavior (`settings_live.ex:50-83`): updates `user_settings.default_language`; if language equals both assigned route language and session language, shows flash `Study language updated.` only; otherwise `push_navigate(socket, "/#{code}/settings", replace: true)` (literal `/ru/settings` or `/zh/settings`) so the route pipeline updates session before mount. Failure flash `Could not update your study language.` Uncommitted fix uses `:session_language_code` to avoid false no-op when assigned route and session mismatch.
- Chinese vs Russian: same section order/styles; RU hides Tone colors and renames Pinyin→Stress marks; RU still shows “No pinyin” option subtitle, “characters” helper copy, and Traditional Chinese note.

### 1.7 Custom story wizard — `/ru/custom`, `/ru/custom/new/:kind`, `/ru/custom/stories`

Screenshots: `19-custom-ru-step1.png`, `19b-...full.png`, `20-custom-ru-prompt.png`, `20b-...full.png`, `21-custom-ru-wordlist.png`, `21b-...full.png`, `22-custom-ru-stories.png`, `23-custom-zh-step1.png`, `24-custom-zh-prompt.png`.

- Source: `lib/language_app_web/live/custom_story_live.ex:1-1200`; voice labels `content/speech.ex:185-221`.
- Header `#custom-story-page`: `#custom-brand` (small brand → language home), separator, tagline `CUSTOM STORIES`, h1 `Story / Dialogue creation`; right `#custom-credits-balance` (`Credits: 150`, hero bolt icon) and `#custom-community-link` `Community`; description `Choose a starting point, add the details, and generate an original graded story or multi-voice dialogue — with narration and word timings.` Layout active nav Library.
- Step 1 `#custom-kind-step`: `Step 1 of 3`, `What kind of story?`, `Pick a starting point for your custom story.`; 3 cards:
  - `#custom-kind-prompt` `Prompt` / `Describe a scenario or idea and we'll write the story.`
  - `#custom-kind-word_list` `Custom Word List` / **`Give us your own Chinese words or phrases as a pool.`** — **leftover Chinese copy visible on RU** (`custom_story_live.ex:703`; screenshot 19).
  - `#custom-kind-known_words` `My Word List only` + count badge (`12` in capture) / `Generate using only words from your word list.`
  - `#custom-view-stories` `Your custom stories` link when requests exist (not shown in capture because RU requests empty).
- Step 2 `#custom-details-step` (`/custom/new/:kind`): header `Back` (`#custom-details-back`) + `Step 2 of 3 · {kind_label}`; heading `Describe your story` / `Add your words` / `Use your word list`; form `#custom-story-form`.
  - `#custom-story-title` `Story name (optional)`, maxlength 200, placeholder **`My trip to Beijing / 我的旅行`** — **leftover Chinese placeholder on RU** (`custom_story_live.ex:782`; screenshot 20b/21b).
  - Prompt kind: `#custom-story-prompt` `Story prompt`, RU placeholder **`A story about a student who gets lost in Moscow and makes a new friend.`** (ZH uses Beijing, `:796-807`); helper `Describe the characters, setting, or situation. We'll keep the language within your chosen level.`
  - Word list kind: `#custom-word-list` `Word list`, RU placeholder `привет, мама, папа` (ZH `你好，学习，朋友`, `:824-829`); helper for RU: **`Separate Russian words or phrases with spaces, commas or new lines. Add as many as you like — phrases built from Russian dictionary words are welcome. Words we don't recognize are discarded and listed below. We treat the list as a vocabulary pool and weave in as many as fit your chosen CEFR level; higher-level words may be used less or skipped.`** (`:832-840`); ZH version references Chinese/HSK/对了.
  - Known words kind: `#custom-known-words-info` shows count/level message with `A1` etc via `Languages.level_label`.
  - Format fieldset `Story / Dialogue` radios `#custom-format-story` `Story` / `A single-narrator narrative story.` and `#custom-format-dialogue` `Dialogue` / `Characters talk together, with distinct voices matched to their roles.`
  - Level select **`#custom-hsk-level`** (ID/param stays `hsk_level`): label **`CEFR level`** for RU vs `HSK level preference` for ZH (`level_preference_label`, `:550-554`; options `hsk_options` use `Languages.levels`/`level_label` → A1..C2 for RU, HSK 1..9 for ZH, `:522-526`). Default level: `1` for RU, `3` for ZH (`:444`).
  - `#custom-voice` `Main voice`: options `Svetlana · warm female` (default RU `ru-RU-SvetlanaNeural`), `Dariya · clear female`, `Dmitry · male`; ZH voices Xiaoxiao etc (`speech.ex:185-221`; `russian.ex` speech defaults). Helper `The main voice narrates the story. Character voices are chosen randomly and matched to the role's gender where possible.`
  - `#custom-max-story-tokens` `Maximum story length (tokens)` default 90, range 30–500; helper includes `Credits cost 1 per word — this selection reserves 90 credits and unused credits are refunded once the story is generated.`
  - `#custom-hsk-suggestion` amber hint when word list contains words above selected level; label uses `A1` etc for RU (`:982-996`).
  - Vocabulary preference `Vocabulary preference`: radio cards `#custom-vocab-preference-level` `Level vocabulary` / `Use the standard vocabulary for the chosen level.`; `#custom-vocab-preference-my_words` `Prefer my word list` + count `12` / `Weave in words from your saved vocabulary (known, learning, and needs practice) when they fit.` (note UI labels differ from request list label `Prefers my word list`; module attrs `@vocab_options` hardcoded English at `:33-46`).
  - `#custom-unrecognized-words`: heading `Unrecognized words`, chips e.g. `незнакомое`, helper for RU **`These words aren't in the Russian dictionary and will be discarded when you generate the story.`** (`:1070-1073`; ZH says HSK dictionary). Screenshot 21b.
  - Footer note `Stories are AI-generated, verified automatically, and shared to the community gallery once approved.`; submit `#custom-story-submit` `Generate story` (disabled if credits < cost; our user 150 credits, cost 90 enabled).
- Step 3 `#custom-stories-step` (`/custom/stories`): `Step 3 of 3`, `Your custom stories`, `Generation runs in the background and updates here automatically.`, `#custom-create-another` `Create another`; `Requests` heading + `Community gallery` link; empty `#custom-requests-empty` `No custom stories yet. Create one above to get started.` (screenshot 22). Request cards use `Languages.level_label` for A1..C2, `kind_label`, `format_label`, `status_label` (`Queued`/`Generating`/`Published`/`Failed`), `≤ N tokens`, `vocab_label` (`Level vocabulary`/`Prefers my word list`), IDs `#custom-request-{id}`, `#custom-request-status-{id}`, `#custom-request-link-{id}`.
- Terms gate `#custom-terms-gate` same for both (generic English, no language-specific wording); `#custom-terms-form`, `#custom-terms-checkbox`, `#custom-terms-link`, `#custom-terms-accept` `Agree and continue`.
- Chinese vs Russian: same layout/steps/styles; RU has CEFR labels, Russian/Москва placeholder, localized word-list helper/unrecognized text, RU voice options; leftover Chinese copy in `Custom Word List` card description and story-name placeholder; DOM IDs/URL params still `hsk_*`.

### 1.8 Community — `/ru/community`

Screenshots: `25-community-ru.png`, `26-community-zh.png`.

- Source: `lib/language_app_web/live/community_live.ex:1-490`; language-scoped queries lines 24-27, 81-117; tests `language_switching_test` (indirect).
- Header `#community-page`/`#community-header`: `#community-brand` small brand + separator + tagline `COMMUNITY` (truncates to `COMMUN...` at 390px in capture due `truncate`), h1 `Community stories`, `#community-create-link` `Create` primary pill, subcopy `Original stories generated by learners from their own word lists.` (`community_live.ex:241-262`). Active nav Library.
- Level filter nav `#community-hsk-filters` (`aria-label="Filter community stories by level"`): `#community-filter-hsk-all` `All` + `#community-filter-hsk-#{level}` with `Languages.level_label` (`A1`, etc for RU; no HSK text; `:264-289`). At capture RU had no community levels → only `All` pill; ZH showed `All` and `HSK 1`.
- Liked section (signed in) `#community-liked-section`: `Liked stories`, `#community-liked-count` `No liked stories`; `#community-liked-list`; empty `#community-liked-empty` `Stories you like will appear here.`
- Latest section: heading `Latest`, count `#community-count` `No community stories` / `1 community story`; `#community-list` stream; cards `#community-story-{id}` (`community_live.ex:376-489`): cover, level pill (`A1` via `Languages.level_label`), `by @author`, title, Russian/Chinese target subtitle, description, word chips, `1 chapter`, upvote button `#community-upvote-{id}` aria-label `Upvote story`, `aria-pressed`, count `#community-upvote-count-{id}`.
- Empty `#community-empty`: `No community stories yet`, `Be the first to generate a story from your own word list.`, `#community-empty-create-link` `Create a story` (screenshot 25 RU).
- Chinese vs Russian: same layout; ZH screenshot 26 shows `HSK 1` pill and a Chinese community story; RU filter/card labels use A1 etc when data exists. `parse_level/1` still accepts 1..9 (`:170-181`). No leftover visible Chinese copy in RU community except IDs.

### 1.9 Car mode — `/ru/car-mode`

Screenshots: `27-car-mode-ru-select.png`, `27a-...select-full.png`, `27b-car-mode-ru-options.png`, `27c-...options-full.png`, `27d-car-mode-ru-play.png`, `28-car-mode-zh-select.png`.

- Source: `lib/language_app_web/live/car_mode_live.ex:1-4500` (large colocated audio hook). Step routing is URL-driven via params (`step=options&stories=123` etc); uncommitted JS accepts `/car-mode`, `/zh/car-mode`, `/ru/car-mode` for position persistence (`:2984-2995, 3013-3015`).
- Layout: `Layouts.app` `language={@language}` `active_nav={:library}` `hide_footer`, `hide_nav={@step == :play}`, `main_class="mx-auto w-full max-w-2xl flex-1 px-3 pb-36 pt-3 sm:px-5"`; `#car-mode-page data-step="select|options|play"`; header `#car-mode-home-link` arrow → `/ru`, eyebrow `CAR MODE`, `#car-mode-title` (`Select stories` / `Set up playback` / `Now playing`).
- Step select `#car-mode-select`:
  - sticky toolbar `#car-select-toolbar`: `#car-selected-count` (`No stories selected` / `1 story selected`), `#car-continue-button` `Next` (disabled until selected); search `#car-story-search` placeholder/aria-label `Search stories`; `#car-story-range` `1-6 of 16`, pager `#car-story-prev-page` / `#car-story-page-label` `Page 1 of 3` / `#car-story-next-page`.
  - helper `Choose whole levels or pick individual stories to play automatically.`
  - Categories `#car-categories`: `#car-category-hsk-#{level}` (ID retains hsk) buttons with **`A1`..`C2`** for RU, counts (`4`, `2`, `3`, `1`, `3`, `3` at capture); `#car-clear-selection` `Clear` when selected.
  - Stories `#car-story-list`: `#car-story-option-{id}` buttons; title English + target subtitle, meta pill `A1` (`story.level_label` computed via `Languages.level_label(story.language_code, story.hsk_level)` `:577-585`; template fallback still literally `"HSK #{story.hsk_level}"` at `:1779-1780` but unused when `level_label` present), chapter count, kind pill `Official`/`Community`, `@author`.
  - Empty states `#car-stories-empty` `There are no published stories available yet.`; `#car-stories-search-empty` `No stories match your search.` + `#car-clear-story-search` `Clear search`.
  - Note search haystack still appends `"hsk #{story.hsk_level}"` (`:1433-1440`), so searching “hsk” could match RU stories; visible UI uses A1.
- Step options `#car-mode-options` (screenshot 27b):
  - `#car-options-back` `Change stories`; `#car-options-selected-count` `1 story selected`; `Auto-play queue`.
  - Sections: `English mode` toggle `#car-english-mode-toggle` (`role=switch`, aria-label `English mode`) with subcopy **`Play each sentence in Chinese, play English, then play Chinese again. Shadow mode controls the pauses around the English segment.`** — **says Chinese for Russian** (`:1822-1827`); `Shadow mode` toggle `#car-shadow-mode-toggle` subcopy **`Pause after each sentence before moving on. In English mode this pauses before English and again after the Chinese replay.`** (`:1931-1932`); `Repeat sentence` toggle `#car-repeat-sentence-toggle` subcopy **`Always add one extra replay of each Chinese sentence. In English mode this plays once more after the Chinese replay.`** (`:2034-2035`), pause group aria-label `Pause after the repeated Chinese sentence` (`:2076`); `Repeat story` toggle `#car-repeat-story-toggle` + `#car-repeat-story-count` `Times to play each story`; `#car-start-button` `Start car mode`.
  - Pause/control IDs: `#car-english-mode-pause-controls`, `#car-english-mode-pause-option-{2-0,3-0,5-0,8-0,custom}`, `#car-shadow-pause-option-*`, `#car-repeat-pause-option-*`, custom number inputs, `#car-repeat-story-form`.
- Step play `#car-player` (screenshot 27d): nav hidden; header `Now playing`; card with `#car-current-story-title` (`My Day`), `#car-current-story-subtitle` (`Мой день`), `#car-exit-button` `Exit`; progress row `STORY 1/1 · PLAY 1/1 · CHAPTER 1/3 · SENTENCE 1/5`; sentence block:
  - `#car-current-zh-text` (`font-cjk text-2xl`) — Russian sentence `Это мой дом.`
  - `#car-current-pinyin` — for RU shows sentence `pinyin` field (`Это мой дом.`), **unaccented / no stress marks** (unlike reader token readings) — observed in screenshot 27d; source `build_car_sentence` copies `sentence.pinyin` (`:650-665`) and template `:2343-2349`.
  - `#car-current-en` `This is my house.`
  - helper `Car mode continues automatically through your queue.`; fixed control bar `#car-control-bar`: `#car-prev-story-button` `Story`, `#car-prev-sentence-button`, `#car-play-button` aria-label `Play/Pause car mode`, `#car-next-sentence-button`, `#car-next-story-button`.
  - Finished state `#car-finished` `Your car mode queue is finished` / `All selected stories have been played.` / `#car-replay-button` `Play again` / `#car-change-stories-button` `Select stories`.
- Chinese vs Russian: same layout/IDs/controls; RU categories/meta A1..C2, but visible leftover “Chinese” English-mode/repeat copy and unaccented car sentence reading. Chinese screenshot 28 shows HSK level categories.

### 1.10 Listening / Tone guess / Numbers / Practice (Russian-gated)

Reference does **not** provide Russian-accessible versions of these screens. Direct `/ru/...` URLs redirect to `/ru` with flash; no screenshots of their content for RU because they are unreachable. All underlying views remain Chinese-only (HSK categories, pinyin/tones, numbers, pronunciation/tone chart). Relevant source/UI:
- `#library-tone-guess-link`/`#library-listening-game-link` hidden in RU library (`library_live.ex:994-1011`).
- `#tone-guess-link`/`#listening-game-link` hidden in RU vocab (`vocab_live.ex:599-632`).
- `#nav-practice` hidden because `assessment: false`.
- `ListeningGameLive` mount RU redirect (`listening_game_live.ex:52-56`); full setup copy still says `Choose your HSK level`, `HSK categories`, answers in English/Chinese/pinyin, etc. (`:250-320, 588, 699-700`).
- `ToneGuessLive` mount RU redirect (`tone_guess_live.ex:42-46`).
- `NumbersListenLive` / `NumberSpotLive` mount RU redirect (`numbers_listen_live.ex:23-27`, `number_spot_live.ex:24-28`).
- `PracticeLive` / `PracticeSetupLive` mount RU redirect (`practice_live.ex:35-39`, `practice_setup_live.ex:22-26`); UI remains HSK 1–9/tone chart.
- **No cloze, daily, or roadmap routes/views exist in the reference web router** (`router.ex:67-221`), so there are no reference screens/screenshots for those; parity for them must come from T4/device app, not reference web.

### 1.11 Account — `/ru/account`

Screenshot: `29-account-ru.png`.

- Source: `account_live.ex:1-260`; header `#account-page`: eyebrow `PROFILE`, h1 `Account`, subcopy `Your learning profile and progress at a glance.`; profile card `#account-avatar` (initial `T`), `Signed in as`, `#account-username`, `#account-member-since` `Member since December 29, 2026`.
- Stats `Your progress`: `#account-words-saved` `Words saved`, `#account-words-known` `Words known`, `#account-stories-completed` `Stories completed`, `#account-stories-in-progress` `In progress`.
  - **Cross-language aggregate (reference behavior):** `mount` uses `Library.list_user_story_progress/1` and `Vocabulary.list_saved_words/2` without language filter (`account_live.ex:15-25`); at capture RU account shows `20` saved / `5` known / `2` in progress while RU vocab shows `12` saved (8 Chinese words also counted) and both RU+ZH story progress counted.
- Quick links: `#account-vocab-link` `Vocabulary` / `Saved words and flashcards`; `#account-settings-link` `Settings` / **`Pinyin, theme, font size, and audio`** — **leftover pinyin copy for RU** (`account_live.ex:161`).
- Account section `Username & password`, `Your account uses a username and password only — no email is required.`, `Private` pill, `Signed in on this device`, `Username & password`, `#logout-button` `Log out`.
- Chinese vs Russian: identical layout; only nav/language links and these leftover copy/stats differences.

### 1.12 Auth, Legal/Attribution, Footer

- Login/register pages (`controllers/user_session_html/new.html.heex`, `user_registration_html/new.html.heex`): generic English (`Welcome back`, `Log in to continue reading and reviewing your vocabulary.`, `Username`, `Password`, `Log in`, `Create an account`, etc.), `Layouts.app hide_nav` without `language` → defaults to Chinese layout language, but links only auth/home; `Layouts.brand size={:lg}` renders tagline **`Mandarin Graded Reader`** on both. Flash strings from `UserSessionController`: `Welcome back, #{user.username}!`, `Logged out successfully.`, `Invalid username or password.` (`user_session_controller.ex:50-111`).
- Attribution `/attribution` (`legal_html/attribution.html.heex:1-47`): `Legal`, `Content Attribution`, `Last updated: ...`; sections `Chinese vocabulary and stories` (HSK 3.0/CC-CEDICT/...) and **`Russian vocabulary and stories`** (starter dictionary fixture note, OpenRussian/Wiktionary/Kaikki CC BY-SA 4.0, frequency lists, pymorphy3/Natasha/RUAccent, `priv/data/ru/ATTRIBUTION.md`), `Audio and generation tooling` (Azure/DeepSeek), `License links`; no language-specific layout. Footer links `Privacy`, `Terms`, `Attribution` same both languages. `/privacy` and `/terms` text remains Mandarin-centric (`legal_html/privacy.html.heex:14`, `terms.html.heex:15,77`).

---

## 2. Language switching / onboarding flows and URL/session semantics

### 2.1 Supported routes and aliases

| Route | Handler / behavior | Language resolution |
|---|---|---|
| `GET/POST /welcome` | `WelcomeController` (`router.ex:69-74`) | Pre-onboarding chooser; GET redirects to language home if session language valid; POST sets session + optionally user settings |
| `GET /` | Unprefixed `LibraryLive` (`router.ex:125`) | Gated by `:require_language`; `:default_language` assigns zh, then `LibraryLive.handle_params` redirects to `/ru` if persisted user `default_language == "ru"` (signed in) or session `"ru"` (fallback) (`library_live.ex:138-168`) |
| `GET /ru`, `/zh` | Literal prefixed `LibraryLive` (`router.ex:179-193`) | Pipeline `:language_ru`/`:language_zh` writes session `"language_code"` (`router.ex:21-27`, `plugs/put_language_session.ex:10-12`); `:from_session` assigns route language |
| `GET /car-mode`, `/community` | Unprefixed public LiveViews | Gated by `:require_language`; `:default_language` → **Chinese** always |
| `GET /stories/:id` (legacy unprefixed) | `public_story` live_session (`router.ex:130-139`) | **No onboarding gate** (crawler/SEO exemption); `:default_language` → **Chinese**; loads only Chinese stories |
| `GET /ru/car-mode`, `/ru/community`, `/ru/stories/:id` | Prefixed public LiveViews (`router.ex:180-194`) | Route pipeline session `ru`; `:from_session`; reader rejects cross-language story IDs |
| `/vocab`, `/vocab/categories`, `/vocab/review`, `/vocab/tone-guess`, `/vocab/listen`, `/vocab/listen/numbers`, `/vocab/listen/numbers/spot`, `/practice`, `/practice/setup`, `/settings`, `/account`, `/custom`, `/custom/new/:kind`, `/custom/stories` | Unprefixed authenticated LiveViews (`router.ex:142-167`) | `:require_language` + `:default_language` → **Chinese** UI even if session/user language is `ru`; no redirect to `/ru` |
| Same paths under `/ru/...` and `/zh/...` | Prefixed authenticated LiveViews (`router.ex:196-221`) | Pipeline sets session; `:from_session` assigns prefix language |
| Any other single segment e.g. `/xx` | Admin `/:admin_prefix` scope fallback | 404 (`language_switching_test.exs:80-82`) |

Key observed/verified semantics (Playwright with logged-in user `default_language: ru`, session `ru`):
- `/ru` shows Russian library.
- `/zh` shows Chinese library; interacting with filters preserves `/zh` base (uncommitted `library_base_path` fix, `library_live.ex:615-631`); `/ru?q=...` preserves `/ru` and query state on reload (`language_switching_test.exs:65-67`).
- Unprefixed `/vocab`, `/settings`, `/community`, `/car-mode`, `/custom` render **Chinese** UI (HSK/pinyin, `Tone guess`/`Listening game` links, Practice nav) even when the user's default/session language is Russian. Only unprefixed `/` redirects to `/ru`. This is the single most important URL/parity trap for the mobile port.
- Unprefixed `/stories/1` (Chinese story) renders Chinese reader with session ru. Unprefixed `/stories/122` (Russian story) is treated as zh → not found → redirects to `/` → `/ru` for ru user (observed).
- `/ru/stories/1` (Chinese story) → cross-language rejection, flash `Story not found.`, redirect `/ru` (`reader_live.ex:137-142`; test line 77).
- Fresh visitor (no session `language_code`): `GET /` (and `/community`, `/car-mode`, unprefixed auth pages) redirects to `/welcome` at router plug/LiveView hook level (`language_hook.ex:20-28`); HTTP `/` returned `302 /welcome` (captured fresh).
- `GET /welcome` fresh renders chooser `200`; after choosing `zh` stores session `"zh"` and redirects `/`; choosing `ru` stores session `"ru"` and redirects `/ru`; invalid/missing language `422` with flash `Please choose a supported language.` (`welcome_controller.ex:20-46`; tests onboarding lines 42-90).
- Once a session language exists, `GET /welcome` redirects to that language home (`/` for zh, `/ru` for ru; onboarding tests 58-59,76). No session cookie → `/welcome`.

### 2.2 Session/user preference precedence

- Session key: `"language_code"` (values `"zh"`/`"ru"`). Written by:
  - `/welcome` POST (`welcome_controller.ex:36`)
  - `/zh/...` and `/ru/...` route pipelines on every request (`put_language_session.ex:10-12`)
  - `UserAuth.log_in_user/3` after renewing session (`user_auth.ex:41-53,172-192`)
  - `UserAuth.log_out_user/1` preserves current session language across renew/session clear (`user_auth.ex:61-75`)
- On login (`user_auth.ex:172-180`): persisted `user_settings.default_language` **wins** over device/onboarding session; if no persisted row, keep normalized session language; if neither, leave session without language so onboarding is shown after redirect. Login redirects to `/` (or `:user_return_to`); for default_language ru, `/` LiveView pushes `/ru` (Playwright observed final URL `/ru`; onboarding test 118 asserts HTTP redirect target `/` and session ru).
- On registration (`user_registration_controller.ex:92-104`): onboarding session language is persisted to new user's `default_language` before `UserAuth.log_in_user`, so signup doesn't reset RU choice.
- Signed-in `/welcome` POST also persists `default_language` (`welcome_controller.ex:60-69`).
- Settings language switch (`settings_live.ex:50-83`): updates user `default_language`; if target differs from assigned route language or session language, `push_navigate` to literal `"/#{code}/settings"` with `replace: true` (`/ru/settings` or `/zh/settings`). Tests assert `/settings` → click `#settings-language-ru` redirects `/ru/settings`, click `#settings-language-zh` from `/ru/settings` redirects `/zh/settings` and reloading `/zh/settings` sets session `zh` (`language_switching_test.exs:117-149`). If already matching both, only flash `Study language updated.`
- `LibraryLive.handle_params` default redirect uses `Settings.get_persisted_user_settings/1` (uncommitted change; avoids treating default `"zh"` as explicit persisted choice when signed-in user has no settings row) and falls back to `:session_language_code` (`library_live.ex:139-150`).
- `LanguageHook` modes (`language_hook.ex:20-117`): `:require_language` (session must normalize to supported code else redirect `/welcome`); `:from_session` (assigns language from session, `:language_prefix` via `LanguageHelpers.language_prefix`: `"/ru"` for ru, `""` for zh); `:default_language` (always assigns Chinese default, records `:session_language_code` for settings/library fallback); `:set_language` exists but router uses `:from_session` for literal prefixed routes.
- URL prefix helper `LanguageHelpers.language_path/2` (`language_helpers.ex:61-71`): **zh is unprefixed (`""`)**, ru is `/ru`. Thus almost all internal links generated from `@language` on RU pages go to `/ru/...`; on ZH pages they go unprefixed (`/vocab`, `/settings`, etc.), even though literal `/zh/...` aliases exist. Settings switch explicitly uses `/zh/settings` to force pipeline.
- No persisted preference changes which route language renders; only `/` redirect and login session default use it. Explicit `/ru`/`/zh` always wins.

---

## 3. Russian feature hiding, redirects, and labels

### 3.1 Capability flags (`lib/language_app/languages/russian.ex:58-75` vs `chinese.ex:63-79`)

Russian:
```elixir
reading_aid: true, reading_aid_label: "Stress marks", reading_aid_modes: ~w(off smart full),
tones: false, tone_colors: false, tone_guesser: false, number_games: false,
listening_game: false, custom_stories: true, car_mode: true, assessment: false
```
Chinese: same keys with `Pinyin`, `tones: true`, `tone_colors: true`, `tone_guesser: true`, `number_games: true`, `listening_game: true`, `assessment: true`.

Feature gating in UI:
- `#nav-practice` conditional on `assessment` (`layouts.ex:170-177`) → absent RU, present ZH.
- Library action links `#library-tone-guess-link`, `#library-listening-game-link` conditional on `tone_guesser`/`listening_game` and sign-in (`library_live.ex:994-1011`) → absent RU.
- Vocab links `#tone-guess-link`, `#listening-game-link` same (`vocab_live.ex:599-632`) → absent RU.
- Listening game numbers hub `:if={@language_features[:number_games]}` (`listening_game_live.ex:335`) (not reachable RU).
- Settings `#tone-colors-input` conditional on `tones` (`settings_live.ex:489-498`) → absent RU.
- Reader settings `#tone-colors-toggle` conditional on `Languages.tones?` (`reader_components.ex:759-760`) → absent RU; `pinyin-mode-*` present with stress labels.
- `#traditional-note` is **not** feature-gated → visible for RU (leftover).
- Custom story / car mode / community / flashcards remain available for RU (no capability gate around them).

### 3.2 Redirects for RU-only unsupported routes

All are LiveView `mount` redirects to `language_home_path(socket.assigns.language)` (`/ru`) with flash `:error`; verified via Playwright and screenshots:
| URL | Flash copy | Destination | Source |
|---|---|---|---|
| `/ru/vocab/tone-guess` | `This feature is not available for Russian yet.` | `/ru` | `tone_guess_live.ex:42-46` |
| `/ru/vocab/listen` | `This feature is not available for Russian yet.` | `/ru` | `listening_game_live.ex:52-56` |
| `/ru/practice` | `Pronunciation practice is not available for Russian yet.` | `/ru` | `practice_live.ex:35-39` |
| `/ru/practice/setup` | `Pronunciation practice is not available for Russian yet.` | `/ru` | `practice_setup_live.ex:22-26` |
| `/ru/vocab/listen/numbers` | `Number games are not available for Russian yet.` | `/ru` | `numbers_listen_live.ex:23-27` |
| `/ru/vocab/listen/numbers/spot` | `Number games are not available for Russian yet.` | `/ru` | `number_spot_live.ex:24-28` |
| `/ru/stories/#{chinese_id}` | `Story not found.` | `/ru` | `reader_live.ex:55-65,137-142` |

For Chinese routes these features remain available and Chinese behavior/tests are intended unchanged; RU-only guards pattern-match `%{assigns: %{language_code: "ru"}}` before normal mount.

### 3.3 Level / reading labels: CEFR A1–C2 vs HSK

- `Languages.Russian` maps integer levels `1..6` to `A1,A2,B1,B2,C1,C2` (`russian.ex:18,30-34`); `Chinese` maps `1..9` to `HSK 1..9` (`chinese.ex:24-28`). `level_from_string` accepts numeric or label forms per language.
- All level rendering goes through `Languages.level_label(language, level)`:
  - Library cards, filters, new shelf (`library_live.ex:386,470,807,1238`; `library_components.ex:67-68`).
  - Community cards/filter (`community_live.ex:136,288,416`).
  - Car mode category buttons and story card (`car_mode_live.ex:583,1699`; fallback string still `"HSK #{story.hsk_level}"` at 1779).
  - Custom story level select options, known-words hints, suggestion, request cards (`custom_story_live.ex:522-526,550-554,855,860,942-943,990-991` + request list).
  - Flashcards header pill/filter pills/empty title (`flashcards_live.ex:660,1147,1219`).
  - Vocab `hsk_badge` (`vocab_components.ex:99-111,245-251`).
  - Reader word-sheet badge, page title/JSON-LD educationalLevel (`reader_components.ex:430,2436-2451`; `reader_live.ex:77,105`).
  - Welcome/settings language card details (`welcome_controller.ex:83,89`; `settings_live.ex:260,266`).
- Reading aid labels:
  - `reading_aid_label("ru")` = `Stress marks`; reader sheet heading `Stress marks`, current `No stress marks`/`Smart`/`Full stress marks`; settings heading `Stress marks mode`; settings option subtitle still `No pinyin`.
  - Chinese uses `Pinyin`, `No pinyin`, `Full pinyin`, `Pinyin mode`.
- Audio/voice labels: Custom story `Svetlana · warm female` default; `Dariya · clear female`; `Dmitry · male` (`speech.ex:202-204`, Russian speech map `russian.ex:77-91`). Flashcard browser TTS uses `ru-RU` and ru voice selection from `data-language`.

### 3.4 Leftover Chinese/Mandarin copy or IDs in Russian UI (reference behavior; decide match vs fix for mobile)

If strict visual parity means matching the reference as-is, these are observable in RU:
- Library: `读故事` tagline; `Привет，` full-width comma; `Search English, pinyin, or Chinese characters…`; `Find stories by meaning, pinyin, or characters — ranked by how often the word appears.`; IDs `#hsk-filters`, `#filter-hsk-*`, `#library-category-*`; data/title IDs `story-title-zh`.
- Reader: `#pinyin-mode-*`, `#word-sheet-pinyin`, `#token-*-pinyin`, `data-pinyin`, `data-pinyin-mode`; settings sheet subtitle/helper text; token readings are dictionary lemma readings with stress marks (not surface inflection stress); no tone color toggle; `#car-current-pinyin`/`#car-current-zh-text` IDs in car mode.
- Settings: `Off` subtitle `No pinyin`; helper `Show pronunciation above characters as you read.`; `Traditional Chinese`/`Phase 2` note visible; IDs `#pinyin-mode-*`, `#pinyin-mode-label`, `#pinyin-mode-select`.
- Vocab: search placeholder `Hanzi, pinyin, or English`; IDs `vocab-word-*`; `hsk_badge` function name/class names (not visible text).
- Flashcards: mode tooltip `Show the Mandarin characters`; IDs `#flashcard-hanzi`, `#flashcard-pinyin`; level parser accepts 1..9 (only RU data 1–6 rendered).
- Custom story: Step 1 word-list card description `Give us your own Chinese words or phrases as a pool.`; story-name placeholder `My trip to Beijing / 我的旅行`; status/request labels `Prefers my word list`; DOM/URL param names `hsk_level`, `#custom-hsk-level`, `#custom-hsk-suggestion`.
- Car mode: options copy `English mode` / `Shadow mode` / `Repeat sentence` say `Chinese` (not Russian); play screen reading line uses unaccented sentence `pinyin` (no stress); story search haystack includes `"hsk #{level}"`; fallback `"HSK #{level}"` remains in template; IDs `#car-category-hsk-*`, `#car-current-zh-text`.
- Account: quick link subtitle `Pinyin, theme, font size, and audio`; stats aggregate across languages (no language filter).
- Categories: word counts aggregate across languages (`categories_live.ex:198-201`); categories shared language-wide.
- Auth/legal/meta: login/register brand tagline `Mandarin Graded Reader`; root default title/description/OG alt Mandarin; privacy/terms text Mandarin-centric; footer attribution page now includes Russian section.
- Listening/Tone/Number/Practice: hidden/redirected; their internal UI/copy remains Chinese-only (`HSK`, `Chinese characters`, `pinyin`); RU users only see redirect flash.
- Shared IDs/classes intentionally retain `hsk`/`zh`/`pinyin` names (e.g. `#hsk-filters`, `.font-cjk`, `#story-title-zh`); these are stable DOM IDs used by existing tests for both languages.

---

## 4. Screenshots and capture notes

Directory: `/Users/nathan/coding/language_device/.claude/plans/russian-language-support/research/ref-ru-screens/`
Capture script: `capture-ref-ru.mjs` (regenerate with `node capture-ref-ru.mjs http://127.0.0.1:4011`); results metadata `capture-results.json`.
Viewport for all: **390×844** (mobile, DPR 1), matching reference mobile-first shell. `*-full.png` = Playwright `fullPage: true`; viewport files are above-the-fold at 390×844. Note full-page screenshots paint the fixed bottom nav/flash overlay in their fixed viewport position, sometimes mid-page (artifact of Playwright fullPage with `position: fixed`); viewport screenshots show true placement.

Test user/data setup (created via `MIX_ENV=dev mix run /tmp/t2_setup_user2.exs` on reference dev DB):
- username `t2_reviewer`, password `password1234`, id 7, credits 150, terms accepted.
- `user_settings`: `default_language: "ru"`, `pinyin_mode: "full"`, `show_english: true`, `tone_colors: true`, theme light, font size medium, shadow/continuous false.
- 12 RU words marked (mix needs_practice/learning/known) + 8 ZH words; categories `Lesson 1`, `Travel`; story progress on RU story 122 (`Моя семья`) and ZH story 1 (`Hello!`).
- `capture-ref-ru.mjs` logs in via `/users/log-in` on `127.0.0.1:4011`; anonymous screenshots use fresh contexts (no cookies). Chinese library screenshot `03` selects Chinese through `/welcome`; Chinese settings/custom/community/car use unprefixed legacy routes to show Chinese UI (verified these render zh even with session ru).

Files captured (53 images):
- Onboarding: `01-onboarding-welcome.png`, `01b-onboarding-welcome-full.png`.
- Library: `02-library-ru-anon.png`, `02b-library-ru-anon-full.png`, `03-library-zh-anon.png`, `03b-library-zh-anon-full.png`, `10-library-ru-logged-in.png`, `10b-library-ru-logged-in-full.png`, `36-library-zh-prefix.png`.
- Reader: `04-reader-ru.png`, `05-reader-ru-reading-settings.png`, `05b-reader-ru-reading-settings-full.png`, `06-reader-ru-word-sheet.png`, `07-reader-zh.png`, `08-reader-zh-reading-settings.png`, `09-reader-ru-crosslang-redirect.png`.
- Vocab: `11-vocab-ru.png`, `11b-vocab-ru-full.png`, `12-vocab-ru-import.png`, `12b-vocab-ru-import-full.png`, `30-categories-ru.png`.
- Flashcards: `13-flashcards-ru.png`, `14-flashcards-ru-revealed.png`, `15-flashcards-ru-settings.png`.
- Settings: `16-settings-ru.png`, `16b-settings-ru-full.png`, `18-settings-zh.png`, `18b-settings-zh-full.png`.
- Custom story: `19-custom-ru-step1.png`, `19b-custom-ru-step1-full.png`, `20-custom-ru-prompt.png`, `20b-custom-ru-prompt-full.png`, `21-custom-ru-wordlist.png`, `21b-custom-ru-wordlist-full.png`, `22-custom-ru-stories.png`, `23-custom-zh-step1.png`, `24-custom-zh-prompt.png`.
- Community: `25-community-ru.png`, `26-community-zh.png`.
- Car mode: `27-car-mode-ru-select.png`, `27a-car-mode-ru-select-full.png`, `27b-car-mode-ru-options.png`, `27c-car-mode-ru-options-full.png`, `27d-car-mode-ru-play.png`, `28-car-mode-zh-select.png`.
- Account: `29-account-ru.png` (categories screenshot `30-categories-ru.png` is listed under Vocab above).
- RU-only redirects (all captured after redirect at `/ru` with flash visible): `31-ru-tone-guess-redirect.png`, `32-ru-listening-redirect.png`, `33-ru-practice-redirect.png`, `33b-ru-practice-setup-redirect.png`, `34-ru-numbers-redirect.png`, `34b-ru-number-spot-redirect.png`.
- Legal: `35-attribution.png`.

None failed (`53/53` per `capture-results.json`). No screenshots for cloze/daily/roadmap because no such routes exist in reference; no content screenshots for listening/tone/numbers/practice under RU because they redirect (redirect flashes are captured).

---

## 5. Concrete file references (reference repo paths)

Core routing/onboarding/session:
- `lib/language_app_web/router.ex:21-27` (`:language_zh`/`:language_ru` pipelines), `:69-74` (`/welcome`), `:115-140` (unprefixed public + `:public_story` exemption), `:142-167` (unprefixed authenticated), `:177-221` (literal `/zh` & `/ru` scopes).
- `lib/language_app_web/language_hook.ex:20-28` (`:require_language`), `:30-46` (`:from_session` incl. uncommitted `:session_language_code`), `:48-59` (`:default_language`), `:61-111` (`:set_language`/`assign_language`).
- `lib/language_app_web/language_helpers.ex:12-21,31-71,81-115`.
- `lib/language_app_web/plugs/put_language_session.ex:1-13`.
- `lib/language_app_web/controllers/welcome_controller.ex:20-46,48-58,60-92`; `controllers/welcome_html/new.html.heex:1-71`.
- `lib/language_app_web/user_auth.ex:41-53,61-75,172-192,202`; `controllers/user_registration_controller.ex:92-104`.
- `lib/language_app_web/controllers/user_session_controller.ex:19-66,107-111`.
- `lib/language_app/languages/russian.ex:18-75,77-91`; `lib/language_app/languages/chinese.ex:24-79`.

Shared layout/components:
- `lib/language_app_web/components/layouts.ex:73-95` (language paths/features), `:126-145` (footer), `:148-193` (bottom nav + practice gate), `:202-216` (Mandarin meta defaults), `:246-309` (brand/tagline).
- `lib/language_app_web/components/layouts/root.html.heex:1-35` (default title/OG alt Mandarin).
- `lib/language_app_web/components/library_components.ex:1-130` (story card level pill `A1`, title IDs).
- `lib/language_app_web/components/vocab_components.ex:21-125,245-272` (word card, `hsk_badge`, level label).
- `lib/language_app_web/components/settings_components.ex:1-180` (option chips, speed/pause labels).
- `lib/language_app_web/components/reader_components.ex:21-88` (top bar), `:326-384` (token span/reading aid), `:393-570` (word sheet), `:677-780,2436-2451` (reading settings sheet + RU labels), `:1199-1402` (audio player).
- `lib/language_app_web/components/reader_helpers.ex:164-192,210-225` (reading/tone logic); `assets/css/app.css:384-403` (fonts; no Russian-specific CSS).

LiveViews:
- `lib/language_app_web/live/library_live.ex:136-168` (home redirect + session/persisted preference), `:342-349` (progress language filter), `:467-473` (New at A1), `:615-631` (prefix-preserving base path), `:696-698` (greeting), `:705-755` (header/tagline/greeting), `:968-1012` (feature-gated action links), `:1115,1139-1141` (leftover search copy), `:1215-1242` (level filters A1..C2).
- `lib/language_app_web/live/reader_live.ex:55-65,70-125,137-142,1260-1290,1116,1128-1157`.
- `lib/language_app_web/live/vocab_live.ex:192-218,352-371,440-510,599-632,735-746,799-818`.
- `lib/language_app_web/live/flashcards_live.ex:93-165,530-547,623-639,955-974,1128-1151,1215-1222,1403-1410,1466-1503,1766-1780`.
- `lib/language_app_web/live/settings_live.ex:50-83,251-291,375-424,452-498,619-640,840-851`.
- `lib/language_app_web/live/custom_story_live.ex:33-46,441-455,522-526,550-554,600-720,780-841,937-952,982-996,1053-1079`.
- `lib/language_app_web/live/community_live.ex:24-27,107-117,136,170-181,241-289,350-366,416-489`.
- `lib/language_app_web/live/car_mode_live.ex:559-585,1433-1440,1680-1703,1779-1780,1801-1827,1931-1932,2034-2035,2076,2328-2356,2984-2995,3013-3015`.
- `lib/language_app_web/live/account_live.ex:15-25,150-165`; `lib/language_app_web/live/categories_live.ex:194-203,236-440`.
- `lib/language_app_web/live/tone_guess_live.ex:42-46`; `listening_game_live.ex:52-56,250-320,588,699-700`; `numbers_listen_live.ex:23-27`; `number_spot_live.ex:24-28`; `practice_live.ex:35-39`; `practice_setup_live.ex:22-26`.
- `lib/language_app_web/controllers/legal_html/attribution.html.heex:1-47`; `controllers/legal_controller.ex:18-35`.

Tests:
- `test/language_app_web/live/language_onboarding_test.exs:7-133` (first-run redirect, welcome IDs/no nav, RU/zh choice persistence/reload, invalid 422, signed-in persist, login restore, logout preservation).
- `test/language_app_web/live/language_switching_test.exs:40-68` (library filtered per language, no `#language-switch`, A1 vs no HSK, `/ru?q=` reload), `:70-78` (RU reader/cross-language rejection), `:84-95` (RU tone-guess redirect), `:97-106` (signed-in default_language `/`→`/ru`), `:108-115` (attribution licenses), `:117-149` (settings language card switch/persist/session `/zh/settings`), `:151-163` (no library switcher, settings section IDs), `:165-179` (RU hidden feature links/redirect), `:181-219` (CEFR A1 labels in library/car/custom/flashcards).
- `test/support/conn_case.ex:88-120` (default test conn starts with session `language_code: "zh"`; `build_conn_without_language/0`; `log_in_user/2` restores user default language).

Reference capture command notes:
- Reference app dev server invocation observed: `SHELL` processes `mix phx.server` (Elixir 1.19.4-otp-27) with `PORT=4011` and another at `PORT=4010` in `/Users/nathan/coding/language_app/language_app`; served with pending migration fixed by `MIX_ENV=dev mix ecto.migrate`.
- If recapturing: `curl -s http://127.0.0.1:4011/welcome` should return 200; fresh `curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' http://127.0.0.1:4011/` should return `302 .../welcome`; `http://127.0.0.1:4000` is not the reference app.
- Screenshot script is self-contained and lists all URLs; user `t2_reviewer`/`password1234` exists in reference dev DB after setup (not in source/seeds). For a clean DB, create the user/settings/vocab/progress similarly before running logged-in shots.
