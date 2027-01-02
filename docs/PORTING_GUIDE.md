# Screen Porting Guide (Phoenix LiveView → React)

Read this before porting a screen. The goal is **pixel-faithful parity** with the
reference BornFluent web app at `/Users/nathan/Coding/language_app/language_app`
(HEEx templates + `assets/css/app.css`) while running as a local-first React app.

## Repo layout

```
app/                     Capacitor + React + Vite + TypeScript app (what you edit)
  src/styles/app.css     exact Tailwind v4 + daisyUI theme copy from the reference
  src/components/        shared components (Icon, Brand, AppShell, FlashGroup, AuthGuard)
  src/lib/               store, catalog, api, media/audio, ported domain logic
  src/pages/             one file per route
  src/test/              fixtures.ts + utils.tsx (renderApp test harness)
  public/content/        bundled catalog.json + dictionary.json (loaded at boot)
  public/covers/         bundled story covers
api-mock/                local reference/dev API server (port 8787) implementing docs/MOBILE_API_PLAN.md
content/                 seed content copied from the reference app (stories/dictionary/media)
docs/MOBILE_API_PLAN.md  API contract the app is written against
```

## Reference sources

| Screen | Route | LiveView / template | Components / JS |
|---|---|---|---|
| Library | `/` | `lib/language_app_web/live/library_live.ex` | `components/library_components.ex` |
| Reader | `/stories/:id` | `live/reader_live.ex` | `components/reader_components.ex`, `components/reader_helpers.ex` (+ `assets/js/app.js` hooks) |
| Vocab | `/vocab` | `live/vocab_live.ex` | `components/vocab_components.ex` |
| Flashcards | `/vocab/review` | `live/flashcards_live.ex` | colocated hooks in that file |
| Tone guess | `/vocab/tone-guess` | `live/tone_guess_live.ex` | colocated hooks |
| Listening | `/vocab/listen` | `live/listening_game_live.ex` | `components/listening_game_live`/colocated |
| Practice | `/practice` | `live/practice_live.ex` | `components/practice_components.ex`, `assets/js/practice.js`, `assets/js/practice/f0.js` |
| Practice setup | `/practice/setup` | `live/practice_setup_live.ex` | colocated `.PracticeMicSetup` |
| Car mode | `/car-mode` | `live/car_mode_live.ex` | colocated `.CarAudio` |
| Community | `/community` | `live/community_live.ex` | — |
| Custom wizard | `/custom`, `/custom/new/:kind`, `/custom/stories` | `live/custom_story_live.ex` | — |
| Settings | `/settings` | `live/settings_live.ex` | `components/settings_components.ex` |
| Account | `/account` | `live/account_live.ex` | `components/account_components.ex` |

(The reference root is `/Users/nathan/Coding/language_app/language_app`.)

## Porting rules

1. **Copy markup and Tailwind classes verbatim** from the HEEx render blocks.
   Keep element ids (e.g. `id="login-submit"`) — tests/automation rely on them.
   Replace `<Layouts.app ...>` with `<AppShell activeNav="..." hideNav={...} hideFooter={...} mainClass="...">`
   (`AppShell` mirrors `Layouts.app/1`, including footer + bottom nav + flash group).
2. Use the shared `<Icon name="hero-..."/>` for `<.icon name="hero-..." class="...">`.
   `<.link navigate={~p"/x"}>` → `<Link to="/x">`; `patch` → `Link` (state lives in
   React/URL search params); `href` external → `<a>`.
3. `phx-click="event"` → `onClick` mutating React state (or the store actions below).
   `phx-change` → `onChange`; `phx-submit` → form `onSubmit` + `preventDefault`.
   `phx-debounce` → debounce with a small hook/timer when it matters.
4. Inputs use the shared markup from `core_components.ex`:
   ```html
   <div class="fieldset mb-2">
     <label for="id"><span class="label mb-1">Label</span>
       <input id="id" class="w-full input" ... />
     </label>
     <p class="mt-1.5 flex gap-2 items-center text-sm text-error">
       <Icon name="hero-exclamation-circle" className="size-5" />msg</p>
   </div>
   ```
   Same for `.select`, `.textarea`, `.checkbox`, `.toggle`. Buttons use
   `btn btn-primary` / `btn btn-soft` (see `app/src/styles/app.css`).
5. Tailwind classes with dynamic Elixir helpers (e.g. `level_gradient(level)`)
   must be ported as explicit class strings or a helper returning the exact
   strings. **Do not invent new class names that Tailwind can't see** — put any
   new dynamic classes in full string literals in the source so v4 scans them.
6. LiveView JS hooks → React `useEffect`/refs. Colocated hook JS may be long;
   simplify only internal mechanics, never the visual result. Audio timing must
   follow the app's media contract:
   - Chapter audio: `chapter.audioKey` (one MP3 per chapter), sentence offsets
     `sentence.audioStartMs/audioEndMs` are absolute offsets in the chapter MP3.
   - `token.startMs/endMs` are **relative to the sentence clip**; chapter
     offset = `sentence.audioStartMs + token.startMs`.
   - Word audio: `dictionaryEntry.audioKey` (standalone clip).
   - Sentence audio: `sentence.audioKey` (standalone clip) preferred; else
     chapter slice (`audioStartMs..audioEndMs`).
