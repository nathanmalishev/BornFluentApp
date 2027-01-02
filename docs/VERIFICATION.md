# Verification evidence

This file records the concrete checks run while building the mobile app, including the native
offline/background-audio verification on the Android emulator.

## Test matrix (initial parity run — historical)

| Suite | Command | Result |
|---|---|---|
| Unit/component | `cd app && npx vitest run` | 243 passed, 11 skipped (contract, opt-in) |
| API contract vs mock | `cd app && API_BASE_URL=http://127.0.0.1:8787 npm run test:contract` | 11 passed |
| Mock API | `cd api-mock && npm test` | 13 passed |
| E2E web mobile | `cd app && npx playwright test` | 14 passed |
| Android unit tests | `cd app/android && ./gradlew testDebugUnitTest` | 7 passed (`AudioQueueStateTest`) |
| iOS planner tests | `cd app/native/ios/BornFluentAudio && xcrun swiftc Sources/AudioQueuePlanner.swift Tests/main.swift -o /tmp/bf-audio-tests && /tmp/bf-audio-tests` | 71 checks passed |
| Android build | `cd app/android && ./gradlew assembleDebug` | BUILD SUCCESSFUL |
| iOS simulator build | `xcodebuild ... -sdk iphonesimulator -destination 'generic/platform=iOS Simulator'` | BUILD SUCCEEDED |
| Screenshot parity | `cd app && npm run screens:compare` | 18/18 screens PASS (top in-flow content ≤ 5.8%) |

## Screenshot parity numbers

Compared regions: first 1,980 px (660 CSS px) of in-flow app content + 156 px bottom-nav item strip,
all at 1179×2556 (393×852 @3x). OS chrome masked via `screenshots/device-insets.json`:
web top 0 / bottom 24; iOS top 177 / bottom 102; Android top 145 / bottom 72.

- web ↔ Android top region: 0.054% – 1.095% (same Chromium/Skia rasterizer; sub-pixel glyph AA only).
- web ↔ iOS top region: 0.115% – 5.798%; iOS ↔ Android: 0.322% – 5.622%.
  Diff images show only glyph edge differences and WebKit per-line rounding accumulating in dense
  text (`18-terms` worst). Layout boxes: e.g. login primary button bounding box identical at
  957×1328 px on web/iOS/Android; login heading top offset web 500, iOS 501 (678−177), Android 500
  (645−145); content top offset (orange logo) web 97, iOS 97 (274−177), Android 97 (242−145).
- Full table: `screenshots/REPORT.md`; gallery: `screenshots/index.html`.

## Native Android offline + background audio verification

Device: `bornfluent` AVD (Android 15 / API 35, `google_apis` arm64), display overridden to
1179×2556 @ 480 dpi. App installed from `app-debug.apk` built with `VITE_SCREENSHOT_MODE=1`.

1. Fresh install (`pm clear`), launched with `bornfluent://screenshot?action=login&then=%2F` →
   signed in as `demo` against the mock API, synced 6 vocab rows + 2 story-progress rows.
2. `bornfluent://screenshot?action=cacheStory&storyId=26&then=%2Fsettings` → then
   `action=downloadVocab&limit=30&then=%2Fsettings`.
   - `adb shell run-as dev.bornfluent.app find files/media/seed/audio/hsk1-1 -name "*.mp3" | wc -l` → **21**
     (all 3 chapter MP3s + 18 sentence clips of story 26; 21/21 expected keys).
   - `... find files/media/seed/audio/words -name "*.mp3" | wc -l` → **30** (30/30 requested).
   - Found and fixed a Capacitor Filesystem race: concurrent `writeFile(recursive:true)` calls creating
     the same new parent directory could fail with `OS-PLUG-FILE-0011 Missing parent directory`;
     native writes are now serialized and the parent directory is created first (verified: 0 errors).
3. Airplane mode enabled (`adb shell cmd connectivity airplane-mode enable` → 1; Wi-Fi disabled).
4. Warm deep link `bornfluent://open?path=%2Fstories%2F26` → Reader rendered offline from bundled
   catalog/dictionary/local state.
5. Tapped the play button → `dumpsys media_session`:
   - `state=PlaybackState {state=PLAYING(3), position=3392, …}` advancing to 3709, 6465 ms;
   - `metadata: description=My Family, BornFluent, BornFluent`;
   - `AudioPlaybackService` foreground: `isForeground=true foregroundId=4107 types=0x00000002`
     with media notification (`channel=bornfluent_audio_playback`, `category=transport`).
