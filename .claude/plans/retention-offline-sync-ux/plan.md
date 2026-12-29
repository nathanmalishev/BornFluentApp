# Plan: Progress analytics, streaks/goals/reminders, offline packs, notifications, and sync UX

- **Slug:** `retention-offline-sync-ux`
- **Input research:** `.claude/research/retention-offline-sync-ux.md`
- **Repo:** React 19 + Capacitor 7 mobile app (`app/`) with local-first IndexedDB state, outbox sync, and mock API (`api-mock/`). This is not a Phoenix/Elixir repo; tasks use React/Capacitor/storage concerns instead of `[ecto]/[liveview]/[oban]`.
- **Default scope decisions:** local-only analytics/streaks/goals/reminders in v1 (no server sync schema changes); no offline packs downloaded by default; reuse existing media transport for small packs; add visible sync status/conflict UI without changing the sync protocol; pin notifications plugin to Capacitor 7.
- **Estimated phases:** 6 phases, 20 tasks. Phases 1–2 are independent; Phase 3 depends on Phase 1 activity log; Phase 4 depends on storage foundation; Phase 5 can follow sync UI.

---

## Phase 0 — Shared storage & domain foundations [COMPLETED]

- [x] **0.1 [storage] Extend IndexedDB schema for local activity log + installed packs** — `db.ts` bumped to v2 with `activity`/`packs` stores + memory fallbacks; upgrade preserves v1 stores (db.test.ts).
  - File: `app/src/lib/db.ts`
  - Bump `DB_VERSION` 1 → 2; add object stores `activity` (keyPath `id`, autoIncrement) and `packs` (keyPath `packId`).
  - Add typed helpers: `addActivityEvent`, `getActivityEvents`/`getAllActivityEvents`, `deleteActivityEventsBefore`, `clearActivity`, `getAllPackRecords`, `getPackRecord`, `putPackRecord`, `deletePackRecord`, `clearPacks`.
  - Update `clearAllData()` to clear new stores; update `__resetDbForTests` memory fallback maps.
  - Tests: upgrade from v1 DB preserves existing `kv`/`media`/`blobs`; new CRUD helpers; `clearAllData` clears activity/packs; memory fallback works without IDB.
  - Acceptance: existing app boots against v1 persisted data without migration errors, all existing DB tests pass.

- [x] **0.2 [domain] Add local activity/analytics/streak/goal pure modules** — `activity.ts` (local-date helpers, streak with grace, goal progress, 7/30-day analytics, retention normalization) tested across TZ/DST/year rollover.
  - New files: `app/src/lib/activity.ts`, `app/src/lib/streak.ts` (or one cohesive `activity.ts` + `streak.ts`).
  - Define event types with no free-form user content: `id?`, `occurredAt` ISO, `localDate` `YYYY-MM-DD`, `tzOffsetMin`, `type` (`story_read`, `chapter_listened`, `story_completed`, `word_reviewed`, `listening_graded`, `tone_guess`, `number_game`, `practice_assessed`, `custom_story_generated`), optional `durationMs`, `storyId`, `hskLevel`, `score`, `count`.
  - Pure helpers:
    - `localDateKey(date = new Date(), timeZone?)` using `Intl.DateTimeFormat`/local date fields (never `toISOString().slice(0,10)`), `localTimezoneOffsetMinutes()`, `localDayBounds`.
    - `computeStreak(days: string[], todayKey: string, opts: { graceDays?: number })`, longest/current streak, goal progress (`dailyGoalReviews`, `dailyGoalMinutes`), 7/30-day aggregates by HSK/type, weak-area summary.
  - Tests: timezone/DST boundary cases with fixed `TZ` env / explicit dates (e.g. UTC+13 vs UTC-8), year rollover, grace day, no double-counting, empty/duplicate events, goal completion; no UTC-day assumption.
  - Acceptance: deterministic pure output for fixed timestamps/timezones; no network/storage dependency.