7. The app is **offline/local-first**: never call the Phoenix LiveView
   endpoints. Use the store and `api` client only (see below). Persisted local
   state survives reloads automatically.
8. Keep TypeScript strict-clean (`cd app && npx tsc --noEmit`). Do not edit
   shared files (`src/lib/*`, `src/styles/app.css`, `src/components/Icon|Brand|AppShell|FlashGroup|AuthGuard.tsx`,
   `src/App.tsx`) — if you need a shared helper, put it in a page-owned file
   under `src/components/<feature>/` and mention it in your report. If you
   believe a shared file has a bug, report it instead of editing.
9. **Do not touch another agent's page files.** Only create/edit the page files
   and feature components assigned to you, plus your own tests.
10. Add `src/pages/<Page>.test.tsx` vitest tests (React Testing Library) using
    the harness in `src/test/utils.tsx`:
    ```tsx
    import { renderApp, screen, waitFor, defaultApiMock } from '../test/utils';
    const { ... } = await renderApp({ route: '/', signedIn: true, state: {...}, api: defaultApiMock({signedIn:true}) });
    expect(screen.getByText('...')).toBeInTheDocument();
    ```
    `renderApp` boots the real `AppProvider` + router with fixture
    catalog/dictionary (`src/test/fixtures.ts`: 3 stories, 24 dictionary entries,
    IDs 1..3) and a mocked fetch. You can pass `state` overrides (see
    `PersistedState` in `src/lib/store.tsx`) to seed word/story progress.
    Component tests should cover render + key interactions (clicks, filters,
    sheets, form submit), not implementation details.

## Store & lib API (what to use)

`import { useApp } from '../lib/store'` gives the full local-first state/actions:

- `catalog`: `CatalogIndex` (`stories`, `officialStories` sorted like the web,
  `storyById`, `storyBySlug`, `levels`, `sentenceById`, `sentenceStory`, `chapterById`),
  `dictionary`: `DictionaryIndex` (`entries`, `byId`, `bySimplified`, `byKey`).
- `user`, `signedIn`, `login`, `register`, `logout`, `setCredits`, `refreshUser`.
- `settings` (`UserSettings`, camelCase: `pinyinMode`, `showEnglish`,
  `toneColors`, `theme`, `fontSize`, `playbackSpeed`, `autoScroll`,
  `continuousReading`, `flashcardMode`, `shadowReading`, `shadowPauseSeconds`,
  `repeatSentence`, `repeatPauseSeconds`), `updateSettings(patch, {persist?})`,
  `applyThemeChoice(theme)`.
- Words: `getWordProgress(entryId)`, `markWord(entryId, status, {tagIds?, referenceSentenceId?})`,
  `reviewWord(entryId, rating, now?)` → updated progress (Rating `'again'|'hard'|'good'|'easy'`),
  `importWords(input, {tagIds?, tagNames?, status?, addToExisting?})` → `{imported, updated, createdEntries, invalid, duplicates, tags, entryIds, importedEntryIds}`,
  `setWordTags(entryId, tagIds)`, `addWordTag(entryId, tagId)`, `removeWordTag(entryId, tagId)`,
  `toggleWordTag(entryId, tagId)`, `createTag(name)`, `createTagStrict(name)`,
  `updateTag(tagId, name)`, `deleteTag(tagId)`, `tags`, `wordProgress` (`tagIds: number[]`).
  Due helpers: `dueWords(opts)`, `dueCount(opts)`, `dueTagCounts(opts)`, `dueLevelCounts(opts)` —
  opts `{tags?: 'all'|'untagged'|{tagIds: number[], match: 'any'|'all'}, hskLevel?, now?, limit?}`.
  `dueTagCounts` returns `{all, untagged, tags: Record<tagId, count>}`.
- Tags manager route is `/vocab/tags` (legacy `/vocab/categories` canonicalizes). Vocab filters
  use URL params `filter`, `q`, `tags` (`untagged` or comma-separated ids), `tag_match`
  (`any|all`), `edit_tags`, `import`; flashcards use `tags`, `tag_match`, `level` plus session
  params (legacy `category=` is read and canonicalized).
- Stories: `getStoryProgress(storyId)`, `updateStoryProgress(storyId, attrs)`,
  `storyStats(storyId)` → `{known,total,percent}`, `storyWordCount(storyId)`.
- Listening: `listeningMisses`, `recordListeningResult(sentenceId, score, passingScore=80)`.
- Offline: `offline` (`{autoCacheStories, vocabDownload}`), `online`,
  `isStoryCachedNow(storyId)`, `cacheStoryNow(storyId)`, `markStoryListened(storyId)`
  (call when a story chapter/listening finishes — auto-caches the story when
  enabled), `startVocabDownload()`, `cancelVocabDownload()`,
  `clearOfflineDownloads()`, `setAutoCacheStories(bool)`.
- Feedback: `pushFlash('info'|'error', msg)`, `flash`.
- `errorMessage(err)` helper (exported from store) for API errors.

