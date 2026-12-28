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
- **Daily challenge / streak-safe mini game** — one short mixed quiz per day using due words.

### Learning UX & retention

- **Daily streaks / goals / review reminders** — local notifications on iOS/Android, daily
  goal ring, streak freeze/skip, and a "today" plan.
- **Progress analytics** — study time, words mastered by HSK level, listening/practice score
  trends, streak history, and weak-area recommendations.
- **Traditional Chinese display** — currently marked “Phase 2” in Settings; add character
  conversion preference for reader/tokens/vocab.
- **Handwriting/character input** — as an alternative to typing pinyin/English.
- **Phrasebook / favorite sentences** — save sentences and export/share notes, in addition
  to vocabulary categories.
- **Offline packs for community/number audio** — optional explicit download packs (community
  stories and number clips currently require network on first play).
- **Notification/reminder scheduling** — native local notifications for reviews and streaks.
- **Improved sync/merge UX** — visible sync status, conflict surfacing for settings/story
  progress, and optional manual sync/backup export.

### Platform & accessibility

- **Widgets / Apple Watch / lock-screen quick actions** — review count widget, continue
  reading, car-mode handoff.
- **VoiceOver/TalkBack polish** for games, live regions for game progress and timers.
- **Larger text / high-contrast theme** and reduced-motion game timings.