- [x] **0.3 [state] Persist local retention preferences in `PersistedState`** — retention + activity in state, IDB-backed activity, backward-compatible defaults, deleteAccount/logout clear activity+packs; local-only (not synced).
  - File: `app/src/lib/store.tsx` (+ `app/src/lib/activity.ts` types)
  - Add local-only state (not sent to `/api/v1/sync` settings) in `PersistedState`:
    - `activity: ActivityEvent[]` or store events in IDB `activity` store (preferred: IDB store, state keeps cached summary/recent events).
    - `retention: { dailyGoalReviews: number; dailyGoalMinutes: number; reminderEnabled: boolean; reminderTime: string /* HH:mm */; quietHoursStart: string; quietHoursEnd: string; graceDays: number; analyticsEnabled: boolean }` with defaults (analytics local-only on; reminders off; goal defaults e.g. 5 reviews / 10 min; quiet 20:00–08:00; grace 1).
  - Update `loadPersisted`/`defaultState` backward-compatible defaults; `schemaVersion` bump if needed; ensure `deleteAccount` clears local activity/retention/reminders/packs metadata (or document pack media clear via existing Clear downloaded media; clear pack records too to avoid orphan state).
  - Tests: old `app-state-v1` without new fields loads defaults; state persists across renderApp; account deletion clears activity/retention/pack state.
  - Acceptance: existing unit/component tests unaffected; new fields round-trip.

---

## Phase 1 — Progress analytics & streaks/goals UI [COMPLETED]

- [x] **1.1 [domain] Record activity events on key learning actions** — store `recordActivity` with dedupe/prune/90-day retention; word reviews, reading chapters/completion, listening, tone/number games, practice, custom generation wired; selectors exposed.
  - Files: `app/src/lib/store.tsx` (actions or helper `recordActivity`), callers in `ReaderPage`/reader progress/audio completion, `FlashcardsPage`/`reviewWord`, `ListeningGamePage`, `ToneGuessPage`, `NumberListeningPage`/`NumberSpotPage`, `PracticePage`, `CustomDetailsPage`/custom generation success.
  - Deduplicate/batch events (e.g. one `story_read` session per reading session; word review per rating; audio duration only when known; avoid logging on every re-render/tick).
  - Keep analytics local-only; no event leaves device. Roll up/prune raw events after retention window (e.g. 90 days) or cap count.
  - Update analytics aggregates/streak selectors in `AppContext` (`activitySummary`, `streak`, `goalProgress`, `analytics`).
  - Tests: each action emits expected event with local date; re-render/duplicate ticks don't double count; deletion clears events; no API calls added for analytics.
  - Acceptance: events recorded from real user flows; no sensitive free text/audio in events.

- [x] **1.2 [ui] Add streak / daily goal card** — `StreakGoalCard` on signed-in Library (`streak-card`, `streak-count`, `daily-goal-progress`), 7-day strip, grace note, goal-complete state.
  - Files: `app/src/pages/LibraryPage.tsx` (signed-in header/after greeting or `VocabPage.tsx` due card), `app/src/components/retention/StreakGoalCard.tsx` (new).
  - Show current streak (flame icon/copy), today's goal progress (e.g. `3 / 5 reviews` or minutes), longest streak, small 7-day activity strip; click/tap opens analytics/goal settings or `/account`.
  - Signed-out users see no streak card; offline still works from local data.
  - Tests: component render with 0 streak, active today, grace day, goal complete, 7-day strip; `LibraryPage.test`/`VocabPage.test` add assertions.
  - Acceptance: card updates immediately after review/listen; accessible labels/ids (`streak-card`, `streak-count`, `daily-goal-progress`) for Playwright.

