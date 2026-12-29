# Verification — retention, offline packs, notifications, and sync UX

Date: 2026-12-29

## Automated matrix

| Gate | Command | Result |
|---|---|---|
| Typecheck | `cd app && npm run typecheck` | PASS |
| Unit/component tests | `cd app && npx vitest run` | PASS — 46 files passed (1 skipped), 403 tests passed (11 skipped) |
| Production build | `cd app && npm run build` | PASS |
| Playwright E2E | `cd app && npx playwright test` | PASS — 19 tests (incl. new `retention`, `packs`, `sync` specs) |
| Mock API tests | `cd api-mock && npm test` | PASS — 15 tests |
| Native sync | `cd app && npm run sync:native` | PASS — 7 Capacitor plugins synced; `LocalNotificationsPlugin` + `BornFluentAudioPlugin` retained |
| iOS simulator build | `xcodebuild ... -sdk iphonesimulator ... build CODE_SIGNING_ALLOWED=NO` | PASS — `** BUILD SUCCEEDED **` |
| Android debug build | `cd app/android && ./gradlew assembleDebug` | **BLOCKED (host environment)** — no Java runtime installed (`Unable to locate a Java Runtime`); manifest/config verified statically |
| Release manifest cleartext | `grep usesCleartextTraffic/networkSecurityConfig app/android/app/src` | PASS — only debug manifest overlay (`src/debug`) enables cleartext; main/release manifest has no cleartext config |
| Notification permissions | `app/android/app/src/main/AndroidManifest.xml` | PASS — `POST_NOTIFICATIONS` present; no `SCHEDULE_EXACT_ALARM`/`USE_EXACT_ALARM` |
| Backup exclusion | Manifest + `res/xml/backup_rules.xml` + `res/xml/data_extraction_rules.xml`; iOS `excludeMediaFromBackup` (`isExcludedFromBackup`) | PASS — `media/` excluded from Android backup/device transfer; native iOS/Android plugin methods added; `PrivacyInfo.xcprivacy` already includes FileTimestamp C617.1 |
| Plugin pin | `app/package.json` / lockfile | PASS — `@capacitor/local-notifications@^7.0.7` |

## Manual native smoke checks (require device/simulator UI; not executed in this headless run)

- [ ] Schedule a reminder with notification permission granted, confirm it appears at the chosen local time; deny permission and confirm the inline denied/system-settings guidance; tap a delivered notification and confirm routing to `/vocab/review`.
- [ ] Install and remove a small offline pack on device, confirm media resolves offline and backup exclusion is effective (iOS `isExcludedFromBackup` / Android backup rules).
- [ ] Confirm sync status/retry/conflict UI on device against a reachable API (automated web/E2E coverage exists).

## Notes

- Local-only analytics/activity/retention/reminder state never enters `/api/v1/sync`; tests verify no analytics network requests and that deletion clears local activity/pack/reminder state.
- The Android build gate must be re-run on a host with Java/Android SDK available before store upload.
