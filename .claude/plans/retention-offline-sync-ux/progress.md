# Progress — retention-offline-sync-ux

## Phase 0 — Shared storage & domain foundations [COMPLETED]

### 16:40 - Task Completed [0.1]
**Task**: Extend IndexedDB schema (v2) with activity + packs stores and helpers.
**Files Modified**: app/src/lib/db.ts, app/src/lib/db.test.ts
**Verification**: PASS (typecheck, vitest db.test/activity.test/retentionState.test)

### 16:40 - Task Completed [0.2]
**Task**: Add pure activity/streak/goal/analytics domain modules.
**Files Modified**: app/src/lib/activity.ts, app/src/lib/activity.test.ts
**Verification**: PASS (typecheck, 15 unit tests incl. TZ/DST/grace/year rollover)

### 16:40 - Task Completed [0.3]
**Task**: Persist retention prefs + activity with backward-compatible defaults; clear on deleteAccount/logout.
**Files Modified**: app/src/lib/store.tsx, app/src/lib/retentionState.test.tsx
**Verification**: PASS (typecheck, legacy state defaults, deleteAccount clears IDB activity/packs)

## Phase 1 — Progress analytics & streaks/goals UI [COMPLETED]

### 16:45 - Task Completed [1.1]
**Task**: Record local-only activity events from learning actions + AppContext selectors.
**Files Modified**: app/src/lib/store.tsx, app/src/pages/{ReaderPage,FlashcardsPage via store,ListeningGamePage,ToneGuessPage,NumberListeningPage,NumberSpotPage,PracticePage,CustomDetailsPage}.tsx, app/src/lib/activityRecording.test.tsx
**Verification**: PASS (typecheck, full vitest 349+, new activityRecording tests; no analytics network calls)

### 16:46 - Task Completed [1.2]
**Task**: Streak/daily goal card on signed-in Library.
**Files Modified**: app/src/components/retention/StreakGoalCard.tsx, app/src/pages/LibraryPage.tsx, app/src/components/retention/StreakGoalCard.test.tsx, app/src/pages/LibraryPage.test.tsx
**Verification**: PASS (component tests for 0 streak/grace/goal complete/7-day strip; LibraryPage tests)

### 16:46 - Task Completed [1.3]
**Task**: Account analytics view + local goal settings in Account/Settings.
**Files Modified**: app/src/pages/AccountPage.tsx, app/src/pages/SettingsPage.tsx, app/src/components/retention/RetentionSettings.tsx, app/src/lib/retentionState.test.tsx
**Verification**: PASS (typecheck, analytics seeded/empty tests, goal persist + local-only test, AuthSettings 23 tests)

### 16:47 - Task Completed [1.4]
**Task**: Retention E2E.
**Files Modified**: app/e2e/retention.spec.ts
**Verification**: PASS (`npm run build` + `npx playwright test e2e/retention.spec.ts` 1 passed)

## Phase 2 — Native review/streak reminders [COMPLETED]

### 16:49 - Task Completed [2.1]
**Task**: Install pinned Capacitor 7 local notifications plugin + platform config.
**Files Modified**: app/package.json, app/package-lock.json, app/android/app/src/main/AndroidManifest.xml, ios Pods/config via sync
**Verification**: PASS partial — `npm run sync:native` registered LocalNotificationsPlugin + BornFluentAudioPlugin on iOS/Android; iOS simulator `xcodebuild` **BUILD SUCCEEDED**; Android `./gradlew assembleDebug` could not run (no Java runtime installed on host) — manifest verified `POST_NOTIFICATIONS`, no `SCHEDULE_EXACT_ALARM`/`USE_EXACT_ALARM`.

### 16:52 - Task Completed [2.2]
**Task**: Reminder scheduler abstraction.
**Files Modified**: app/src/lib/reminders.ts, app/src/lib/reminders.test.ts
**Verification**: PASS (typecheck, 8 mocked-plugin tests: permissions, channel order, schedule shape, reschedule on time/timezone, quiet hours, web fallback).

### 16:54 - Task Completed [2.3]
**Task**: Reminder settings UI + notification tap routing + lifecycle cancel/reschedule.
**Files Modified**: app/src/components/retention/RetentionSettings.tsx, app/src/App.tsx, app/src/lib/store.tsx, app/src/pages/reminderSettings.test.tsx
**Verification**: PASS (typecheck, 4 tests incl. denied notice, deleteAccount cancel, notification tap routes to /vocab/review).