- [x] **1.3 [ui] Add progress analytics view in Account (and goal settings)** — Account weekly/30-day analytics, score averages, HSK breakdown, weak areas, local-only privacy copy; `RetentionSettings` goals/grace/analytics toggle in Account + Settings.
  - Files: `app/src/pages/AccountPage.tsx`, possibly `app/src/pages/SettingsPage.tsx` new "Goals & reminders" section; new `app/src/components/retention/RetentionSettings.tsx`.
  - Display: study minutes/lessons this week, words reviewed/known by HSK, stories completed, listening/practice score averages/trends, last 7/30 days activity, weak HSK areas (from existing progress + activity aggregates). Keep to local data; no charts library needed (simple bars/text).
  - Goal settings controls: daily review goal, daily minutes goal, grace days (0–2), analytics toggle (local-only note); save immediately (or via existing settings save pattern).
  - Tests: `AccountPage` renders analytics with seeded events/progress; empty state; updated goal settings persist; no network requests for analytics.
  - Acceptance: honest privacy copy (“stored on this device”), no third-party analytics calls, all existing Account tests updated.

- [x] **1.4 [tests/e2e] Analytics/streak E2E coverage** — `e2e/retention.spec.ts` passes (review → streak/goal → analytics → goal change → reload persistence).
  - Files: `app/e2e/journey.spec.ts` or new `app/e2e/retention.spec.ts`.
  - Flow: login demo, complete a flashcard review/word mark, verify streak/goal progress updates, open Account analytics, change goal in settings, reload and verify persistence.
  - Acceptance: Playwright passes against mock API; no new server dependency.

---

## Phase 2 — Native review/streak reminders (Capacitor 7) [COMPLETED]

- [x] **2.1 [native] Add pinned notifications plugin + platform configuration** — `@capacitor/local-notifications@^7.0.7` installed; Android `POST_NOTIFICATIONS` added (no exact-alarm perms); `sync:native` registers plugin on iOS/Android (packageClassList preserved); iOS simulator xcodebuild succeeded; Android assembleDebug blocked by missing local Java runtime.
  - Files: `app/package.json`/lockfile, `app/android/app/src/main/AndroidManifest.xml`, `scripts/patch-native-config.mjs` (verify plugin list preservation), possibly `app/capacitor.config.ts` channel config.
  - Install `@capacitor/local-notifications@^7` (latest-7 expected 7.0.7; do **not** use `@latest` v8/9); run `npm install` + `npx cap sync ios android`/`npm run sync:native`.
  - Android: add `<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />`; do **not** add `SCHEDULE_EXACT_ALARM`/`USE_EXACT_ALARM`; create Android channel `daily_review` in code (`createChannel`).
  - iOS: no Info.plist keys or Push capability required (local notifications only); confirm plugin registered in Xcode/Pods and `scripts/patch-native-config.mjs` retains `BornFluentAudioPlugin` + new plugin classes.
  - Tests/build: `npm run typecheck`, `npm run sync:native`, Android `assembleDebug`, iOS simulator `xcodebuild` compile; verify `app/android/app/src/main/AndroidManifest.xml` permission and release manifest has no exact-alarm permission.
  - Acceptance: plugin builds on both platforms; no v8-only APIs used.

- [x] **2.2 [domain] Build notification scheduler module with web/native abstraction** — `reminders.ts` channel-before-schedule, stable id 1001, local-time repeating `allowWhileIdle`, permission check without implicit prompt, quiet-hours validation, timezone/time reschedule, web unsupported fallback; 8 mocked-plugin tests.
  - New file: `app/src/lib/reminders.ts` (or `notifications.ts`).
  - Functions: `reminderPermission()`, `requestReminderPermission()`, `scheduleDailyReminder({enabled,time,quietHours})`, `cancelDailyReminder()`, `rescheduleReminderIfNeeded()`, `getReminderState()`; guard `Capacitor.isNativePlatform()`/plugin unavailable for web/jsdom.
  - Schedule one local daily reminder anchored to device-local time (local `HH:mm`, `at` + `repeats:true`, `allowWhileIdle:true`, stable 32-bit id, `extra: { route: '/vocab/review' }`); create channel before schedule; cancel all/reschedule on time change/timezone mismatch/app foreground if needed.
  - Permission UX: request only when user toggles reminder on; if denied return `denied` with settings guidance copy; never prompt on cold launch.
  - Tests: mock `@capacitor/local-notifications`; permission granted/denied/blocked, channel creation before schedule, timezone/time change reschedule, disable cancels, quiet-hours default/validation, web fallback unsupported; no real notifications fired in tests.
  - Acceptance: deterministic behavior with mocked plugin; no exact-alarm APIs; reminder state stored in retention prefs.