Ported pure logic (already written + tested, import as needed):

- `src/lib/readerHelpers.ts` (pinyin display/tone classes/segments/font sizes/percent complete/speaker badges/formatTime...). Read its exports & doc comments.
- `src/lib/srs.ts`, `src/lib/settings.ts` (`validateSettings`).
- `src/lib/flashcards.ts` (queue/requeue/rating labels/counts/tag+level options for multi-tag ANY/ALL/untagged scopes — check exports).
- `src/lib/toneGuess.ts` (tone pools, word rounds, sentence rounds, helpers).
- `src/lib/listening.ts` (listening rounds, available counts, miss logic).
- `src/lib/catalog.ts` (`loadCatalogJson`, indexes, `storyKnownWordStats`, `storyWordCount`, `formatPublishedDate`).

Media & audio:

- `src/lib/mediaStore.ts`: `resolveMedia(key)` → `{webUrl, nativeUrl, cached}` (use for
  one-shot audio playback: `playKey(key)` in `audio/clipPlayer.ts` resolves it for you).
- `src/lib/audio/clipPlayer.ts`: `playWordClip(entry)`, `playSentenceClip(sentence, chapter?)`,
  `playKey(key)`, `playSegment(key, startMs, endMs)`, `playUrl(url)`, `stopClip()` — for
  word/sentence/flashcard one-shot playback.
- `src/lib/audio/PlayerProvider.tsx` (`usePlayer()`): global background-capable queue
  player used by Reader + Car Mode. Queue entries:
  `{id, url, nativeUrl, startMs?, endMs?, gapAfterMs?, meta?: {title, artist, album, artworkUrl, storyId, chapterId, sentenceId}}`.
  **Urls must be resolved first**: `const m = await resolveMedia(key)` then
  `{url: m.webUrl, nativeUrl: m.nativeUrl}`. `playQueue(entries, startIndex, {rate, autoplay})`,
  `play/pause/toggle/seek(positionMs)/setRate/stop`, `snapshot`
  (`playing, buffering, index, positionMs, durationMs, rate, queueLength, ended`),
  `currentEntry`, `entries`, `error`. `snapshot.positionMs` is relative to the current
  entry clip start; `snapshot.durationMs` is the clip duration.
- For Car Mode / Reader, build queue entries from sentences using the sentence clip
  (`sentence.audioKey`) or chapter slices; call `markStoryListened(storyId)` when a
  chapter / story playback completes.

API client (`src/lib/api.ts`): `api.login/register/logout/me`, `api.getSync/postSync`,
`api.communityStories/communityLiked/communityLevels/toggleUpvote`,
`api.customOptions/validateWordList/createCustomRequest/customRequests/customRequest`,
`api.gradeListening/listeningMisses`, `api.practiceConfig/assessPractice/practiceAttempt`.
Errors are `ApiError` with `.status`, `.code`, `.fields`, `.message`; network failures
have `status === 0` (`code === 'network_error'`). Handle offline gracefully in the UI
(show the reference's error state / flash, keep local state working). Web builds use
same-origin `/api` (proxied to the mock on `:8787` in dev/preview); native builds default
to `https://bornfluent.app` and use `VITE_API_BASE_URL` to point at the mock
(`http://localhost:8787` on iOS simulator, `http://10.0.2.2:8787` on Android emulator).

## Routing & URL state

Use `useSearchParams`/`useParams`/`useNavigate` from `react-router-dom`. Mirror the
reference URL params exactly (e.g. Library `q, level, category, page` (story category);
Vocab `filter, q, tags, tag_match, edit_tags, import`; Tags manager `edit`;
Flashcards `mode, tags, tag_match, level, seed, card, ...`; Listening `level, seed, q, a, s, r, m`;
Tone guess `set, level, seed, q, picked, ans, c, words`; Practice `mode, level, id`;
Car mode `step, stories, ...`). Prefer replacing the current URL when state changes
without adding history entries (like `push_patch`).

## Verification

- `cd app && npx tsc --noEmit` must pass.
- `cd app && npx vitest run src/pages/<YourPage>.test.tsx` must pass.
- Optionally run the dev server (`http://localhost:5173`, mock API already running on
  :8787) and compare your screen with the reference — the reference app is a Phoenix
  app in `/Users/nathan/Coding/language_app/language_app` (you can read its templates
  and tests; `test/language_app_web/live/*_test.exs` are useful behavioral specs).
- Report: files changed, store/API calls made, anything not ported and why, test results.


## Language routes (`zh`, `ru`, `es`, `fr`)

Russian routes are literal `/ru/*` aliases, Spanish routes `/es/*`, and French routes `/fr/*`; Chinese remains unprefixed (and `/zh/*` also works). Use `languagePath(language, path)` from `app/src/lib/languages.ts` for every internal link. Feature gating uses `languageConfig(language).features`; levels use `levelLabel`/`parseLevel`; per-language strings use `languageConfig(language).ui`. Never branch on `language === 'ru'` when a feature flag or config field exists (`tones`, `toneColors`, `numberGames`, etc.).
