# Reusable learning: exact deterministic number-game parity

## Problem
The mobile app was missing the reference web app's Number Listening and Spot Your Number
games (`/vocab/listen/numbers`, `/vocab/listen/numbers/spot`). Matching seeded sessions with
the web reference required more than a generic PRNG/hash: the Elixir code uses
`:rand.seed_s(:exsss, ...)` plus `:erlang.phash2/1` for catalog sampling, spoken-variant
selection, and target positions, and `NumberAudio.key/1` derives media keys from SHA-256.

## Root cause
The reference behavior is defined by pure modules (`LanguageApp.Numbers`,
`LanguageApp.Content.NumberAudio`) that were not ported, and the local mock content had no
number audio assets.

## Solution
- Added `app/src/lib/numbers.ts` with an exact port of EXSSS and the `phash2` subset used
  for small integers/atoms/2–3-tuples (including OTP `make_hash2` MIX constants and the
  `:pos` atom hash value), number conversion/variants, answer parsing/matching, and Spot
  sequence/judging.
- Added `app/src/lib/numberAudio.ts` with synchronous pure-TS SHA-256 matching
  `voice <> NUL <> zh_text` first 32 hex chars -> `seed/audio/numbers/<hash>.mp3`.
- Added both URL-driven pages, lazy routes/prefetch paths, the listening hub links, tests,
  and the 667 pre-generated number clips under `content/seed/audio/numbers/`.

## Verification
- `npx vitest run` (318 passed, 11 skipped), `npm run typecheck`, production build,
  `npx playwright test` (15 passed), and `api-mock` tests (13 passed).
- Reference vectors match: seed 42 easy rounds `46,70,9,23,30,96,29,48,57,87`; Spot medium
  seed 77 target `735` with sequence `594,284,123,504,467,735,428,169`; audio key vectors
  match `NumberAudio.key/1`.
