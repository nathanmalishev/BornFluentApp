# Missing features / future considerations

This file tracks features and games that are **not** part of the reference web app parity
scope, for consideration in future iterations.

## Parity status (added now)

The two reference web games that were missing from the mobile app are now implemented:

- **Number Listening** — `/vocab/listen/numbers` (Easy 1–99 / Medium 100–999 / Hard
  1,000–99,999, 10 deterministic rounds, digits/Chinese/pinyin grading, audio replay/error
  handling, resumable URL state, summary).
- **Spot Your Number** — `/vocab/listen/numbers/spot` (target number, sequential spoken
  numbers, 3 lives, 5 rounds, tap/keyboard input, replay, audio retry, results/game-over).
- **Numbers hub** on `/vocab/listen` linking to both games.
- Pre-generated number audio clips added to the local mock/seed content; deterministic audio
  keys match `NumberAudio.key/1`.

## Retention, offline packs, and sync UX (added now)

- **Local progress analytics** — an on-device activity log (no free-form text/audio, no network
  telemetry) powers weekly/30-day study minutes, review counts, HSK word breakdown, score
  averages, and weak-area summaries in Account.
- **Daily streaks / goals** — a signed-in Library streak/goal card with longest streak, grace
  days (0–2), daily review/minute goals, 7-day strip, goal-complete state, and local-only
  analytics toggle.
- **Local review reminders** — optional device-local daily notifications (Capacitor 7
  `@capacitor/local-notifications@^7`, off by default, permission requested only when enabled,
  Android `daily_review` channel, no exact-alarm permissions, no push/APNs capability). Tapping a
  reminder routes to `/vocab/review`; logout/delete cancels schedules.
- **Offline packs** — explicit per-pack install/update/remove for number listening audio
  (Easy/Medium/Hard, 667 clips) and community stories, backed by `/api/v1/media-manifest`
  (ETag/TTL, validation, fallback). Includes size/count estimates, download progress/cancel,
  storage quota preflight (`navigator.storage.estimate/persist` + `QuotaExceededError`), community
  moderation cleanup, and backup exclusion (iOS `isExcludedFromBackup`; Android backup and
  data-extraction rules exclude `media/`). No packs download automatically in offline mode.
- **Sync status + conflict UX** — visible sync status (`Synced just now`, `Syncing…`,
  `Offline · N changes waiting`, `Couldn't sync · Retry`), manual Sync now/Retry, no automatic
  retry for 4xx validation/unauthorized failures, exponential backoff for network/5xx, app
  foreground triggers, and conflict dialogs for pending local edits vs newer remote records
  (Keep mine / Use other device's version) while preserving tombstones and LWW for story
  progress.

## Future ideas (not implemented yet)

### Practice & games to consider

- **Character writing / stroke order** — handwriting canvas, stroke hints, radical breakdown,
  and correction feedback. Could be a dedicated game or integrated into the word sheet.
- **Cloze / fill-in-the-blank reading** — hide words in a sentence and choose from options
  (similar to the existing tone-guessor sentence mode but focused on comprehension/vocab).
- **Grammar drills & sentence reordering** — drag/tap word tiles into the correct order,
  classify measure words, particles, and common sentence patterns.
- **Minimal-pair tone listening** — audio-only tone discrimination (same segmental pinyin,
  different tones) with adaptive difficulty, separate from the current Tone Guesser.
- **Shadowing / pronunciation drills** — sentence-level record-and-compare with highlight
  timing and partial scoring (builds on existing Practice recording/tone chart).
- **Vocabulary matching/memory games** — Hanzi → pinyin, Hanzi → meaning, character pairs,
  timed match-up or memory flip using saved words.
- **Picture/audio word quiz** — image choice or audio choice for HSK 1–3 vocabulary.
- **Daily challenge mini game** — one short mixed quiz per day using due words.

### Learning UX & retention

- **Traditional Chinese display** — currently marked “Phase 2” in Settings; add character
  conversion preference for reader/tokens/vocab.
- **Handwriting/character input** — as an alternative to typing pinyin/English.
- **Phrasebook / favorite sentences** — save sentences and export/share notes, in addition
  to vocabulary tags.

### Platform & accessibility

- **Widgets / Apple Watch / lock-screen quick actions** — review count widget, continue
  reading, car-mode handoff.
- **VoiceOver/TalkBack polish** for games, live regions for game progress and timers.
- **Larger text / high-contrast theme** and reduced-motion game timings.


## French support notes

French (`fr`, CEFR A1–C2) enables reading/vocab/flashcards/custom/community/car/offline/backup/sync, Cloze, Daily Challenge (cloze+meaning mix), the listening game, and both number games (Number listening + Spot Your Number with French number words and 369 pre-generated clips). French has no reading-aid/pinyin overlay (disabled), and tone guesser, pronunciation practice, tone colors, traditional script, and Pleco are hidden/gated (backend feature flags). The bundled content is complete: 19 stories / 57 chapters / 285 sentences / 2,975 tokens (all tokens mapped), 520 dictionary entries (all with word audio), 4,685 forms (4,676 lookup keys), 19 covers; no known content gaps. Rules page ships a French cheat sheet; `/attribution` includes the French starter-dictionary notice.

## Spanish support notes

Spanish (`es`, CEFR A1–C2) enables reading/vocab/flashcards/custom/community/car/offline/backup/sync, Cloze, Daily Challenge (cloze+meaning mix), the listening game, and both number games (Number listening + Spot Your Number with Spanish number words and 369 pre-generated clips). Tone guesser, pronunciation practice, tone colors, traditional script, and Pleco are hidden/gated (backend feature flags). The bundled content is complete: 37 stories / 111 chapters / 573 sentences / 4,967 tokens (all tokens mapped), 549 dictionary entries (all with word audio), 3,971 forms (3,939 lookup keys), 37 covers; no known content gaps. Rules page ships a Spanish cheat sheet; `/attribution` includes the Spanish starter-dictionary notice.

## Russian support notes

Russian Cloze/Daily (cloze+meaning mix) and all reading/vocab/custom/community/car/offline/backup/sync flows are implemented. Russian-only known gaps: 43 dictionary words have no word audio (TTS fallback), 450 story tokens are unresolved dictionary links (no crash), no Russian listening/tone/number/practice screens (intentionally gated with reference flash copy). The bundled catalog is 9 dialogue-consistent stories (B1–C2): 4 text-only coverless/no-audio starter fixtures and 10 stories with shared speaker voices or quoted dialogue in narrator lines were excluded, so no A1/A2 Russian stories are bundled yet. Every bundled story has a cover, playable audio, and a unique voice per speaker.