## Phase 3 — Offline packs [COMPLETED]

### 16:57 - Task Completed [3.1]
**Task**: Media pack helpers, quota handling, backup exclusion (native + rules).
**Files Modified**: app/src/lib/mediaStore.ts, app/native/ios/.../BornFluentAudioPlugin.swift, app/android/.../BornFluentAudioPlugin.java, app/android/app/src/main/AndroidManifest.xml, app/android/app/src/main/res/xml/{backup_rules,data_extraction_rules}.xml
**Verification**: PASS (typecheck, mediaStore/packs tests; iOS privacy manifest already has FileTimestamp C617.1).

### 16:58 - Task Completed [3.2]
**Task**: Pack catalog/manifests and install/update/remove helpers + api mediaManifest.
**Files Modified**: app/src/lib/packs.ts, app/src/lib/api.ts, app/src/lib/packs.test.ts
**Verification**: PASS (typecheck, 13 tests incl. 667 number keys coverage, manifest validation/TTL, quota, install/update cleanup/moderation).

### 17:00 - Task Completed [3.3]
**Task**: Offline pack manager UI + screen links.
**Files Modified**: app/src/components/offline/PackList.tsx, app/src/pages/{SettingsPage,NumberListeningPage,NumberSpotPage,CommunityPage}.tsx, app/src/lib/store.tsx, app/src/components/offline/PackList.test.tsx
**Verification**: PASS (typecheck, 6 component tests; existing offline/settings tests).

### 17:01 - Task Completed [3.4]
**Task**: Offline packs E2E.
**Files Modified**: app/e2e/packs.spec.ts
**Verification**: PASS (`npm run build` + `npx playwright test e2e/packs.spec.ts` 1 passed).

## Phase 4 — Improved sync / merge UX [COMPLETED]

### 17:03 - Task Completed [4.1]
**Task**: Sync status state + retry hardening + foreground triggers.
**Files Modified**: app/src/lib/store.tsx, app/src/lib/syncQueue.ts, app/src/lib/syncQueue.test.ts, app/src/pages/syncUx.test.tsx
**Verification**: PASS (typecheck, syncQueue tests, offline/422/500 store tests, existing backgroundSync tests).

### 17:04 - Task Completed [4.2]
**Task**: Sync status chip + manual sync/retry UI.
**Files Modified**: app/src/components/SyncStatus.tsx, app/src/pages/{AccountPage,SettingsPage}.tsx, app/src/components/SyncStatus.test.tsx
**Verification**: PASS (pure copy tests all states + view IDs/click tests).

### 17:05 - Task Completed [4.3]
**Task**: Conflict detection + Keep mine / Keep theirs dialog/resolution.
**Files Modified**: app/src/lib/syncQueue.ts, app/src/lib/store.tsx, app/src/components/SyncConflictDialog.tsx, app/src/components/AppShell.tsx
**Verification**: PASS (pure detector tests tombstones/story LWW; store integration Keep mine/Keep theirs tests).

### 17:07 - Task Completed [4.4]
**Task**: Sync status/conflict E2E.
**Files Modified**: app/e2e/sync.spec.ts
**Verification**: PASS (`npm run build` + `npx playwright test e2e/sync.spec.ts` 2 passed).

## Phase 5 — Verification, docs, native checks [COMPLETED]

### 17:10 - Task Completed [5.1]
**Task**: Update docs/legal/listing notes for analytics, reminders, packs, and backup/privacy.
**Files Modified**: docs/MISSING_FEATURES.md, docs/APP_STORE_LISTING.md, app/src/pages/LegalPage.tsx
**Verification**: PASS (typecheck, AuthSettings/Legal tests, claims match implementation).

### 17:12 - Task Completed [5.2]
**Task**: Full verification matrix.
**Files Modified**: docs/VERIFICATION_retention_offline_sync_ux.md, app/src/pages/FlashcardsPage.tsx (fixed canonicalization race exposed by extra activity state render)
**Verification**: typecheck PASS; vitest 46 files/403 tests PASS; build PASS; Playwright 19/19 PASS; api-mock 15 PASS; sync:native PASS; iOS simulator build PASS. Android `assembleDebug` BLOCKED by missing Java runtime on host; manual native-only smoke checklist documented in verification doc.
