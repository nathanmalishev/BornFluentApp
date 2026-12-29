# Research: Progress analytics, streaks/reminders, offline packs, notifications, and sync UX

## Summary

The current app is local-first (IndexedDB state + outbox sync + Capacitor Filesystem/Cache Storage media cache),
so all five features can be added incrementally without a backend redesign. The highest-leverage path is:
derive streaks/goals and local-only analytics from a new local activity log using device-local calendar days;
schedule reminders as device-local notifications via a Capacitor 7-compatible `@capacitor/local-notifications`
(asking permission in context, keeping Android alarms inexact); expose offline packs through a versioned
manifest with storage preflight and backup-excluded app-private files; and make the existing outbox visible
with a simple sync status + conflict resolution UI rather than changing the sync protocol first.

---

## 0. Current repo grounding

- **Stack:** Capacitor `^7.4.3`, React 19, TS/Vite, `@capacitor/filesystem ^7.1.4`, `@capacitor/network`,
  `@capacitor/preferences`, `@capacitor/app`; **no** notifications or background-runner plugin installed.
- **State/storage:** `app/src/lib/store.tsx` (persisted app state in IndexedDB via `app/src/lib/db.ts`),
  `app/src/lib/syncQueue.ts` (persistent outbox with seq numbers, per-record LWW merge; pending local records
  always win; `POST/GET /api/v1/sync`), background flush retry 1s→30s, pull on visibility/login/online.
- **Media/offline:** `app/src/lib/mediaStore.ts` caches media on native in `Directory.Data` with IndexedDB
  `media` index, on web in Cache Storage / IndexedDB blobs. `downloadOfflineLibrary` downloads official
  stories + vocabulary audio only; community stories and number clips are network-only; auto-cache after
  listening exists; Settings has offline download/pause/clear controls.
- **UI hooks:** `SettingsPage` has "Offline & downloads"; `AccountPage` already computes words/stories stats;
  `VocabPage` copy mentions "keeps your streak alive" but no streak state exists; no analytics, goals,
  notification/reminder, or visible sync status/conflict UI exists.
- Android manifest currently has no `POST_NOTIFICATIONS` (removed while preparing store listing) and no
  exact-alarm permission; iOS uses `bornfluent://` deep links (also via `@capacitor/app`).

---

## 1. Progress analytics

### Sources and key insights

- **Apple App Privacy details** — https://developer.apple.com/app-store/app-privacy-details/ [T1]:
  data collected for any reason (including analytics/product improvement) must be declared, even if not used
  for tracking/ads. If data never leaves the device, it is not "collected" or "shared" for privacy labels.
- **Google Play Data safety** — https://support.google.com/googleplay/android-developer/answer/10787469 [T1]:
  disclose data collected/handled by app and any third-party SDKs. Local-only analytics that never transmits
  data lets you answer "No data collected" honestly; adding a third-party analytics SDK triggers declarations.
- **Android offline-first architecture** — https://developer.android.com/topic/architecture/data-layer/offline-first [T1]:
  local data source = canonical source of truth; sync is eventual; retry with backoff and keyed by error type.
- **Apple HIG Privacy** — https://developer.apple.com/design/human-interface-guidelines/privacy [T1]:
  be specific and transparent about data use, respect opt-outs.

### Evidence-backed recommendation

- Start **local-only analytics in IndexedDB** (no network, no third-party tracker): an append-only activity
  event log (bounded/rolled up) plus precomputed daily/weekly aggregates. Keep Apple "Data Not Collected" and
  Play "No data collected" until/unless an explicit opt-in export/sync is added.
- Suggested event model (minimal, no sentence text/audio):
  - `id` (auto-increment), `occurredAt` (ISO instant), `localDate` (`YYYY-MM-DD` in device zone), `tzOffsetMin`
  - `type`: `story_read` / `chapter_listened` / `word_reviewed` / `story_completed` / `listening_graded` /
    `tone_guess` / `number_game` / `practice_assessed` / `custom_story_generated`
  - `durationMs?`, `storyId?`, `hskLevel?`, `score?`, `count?` (no free-form user text).
- Derive Account/Settings analytics from aggregates: minutes/lessons this week, words mastered by HSK level,
  stories completed, listening/practice score trends, weakest HSK areas. Roll raw events into `dailyStats`
  and prune raw events after a retention window (e.g. 90 days) or when storage is cleared with account deletion.
