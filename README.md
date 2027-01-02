# BornFluent — iOS, Android & mobile-web app

A mobile clone of [BornFluent](../language_app/language_app) (the Phoenix LiveView graded reader
for Mandarin Chinese, Russian, Spanish, and French) built as one shared, local-first React app shipped to
**iOS**, **Android**, and **mobile web** via Capacitor 7.

**Screenshot parity report:** [screenshots/REPORT.md](screenshots/REPORT.md) · **gallery:** [screenshots/index.html](screenshots/index.html)

## What is in this repo

```
app/                      Capacitor + React 19 + Vite + TypeScript app (the mobile app)
  src/pages/              all screens ported 1:1 from the reference LiveView HEEx templates
  src/components/         shared UI + per-feature components (library, reader, vocab, games, practice, car, community)
  src/lib/                local-first store, catalog/dictionary indexes, API client, media cache, audio engines
                          + pure TS ports of reference Elixir logic (SRS, settings, reader helpers, tone guess,
                            listening rounds, flashcards)
  src/styles/app.css      verbatim copy of the reference Tailwind v4 + daisyUI theme and primitives
  src/vendor/             heroicons + Tailwind icon plugin (copied from the reference app)
  public/                 bundled catalog.json, dictionary.json, covers, brand assets
  scripts/screenshots/    Playwright/SDK screenshot capture + cross-platform pixel comparison
  e2e/                    Playwright end-to-end tests (mobile viewport)
  native/ios/             local CocoaPods pod: BornFluentAudio plugin (Swift, AVPlayer + AVAudioSession)
  ios/                    Capacitor iOS project (Xcode 15+ / iOS 15+)
  android/                Capacitor Android project (Gradle 8.11, compileSdk 35, Java 21)
  android/app/src/main/java/dev/bornfluent/app/audio/
                          BornFluentAudio plugin + AudioPlaybackService (Java, MediaPlayer + foreground service
                          + MediaSession)
api-mock/                 local reference implementation of the mobile API (docs/MOBILE_API_PLAN.md)
content/                  seed content copied from the reference app for Chinese, Russian, Spanish and French (~412 MB total)
docs/
  MOBILE_API_PLAN.md      contract + implementation plan for the Phoenix backend agent
  PORTING_GUIDE.md        conventions used to port LiveView screens to React
  VERIFICATION.md         test matrix + native offline/background-audio verification log
  RUSSIAN_LANGUAGE_SUPPORT.md  Russian (`ru`) routes, content pipeline, feature matrix, state/sync/backup
  SPANISH_LANGUAGE_SUPPORT.md  Spanish (`es`) routes, content pipeline, feature matrix, state/sync/backup
  FRENCH_LANGUAGE_SUPPORT.md   French (`fr`) routes, content pipeline, feature matrix, state/sync/backup
screenshots/              captured screenshots (web / ios / android), pixel diffs, REPORT.md, index.html gallery
scripts/
  build-content.mjs       builds app/public/content/* from content/
  patch-native-config.mjs registers the local native plugin after `cap sync`
```

## Technical decisions

- **One shared UI bundle, three targets**: Capacitor 7 + React + Vite + Tailwind v4 (same theme
  tokens, fonts and markup classes as the reference app). Because mobile web, iOS WKWebView and
  Android WebView render the **same DOM/CSS**, parity is structural, not a re-implementation.
- **Local-first**: reading content (Chinese 156 stories / 310 chapters / 2,400 sentences; Russian
  9 bundled stories; Spanish 37 stories / 111 chapters / 573 sentences; French 19 stories / 57
  chapters / 285 sentences), the dictionaries (11,008 HSK entries, 317 Russian entries, 549 Spanish
  entries, 520 French entries), user vocabulary + SRS, reading progress,
  settings and offline media all work with no network. State lives in IndexedDB (plus Capacitor Filesystem for media on native).
- **Background audio**: a global queue player drives the reader and car mode. On native it uses the
  custom **BornFluentAudio** Capacitor plugin:
  - iOS (`native/ios/BornFluentAudio/Sources/BornFluentAudioPlugin.swift`): AVPlayer queue, AVAudioSession
    `.playback`, `UIBackgroundModes: audio`, Now Playing info + remote commands, interruption/route
    handling, silent-loop keep-alive during inter-sentence gaps (shadow reading / repeat pauses).
  - Android (`android/app/src/main/java/dev/bornfluent/app/audio/`): `MediaPlayer` queue inside a
    foreground service (`mediaPlayback` type) with MediaSession (lock-screen controls + notification),
    audio focus, partial wake lock, gap handling.
  - Web: HTMLAudioElement queue + MediaSession metadata/actions.