6. Pressed HOME (`KEYCODE_HOME`), waited 4 s → state still `PLAYING(3)` with position advancing
   (3402 → 6465 ms), foreground service still running. Playback was from cached local files with no
   network (airplane mode), proving both **offline playback** and **background audio** on Android.

## Native iOS verification

- `BornFluentAudioPlugin.swift` compiles and is linked via the local pod (`BornFluentAudio.framework`
  in `App.app/Frameworks`), registered through `packageClassList` and the `getScreenshotUrl`/
  `getSafeAreaInsets`-style plugin checks; `pod install` + simulator build succeed.
- `AudioQueuePlanner.swift` (pure Foundation queue/index/segment/gap math) passes 71 standalone checks
  under `xcrun swiftc` run on macOS.
- iOS screenshots (18 screens) captured from the iPhone 15 Pro simulator show identical rendering to
  web/Android within glyph-rasterization differences.
- Interactive lock-screen/background playback was not automation-tested on iOS (no simulator tap/UI
  automation in this environment); the implementation uses AVAudioSession `.playback`,
  `UIBackgroundModes: audio`, AVPlayer queue, MPNowPlayingInfoCenter/MPRemoteCommandCenter, and the
  same JS engine contract verified on Android.

## Notes on non-identical pixels

The same React bundle and CSS render on all platforms. Remaining pixel differences are:
1. Glyph antialiasing/hinting (CoreText vs Skia) — edge-only diffs visible in `screenshots/diffs/`.
2. WebKit line-box rounding on long dense text pages (cumulative vertical spacing by a few px).
3. OS chrome masked out (status bar, cutout, home indicator, gesture bar); screenshots include native
   status bars (iOS: 9:41 override; Android: emulator time) outside the compared regions.
4. Bottom-nav translucency over different underlying scroll content on long pages (informational).


## Russian verification

Russian tests: `app/src/lib/languages.test.ts`, `app/src/pages/languageRouting.test.tsx`, `app/src/lib/russianDomain.test.ts`, `app/src/pages/russianUi.test.tsx`, `api-mock/test/russian.test.mjs`, `app/e2e/russian.spec.ts`. Content validation: `node scripts/validate-content.mjs`. Screenshot/reference comparison: `app/scripts/screenshots/compare-reference.mjs` + `screenshots/ru-intentional-deviations.json`.


## Spanish verification

Spanish tests: `app/src/lib/languages.test.ts`, `app/src/pages/languageRouting.test.tsx`, `app/src/lib/spanishDomain.test.ts`, `app/src/lib/spanishPersistence.test.ts`, `app/src/pages/spanishUiA.test.tsx`, `app/src/pages/spanishUiB.test.tsx`, `app/src/pages/NumberListeningPage.spanish.test.tsx`, `app/src/pages/NumberSpotPage.spanish.test.tsx`, `app/src/components/offline/PackList.spanish.test.tsx`, `app/src/pages/syncLanguages.test.tsx`, `app/src/lib/api.test.ts`, `app/src/lib/api.contract.test.ts`, `app/src/lib/packs.test.ts`, `api-mock/test/spanish.test.mjs`, `app/e2e/spanish.spec.ts`. Content validation: `node scripts/validate-content.mjs`. Docs: [docs/SPANISH_LANGUAGE_SUPPORT.md](SPANISH_LANGUAGE_SUPPORT.md).

| Suite | Command | Result |
|---|---|---|
| Content validation (zh + ru + es) | `node scripts/validate-content.mjs` | PASS (156 zh stories / 310 chapters / 2,400 sentences / 21,526 tokens; ru 19 source / 9 bundled; es 37 stories / 111 chapters / 573 sentences / 4,967 tokens / 549 dictionary entries / 3,939 form keys / 37 covers / 2,212 seed files) |
| Mock API | `cd api-mock && npm test` | 34 passed (incl. 7 Spanish tests) |
| Typecheck | `cd app && npm run typecheck` | PASS |
| Unit/component | `cd app && npm test` | 84 files passed, 1 skipped; 743 passed, 15 skipped |
| API contract vs fresh mock | `PERSIST=0 PORT=8795 node api-mock/src/server.mjs` + `RUN_API_CONTRACT=1 API_BASE_URL=http://127.0.0.1:8795 npx vitest run src/lib/api.contract.test.ts` | 15 passed |
| Build | `cd app && npm run build` | PASS |
| E2E (web mobile) | `cd app && npx playwright test` | 40 passed (incl. 11 `e2e/spanish.spec.ts`, 4 `e2e/russian.spec.ts`, 25 existing zh/tags/sync/offline/packs/retention) |

