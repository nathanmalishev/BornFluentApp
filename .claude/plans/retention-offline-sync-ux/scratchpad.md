# Scratchpad — retention / offline packs / sync UX

Input research: `.claude/research/retention-offline-sync-ux.md` (complete)

## Selected concern tracks

- [x] **Current architecture grounding** — evidence: `app/src/lib/store.tsx` (PersistedState/schema, actions, outbox hooks, deleteAccount), `syncQueue.ts` (seq outbox, LWW pending-wins, tombstones), `db.ts` (IDB v1 kv/media/blobs), `mediaStore.ts` (Filesystem Directory.Data + Cache Storage/IDB, downloadOfflineLibrary), `SettingsPage.tsx` (offline section), `AccountPage.tsx` (stats), `App.tsx` (deep links/appUrlOpen), `scripts/patch-native-config.mjs`, Android manifest.
- [x] **Notifications constraints (Capacitor 7)** — evidence: research doc §4; `@capacitor/local-notifications` not installed; `latest-7` is 7.0.7; v7 lacks v8 badge/exactness options; Android 13 `POST_NOTIFICATIONS`; inexact repeating alarms/Doze; local notifications require no APNs; ask permission in context.
- [x] **Offline storage constraints** — evidence: research doc §3; iOS `Directory.Data` is backed up by default in Filesystem 7.x (no `LibraryNoCloud`/backup exclusion in 7.x source); `Filesystem.downloadFile` deprecated 7.1 → FileTransfer (no cancel/resume), existing code uses CapacitorHttp base64 + serialized FS writes; web Cache Storage best-effort + WKWebView ~15% quota; `navigator.storage.estimate/persist`.
- [x] **Analytics/streak/timezone/privacy constraints** — evidence: research doc §1–§2; Apple/Google privacy labels allow "no data collected" for local-only; streak days are local calendar dates (`Temporal.PlainDate`/Intl), DST/timezone change handled; no notification=activity.
- [x] **Sync/merge constraints** — evidence: research doc §5; existing outbox already has LWW + pending wins + tombstones; gaps are visible status, conflict detection/UI, 4xx retry hardening, foreground/network sync triggers; Firebase/Android docs support LWW per record + tombstones.
- [x] **Design decisions** — local-only analytics/streaks/reminders v1 (no server schema changes); no packs by default; reuse existing media transport for small packs + add backup exclusion; add sync status/conflict UX without protocol rewrite; pin notifications plugin `@capacitor/local-notifications@^7`; do not request exact-alarm permissions.

## Open questions / deferred

- Notifications plugin v7 has no provisional-auth API or badge scheduling; v1 asks normal permission in context and uses repeating local time; badge/provisional deferred.
- Pause/resume for large packs: v1 supports cancel/delete partial + re-download; Range resume can be added later if server supports ETag/Range (already media Range supported).
- Cross-device goals/analytics sync deferred; local-only v1. If synced later, extend `/api/v1/sync` with explicit fields.
- Account deletion resets local activity/goals/reminders; downloaded media packs can be cleared via existing "Clear downloaded media" (decide in plan: also clear pack metadata/state on delete).