- [x] **2.3 [ui] Add reminder settings & deep-link tap handling** — reminder toggle/time/quiet-hours/last-scheduled/denied notice in `RetentionSettings`, notification tap listener in `App.tsx`, store reschedules on foreground and cancels on logout/delete; component, routing, and delete-cancel tests pass.
  - Files: `SettingsPage.tsx`/`RetentionSettings.tsx`, `App.tsx` (or `DeepLinkHandler`) notification action listener; `app/src/lib/store.tsx` maybe sync lifecycle.
  - UI: reminder toggle (off by default), time input (`HH:mm`), quiet hours defaults, inline permission-denied/error notice + link to system settings; copy "Reminders are scheduled on this device." Show last scheduled info.
  - Tap handling: `LocalNotifications.addListener('localNotificationActionPerformed', ...)` route via `extra.route`; handle cold start/launch notification if available; deep-link fallback `bornfluent://open?path=/vocab/review`.
  - Reschedule/cancel on logout/deleteAccount/reminder disable; never derive streak from notification delivery.
  - Tests: component tests with mocked plugin for enable/disable/time change/permission denied; App routing test notification action navigates to `/vocab/review`; `deleteAccount` cancels reminders (mock called).
  - Acceptance: native build includes notification permission; web/iOS simulator works with graceful unsupported copy if plugin absent in web tests.

---

## Phase 3 — Offline packs for community and number audio [COMPLETED]

- [x] **3.1 [storage] Extend media store for pack install/remove + backup exclusion** — `downloadMediaKeys` (progress bytes/cancel/resume/quota), `removeKeysFromCache`, `cachedKeysForPack`, web `checkStorageQuota`+`persist`, native `excludeMediaFromBackup` Swift/Java methods, Android backup/data-extraction rules exclude `media/`; privacy manifest verified (FileTimestamp C617.1 already present).
  - Files: `app/src/lib/mediaStore.ts`, `app/src/lib/db.ts`, `app/ios/App/App/BornFluentAudioPlugin.swift` (or new local plugin method), Android backup rules (`app/android/app/src/main/res/xml/backup_rules.xml` + manifest `fullBackupContent`/`dataExtractionRules`), `PrivacyInfo.xcprivacy` (already has FileTimestamp C617.1; verify).
  - Add media helpers: `downloadMediaKeys(keys, {signal, concurrency, onProgress})` (reuse batched `createMediaIndexBatcher` / `fetchAndCache`; persist progress/bytes, cancel), `removeKeysFromCache(keys)`, `cachedKeysForPack`.
  - Native: keep using existing `CapacitorHttp` per-clip transport for small clips in v1 (or document future `@capacitor/file-transfer`; avoid JS base64 bloat? Existing path already base64; note large pack caveat). Add native `excludeFromBackup` method or FileSystem backup exclusion for `Directory.Data` pack dir; Android backup rules exclude `media/packs/`; no `Directory.Documents`/`ExternalStorage`.
  - Web: keep Cache Storage/IDB fallback; add `navigator.storage.estimate()` preflight and `persist()` request; handle `QuotaExceededError`.
  - Tests: download batch progress/cancel/resume, remove/update cleanup, quota rejection, memory/native stubs; backup exclusion hook called on pack install; existing `offline.test.ts` still passes.
  - Acceptance: pack media stored under `Directory.Data`/`media/packs/...` (or same media index with pack metadata), excluded from backups on both platforms, can be removed cleanly.

