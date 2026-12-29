## 2026-01-01 Session — next learning fixes

### Phase 1 — Backup restore correctness
- Started: P1-T1 backup removed keys; P1-T2 sync reconciliation; P1-T3 custom-entry collisions; P1-T4 verification.
- Completed: P1-T1 (ApplyBackupResult.removed + tests), P1-T2 (SyncOutbox suppression tombstones + replace deletions + server merge filtering + local re-add clearing + integration test), P1-T3 (BackupRestore collision rejection + store defensive skip + tests), P1-T4 (`npm run typecheck` + targeted vitest: backup/sync/backup restore, 64 tests passed).

### Phase 2 — Daily challenge recovery
- Completed: P2-T1 `canonicalDailyQuestionIndex` in dailyChallenge.ts, DailyChallengePage canonicalization/completion guard, unit + page recovery tests.

### Phase 3 — Settings external sync
- Completed: P3-T1 SettingsPage settings-ref sync effect preserving invalid numeric edits; BackupRestore import updates controls test.

### Phase 4 — Audio preload cancellation
- Completed: P4-T1 authoritative per-key cancellation in clipPlayer, ReaderPage unmount/stop cleanup, deferred resolveMedia + unmount tests.

### Phase 5 — Cloze dedupe
- Completed: P5-T1 cloze activity moved into answerOption with dedupe key/window; preserved-data reload test.

### Verification so far
- `cd app && npm run typecheck` passed after implementation.
- `npx vitest run` targeted 8 files / 64 tests passed.

### Phase 6 — Final verification
- P6-T1 `npm run typecheck`: passed.
- P6-T2 `npm test`: 57 passed / 1 skipped; 481 passed / 11 skipped.
- P6-T3 Playwright retention/features/journey: 19 passed.
- P6-T4 `npm run perf:nav`: all bottom-nav budgets PASS; `npm run build`: passed.
- P6-T5 BLOCKED (Android): no Java Runtime / Android SDK in environment. iOS simulator build not required (no native/project files changed).
