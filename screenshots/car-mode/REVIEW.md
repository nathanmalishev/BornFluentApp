# Car Mode parity review

Reference: `~/Coding/language_app/language_app/lib/language_app_web/live/car_mode_live.ex` (live at https://bornfluent.fly.dev/car-mode)
Target: React/Capacitor app (`app/src/pages/CarModePage.tsx`, `app/src/components/car/*`)

## What was compared

All three car-mode steps were captured at the same viewport (393×852 @3x) from the
reference LiveView app and our web build, and the play screen was also verified on the
Android emulator and iOS simulator:

| Screen | Reference web | App web | Pixel diff | Android | iOS |
|---|---|---|---|---|---|
| Select stories | `ref/select.png` | `app/select.png` | 0.81% | — | — |
| Set up playback | `ref/options.png` | `app/options.png` | 1.17% | — | — |
| Now playing (default) | `ref/play-default.png` | `app/play-default.png` | 1.03% | — | — |
| Now playing · `Pause · Ns` | `ref/play-pause.png` | `app/play-pause.png` | 0.88% | `android/play-pause.png` | `ios/play-pause.png`, `ios/play-pause-2.png` |
| Now playing · `English` | `ref/play-english.png` | `app/play-english.png` | 0.88% | `android/play-english.png` | `ios/play-english.png` |
| Now playing · Chinese replay (status hidden) | — | — | — | `android/play-replay.png` | `ios/play-replay.png` |

Diff masks are in `diffs/*.png`, structured metadata in `shots.json`.

The remaining pixel deltas are glyph/font rasterisation and a one-word line-wrap difference
in the Shadow mode description; the select screen's story/HSK counts differ because the local
mock/content seed is 125 stories (HSK 1: 35) while production currently reports 124 (HSK 1: 31).
Layout, spacing, colours, cards, header, bottom control bar and every visible string match.

## Functional audit and fixes

The initial port had the play screen chrome but two behavioural differences from the web app:

1. **English / Shadow / Repeat queue order was wrong.**
   Reference `CarAudio` sequence in English mode is:
   Chinese sentence → `Pause · Ns` (English pause) → English clip → Chinese replay
   → Shadow pause (when Shadow mode is on) → next sentence.
   Our queue previously put the English pause *after* the English clip and had no pause
   before English. Fixed in `app/src/components/car/queue.ts`:
   - first Chinese entry now carries `gapAfterMs = englishPauseSeconds` before English;
   - English clip has no trailing gap, then Chinese replay;
   - Shadow pause stays after the final Chinese replay;
   - Repeat sentence correctly places the Shadow pause before the extra replay, then the
     repeat pause, matching reference boundary handling.
   Independent English/Shadow pause values from the earlier request are preserved.

2. **Missing live status pill (`#car-shadow-status`).**
   Reference updates it to `Pause · Ns` during every inter-entry pause (counting down once per
   second), `English` while the English clip is playing, and hides it during normal Chinese
   playback / replay and while paused. Ours only ever showed a static `English` while on an
   English entry. Fixed:
   - `EngineSnapshot` now exposes `gapRemainingMs` across web, Android and iOS engines
     (`engine.ts`, `AudioPlaybackService.java`/`AudioQueueState.java`/`BornFluentAudioPlugin.java`,
     `AudioQueuePlanner.swift`/`BornFluentAudioPlugin.swift`);
   - `CarModePage` derives the live countdown while in a gap and hides statuses when paused;
   - verified native pause countdowns on both Android and iOS.

## Verified parity items

- Header (`CAR MODE`, step title), back arrow, Exit button.
- Story title/subtitle (`Winter` / `冬天`), progress row:
  `Story 1/1 · Play 1/1 · Chapter 1/1 · Sentence 1/9`, plus `#car-shadow-status`.
- Current sentence Chinese, pinyin and English text with the same IDs
  (`car-current-zh-text`, `car-current-pinyin`, `car-current-en`) and live sentence
  advancement (1/9 → 2/9 → 3/9 observed on both native platforms).
- Bottom control bar: previous/next story, previous/next sentence, central play/pause button
  (`car-play-button`, aria-label toggles between `Pause car mode` / `Play car mode`), positions
  and disabled states identical.
- Finished state (`car-finished`, replay, change stories), hidden audio/sentence/preload data
  hooks (`car-sentence-data`, `car-preload-targets`), and URL state mirroring.
- Live timed behaviour compared against production web: both show
  2s Chinese → `Pause · 2s` → `Pause · 1s` → `English` → (replay, hidden) →
  `Pause · 2s` → next sentence and increment `Sentence 2/9`.

## Verification run

- `npx tsc --noEmit` clean
- `npx vitest run` — 25 files / 249 passed (11 contract tests skipped by design)
- Android `./gradlew testDebugUnitTest` — success; debug APK rebuilt at
  `builds/bornfluent-fly.apk` (SHA-256 `5645860b4dd91cbae70f410559dfd9e1454a8d9d9f5c747d6f26d148a918343c`,
  pointed at `https://bornfluent.fly.dev`, `androidScheme: https`).
- iOS `xcodebuild` — success; Swift planner checks — 72 passed.
- Native playback verified on `emulator-5554` and iPhone 15 Pro simulator (audio session
  playing, progress/statuses/counters advancing).

## Separate backend observation

While comparing, `https://bornfluent.fly.dev/car-mode` (LiveView) worked and playback streamed,
but the mobile API endpoints `GET /api/v1/catalog` and `GET /api/v1/community/stories` started
timing out with no response after a Fly machine cold start (around 03:54 UTC); `/health` and
`/car-mode` still returned 200 and media redirects worked. This is unrelated to car-mode UI
(catalog is bundled locally, and car mode playback worked on Android against Fly media), but
the backend/mobile API owner should check those endpoints.