- Make analytics opt-in only if you later send events to a server; never include prompts/word lists or practice
  audio in analytics. Clear analytics with `Account → Delete account` (already clears local state).
- Keep calculations deterministic/pure in a new `app/src/lib/analytics.ts` with unit tests (same pattern as
  `flashcards.ts`, `listening.ts`).

---

## 2. Daily streaks / goals / review reminders

### Sources and key insights

- **TC39 Temporal proposal** — https://tc39.es/proposal-temporal/docs/ [T1]: distinguish `PlainDate` (no zone)
  from `ZonedDateTime`; DST/zone ambiguity must be handled explicitly. A streak day is a **local calendar date**,
  not a UTC timestamp.
- **Apple HIG Notifications** — https://developer.apple.com/design/human-interface-guidelines/notifications [T1]:
  notifications require consent; users tune styles in Settings; permission requests should be specific/in-context.
- **Android notification permission** — https://developer.android.com/develop/ui/views/notifications/notification-permission [T1]:
  Android 13+ (API 33) requires runtime `POST_NOTIFICATIONS`; ask when the user enables reminders, show
  rationale only when `shouldShowRequestPermissionRationale()` is true; if denied twice, link to system settings.
- **Android alarms** — https://developer.android.com/develop/background-work/services/alarms/schedule [T1]:
  most apps should use inexact alarms; all repeating alarms are inexact since API 19 and can be deferred by
  Doze/battery saver (~1 hour or maintenance windows); `USE_EXACT_ALARM` is for core alarm/calendar apps and
  is restricted by Play policy.

### Evidence-backed recommendation

- **Streak model:** add a small `ActivityLog` (same as analytics) or derive today's active flag from existing
  events. Store users' streak settings (`dailyGoalMinutes` / `dailyGoalReviews`, `reminderEnabled`,
  `reminderTime` as local `HH:mm`, `reminderDays` maybe daily, `quietHours` default 20:00–08:00, `graceDays` = 1).
- Compute day keys with `Intl.DateTimeFormat`/`Temporal.PlainDate` in the device's local timezone; on app
  foreground/visibility and `timezonechange` (or when `Intl` offset differs from stored `tzOffsetMin`), recompute
  boundary/day display. Don't use `toISOString().slice(0,10)` for user-facing streaks.
- Streak rules: current streak = consecutive local calendar days with activity (review/story/listening/practice
  or any configurable goal), with at most 1 grace/freeze day; longest streak stored as derived stat; show
  "Today's goal: 5 reviews / 10 min" ring on Library/Vocab/Account. Never count a notification as activity.
- Goal progress should be based on actual completed actions from the activity log; show a local-day summary and
  simple history (last 7/30 days) without needing a backend.
- Reminder UX: default reminders **off**; in Settings/Vocab show a toggle + time picker; on enable, request
  notification permission in context; allow quiet hours and a clear "Reminders are scheduled on this device"
  note. Suggested copy: "Daily review reminder — remind me at 20:00 if I haven't finished my goal" (skipping if
  goal completed requires a local reschedule/cancel; see notification section).

---

## 3. Offline packs for community and number audio

### Sources and key insights

- **Capacitor v7 Filesystem** — https://capacitorjs.com/docs/v7/apis/filesystem [T1]:
  - `writeFile` accepts base64/string (Blob only on Web); `recursive` defaults false → create parent dirs first;
    `rmdir` fails on non-empty dir unless `recursive:true`.
  - Directories: `Documents` (iOS app Documents; Android public Documents), `Data` (iOS Documents; Android app
    files, removed on uninstall), `Library` (iOS Library; Android app files), `Cache` (purgeable on low memory),
    `External` (Android app-owned external), `ExternalStorage` (Android ≤9 only).
  - `Filesystem.downloadFile` is deprecated since 7.1.0; migrate to `@capacitor/file-transfer` (native
    URLSession/OkHttp; no CORS/redirect issues; no JS base64 memory). Add `PrivacyInfo.xcprivacy` reason
    `NSPrivacyAccessedAPICategoryFileTimestamp` (already present in this repo).
  - **Backup gotcha:** `Directory.Data` maps to iOS Documents and is included in iCloud backup by default; 7.x
    definitions/Swift have no `isExcludedFromBackup`/`LibraryNoCloud`. Re-downloadable audio packs should be
    excluded from backup or placed in purgeable storage.