- [x] **3.2 [domain] Define pack manifests and catalog** — `packs.ts` numbers pack (667 clips) + community-story packs, manifest fetch/TTL/ETag/validation/filter/fallback, deterministic versions, status/install/update/remove/orphaned-moderation helpers; `api.mediaManifest`; 13 tests.
  - New file: `app/src/lib/packs.ts` (+ maybe `app/src/lib/packManifest.ts`).
  - Pack types: `numbers` (all number-listening clips; derive keys from `numberCatalog(level)` + `numberVariants`/`toPinyin` using `numberAudioKey`; expected ~667 clips/~8 MB in production; or per-level packs if sizes too large — decide implementation based on actual key count; default one `numbers` pack for simplicity or per-level if manifest grouping easy), and `community-story-<id>` (story chapter/sentence/English audio keys + cover if cached; metadata stored with pack).
  - Manifest fetch: `api.mediaManifest()` in `app/src/lib/api.ts` (`GET /api/v1/media-manifest`) with ETag/timeout; filter keys; fall back to deriving keys with unknown bytes if manifest missing; validate pack id/version/bytes/sha256 when available; cache manifest with TTL.
  - `app/src/lib/db.ts` pack record shape: `{packId, type, version, installedAt, bytes, files: string[], meta?}`; pack list helpers (`listAvailablePacks`, `getPackStatus`, `installPack`, `removePack`, `updatePack`).
  - Tests: number pack key derivation covers every `numberAudioKey` used by rounds; community pack keys match story audio keys; manifest filtering/fallback/missing-key handling; update when version/sha changes; no duplicate downloads.
  - Acceptance: pure pack catalog/manifest tests deterministic; no sync/API schema changes required (read-only media-manifest + media).

- [x] **3.3 [ui] Add offline pack manager UI + download flows** — `PackList` under Settings offline section with size/count/states/progress/cancel/remove/update/quota/storage/moderation note/large-pack confirm; links from number listen/spot and community screens; 6 component tests.
  - Files: `SettingsPage.tsx` (new "Offline packs" subsection under Offline & downloads), maybe community story card/reader "Save offline" action + number pages link to Settings; new `app/src/components/offline/PackList.tsx`.
  - Show per-pack size estimate, installed/available/update, count/bytes, download progress with cancel/remove, storage used/quota warning; confirm before starting larger packs; no packs downloaded in global offline mode automatically.
  - Community story removal/moderation: pack refresh respects removed/reported content (no stale pack visibility in community); note in UI.
  - Tests: Settings component renders empty/available/downloading/error/installed states with mocked `packs`/`mediaStore`; cancel/remove buttons; quota warning; community/number screen link; existing offline settings tests updated.
  - Acceptance: user can install/remove/update packs; progress accessible (`role=progressbar`, ids) for E2E.

- [x] **3.4 [tests/e2e] Offline packs E2E** — `e2e/packs.spec.ts` passes (mock manifest + 2 keys, install/persist offline/remove/no auto-download on offline mode).
  - File: `app/e2e/offline.spec.ts` or new `e2e/packs.spec.ts`.
  - Mock media manifest + small pack keys; login, open Settings, install pack, verify installed/bytes, reload/offline still shows pack available, remove pack; verify no automatic pack download when enabling offline mode.
  - Acceptance: Playwright passes; tests don't depend on huge production media.

---

## Phase 4 — Improved sync / merge UX [COMPLETED]

