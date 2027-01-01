# Ship report — drift remediation (device side)

- **PR**: https://github.com/nathanmalishev/BornFluentApp/pull/21
- **Branch**: `feature/drift-remediation` → `master`
- **Base**: `17e61d60`
- **Commits**:
  - `a2ef61e7` — chore: reconcile mobile drift with backend
  - `ship report commit` — chore: record drift remediation ship report

## What shipped

Device-side items from `docs/DRIFT_PLAN.md`:

- Removed the accidentally tracked `app/node_modules` symlink and added an ignore rule for the local symlink.
- Synced `LICENSE` and `TRADEMARK.md` with backend `main`.
- Canonicalized deployed API/support/store/doc URLs to `https://bornfluent.app`.
- Extended `scripts/validate-content.mjs` to validate Chinese source/built counts, order, sequential IDs, per-story covers/source covers, playable audio key/file existence, dictionary size/audio files, plus computed summary values.
- Extended `app/src/lib/api.contract.test.ts` with cleanup-safe moderation + account-deletion contract coverage (report validation, block/unblock idempotency, stories/liked/anonymous feed filtering, delete-story guards, missing/wrong confirm validation, user-still-exists, unauth guards, token invalidation).
- Added a mock-backed `contract` CI job in `.github/workflows/ci.yml`.
- Updated `docs/MOBILE_API_PLAN.md`, `docs/BACKEND_LISTING_ENDPOINTS.md`, README screens/tests, labelled historical verification matrix, added drift verification section, and fixed hardcoded absolute paths in `app/scripts/screenshots/capture-reference-ru.mjs`.
- Committed `docs/DRIFT_PLAN.md` and review/state records.

## Verification

- `cd app && npm run typecheck` — PASS
- `cd app && npm test` — 76 files passed, 1 skipped; 625 passed, 14 skipped
- `node scripts/validate-content.mjs` — PASS (156 zh stories / 310 chapters / 2,400 sentences / 21,526 tokens; ru 19 source / 9 bundled)
- `cd api-mock && npm test` — 27 passed
- Mock contract run (`PERSIST=0 PORT=8795 node api-mock/src/server.mjs` + `RUN_API_CONTRACT=1 API_BASE_URL=http://127.0.0.1:8795 npx vitest run src/lib/api.contract.test.ts`) — 14 passed
- GitHub checks on PR #21 — all 7 checks SUCCESS (app, mock API, contract, content validation, Android build, iOS build, E2E)

## Review rounds

- **Round 0**: No AI review bot is installed for the BornFluentApp repository (the `ai-review-now` label produced no review/comments). Internal specialist review (`reviewer` + `testing-reviewer`) ran before pushing and findings were addressed:
  - combined/cleanup-safe disposable user for contract tests
  - non-vacuous liked-feed filtering + anonymous-unaffected + idempotency checks
  - added missing/wrong confirm and unauth guards
  - added CI contract job
  - strengthened Chinese content validation
  - updated stale README/VERIFICATION docs and fixed hardcoded screenshot paths

## Deferred / out of scope for this PR

- Backend Phase 1.1/1.2/2 (account deletion, UGC moderation, public support/data-deletion pages) is being handled in backend BornFluent PR #62.
- Backend Phase 1.3 (`DELETE /api/v1/community/stories/:id`) and Phase 3 (Russian catalog 9-vs-19 publication decision) remain open; see `docs/DRIFT_PLAN.md`.
- Positive owner-delete contract success path is covered by `api-mock` tests and backend tests; the generic mobile contract suite only covers 403/404 guards because there is no disposable owned published-story fixture.
- Feature-parity decisions (device hover dictionary/character breakdown, backend vocab car mode/English mode/Cloze/Daily) remain open in `docs/DRIFT_PLAN.md`.