- **Capacitor v7 File Transfer** — https://capacitorjs.com/docs/v7/apis/file-transfer [T1]:
  only `downloadFile`, `uploadFile`, `addListener('progress')`, `removeAllListeners`; no pause/cancel/resume API;
  HTTP errors surface as `OS-PLUG-FLTR-0010`. Large files may need Android `largeHeap` consideration.
- **MDN storage quotas/eviction** — https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria [T1]
  and **StorageManager.persist/estimate** — https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist [T1]:
  browser storage is best-effort unless persisted; use `navigator.storage.estimate()` + `persist()` and handle
  `QuotaExceededError`; Cache Storage works without a service worker for user-initiated packs.
- **WebKit storage policy** — https://webkit.org/blog/14403/updates-to-storage-policy/ [T2]:
  embedded WKWebView origins have much tighter quota (~15% of disk per origin) than Safari/Home-Screen app; plan
  small per-pack downloads and deletion/update cleanup.
- **Apple iCloud backup optimization** — https://developer.apple.com/documentation/foundation/optimizing-your-app-s-data-for-icloud-backup [T1]:
  re-downloadable app data should not bloat iCloud backups; set `isExcludedFromBackup` or keep in purgeable dirs.
- **Android app-specific storage** — https://developer.android.com/training/data-storage/app-specific [T1]:
  use `Context.getFilesDir()`/`getExternalFilesDir()` (Capacitor `Data`/`Library`/`External`), no permissions,
  removed on uninstall; avoid `Documents`/`ExternalStorage`.

### Evidence-backed recommendation

- **No packs by default.** Add explicit per-pack install/uninstall UI in Settings or content screens:
  - Community packs: one pack per story (`story-<id>`) with that story's chapter/sentence/English audio +
    cover/metadata; an "update" marker if server version changes or story is removed/reported.
  - Number packs: per level or one compact pack (e.g. Easy/Medium/Hard grouped by required `NumberAudio` keys;
    current 667 clips ≈ 8.2 MB total locally, so one optional ~small all-number pack or level-specific pack is
    reasonable); include only media keys actually referenced by the level/catalog to avoid duplicate spend.
- Add a **pack manifest** (server/static endpoint or bundled manifest as a first step):
  ```json
  {
    "packId": "number-easy",
    "version": 3,
    "totalBytes": 1234567,
    "files": [
      { "key": "seed/audio/numbers/<hash>.mp3", "bytes": 11232, "sha256": "…" }
    ]
  }
  ```
  Cache manifest with ETag; store installed pack state/version/bytes in a new IndexedDB store (`packs`).
- **Preflight:** `navigator.storage.estimate()` + native free-space check (add native/plugin check or safe
  margin), verify `quota - usage >= totalBytes * 1.3`; call `navigator.storage.persist()` on web; show estimated
  pack size before download.
- **Download:** small foreground packs for reliability (iOS suspends WebView in background; FileTransfer has no
  background/resume). On native use `@capacitor/file-transfer` or existing `CapacitorHttp` native transport
  (avoid JS fetch CORS redirects), write to `Directory.Data` under a pack folder, hash/verify, write manifest
  last; add `PrivacyInfo.xcprivacy`/native backup exclusion for pack dir (or use `LibraryNoCloud` when upgrading
  Capacitor plugins; for current 7.x add a small native method to set `isExcludedFromBackup` / Android Auto
  Backup rules to skip pack dirs). On web use `fetch` + AbortController with Cache Storage / IDB fallback.
- **Pause/cancel/resume:** current `downloadVocabAudio` has AbortController + persisted progress; for packs use
  same pattern (persist progress per file, cancel deletes partial or keep `.part`), and if resume is required on
  web/native use HTTP `Range` with ETag/Last-Modified validation; otherwise restart incomplete pack.
- **Update/removal:** compare manifest version/hash; delete superseded pack dir with `{recursive:true}` before
  installing new; free space immediately; remove packs when user deletes account? (local media can be preserved
  or cleared by existing "Clear downloaded media"; document). Community pack must respect moderation removal:
  don't keep/download reported/removed content after refresh; allow reporting/blocking from pack views too.
- Avoid auto-downloading large community/number packs in "offline mode" without explicit confirmation; keep
  offline mode's current official-story/vocab behavior and add pack buttons.

---

## 4. Native review/streak notification scheduling

### Sources and key insights