Spanish coverage added: language registry/aliases/CEFR helpers/routing (`languages.test.ts`, `languageRouting.test.tsx`), Spanish domain logic (number words/parsing/audio keys, listening grader, cloze inflected-token resolution, Latin vocab import, forms index, stress-mark reader helpers, CEFR flashcards) in `spanishDomain.test.ts` + updated domain test files, persistence isolation/backup v2/outbox/activity/daily/reminders in `spanishPersistence.test.ts`, UI parity in `spanishUiA/B.test.tsx`, number-game page flows in `NumberListeningPage.spanish.test.tsx`/`NumberSpotPage.spanish.test.tsx`, offline pack filtering in `PackList.spanish.test.tsx`, API client/contract/pack coverage in `api.test.ts`/`api.contract.test.ts`/`packs.test.ts` (incl. 369-key Spanish numbers pack `numbers-es`), api-mock endpoints/contracts in `api-mock/test/spanish.test.mjs`, and the full Spanish user journey in `e2e/spanish.spec.ts`.


## French verification

French tests: `app/src/lib/languages.test.ts`, `app/src/pages/languageRouting.test.tsx`, `app/src/lib/frenchDomain.test.ts`, `app/src/lib/frenchPersistence.test.ts`, `app/src/pages/frenchUiA.test.tsx`, `app/src/pages/frenchUiB.test.tsx`, `app/src/pages/NumberListeningPage.french.test.tsx`, `app/src/pages/NumberSpotPage.french.test.tsx`, `app/src/components/offline/PackList.french.test.tsx`, `app/src/lib/packs.test.ts`, `api-mock/test/french.test.mjs`, `app/e2e/french.spec.ts`. Content validation: `node scripts/validate-content.mjs`. Docs: [docs/FRENCH_LANGUAGE_SUPPORT.md](FRENCH_LANGUAGE_SUPPORT.md).

| Suite | Command | Result |
|---|---|---|
| Content validation (zh + ru + es + fr) | `node scripts/validate-content.mjs` | PASS (156 zh / 19 ru source→9 bundled / 37 es / 19 fr stories; fr 57 chapters / 285 sentences / 2,975 tokens / 520 dictionary entries / 4,676 form keys / 19 covers / 1,535 seed files) |
| Mock API | `cd api-mock && npm test` | 41 passed (incl. 7 French tests) |
| Typecheck | `cd app && npm run typecheck` | PASS |
| Unit/component | `cd app && npm test` | 91 files passed, 1 skipped; 815 passed, 16 skipped |
| API contract vs fresh mock | `PERSIST=0 PORT=8795 node api-mock/src/server.mjs` + `RUN_API_CONTRACT=1 API_BASE_URL=http://127.0.0.1:8795 npx vitest run src/lib/api.contract.test.ts` | 16 passed |
| Build | `cd app && npm run build` | PASS |
| E2E targeted | `cd app && npx playwright test e2e/french.spec.ts` | 9 passed |

French coverage added: language registry/aliases/CEFR helpers/routing (`languages.test.ts`, `languageRouting.test.tsx`), French domain logic (number words/parsing/audio keys, listening grader, cloze inflected-token resolution, French vocab import, forms index, disabled reading aid, CEFR flashcards) in `frenchDomain.test.ts` + updated domain tests, persistence isolation/backup v2/outbox/activity/daily/reminders/API language scoping in `frenchPersistence.test.ts`, UI parity in `frenchUiA/B.test.tsx`, number-game page flows in `NumberListeningPage.french.test.tsx`/`NumberSpotPage.french.test.tsx`, offline pack filtering in `PackList.french.test.tsx`, 369-key French numbers pack `numbers-fr` in `packs.test.ts`, api-mock endpoints/contracts in `api-mock/test/french.test.mjs`, and the French user journey in `e2e/french.spec.ts`.


## Vocabulary tags migration verification (categories → tags)

Backend reference: `language_app` branch `categories` @ `8418da99` (tags schemas, multi-tag filters, sync legacy aliases, `/vocab/tags`). Device changes mirror that contract with dual read/write compatibility.