- **Offline media**:
  - *Offline mode* (Settings → Offline & downloads): one toggle downloads every **official** story
    (chapter, sentence and English narration audio) plus all 11,008 vocabulary word clips, with
    resumable progress. With it on, vocabulary review, the tone guesser (word + sentence mode),
    and the listening/sentence game all work without internet (listening is graded locally using
    the same scorer as the mock API). Community stories are never downloaded and speaking
    practice is disabled with a clear offline notice; model audio still works.
  - *Download all vocabulary audio* (Settings → Offline & downloads): downloads the 11,008 word clips
    with progress, resume and pause; resumable and skips already-cached clips.
  - *Cache stories after listening* (default on): when a story/chapter finishes playing (or a story is
    marked listened), all chapter/sentence/English clips for the story are saved to the device.
  - Native stores files in app data via `@capacitor/filesystem` and indexes them in IndexedDB; web
    uses Cache Storage (IndexedDB blob fallback).
- **Server-dependent features** (accounts, community, custom-story generation, listening grading,
  speaking assessment, optional sync) call the `/api/v1` contract in `docs/MOBILE_API_PLAN.md`. The
  Phoenix backend tracks that contract (see its `docs/MOBILE_API.md`); `api-mock/` remains a complete
  local reference server (seeded accounts, media with Range, community, custom requests, grading, sync).
- **Seeded demo accounts** (in `api-mock`): `demo` / `password1234` (default dark settings + seeded
  vocab/story progress) and `learner_active` / `password1234` (matches the reference `mix dev.seed`
  non-default settings), plus `learner`.

## Screens

All reference routes are implemented (plus `/zh`, `/ru`, `/es`, and `/fr` language prefixes): Library `/`, Reader
`/stories/:id`, Vocab `/vocab`, Tags `/vocab/tags`, Flashcards `/vocab/review`, Tone guess
`/vocab/tone-guess`, Listening game `/vocab/listen`, Number listening `/vocab/listen/numbers`, Spot
Your Number `/vocab/listen/numbers/spot`, Cloze `/vocab/cloze`, Daily `/vocab/daily`, Speaking practice
`/practice` + `/practice/setup`, Car mode `/car-mode` (stories) and Vocab car mode `/car-mode/vocab`
(+ `/vocab/car-mode`), Community `/community`, Custom story wizard `/custom`, `/custom/new/:kind`,
`/custom/stories`, Settings `/settings`, Account `/account`, Progress `/progress`, Feedback `/feedback`,
Rules `/rules`, More `/more`, Login/Register `/users/log-in`, `/users/register`, legal `/privacy`,
`/terms`, `/support`, `/data-deletion`, `/attribution`, `/license`. Future feature ideas beyond parity
are tracked in [`docs/MISSING_FEATURES.md`](docs/MISSING_FEATURES.md).

## Getting started

Requirements: Node 24, Java 21 (for Android Gradle), Android SDK (cmdline-tools, platform 35, build
tools 35, emulator + an arm64/x86_64 system image), Xcode + CocoaPods (iOS). On this machine Java 21
is at `~/jdks/temurin-21` and the Android SDK at `/opt/homebrew/share/android-commandlinetools`.

```bash
# 1. Mock API (port 8787)
cd api-mock && npm install && npm start            # HOST=0.0.0.0 PORT=8787

# 2. App dev server (port 5173, proxies /api to :8787)
cd app && npm install && npm run dev

# or production web build + preview (port 4173)
cd app && npm run build && npx vite preview --port 4173
```

API base URL: on web it is same-origin (`/api/...` proxied to `:8787` in dev/preview), and on
native iOS/Android it defaults to the deployed API (`https://bornfluent.app`). Override with
`VITE_API_BASE_URL` at build time (e.g. `http://localhost:8787` for the iOS simulator or
`http://10.0.2.2:8787` for the Android emulator against the local mock).

### Native builds

