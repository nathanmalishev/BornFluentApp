# Ship state — Add French (`fr`)

- Feature branch: `french` (base: `master` @ 2816c3a9)
- Phase: 3 (local implementation + verification complete; ready for commit/push/PR)
- Cycle: 1
- Round: 0
- PR: pending
- Head SHA: 2816c3a9 (base) + working tree changes
- Next action: commit, push, open PR and trigger AI review.

## Verification
- `cd app && npx tsc --noEmit` — PASS
- `cd app && npx vitest run` — 91 files passed, 1 skipped; 815 passed, 16 skipped
- `cd app && npm run build` — PASS
- `node scripts/validate-content.mjs` — PASS (all zh/ru/es/fr counts)
- `cd api-mock && npm test` — 41 passed (incl. 7 French tests)
- Contract: fresh mock on :8795 + `RUN_API_CONTRACT=1` — 16 passed
- E2E: `npx playwright test e2e/french.spec.ts` — 9 passed
