# Ship report — Add French (`fr`)

- **PR:** https://github.com/nathanmalishev/BornFluentApp/pull/24
- **Branch:** `french` (base `master` @ `2816c3a9`)
- **Commits:**
  - `c1b019ff` — feat: add French language support with content, audio, and games
  - `5d8304a1` — docs: record French ship state for PR #24
- **Cycles used:** 1 internal implementation/verification pass + 1 review pass (no PR fix rounds yet)
- **PR review rounds used:** 0 of 5 (watcher timed out after a bounded 120s window with no AI
  reviewer activity; `ai-review-now` label applied to the PR).

## What shipped

- French seed content (`content/fr`: 520 entries, 4,685 forms, 19 stories / 57 chapters /
  285 sentences / 2,975 tokens, 1,535 seed files) + built `app/public/content/fr/` and
  `app/public/covers/fr/`; `build-content.mjs` and `validate-content.mjs` support French while
  keeping zh/ru/es outputs byte-identical.
- Registry/routes/config for `/fr/*` (CEFR A1–C2, French voices, aliases, disabled reading aid),
  French rules cheat sheet, onboarding/settings/legal attribution, custom/community copy.
- French domain logic: number words/parsing/matching + 369 `fr/seed/audio/numbers/` clips,
  Latin listening grader, inflected cloze/daily surfaces, vocab import/forms, language-scoped
  `numbers-fr` pack, state/sync/backup/activity/reminders buckets.
- api-mock French support and tests; docs/README/ASSET_LICENSES/FRENCH_LANGUAGE_SUPPORT.md.
- Tests: `languages`, `languageRouting`, `frenchDomain`, `frenchPersistence`, `frenchUiA/B`,
  number game pages, `PackList.french`, `packs`, `api.contract`, `api-mock/test/french.test.mjs`,
  `e2e/french.spec.ts`.

## Verification run

- `cd app && npx tsc --noEmit` — PASS
- `cd app && npx vitest run` — 91 files passed, 1 skipped; 815 passed, 16 skipped
- `cd app && npm run build` — PASS
- `node scripts/validate-content.mjs` — PASS (zh/ru/es/fr counts)
- `node scripts/build-content.mjs --language all` — zh/ru/es built outputs byte-identical
- `cd api-mock && npm test` — 41 passed (incl. 7 French tests)
- Contract: fresh mock on :8795 + `RUN_API_CONTRACT=1` — 16 passed
- `cd app && npx playwright test e2e/french.spec.ts` — 9 passed
- CI at report time: App, Mock API, API contract, and Content validation checks SUCCESS;
  E2E + native builds still pending.

## Review findings handled before PR

- Fixed French parser punctuation-only input (`!!!`) returning `0`; now `null` (regression tests).
- Corrected French rules examples (alphabet `ch` example and accent table examples).
- Added French API contract coverage, stricter French forms/token validation, accented grader
  tests, api-mock empty French word-list and practice-assess 503 checks, and deterministic
  e2e persistence wait.

## Deferred follow-ups

- AI review findings were not collected because no reviewer posted within the bounded watch
  window; rerun the watcher on the PR or apply/remove `ai-review-now` again once reviewers respond.
- Suggested (non-blocking) deeper French persistence parity tests (conflict-id prefix, replace/v1
  backup isolation, mixed zh+fr outbox) were not added beyond the current French persistence suite.