```bash
cd app
export JAVA_HOME=$HOME/jdks/temurin-21/Contents/Home
export ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
export PATH=$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH

# Sync web assets + register the local BornFluentAudio plugin
npm run build
npm run sync:native           # cap sync ios && cap sync android && patch-native-config.mjs

# Android debug APK
cd android && ./gradlew assembleDebug
# → app/android/app/build/outputs/apk/debug/app-debug.apk

# iOS simulator build
cd ../ios/App && xcodebuild -workspace App.xcworkspace -scheme App -configuration Debug \
  -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath ../../build/ios build CODE_SIGNING_ALLOWED=NO
# → app/build/ios/Build/Products/Debug-iphonesimulator/App.app
```

Notes:
- `server.androidScheme` is `https` (app origin `https://localhost`). Native builds default to
  the deployed HTTPS API (`https://bornfluent.app`) without needing `VITE_API_BASE_URL`
  (a plain `npm run build && npm run sync:native` is production-ready; APK in
  `builds/bornfluent-fly.apk`).
- To test a native build against the local mock, set `VITE_API_BASE_URL` at build time, e.g.
  `VITE_API_BASE_URL=http://localhost:8787 npm run build && npm run sync:native` (iOS simulator)
  or `http://10.0.2.2:8787` / your LAN IP (Android emulator/device). The debug-only Android
  network security config still permits cleartext HTTP and mixed content; release builds keep the
  restricted config.
- Android uses edge-to-edge drawing: `MainActivity` enables `setDecorFitsSystemWindows(false)`, and the
  BornFluentAudio plugin reports system-bar/cutout insets (`getSafeAreaInsets`) which the app applies
  as CSS variables (`--bf-safe-top`, `--bf-safe-bottom`). iOS uses `env(safe-area-inset-*)`.
- iOS deployment target is 15.0 (Xcode 27 requires ≥15); the Podfile post-install hook bumps pod targets.
- App icons and splash screens are generated from `public/images/logo-mark.svg` with
  `node scripts/generate-icons.mjs`.

### Deep links

Custom scheme `bornfluent://`:

- `bornfluent://open?path=%2Fvocab` — open any route.
- `bornfluent://screenshot?action=login|logout&then=%2Fpath` — used by the screenshot harness
  (compiled in only with `VITE_SCREENSHOT_MODE=1`), plus `action=cacheStory&storyId=26` and
  `action=downloadVocab&limit=30` helpers to exercise the offline caches natively.

## Tests

| Suite | Command | Result |
|---|---|---|
| Unit/component (Vitest + RTL + jsdom) | `cd app && npx vitest run` | **625 passed** (76 files passed, 1 skipped; 14 contract tests skipped unless enabled) |
| Pure SRS/settings/reader helpers/tone guess/listening/flashcards logic | included above (`app/src/lib/*.test.ts`) | 116+ assertions |
| Offline media cache (download, resume, abort, failures, clear) | `npx vitest run src/lib/offline.test.ts` | 7 passed |
| E2E web mobile (Playwright, 393×852@3x) | `cd app && npx playwright test` | **14 passed** |
| API contract (against mock or real Phoenix API) | `cd app && npm run test:contract` (`API_BASE_URL=…`) | 15 passed against mock |
| Mock API server | `cd api-mock && npm test` | 27 passed |
| Android native unit tests (`AudioQueueState`) | `cd app/android && ./gradlew testDebugUnitTest` | 7 passed |
| iOS native planner tests | `cd app/native/ios/BornFluentAudio && xcrun swiftc Sources/AudioQueuePlanner.swift Tests/main.swift -o /tmp/bf-audio-tests && /tmp/bf-audio-tests` | 71 checks passed |
| iOS + Android builds | see native builds above | both BUILD SUCCESSFUL |

E2E coverage: auth/redirect/logout, library search + HSK filters + open reader, reader tokens/word
sheet/mark word/reader settings/chapter nav/audio playback, vocab due summary + import + search,
flashcards reveal/rate/complete/empty, settings persistence + flash + offline controls, tone guess
word + sentence modes, listening game pass/fail flow, practice setup + disabled-assessment state +
model audio, car mode select/options/play/exit, community list/upvote/liked/filter, custom-story
terms gate + wizard + word-list validation + create/polling, and offline local-first behavior.

Native offline + background verification (Android emulator, airplane mode): cached story 26 (21/21
files) and 30 vocab clips via the app's own download pipeline, reloaded Reader offline, started
playback from local files, pressed HOME and confirmed `MediaSession` state `PLAYING` with position
advancing and `AudioPlaybackService` running as a foreground service with a media notification. See
`docs/VERIFICATION.md`.

