# Progress — fdroid-publishing

Defaults applied: Apache-2.0 code license, F-Droid-signed builds, `NonFreeNet`
anti-feature, and accepting the current repo size (documented rationale).
No git remote/tag/commit changes were performed.

## Phase 1 — Licensing and asset provenance [COMPLETED]

- `[P1-T1]` Added root `LICENSE` (full Apache-2.0), `NOTICE`,
  `ASSET_LICENSES.md`, and `licenses/{Inter-OFL-1.1,Noto-Sans-SC-OFL-1.1}.txt`.
  Covers app code/scripts, Chinese sources (CC-CEDICT CC BY-SA 4.0, hsk30 MIT,
  frequency list MIT), Russian starter fixture + provenance doc, fonts OFL-1.1,
  generated story/cover/audio provenance, and store/screenshot redistribution.
  No NC/ND/non-redistributable assets bundled.
- `[P1-T2]` Updated `app/src/pages/LegalPage.tsx` Attribution page with fonts,
  Apache-2.0/OFL links, and generated audio/artwork provenance; added
  `app/src/pages/legalAttribution.test.tsx`.

## Phase 2 — Source/build readiness for F-Droid [COMPLETED]

- `[P2-T1]` Removed `com.google.gms:google-services:4.4.2` classpath and the
  `google-services.json`/plugin apply block. Verified release dependency tree
  and APK dex have no GMS/Firebase/Play Services classes; Android Auto manifest
  metadata documented for reviewers. Added `api-mock/package-lock.json` so
  F-Droid's dependency-lock scanner is clean.
- `[P2-T2]` Confirmed unsigned `assembleRelease` works (`versionCode 1`,
  `versionName 1.0`), added version-bump convention comments, added
  `npm run sync:android` + `npm run verify:fdroid`, and added
  `scripts/verify-fdroid-build.sh`. Script passed end-to-end (clean web build,
  cap sync, Gradle clean assembleRelease, package/version, no cleartext debug
  manifest override, no GMS/Firebase deps or dex classes).
  Also tracked the tiny `app/android/capacitor-cordova-android-plugins` Gradle
  stub so F-Droid's pre-build `gradle clean` succeeds on a clean checkout
  before `cap sync android` runs.
- `[P2-T3]` Measured tracked sizes (total ~340 MiB: `content/` 258.2 MiB incl.
  `content/seed` 215.8 + `content/ru/seed` 29.1, `screenshots/` 47.0,
  `store-assets/` 14.1, `app/` 13.6 incl. `app/public/` 7.8; `.git` ~353 MB).
  Decision: keep dev/doc assets and accept size; F-Droid recipe depends only on
  `app/`, `scripts/`, and root files and does not reference `content/`,
  `screenshots/`, `store-assets/`, or `.claude/`. Documented prune candidates if
  owner rewrites history before publication.
- `[P2-T4]` Added `docs/FDROID_SUBMISSION.md` with licenses, NonFreeNet and
  Android Auto rationale, requirements/build commands, generated Capacitor
  behavior, signing, metadata/version workflow, repo-size audit, validation,
  and owner handoff checklist.

## Phase 3 — F-Droid metadata and store listing files [COMPLETED]

- `[P3-T1]` Added `fastlane/metadata/android/en-US/`: `title.txt`,
  `short_description.txt` (65 chars), `full_description.txt`,
  `changelogs/1.txt` (341 chars), `images/icon.png` (512×512 RGB from Play
  icon), and 8 phone screenshots (1080×1920 from `store-assets/google-play`).
- `[P3-T2]` Added draft `fdroid/metadata/dev.bornfluent.app.yml` with
  Apache-2.0, valid `Science & Education` category (current fdroiddata taxonomy;
  old `Education` key is invalid), source/issue/site links, localized
  `NonFreeNet` rationale, `Version`/`Tags` update modes, and `Builds[0]` with
  `subdir: app/android`, Debian trixie `nodejs npm` sudo install, Node/Capacitor
  steps in `build:` (avoids scanning/tarballing node_modules), `gradle: yes`,
  and unsigned APK `output` path.
  Validation with fdroidserver 2.4.6: `readmeta` PASS, `lint` PASS (0
  warnings), `rewritemeta` PASS (canonicalized copy `lint --format` clean),
  and full local `fdroid build -v -l` PASS (source scan, build phase, APK output
  and version verified). Debian trixie container (Node 20.19.2 / npm 9.2.0)
  ran `npm ci && npm run build && npx cap sync android && patch-native-config`
  PASS.
- `[P3-T3]` Documented changelog/version bump convention (`versionCode`/
  `versionName`, `fastlane/.../changelogs/<versionCode>.txt`, release tag and
  fdroiddata `Builds:`/`CurrentVersion` update) in `docs/FDROID_SUBMISSION.md`.

## Phase 4 — Final validation and submission checklist [COMPLETED]

- `[P4-T1]` `cd app && npm run typecheck` PASS; `npm test` PASS (536 passed /
  12 skipped, 63 files passed + 1 skipped); `npm run build` PASS;
  `scripts/verify-fdroid-build.sh` PASS. Captured results in
  `docs/FDROID_SUBMISSION.md`.
- `[P4-T2]` Validated draft metadata with fdroidserver (readmeta/rewritemeta/
  lint/build). Full official buildserver VM build not available on this macOS
  host; equivalent fdroidserver build/scan pipeline and Debian trixie Node/npm
  steps were validated, with the OS gap documented.
- `[P4-T3]` Owner handoff checklist added to `docs/FDROID_SUBMISSION.md`.
