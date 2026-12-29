# Research notes (evidence index)

Full synthesis: `.claude/research/retention-offline-sync-ux.md`

Primary official sources used:
- Capacitor v7 Local Notifications: https://capacitorjs.com/docs/v7/apis/local-notifications
- Capacitor v7 Filesystem: https://capacitorjs.com/docs/v7/apis/filesystem
- Capacitor v7 File Transfer: https://capacitorjs.com/docs/v7/apis/file-transfer
- Apple UserNotifications permission: https://developer.apple.com/documentation/usernotifications/asking-permission-to-use-notifications
- Apple iCloud backup optimization: https://developer.apple.com/documentation/foundation/optimizing-your-app-s-data-for-icloud-backup
- Apple App Privacy / HIG / App Review 4.5.4: https://developer.apple.com/app-store/app-privacy-details/ , https://developer.apple.com/design/human-interface-guidelines/notifications , https://developer.apple.com/app-store/review/guidelines/
- Android notification permission / alarms / offline-first / app-specific storage: https://developer.android.com/develop/ui/views/notifications/notification-permission , https://developer.android.com/develop/background-work/services/alarms/schedule , https://developer.android.com/topic/architecture/data-layer/offline-first , https://developer.android.com/training/data-storage/app-specific
- Google Play Data safety: https://support.google.com/googleplay/android-developer/answer/10787469
- MDN storage quotas / persist + WebKit storage policy: https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria , https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist , https://webkit.org/blog/14403/updates-to-storage-policy/
- TC39 Temporal: https://tc39.es/proposal-temporal/docs/
- Firebase offline LWW: https://firebase.google.com/docs/firestore/manage-data/enable-offline

Local repo evidence:
- `app/src/lib/store.tsx` (PersistedState, default/load, sync flush/pull, deleteAccount, offline downloads)
- `app/src/lib/syncQueue.ts` (outbox, ack, mergeByUpdatedAt, tombstones)
- `app/src/lib/db.ts` (DB_VERSION 1 stores kv/media/blobs)
- `app/src/lib/mediaStore.ts` (Directory.Data, CapacitorHttp, caches, offline downloads)
- `app/src/App.tsx` (parseAppLink, DeepLinkHandler, appUrlOpen)
- `app/src/pages/SettingsPage.tsx`, `AccountPage.tsx`, `LibraryPage.tsx`, `VocabPage.tsx`
- `scripts/patch-native-config.mjs`, `app/android/app/src/main/AndroidManifest.xml`