## Screenshots & cross-platform parity

18 canonical screens are captured on **mobile web** (Playwright Chromium, 393×852@3x), **iOS**
(iPhone 15 Pro simulator, 1179×2556) and **Android** (emulator resized to 1179×2556 @480dpi with
`wm size/density`), all signed in as the seeded `demo` user (plus signed-out library/login/register/terms).

```bash
cd app
# 1. Web screenshots (normal production build)
npm run build && npx vite preview --port 4173 &     # mock API on :8787 required
npm run screens:web

# 2. Native screenshots — build with the screenshot harness flag against the mock API
VITE_SCREENSHOT_MODE=1 VITE_API_BASE_URL=http://localhost:8787 npm run build && npm run sync:native
(cd android && ./gradlew assembleDebug)
(cd ios/App && xcodebuild ... -derivedDataPath ../../build/ios build CODE_SIGNING_ALLOWED=NO)
curl -X POST http://127.0.0.1:8787/__test__/reset   # fresh seeded state (ENABLE_TEST_RESET=1)
npm run screens:ios
curl -X POST http://127.0.0.1:8787/__test__/reset
npm run screens:android

# 3. Compare → screenshots/REPORT.md, report.json, index.html gallery, diffs/
npm run screens:compare
```

The comparison masks OS chrome (status bar / cutout / home indicator / gesture bar) using
`screenshots/device-insets.json`, aligns all three platforms to 393×852 CSS px by comparing the first
660 CSS px of in-flow content (top-anchored) plus the bottom-nav item strip, and runs pixelmatch
(threshold 0.2).

**Result: 18/18 screens PASS.** In-flow content diffs:

- mobile web ↔ Android (both Chromium/Skia): **0.05%–1.10%** — sub-pixel glyph antialiasing only.
- mobile web ↔ iOS / iOS ↔ Android (CoreText vs Skia): **0.6%–5.8%** — diff images show only glyph
  edges and WebKit's line-box rounding accumulating on dense text pages (`18-terms` is the worst at
  5.8%); layout, line wrapping, colours, images and spacing are identical (measured element bounding
  boxes agree within 1 px at 3×).
- Bottom-nav strip diffs are informational: the 90%-opaque blurred nav backdrop sits over different
  underlying scroll content on long pages because native viewports reserve different safe-area space;
  the nav items themselves align (diff images show edge-only differences, e.g. 2.9% iOS vs web).

Pixel-identical *raw* screenshots across CoreText and Skia is not possible; the report shows both the
measured numbers and the diff images so every remaining difference can be inspected. See
`screenshots/REPORT.md` and open `screenshots/index.html` in a browser for the side-by-side gallery.

## API plan for the backend agent

`docs/MOBILE_API_PLAN.md` is the contract the app is written against: bearer-token auth
(`/api/v1/auth/*`, `/me`), catalog + dictionary + media (Range supported) + media manifest, optional
sync (`GET/POST /sync`), community (`/community/stories|liked|levels`, upvote toggle), custom stories
(`/custom/options`, word-list validation, requests), listening grading (`/listening/grade`,
`/listening/misses`), speaking assessment multipart (`/practice/assess`, `/practice/config`), plus
CORS, error envelope, rate limits, an implementation checklist and the contract-test command. Run the
contract suite against the Phoenix implementation with:

```bash
cd app && API_BASE_URL=http://localhost:4010 npm run test:contract
```

The app never calls LiveView endpoints; all local-first data keeps working offline even when the API
is unreachable (API-backed screens show the reference error/retry states).

## Known limitations / notes

- `api-mock` does not actually run AI story generation (new requests stay in `processing`); the real
  Phoenix worker produces `published`/`failed` per the plan. Speaking assessment is disabled in the
  mock (returns 503 `assessment_unavailable`, matching `GET /practice/config → {enabled:false}`),
  so Practice shows the reference "not configured" state and model listening still works.
- Custom-story terms acceptance is stored locally (`bf:custom-terms-accepted`) plus honored from
  `user.termsAcceptedAt`; the backend plan can persist acceptance server-side.
- `VITE_SCREENSHOT_MODE=1` adds the deep-link screenshot harness in `ScreenshotBridge` (auth actions,
  cache helpers). Production builds do not enable it.