- **Capacitor v7 Local Notifications** — https://capacitorjs.com/docs/v7/apis/local-notifications [T1]:
  plugin is not currently installed; install pinned for Capacitor 7 (`@capacitor/local-notifications@^7`,
  current `latest-7` 7.0.7; plain `@latest` is v9/8.x and incompatible with Core 7.4.3). APIs: `schedule`,
  `getPending`, `cancel`, `cancelAll`, `checkPermissions`/`requestPermissions`, `createChannel` (Android),
  `checkExactNotificationSetting`/`changeExactNotificationSetting`, actions/listeners
  (`localNotificationReceived`, `localNotificationActionPerformed`).
  - `channelId` must already exist on Android or notification may not fire; `id` must be 32-bit int.
  - v7 schedule supports `at` + `repeats`, `on` (cron-like), `every` + `count`; `allowWhileIdle` Android
    (once per ~9 min per app); Android repeating schedules are best-effort/inexact in Doze.
  - **v8.3.0+ only** features (`isExactNotification`/`isExactMandatory` options, `badge`, structured exact-alarm
    fallback errors) are not available on Capacitor 7; design around v7 constraints.
- **Apple UserNotifications permission** — https://developer.apple.com/documentation/usernotifications/asking-permission-to-use-notifications [T1]:
  ask in context; don't prompt on first launch; `.provisional` authorization delivers quietly without a prompt
  (not directly exposed by Capacitor 7 plugin unless custom native code/native bridge); local notifications
  need no APNs entitlement and work when terminated. Always re-check authorization before scheduling.
  `UNCalendarNotificationTrigger` repeat fires in device local calendar/timezone.
- **Apple App Review Guidelines 4.5.4** — https://developer.apple.com/app-store/review/guidelines/ [T1]:
  push notifications must not be required for app function; no promotions/direct marketing without opt-in.
- **Android notification permission** — https://developer.android.com/develop/ui/views/notifications/notification-permission [T1]:
  add/declare `POST_NOTIFICATIONS` and request at feature enable time; Android 13+ runtime permission; if
  denied permanently direct to app notification settings.
- **Android alarms** — https://developer.android.com/develop/background-work/services/alarms/schedule [T1]:
  avoid `SCHEDULE_EXACT_ALARM`/`USE_EXACT_ALARM` for a daily study reminder; use inexact/repeating best-effort
  or schedule individual occurrences; WorkManager for durable sync work, not minute-precise reminders.

### Evidence-backed recommendation

- Add `@capacitor/local-notifications@^7` (and `npm run sync:native`; verify patch-native-config preserves
  `packageClassList`), add Android `POST_NOTIFICATIONS` back only when notifications ship, create Android
  channel `daily_review` (importance default/high), do **not** request exact-alarm permissions.
- Default reminders off; in Settings/Goal UI, user turns on reminder + chooses local time; request permission
  on that toggle; if denied show a small inline explanation + link to system settings, never block learning.
- Schedule one repeating local reminder anchored to user-local time (`Date` local hours/minutes; `repeats:true`,
  `allowWhileIdle:true` only if needed) or a rolling set of individual notifications; re-schedule on app
  foreground/timezone/date change and when reminder time changes; cancel all on disable/account deletion.
  "Skip if goal already met" is not possible with static scheduled notifications without background execution;
  simplest UX is a daily reminder at chosen time, or a custom native background reschedule (not needed v1).
- Handle notification tap → route: use `extra: { route: '/vocab/review' }` and
  `localNotificationActionPerformed` listener, plus cold-start `getLaunchUrl`/notification launch handling via
  existing routing; use existing `bornfluent://` deep link scheme where needed.
- Quiet hours default (e.g. 08:00–20:00 allowed), single reminder/day, no marketing copy; use local timezone,
  DST-safe scheduling (recompute anchor when offset changes), and never derive streak from notifications.

### Capacitor 7 scheduling snippet (from official v7 API shape)

```ts
import { LocalNotifications } from '@capacitor/local-notifications';

if ((await LocalNotifications.checkPermissions()).display !== 'granted') {
  const res = await LocalNotifications.requestPermissions();
  if (res.display !== 'granted') return; // show settings hint
}
await LocalNotifications.createChannel({
  id: 'daily_review', name: 'Daily review', importance: 3, vibration: true,
});
const [h, m] = settings.reminderTime.split(':').map(Number);
const at = new Date(); at.setHours(h, m, 0, 0);
if (at.getTime() <= Date.now()) at.setDate(at.getDate() + 1);
await LocalNotifications.schedule({ notifications: [{
  id: 1001, title: 'Time for your review', body: 'Keep your streak alive',
  channelId: 'daily_review', extra: { route: '/vocab/review' },
  schedule: { at, repeats: true, allowWhileIdle: true },
}]});
```