| Suite | Command | Result |
|---|---|---|
| Typecheck | `cd app && npm run typecheck` | PASS |
| Unit/component | `cd app && npm test` | 75 files passed, 1 skipped; 602 passed, 13 skipped |
| Build | `cd app && npm run build` | PASS |
| E2E (web mobile) | `cd app && npx playwright test` | 29 passed (incl. new `e2e/tags.spec.ts`) |
| Mock API | `cd api-mock && npm test` | 27 passed |
| API contract vs fresh mock | `API_BASE_URL=http://127.0.0.1:8789 RUN_API_CONTRACT=1 npm run test:contract` | 13 passed |
| Bottom-nav perf | `cd app && npm run perf:nav` | PASS (all budgets met) |

Tag coverage added: persisted state/outbox/backup legacy migration (`src/lib/tags.test.ts`, `syncQueue.test.ts`, `backup.test.ts`), tag CRUD + URL edit (`TagsPage.test.tsx`), multi-tag Vocab filters/editor/import (`VocabPage.test.tsx`), flashcards ANY/ALL/untagged + legacy category params (`flashcards.test.ts`, `FlashcardsPage.test.tsx`), car queue + custom story tag picking, mock sync tag/legacy semantics, contract round-trips, and end-to-end tags flow (create/rename, multi-tag import, filters, scoped review, legacy redirect, delete keeping other tags).

Not run here: native builds/screenshot parity recapture (`screens:web`/`screens:ios`/`screens:android`/`screens:compare`) — screenshot scripts/routes were updated to `/vocab/tags`; recapturing device replays requires the native toolchains/reference backend.

## Vocab-tags review fixes verification (sync identity, outbox migration, tombstones)

| Suite | Command | Result |
|---|---|---|
| Typecheck | `cd app && npm run typecheck` | PASS |
| Unit/component | `cd app && npm test` | 76 files passed, 1 skipped; 612 passed, 13 skipped |
| Mock API | `cd api-mock && npm test` | 27 passed |
| API contract vs fresh mock | `API_BASE_URL=http://127.0.0.1:8790 npm run test:contract` | 13 passed |
| Build | `cd app && npm run build` | PASS |
| E2E targeted (tags/sync/features/journey) | `cd app && npx playwright test e2e/tags.spec.ts e2e/sync.spec.ts e2e/features.spec.ts e2e/journey.spec.ts` | 19 passed |

Review-fix coverage: canonical tag id adoption + legacy collision relocation + outbox/word remapping (`src/lib/tags.test.ts`, `syncQueue.test.ts`), legacy outbox `categoryId` → `tagIds` migration, durable local deletion tombstones with no delete payloads and backend-aligned mock no-op (`syncQueue.test.ts`, `api-mock/test/api.test.mjs`, `e2e/tags.spec.ts` reload suppression), additive backup v2 legacy aliases (`backup.test.ts`), and TagChip palette parity (`TagChip.test.tsx`). Not run: full Playwright suite (only the four affected specs above), native builds, screenshot recapture.

## Vocab-tags rename suppression verification

| Suite | Command | Result |
|---|---|---|
| Typecheck | `cd app && npm run typecheck` | PASS |
| Targeted unit | `cd app && npx vitest run src/lib/tags.test.ts src/lib/syncQueue.test.ts src/pages/syncUx.test.tsx src/pages/backgroundSync.test.tsx src/pages/TagsPage.test.tsx` | 5 files passed; 50 passed |
| Unit/component | `cd app && npm test` | 76 files passed, 1 skipped; 617 passed, 13 skipped |
| Mock API | `cd api-mock && npm test` | 27 passed |
| Build | `cd app && npm run build` | PASS |
| E2E targeted (tags/sync) | `cd app && npx playwright test e2e/tags.spec.ts e2e/sync.spec.ts` | 3 passed (run against a fresh mock on :8791; :8787 was occupied by a pre-existing mock) |

Rename-suppression coverage: tombstone-only `suppressTag` preserves pending local tag upserts and is not counted as server work (`syncQueue.test.ts`), `enqueueDeletedTag` still removes pending upserts for real deletes, `remapOutboxTagIds` leaves suppressed tombstones keyed by their old server id, and tags tests cover hydrate-before-flush local rename retention plus canonical-id adoption with tombstone isolation across subsequent syncs.

## Drift remediation verification (device master ↔ backend main)

