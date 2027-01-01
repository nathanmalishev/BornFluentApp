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