- [x] **4.1 [sync] Add sync status state and retry hardening** — `SyncStatusState` + `pendingOutboxCount` in context/store; status updates on flush/pull/offline/online/login/logout/delete; 4xx no auto-retry + manual retry, 5xx/network exponential backoff; app foreground `appStateChange` trigger + timers cleared; tests for 422/500/offline transitions.
  - Files: `app/src/lib/store.tsx`, `app/src/lib/syncQueue.ts`, optional `app/src/lib/syncMeta.ts`.
  - Add `SyncStatusState`: `{ status: 'idle'|'syncing'|'synced'|'offline'|'error'; pendingCount: number; lastSyncedAt: string|null; lastError: string|null }` exposed via `AppContext`; update on `flushOutbox` start/success/failure, `refreshFromServer`/`hydrateFromServer`, network online/offline, login/logout/delete.
  - `pendingCount` from outbox (count entries across settings/wordProgress/categories/deleted/story/listening); no jargon in UI.
  - Retry hardening: do not auto-retry 4xx validation/unauthorized failures (keep pending changes/outbox; show error + manual retry); exponential backoff capped for network/5xx; ensure timers cleared on logout/unmount; add app foreground (`CapApp` appStateChange active) + existing visibility/online triggers.
  - Tests: `syncQueue.test` pending count/ack/tombstone; store tests for status transitions, 401/422 non-retry vs 500 retry, offline state, foreground/online retry; no infinite timers.
  - Acceptance: existing sync tests pass; status accurately reflects offline/flushing/error/synced.

- [x] **4.2 [ui] Add Sync status chip + manual sync/retry UI** — `SyncStatus` component in Account + Settings with human labels (`Synced just now`, `Syncing…`, `Offline · N changes waiting`, `Couldn't sync · Retry`), `Sync now`/`Retry`, relative last sync, ids `sync-status`/`sync-now-button`/`sync-pending-count`; pure copy + view tests.
  - Files: `app/src/pages/AccountPage.tsx`, `SettingsPage.tsx` (or small `app/src/components/SyncStatus.tsx`), optional AppShell/settings row.
  - Show human labels: `Synced just now`, `Syncing…`, `Offline · N changes waiting`, `Couldn't sync · Retry`; show `lastSyncedAt` relative time; `Sync now` button calls existing `syncNow()`; accessible ids (`sync-status`, `sync-now-button`, `sync-pending-count`).
  - Tests: render all states; click Retry/Sync now calls store action; copy avoids "outbox/revision".
  - Acceptance: UI updates live as flush runs; works with keyboard/screen reader.

- [x] **4.3 [sync] Add safe conflict detection + Keep mine / Keep theirs resolution** — `detectSyncConflicts`/`removeOutboxRecord` pure helpers; pending local never overwritten; settings/category/wordProgress/listeningMiss conflicts (story LWW, tombstones ignored); `SyncConflictDialog` with Keep mine (bumps timestamp + re-queues) / Use other device's version (applies remote + clears pending); reset on logout/delete.
  - Files: `app/src/lib/syncQueue.ts`, `app/src/lib/store.tsx`, new `app/src/components/SyncConflictDialog.tsx`.
  - Detect conflicts on pull when same record has both a pending local edit and remote record with `remote.updatedAt > local.updatedAt` (or both changed since last sync); do not silently overwrite pending local; collect `SyncConflict[]` (record type/key, local value, remote value, timestamps).
  - UI: small conflict banner/dialog "You changed this on another device" with `Keep mine` / `Use other device's version`; default Keep mine; resolve updates local state + queues/acks outbox appropriately. Keep LWW for non-pending records and low-stakes story percent.
  - Tests: pure conflict detector for word progress/categories/settings/listening misses; pending local never overwritten; resolve Keep mine re-queues/aacks; Keep theirs updates local/clears pending; tombstones not resurrected; no conflict for remote-only/local-only/unchanged.
  - Acceptance: existing LWW tests still pass; conflict UI only appears when both sides changed; reset/logout clears conflicts.

- [x] **4.4 [tests/e2e] Sync status/conflict E2E** — `e2e/sync.spec.ts` passes (422 error+Retry, real remote edit via mock API, conflict dialog Keep mine + Keep theirs).
  - File: `app/e2e/journey.spec.ts` or `e2e/sync.spec.ts`; use mock API to make sync fail (500/422) and simulate remote change via API while pending local edit; verify status chip/Retry and conflict dialog resolve Keep mine/theirs.
  - Acceptance: Playwright passes; no hanging timers / offline errors.