- iOS native playback could not be exercised through simulator taps in this environment; its queue
  planner is unit-tested (71 checks), the app builds cleanly, and the same JS engine contract is
  verified end-to-end on Android. Android background playback + offline cached playback were verified
  on the emulator (see `docs/VERIFICATION.md`).
- Web offline app-shell reload requires a service worker (not enabled); native apps already bundle
  the shell. All data/media offline flows work in the running web app and natively.
- **Production R2 media + offline downloads:** on Fly the media endpoint redirects to presigned R2
  URLs. `<audio>`/native player streaming works without CORS (and is verified against Fly). Native
  offline downloads use Capacitor's native HTTP plugin (`CapacitorHttp`) so they follow the redirect
  and fetch bytes without CORS. Web/browser offline downloads still use `fetch()` across the
  redirect, which requires the R2 bucket to allow CORS for the web origin (or the API to proxy
  bytes); without an R2 CORS policy web downloads fail fast with a CORS error, while local mock
  downloads work. Local mock downloads are unaffected on all platforms.
- Font rendering: bundled Inter / Noto Sans SC variable fonts are used on all platforms to maximise
  parity; hinting/antialiasing still differs by platform rasterizer as described above.


## License

BornFluent is **source-available** under the [BornFluent Source-Available License](LICENSE) (Version 1.1). You may view, run, and modify the source code for personal, non-commercial use (including self-hosting a private instance); commercial use, redistribution, paid or hosted third-party services, clones, and app-store distribution require written permission from the Owner. The BornFluent name, logo, and app icon are trademarks — see [TRADEMARK.md](TRADEMARK.md). Contributions are subject to [CLA.md](CLA.md). Bundled third-party data, fonts, and media keep their own licenses (see [ASSET_LICENSES.md](ASSET_LICENSES.md) and [NOTICE](NOTICE)).

Because this is not an FSF/OSI free-software license, the app is **not eligible for F-Droid**; see [docs/FDROID_SUBMISSION.md](docs/FDROID_SUBMISSION.md) (retained only as a build reference).

## Russian language support

Chinese (`zh`, default) and Russian (`ru`) are supported. Russian content is bundled under `app/public/content/ru/` and `app/public/covers/ru/`; audio lives in `content/ru/seed/` (`ru/seed/...` keys). Build with `node scripts/build-content.mjs --language ru|all` and validate with `node scripts/validate-content.mjs`. See [docs/RUSSIAN_LANGUAGE_SUPPORT.md](docs/RUSSIAN_LANGUAGE_SUPPORT.md) for routes/onboarding, feature matrix, state/sync/backup v2 semantics, content counts/known gaps, screenshot baselines, and intentional copy deviations.

## Spanish language support

Spanish (`es`, CEFR A1–C2) is the third study language alongside Chinese (`zh`, default) and Russian (`ru`). Spanish content is bundled under `app/public/content/es/` and `app/public/covers/es/`; source content lives in `content/es/` (549 dictionary entries, 3,971 forms, 37 stories, 2,212 seed media files) and audio uses `es/seed/...` keys. Build with `node scripts/build-content.mjs --language es|all` and validate with `node scripts/validate-content.mjs`. Spanish enables the listening game and number games (with Spanish number words/audio) and gates tone guesser + pronunciation practice; reading aid is `Stress marks`. See [docs/SPANISH_LANGUAGE_SUPPORT.md](docs/SPANISH_LANGUAGE_SUPPORT.md) for routes/onboarding, content counts, feature matrix, state/sync/backup semantics, rules/attribution, and verification.

## French language support

French (`fr`, CEFR A1–C2) is the fourth study language alongside Chinese (`zh`, default), Russian (`ru`), and Spanish (`es`). French content is bundled under `app/public/content/fr/` and `app/public/covers/fr/`; source content lives in `content/fr/` (520 dictionary entries, 4,685 forms, 19 stories / 57 chapters / 285 sentences, 1,535 seed media files) and audio uses `fr/seed/...` keys. Build with `node scripts/build-content.mjs --language fr|all` and validate with `node scripts/validate-content.mjs`. French enables the listening game and number games (with French number words/audio: 369 pre-generated clips), disables the reading aid (French orthography already carries accents), and gates tone guesser + pronunciation practice. See [docs/FRENCH_LANGUAGE_SUPPORT.md](docs/FRENCH_LANGUAGE_SUPPORT.md) for routes/onboarding, content counts, feature matrix, state/sync/backup semantics, rules/attribution, and verification.
