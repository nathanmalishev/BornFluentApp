# Review summary — drift-remediation (device side)

Initial specialist reviews:

- `reviewer` — PASS WITH WARNINGS: no critical issues; warned about weak/vacuous contract-test assertions, cleanup leaks, partial owner-delete coverage, shallow Chinese content validation, and stale README/VERIFICATION docs.
- `testing-reviewer` — PASS WITH WARNINGS (saved in `testing.md`): warned about skipped contract suite in CI, vacuous liked-feed assertions, cleanup leaks, missing delete-own-story success path, account-deletion edge cases, and content-validator structure.

Fixes applied after review:

- Combined moderation + account-deletion contract test to use one disposable user, delete it in `finally` cleanup, added missing/wrong confirm validation + user-still-exists assertions, unauth guards for delete/report/block/delete-story, idempotent block/unblock, non-vacuous liked-feed filtering via upvote + `/community/liked`, anonymous-unaffected assertion, and expected remaining-story IDs.
- Added `contract` CI job to `.github/workflows/ci.yml` that starts `api-mock` with `PERSIST=0` and runs `api.contract.test.ts`.
- Strengthened `scripts/validate-content.mjs` Chinese checks: per-story cover URL/source existence, manifest/catalog order, per-story playable audio key/file existence, dictionary audio file existence, and computed summary values.
- Updated `README.md` test/screens lists and backend status wording; labelled the old `docs/VERIFICATION.md` matrix historical and updated the current drift section.
- Documented delete-community-story `404 story_not_found` in `docs/MOBILE_API_PLAN.md` and marked auth implementation notes as historical guidance; documented owner-delete requirement in `docs/BACKEND_LISTING_ENDPOINTS.md`.
- Fixed hardcoded absolute paths in `app/scripts/screenshots/capture-reference-ru.mjs`.

Remaining notes:

- Positive owner-delete success path is covered by `api-mock` tests and backend tests, not the generic contract suite (no disposable owned published story fixture).
- Backend Phase 1.1/1.2/2 is tracked in the backend repo PR #62; backend Phase 1.3/3 and feature-parity decisions remain open.
