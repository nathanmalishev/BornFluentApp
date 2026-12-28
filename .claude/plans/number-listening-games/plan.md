# Plan: Add missing number-listening games to the mobile app

Source of truth: reference web app `~/coding/language_app/language_app`
(NumbersListenLive, NumberSpotLive, Numbers, NumberAudio, 667 number clips).

## Tasks

- [x] 1. Port `LanguageApp.Numbers` to `app/src/lib/numbers.ts` (conversion, variants, parsing/matching, deterministic rounds, Spot sequence/judging) + unit tests.
- [x] 2. Add deterministic number audio key derivation (`numberAudio.ts`, pure SHA-256 matching `NumberAudio.key/1`) + unit tests with reference vectors.
- [x] 3. Copy pre-generated number audio clips into local `content/seed/audio/numbers` so mock/offline dev works, and verify mock media/manifest.
- [x] 4. Build `NumberListeningPage` at `/vocab/listen/numbers` with URL-driven 10-round session, audio replay/error/retry, deterministic grading, summary and reset.
- [x] 5. Build `NumberSpotPage` at `/vocab/listen/numbers/spot` with URL-driven 5-round/3-life flow, sequential clip playback, tap/keyboard, replay, audio error handling, results/game-over/completion.
- [x] 6. Wire routes (auth-protected, lazy loaded + prefetch paths) and add “Numbers only” hub links on `/vocab/listen`.
- [x] 7. Add component tests for both games + hub links, and Playwright E2E coverage.
- [x] 8. Document future feature ideas in `docs/MISSING_FEATURES.md` and update README route/feature list.
- [x] 9. Verify: typecheck, full Vitest, build, Playwright E2E; read-only review; compound reusable learning if any.