Scope: device-side drift cleanup from `docs/DRIFT_PLAN.md` (content-alignment baseline, repo hygiene, legal/license sync, canonical domain, content validation, API contract coverage, and docs updates). Backend account-deletion/UGC/public-page work is tracked in the backend repo's `docs/STORE_PUBLISH_BACKEND.md`.

| Check | Command | Result |
|---|---|---|
| Content validation (zh + ru) | `node scripts/validate-content.mjs` | PASS (156 zh stories / 310 chapters / 2,400 sentences / 21,526 tokens; ru 19 source / 9 bundled) |
| Mock API | `cd api-mock && npm test` | 27 passed |
| Typecheck | `cd app && npm run typecheck` | PASS |
| Unit/component | `cd app && npm test` | 76 files passed, 1 skipped; 625 passed, 14 skipped |
| API contract vs mock | `PERSIST=0 PORT=8795 node api-mock/src/server.mjs` + `RUN_API_CONTRACT=1 API_BASE_URL=http://127.0.0.1:8795 npx vitest run src/lib/api.contract.test.ts` | 14 passed |

Coverage added/updated:

- `scripts/validate-content.mjs` now validates Chinese source and built catalog counts, sequential story IDs, dictionary size/audio-key prefix, covers, and seed files alongside Russian checks.
- `app/src/lib/api.contract.test.ts` now covers UGC report validation, block/unblock feed filtering (including `/community/liked` and anonymous-unaffected checks), delete-own-community-story guards (403/404; positive owner delete is covered by api-mock/backend tests), and account-deletion missing/wrong confirm validation, unauth guards, deletion, and token invalidation; new `contract` CI job runs the mock-backed contract suite.
- `README.md` test/screens lists updated; historical parity matrix in this file labelled historical.
- `docs/MOBILE_API_PLAN.md` status and endpoint tables updated (DELETE /me, report, block/unblock, delete community story); `docs/BACKEND_LISTING_ENDPOINTS.md` documents the owner-delete endpoint requirement.
- Canonical public/API URLs aligned to `https://bornfluent.app`; tracked `app/node_modules` symlink removed and ignored; `LICENSE`/`TRADEMARK.md` synced with backend `main`.


## Spanish review fixes verification

Fixes from the Spanish review findings F1–F10 and pre-existing language-race findings P1–P4 were implemented and verified. zh/ru built content outputs were hash-compared before/after `--language all` and stayed byte-identical.

| Suite | Command | Result |
|---|---|---|
| Content rebuild + validation (zh + ru + es) | `node scripts/build-content.mjs --language all` then `node scripts/validate-content.mjs` | PASS (all built content byte-identical; es forms still 3,939 keys; new voice/audio/forms/attribution checks pass) |
| Typecheck | `cd app && npm run typecheck` | PASS |
| Unit/component | `cd app && npm test` | 84 files passed, 1 skipped; 743 passed, 15 skipped |
| Mock API | `cd api-mock && npm test` | 34 passed (incl. 7 Spanish tests) |
| API contract vs fresh mock | `PERSIST=0 PORT=8795 node api-mock/src/server.mjs` + `RUN_API_CONTRACT=1 API_BASE_URL=http://127.0.0.1:8795 npx vitest run src/lib/api.contract.test.ts` | 15 passed |
| Build | `cd app && npm run build` | PASS |
| E2E (web mobile) | `cd app && npx playwright test` | 40 passed (incl. 11 `e2e/spanish.spec.ts`, 4 `e2e/russian.spec.ts`, 25 existing zh/tags/sync/offline/packs/retention) |
| Perf script syntax | `node --check app/scripts/perf-bottom-nav.mjs` | PASS |