Gotcha: v7 has no Android `badge` schedule field/exactness fallback options; don't rely on badge counts until
upgrading plugin/Capacitor. Notification IDs must be 32-bit ints and Android channels created first.

---

## 5. Improved sync / merge UX

### Sources and key insights

- **Android offline-first** — https://developer.android.com/topic/architecture/data-layer/offline-first [T1]:
  local store is source of truth; queue writes and drain persistently; exponential backoff; don't retry
  non-retryable auth/4xx failures; design write strategy per data type.
- **Firebase Firestore offline** — https://firebase.google.com/docs/firestore/manage-data/enable-offline [T1]:
  last-write-wins per document is a documented default; per-record revision/timestamp is required for sane
  conflict handling.
- **Apple Core Data + CloudKit / CKSyncEngine** — https://developer.apple.com/documentation/coredata/setting-up-core-data-with-cloudkit [T1]:
  official sync stacks auto-merge and track persistent history; custom stacks need explicit conflict/tombstone
  handling (current outbox already does tombstones for deleted categories/listening misses).
- **Apple App Privacy / Google Data safety** [T1] (above): sync metadata/analytics still subject to privacy
  declarations if transmitted.

### Evidence-backed recommendation (grounded in current `syncQueue.ts` / `store.tsx`)

Current implementation already has a strong base: local-first mutations, per-record seq outbox, LWW merge with
pending local always winning, retry 1s→30s, pending deletes (`deletedCategories`, `deletedListeningMisses`), and
server `revision`. Main gaps are **visibility and conflict handling**, not the protocol:

1. **Expose sync state in the UI** (Account/Settings or small top-bar chip):
   - states: `Synced just now` / `Syncing…` / `Offline · N changes waiting` / `Sync failed · Retry`.
   - derive `pendingCount` from `hasPendingOutbox` (sum entries) and track `lastSyncedAt` +
     `lastSyncError` in the store; update on `flushOutbox` success/failure, `hydrateFromServer`, and
     `refreshFromServer`. Use plain language, not "outbox/revision".
   - Add `Sync now` button calling existing `syncNow()` (and show last sync timestamp).
2. **Conflict UX only when both sides changed**:
   - Track `serverRevision` already in state; on pull, compare `updatedAt` of local vs remote when both differ
     and local isn't pending; current `mergeByUpdatedAt` silently picks remote if `remoteTime >= localTime`.
     Add a conflict detector for records where local was changed after last pull and remote `updatedAt` also
     changed since last synced revision/time; surface a small modal/list: "You changed this on another device"
     with `Keep mine` / `Keep theirs` (default Keep mine for pending/local; write chosen value to outbox).
   - For typical small progress records, LWW remains fine; prioritize conflicts for categories/settings/word
     progress; keep last-write-wins for story percent/story progress to avoid nagging.
3. **Reliability harden**:
   - Check `err instanceof ApiError && err.status >= 400 && err.status < 500` → do not retry forever (401 handled
     by auth; 4xx validation errors surface once); keep exponential backoff capped for 5xx/network.
   - Ensure retry/schedule flush on `online`, app foreground/resume (`@capacitor/app appStateChange` active),
     and visibility (already partially present); avoid duplicate flush timers (`flushInFlightRef` exists).
   - Keep stable client-generated IDs (categories currently use local numeric ids; if collisions possible,
     add `clientId`/UUID persisted through sync or keep server-canonical id mapping in merge; migration needed
     if changing). Never retry non-idempotent creates without idempotency key.
   - Tombstones: keep explicit deletedCategory/deletedListeningMiss deleted records until acked; test
     delete→offline→server delete/resurrection paths.
4. **Merge semantics edge cases**:
   - Server timestamps vs device clock skew: prefer server `updatedAt` when available in sync response;
     if client timestamps are used, accept server value on tie and never let pending local be overwritten
     (already true).
   - On account switch/logout/delete: clear/partition outbox (exists via `prepareOutbox`; verify
     deleteAccount clears outbox and pending timers).
   - Analytics/streak data can remain local-only; if synced later, include in `SyncOutbox` with same seq/
     pending-wins rules and add server `/sync` fields.