---

## Phase 5 — Verification, docs, native checks [COMPLETED]

- [x] **5.1 [docs/privacy] Update docs/legal/listing notes** — updated `docs/MISSING_FEATURES.md`, `docs/APP_STORE_LISTING.md` (local-only analytics, POST_NOTIFICATIONS/no push/no exact alarms, offline pack backup exclusion/data safety), and `LegalPage.tsx` privacy policy (local activity log, local reminders, offline packs, no telemetry).
  - Update `docs/MISSING_FEATURES.md` (mark analytics/streaks/reminders/offline packs/sync UX implemented; retain future items like widgets/VoiceOver/handwriting).
  - Update `docs/APP_STORE_LISTING.md` if new notification permission/packs/privacy text affects review notes/data safety (local-only analytics statement; Android `POST_NOTIFICATIONS` declaration; iOS no push capability; backup exclusion note).
  - If analytics/notifications have any data flow changes, update `app/src/pages/LegalPage.tsx` (state local-only analytics/reminder scheduling; no telemetry).
  - Acceptance: docs accurate; no misleading claims.

- [x] **5.2 [tests/verify] Full verification matrix** — typecheck PASS; vitest 403 passed; build PASS; Playwright 19 passed; api-mock 15 passed; sync:native PASS; iOS simulator build PASS; Android assembleDebug blocked by missing host Java runtime; manual native-only smoke items documented in `docs/VERIFICATION_retention_offline_sync_ux.md`.
  - `cd app && npm run typecheck`
  - `cd app && npx vitest run` (all old + new tests; include timezone/DST tests under fixed TZ)
  - `cd app && npm run build`
  - `cd app && npx playwright test`
  - `cd api-mock && npm test` (if media manifest/API touched)
  - `cd app && npm run sync:native && cd android && ./gradlew assembleDebug` and iOS simulator `xcodebuild` — verify notifications plugin compiles, Android manifest has `POST_NOTIFICATIONS` without exact alarm, release manifest remains HTTPS/cleartext-clean.
  - Manual native smoke: schedule reminder with permission grant/deny, tap notification deep link, install/remove pack, verify backup-exclusion native hook / Android backup rules, verify sync status/conflict.
  - Acceptance: all gates pass; note any native-only manual checks in verification doc.

---

## Key risks & mitigations

1. **Capacitor 7 plugin compatibility** — pin `@capacitor/local-notifications@^7` (7.0.7 latest-7); verify `scripts/patch-native-config.mjs` doesn't drop plugin classes; avoid v8-only APIs (`badge`, exactness options); test iOS/Android builds before UI wiring.
2. **iOS backup bloat** — `Directory.Data` is backed up by default in Filesystem 7.x; add native backup exclusion (or later `LibraryNoCloud`) and Android Auto Backup exclusion, verify with a small pack install and backup rules inspection.
3. **Notification permission/rejection UX** — never prompt at launch; default off; graceful inline denied/settings state; no streak count from notifications; Android exact alarms avoided (Play policy).
4. **Streak timezone/DST bugs** — all day keys from local calendar helpers, recompute on TZ change/foreground; fixed-TZ unit tests; never use UTC `toISOString` for day keys.
5. **Sync conflict regressions** — keep pending local wins; conflict detection only when both sides changed; preserve tombstones; 4xx not retried forever; keep existing sync contract/tests green.
6. **Pack storage/moderation** — no packs by default; explicit size confirmation; handle `QuotaExceededError`; remove pack copies when content removed/reported; no secrets/licensing violations in pack manifests.

## Verification commands

```bash
cd /Users/nathan/coding/language_device/app
npm run typecheck
npx vitest run
npm run build
npx playwright test
npm run sync:native
cd android && ./gradlew assembleDebug
cd ../ios/App && xcodebuild -workspace App.xcworkspace -scheme App -configuration Debug \
  -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath ../../build/ios build CODE_SIGNING_ALLOWED=NO
```