Review-fix coverage added:
- F1 Spanish cloze/daily inflected token surfaces (`spanishDomain.test.ts`, `spanishUiB.test.tsx`, `e2e/spanish.spec.ts`) including `Soy` blank/option display and no regression in zh/ru tests.
- F2 forms headword precedence + mock level shadowing (`spanishDomain.test.ts`, `api-mock/test/spanish.test.mjs`, `spanishUiA.test.tsx` import `Como` → entry 27), regenerated `app/public/content/es/forms.json` (9 collisions fixed, counts unchanged).
- F3 rules content corrections + reading guard test (`rules.test.ts`).
- F4 language-scoped number packs in offline Settings (`PackList.spanish.test.tsx`, `e2e/spanish.spec.ts`).
- F5/F9 api-mock Spanish custom request `hsk_level` validation and word-list alias/hint contract (`api-mock/test/spanish.test.mjs`).
- F6 reader token `toneOf` language threading (`spanishDomain.test.ts`, `spanishUiA.test.tsx`).
- F7 Spanish number result deduped variants row (`NumberListeningPage.spanish.test.tsx`, `e2e/spanish.spec.ts`).
- F8 perf script caps effective words to bundled dictionary ids and validates numeric ids (`node --check` only; full `npm run perf:nav` not run in this environment).
- F10 stricter validator/contract/number accent/snake-case normalization assertions (`validate-content.mjs`, `api.contract.test.ts`, `NumberListeningPage.spanish.test.tsx`, `spanishDomain.test.ts`).
- P1–P4 sync/backup/manifest language races (`api.test.ts`, `packs.test.ts`, `syncLanguages.test.tsx`): explicit per-request language on outbox flush, captured-language pulls merged into requested buckets with per-language in-flight pulls, backup merge/replace skipping omitted languages, manifest fetch using captured language.

Not run in this pass: full `npm run perf:nav` runtime benchmark, live Phoenix backend contract, native builds, screenshot parity recapture. Residual known limitations: offline grader remains an approximation and ru perf scenarios are capped to its 317 dictionary ids like es (now capped to 549) instead of emitting out-of-range ids.


## Spanish review follow-ups verification

Follow-up fixes for the two findings from the post-implementation review:

| Suite | Command | Result |
|---|---|---|
| Typecheck | `cd app && npm run typecheck` | PASS |
| Targeted unit/component | `cd app && npx vitest run src/pages/syncLanguages.test.tsx src/pages/NumberListeningPage.test.tsx src/pages/NumberListeningPage.spanish.test.tsx src/lib/api.test.ts src/lib/packs.test.ts` | 5 files passed; 51 passed |
| Unit/component | `cd app && npm test` | 84 files passed, 1 skipped; 746 passed, 15 skipped |
| Mock API | `cd api-mock && npm test` | 34 passed |
| Build | `cd app && npm run build` | PASS |
| E2E targeted (Spanish + features) | `cd app && npx playwright test e2e/spanish.spec.ts e2e/features.spec.ts` | 21 passed (fresh mock on :8787) |

Coverage added:
- Stale concurrent pull guard (`sanitizeStaleServerResponse` in `store.tsx` + `syncLanguages.test.tsx`): an older language response still merges into its captured bucket but cannot revert newer shared settings/tags/revision; equal/newer revisions still apply shared metadata.
- Variants row scoping (`NumberListeningPage.tsx` + `NumberListeningPage.test.tsx`): Chinese single-digit rounds keep showing `#numbers-correct-variants`, while Spanish duplicate variants remain suppressed.

Not run in this follow-up: full Playwright suite, `npm run perf:nav`, native builds, screenshot parity.


## Spanish sync stale push guard verification

Closed the remaining stale-response path found in review: the stale-revision shared-metadata guard now lives inside `applyServerSyncForLanguage`, covering hydrate, background pulls, and outbox push (`POST /sync`) responses.

| Suite | Command | Result |
|---|---|---|
| Typecheck | `cd app && npm run typecheck` | PASS |
| Targeted unit/component | `cd app && npx vitest run src/pages/syncLanguages.test.tsx src/lib/api.test.ts src/lib/packs.test.ts src/lib/syncQueue.test.ts src/pages/backgroundSync.test.tsx src/pages/syncUx.test.tsx` | 6 files passed; 70 passed |
| Unit/component | `cd app && npm test` | 84 files passed, 1 skipped; 747 passed, 15 skipped |
| Mock API | `cd api-mock && npm test` | 34 passed |
| Build | `cd app && npm run build` | PASS |
| E2E targeted (sync + Spanish + features) | `cd app && npx playwright test e2e/sync.spec.ts e2e/spanish.spec.ts e2e/features.spec.ts` | 23 passed (fresh mock on :8787) |

Coverage added: deferred outbox push + concurrent newer zh pull test in `syncLanguages.test.tsx` asserts an older push `serverState` still merges its captured es record and acks the batch, while newer global settings/theme/tags/revision survive.

Not run in this pass: full Playwright suite, `npm run perf:nav`, native builds, screenshot parity, live Phoenix contract.