### UX copy suggestions

- Header/Account: `Syncing…` → `Synced just now`; offline `Saved on this device · 3 changes waiting`;
  error `Couldn't sync yet. Retry`; avoid technical terms.
- Conflict dialog: `Keep my change` / `Use other device's version`; preserve both values in local rollback if
  user picks later? At minimum show last changed timestamps.

---

## 6. Gotchas / version constraints checklist

- **Capacitor 7 pins:** use `@capacitor/local-notifications@^7` (7.0.7 latest-7), not `@latest` (v8/9).
  Check `scripts/patch-native-config.mjs` after adding plugins; it rewrites `packageClassList` with only
  `BornFluentAudioPlugin` (verify Android/iOS plugin auto-registration/merge).
- **Notifications:** Android 13+ `POST_NOTIFICATIONS` runtime permission; avoid `USE_EXACT_ALARM` (Play policy
  restricted to alarm/calendar); Android repeating alarms inexact/Doze; iOS local notifications no APNs
  capability; provisional auth not exposed in Cap 7 plugin; v7 lacks `badge`/v8 exactness options; IDs 32-bit.
- **Offline packs:** `Filesystem.writeFile` recursive false by default (mkdir first); `rmdir` recursive false;
  iOS `Directory.Data` is backed up (exclude via native API or `LibraryNoCloud` in later plugin/Capacitor);
  `Filesystem.downloadFile` deprecated 7.1 → `@capacitor/file-transfer` (no cancel/resume); Android use
  Data/Library not Documents/ExternalStorage; WKWebView quota ~15%; handle `QuotaExceededError`; privacy
  manifest `FileTimestamp C617.1` already bundled.
- **Timezones:** use local `YYYY-MM-DD` / `Temporal.PlainDate`, not UTC `toISOString`; recompute on timezone
  change/foreground; DST boundaries; `Intl` formatting in tests with fixed TZ.
- **Privacy:** local-only analytics keeps "No data collected" answers; any telemetry/SDK requires Apple App
  Privacy + Play Data safety updates; never log prompts/word lists/audio; deletion clears local records/
  analytics/tokens/outbox.
- **Sync:** pending local always wins; tombstones for deletes; don't retry 4xx; exponential backoff; stable IDs
  / idempotency for creates; server clock/tie handling; surface sync state without jargon.

## Sources (deduplicated, official)

- Capacitor v7 Local Notifications: https://capacitorjs.com/docs/v7/apis/local-notifications
- Capacitor v7 Filesystem: https://capacitorjs.com/docs/v7/apis/filesystem
- Capacitor v7 File Transfer: https://capacitorjs.com/docs/v7/apis/file-transfer
- Apple UserNotifications permission: https://developer.apple.com/documentation/usernotifications/asking-permission-to-use-notifications
- Apple UNUserNotificationCenter: https://developer.apple.com/documentation/usernotifications/unusernotificationcenter
- Apple iCloud backup data optimization: https://developer.apple.com/documentation/foundation/optimizing-your-app-s-data-for-icloud-backup
- Apple App Privacy details: https://developer.apple.com/app-store/app-privacy-details/
- Apple App Review Guidelines 4.5.4: https://developer.apple.com/app-store/review/guidelines/
- Apple HIG Notifications / Privacy: https://developer.apple.com/design/human-interface-guidelines/notifications , https://developer.apple.com/design/human-interface-guidelines/privacy
- Android notification permission: https://developer.android.com/develop/ui/views/notifications/notification-permission
- Android schedule alarms: https://developer.android.com/develop/background-work/services/alarms/schedule
- Android offline-first guidance: https://developer.android.com/topic/architecture/data-layer/offline-first
- Android app-specific storage: https://developer.android.com/training/data-storage/app-specific
- Google Play Data safety: https://support.google.com/googleplay/android-developer/answer/10787469
- MDN storage quotas/eviction: https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria
- MDN StorageManager.persist: https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist
- WebKit storage policy: https://webkit.org/blog/14403/updates-to-storage-policy/
- Firebase offline data / LWW: https://firebase.google.com/docs/firestore/manage-data/enable-offline
- TC39 Temporal: https://tc39.es/proposal-temporal/docs/
