# Plan — Add French (`fr`) to the mobile app

Goal: full French study-language parity with Spanish in the shared Capacitor/React app,
adapted for French (CEFR A1–C2, reading aid disabled because French orthography already
carries accents; listening + number games enabled; custom stories + car mode enabled;
tone guesser and pronunciation practice remain Mandarin-only).

## Phases
- [x] P1 Copy French seed content from the reference backend worktree (`content/fr`: words,
      stories, attribution, 1,535 seed files including 1,516 MP3 clips + 19 SVG covers).
- [x] P2 Content pipeline: `build-content.mjs` French build (19 stories / 57 chapters /
      285 sentences / 2,975 tokens / 520 dictionary entries / 4,685 forms → 4,676 lookup keys),
      outputs under `app/public/content/fr/` + `app/public/covers/fr/`, and validator checks.
- [x] P3 Core language registry/config/routes (`/fr/*`), CEFR levels, French voices, aliases,
      disabled reading aid across reader/settings/flashcards/cloze/daily/listening/numbers/car/vocab.
- [x] P4 Domain logic: French number words/parsing/audio keys, Latin listening grader,
      inflected cloze/daily surfaces, French vocab import/forms normalization, French rules.
- [x] P5 UI/API plumbing: French onboarding/settings/legal/custom/community copy; French
      persistence buckets/outbox/backup/reminders/activity/API query; language-scoped packs
      (`numbers-fr`, 369 clips); api-mock French catalog/dictionary/media/community/custom/
      grading/sync/word-list validation.
- [x] P6 Tests + docs: French domain/persistence/UI/number/pack/API-mock/e2e tests; README,
      ASSET_LICENSES, docs/FRENCH_LANGUAGE_SUPPORT.md, porting/verification/API docs.
- [x] P7 Full verification (`tsc`, `vitest`, `build`, `validate-content`, `api-mock npm test`,
      contract test, targeted French Playwright spec) and review pass.

## Non-goals / ignored (does not apply to French)
- Tone colors/tone guesser, Mandarin pronunciation assessment/practice.
- Stress-mark reading aid (French has no written stress marks; reading aid disabled).
