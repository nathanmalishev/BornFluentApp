# Plan: Publish BornFluent on F-Droid

**Status:** COMPLETED
**Repo:** Capacitor 7 + React/Vite mobile app (`app/`), Android project at `app/android/`, bundled content at `app/public/`, dev/source assets at `content/`, existing Play store assets at `store-assets/`.

**Goal:** Make the Android app eligible for F-Droid inclusion and prepare the metadata/build recipe for a `fdroiddata` MR, without doing git remote publishing/tagging (owner handles that separately).

**Excluded (owner handles):** publishing the public git remote, git history, release commit/tag creation, and pushing branches/MRs.

**Defaults proposed for this plan (confirm before implementing Phase 0/4):**
- Code license: **Apache-2.0** (permissive, compatible with Capacitor/React/AndroidX dependencies). Alternative: GPL-3.0-or-later.
- Signing: start with **F-Droid-signed** builds (simplest). Reproducible upstream-signed builds (`Binaries:` + `AllowedAPKSigningKeys`) are a later optional phase.
- Backend anti-feature: accept and declare **`NonFreeNet`** in F-Droid metadata; core app remains offline-first so avoid `TetheredNet`.
- Repo size: trim or accept the large tracked dev/source assets after measuring impact; do not remove anything required to build or run the app.

**Execution order:** Phase 1 (licensing/assets) → Phase 2 (repo/build readiness) → Phase 3 (F-Droid metadata) → Phase 4 (final verification + submission prep). Phase 2 and Phase 3 can partly overlap after Phase 1 licensing decision.

---

## Phase 1 — Licensing and asset provenance

**Result:** The repository has a valid FOSS license for code and documented redistribution rights for every bundled asset.

- [x] `[P1-T1][license]` Add root `LICENSE` (default Apache-2.0; use full SPDX text) and a short `NOTICE`/`ASSET_LICENSES.md` covering:
  - App source code and original scripts.
  - Chinese content: CC-CEDICT (CC BY-SA 4.0), `ivankra/hsk30` HSK data (MIT), frequency list `drkameleon/complete-hsk-vocabulary` (MIT), existing attribution in `priv`/docs/app Legal page.
  - Russian content: `app/public/content/ru/ATTRIBUTION.md` (original starter fixtures; confirm final attribution text).
  - Fonts: `@fontsource-variable/inter` and `@fontsource-variable/noto-sans-sc` (confirm OFL-1.1 license files in `app/node_modules` and include required copyright/license notices in `NOTICE` or `ASSET_LICENSES.md`).
  - Story text, generated covers/audio: state ownership/provenance and redistribution permission (generated under app operator's accounts; no third-party non-free assets).
  - Screenshots/store assets: allow redistribution or remove from source if not needed for build.
  - Acceptance: license file present at repo root; no bundled asset has an NC/ND/non-redistributable license; attribution page in app matches the doc.

- [x] `[P1-T2][attribution]` Update the in-app Legal/Attribution page if needed so fonts + Chinese/Russian content attribution and generated audio/art provenance are visible (currently `app/src/pages/LegalPage.tsx` has Chinese/Russian/audio tooling but verify fonts and any missing notices).
  - Files: `app/src/pages/LegalPage.tsx`, `app/src/pages/AuthSettings.test.tsx` (if text assertions change).
  - Acceptance: attribution page lists all required licenses/links; tests pass.

---

## Phase 2 — Source/build readiness for F-Droid

**Result:** A clean release APK can be built from a source checkout using Node/Capacitor/Gradle, with no proprietary/GMS build wiring.

- [x] `[P2-T1][gms]` Remove unused Google services build wiring:
  - `app/android/build.gradle`: remove `classpath 'com.google.gms:google-services:4.4.2'`.
  - `app/android/app/build.gradle`: remove the `google-services.json` / `com.google.gms.google-services` apply block.
  - Verify no `firebase`, `play-services`, or GMS runtime dependencies exist in Capacitor/plugin Gradle files (`rg` and `./gradlew :app:dependencies --configuration releaseRuntimeClasspath`).
  - Keep `google()`/`mavenCentral()` repositories (F-Droid allows Google Maven/Maven Central).
  - Check `app/android/app/src/main/AndroidManifest.xml` `com.google.android.gms.car.application` metadata: it is Android Auto metadata, not a GMS dependency; document it for F-Droid reviewers. Only remove/override via product flavor if F-Droid lint/review requires it.
  - Acceptance: release build still compiles with GMS block removed; dependency tree/release APK contain no GMS/Firebase classes.

- [x] `[P2-T2][build]` Add/verify deterministic release build path:
  - Confirm `assembleRelease` (not AAB) works cleanly with no `keystore.properties` (unsigned output for F-Droid to re-sign) and produces the expected APK path/version.
  - Confirm `versionCode` / `versionName` are static in `app/android/app/build.gradle` (currently `1` / `1.0`); add release-version bump convention and keep `fastlane` changelog keys in sync.
  - Document exact build command for F-Droid recipe:
    - From repo root: `cd app && npm ci && npm run build && npx cap sync android` then `cd android && ./gradlew assembleRelease`.
  - Add `scripts/verify-fdroid-build.sh` (or similar) that runs a clean web build + Cap sync + Gradle release build, verifies APK package/version via `aapt dump badging` (or `apkanalyzer`), asserts release manifest has no cleartext/network-security debug override, and asserts no GMS/Firebase classes in APK/dex.
  - Acceptance: script passes from a clean `node_modules`/`app/android` state using Node + JDK 21 + Android SDK; repeatable on F-Droid-like Linux environment.

- [x] `[P2-T3][repo-size]` Audit large tracked source assets and trim what is not needed for the F-Droid source build/release:
  - Current tracked sizes: `.git` ~353MB, `content/` ~278MB, `screenshots/` ~47MB, `app/public/` ~8MB. `app/android/app/src/main/assets/public` is generated/untracked (good; built by `cap sync`).
  - Determine whether `content/` raw seed/media and `screenshots/` are required for Android production build (app bundles `app/public/content` + covers; raw `content/` is used by dev/api-mock/content scripts). If not required for release build, move/remove dev-only large assets from the public source tree (coordinate with owner’s git handling); keep `app/public/` required runtime assets and fastlane screenshots.
  - Acceptance: document decision + resulting repo size; web build/tests/e2e still pass with needed assets; F-Droid build recipe does not depend on removed dev files.

- [x] `[P2-T4][docs]` Write `docs/FDROID_SUBMISSION.md` covering:
  - App license, asset licenses, `NonFreeNet` anti-feature rationale, offline-first core functionality.
  - Build instructions, Node/JDK/Android requirements, generated Capacitor assets behavior.
  - Signing decision (F-Droid-signed default; incompatibility with Play signature; optional reproducible-build path).
  - Metadata/`fastlane` layout and version/tag workflow (tagging itself handled by owner).
  - Acceptance: doc matches actual build commands and files.

---

## Phase 3 — F-Droid metadata and store listing files

**Result:** All in-repo metadata needed for a `fdroiddata` MR exists and matches the current app.

- [x] `[P3-T1][fastlane]` Add `fastlane/metadata/android/en-US/`:
  - `short_description.txt` (<80 chars; reuse Play short description).
  - `full_description.txt` (reuse/extend Play description; mention offline reading, audio/Car Mode, HSK, optional online community/custom stories).
  - `images/icon.png` (512×512, reuse `store-assets/google-play/icon-512.png`).
  - `images/phoneScreenshots/01-...png` … (8 phone screenshots from `store-assets/google-play/screenshots/`, optionally refresh after UI changes).
  - `changelogs/1.txt` (<500 chars for current `versionCode`).
  - Acceptance: files valid sizes/names; all referenced text matches app feature scope.

- [x] `[P3-T2][fdroid-metadata]` Prepare draft `fdroid/metadata/dev.bornfluent.app.yml` (for copy into fdroiddata MR):
  - `License: Apache-2.0`, `Categories: [Education]`, `SourceCode`, `IssueTracker`, `WebSite: https://bornfluent.fly.dev/support` (or owner-chosen project URL), `AntiFeatures: [NonFreeNet]`.
  - `AutoUpdateMode: Version`, `UpdateCheckMode: Tags` (owner creates tags).
  - `Builds:` entry with `versionName`, `versionCode`, `commit` placeholder, `subdir`/Gradle path for `app/android` (verify exact fdroidserver `subdir` semantics), `gradle: yes`, `build:` commands for Node/Capacitor sync, and `output` path. Include comments explaining generated `assets/public`, Node/npm requirements, optional `sudo` apt Node install if buildserver lacks required Node version, and `scandelete` handling only if native npm binaries end up in source/build scans.
  - Validate with `fdroid readmeta`, `fdroid rewritemeta`, `fdroid lint`, `fdroid checkupdates` where available (or in a Debian container matching F-Droid buildserver); document any `NonFreeNet`/Android Auto reviewer notes.
  - Acceptance: metadata lint-clean with no warnings once real `commit`/version values are filled by owner; build recipe documented and dry-run verified.

- [x] `[P3-T3][release-notes]` Prepare release/changelog convention for future versions:
  - Add `fastlane/metadata/android/en-US/changelogs/<versionCode>.txt` entry for each release; document bumping `versionCode`/`versionName` in `app/android/app/build.gradle` and updating `fdroid` metadata commit/tag (owner handles git tag/commit).
  - Acceptance: convention documented in `docs/FDROID_SUBMISSION.md`.

---

## Phase 4 — Final validation and submission checklist

**Result:** Ready to hand off metadata + repo to owner for public repo/tag and fdroiddata submission.

- [x] `[P4-T1][verify]` Run full web/app verification after changes:
  - `cd app && npm run typecheck && npm test && npm run build`
  - `npm run sync:native` (or Android-only sync) + `scripts/verify-fdroid-build.sh`
  - Confirm no GMS/Firebase in release APK/deps, no cleartext in release manifest, APK package `dev.bornfluent.app` and version values correct.
  - Acceptance: all checks pass; capture results in plan/progress.

- [x] `[P4-T2][fdroid-validate]` Validate F-Droid recipe in a Linux/F-Droid buildserver-like environment:
  - Run `fdroid readmeta`, `fdroid rewritemeta`, `fdroid lint`, `fdroid build -v -l dev.bornfluent.app` (or at minimum replicate `build:` commands in fresh Debian trixie container with Node current/JDK21/Android SDK).
  - Confirm `assembleRelease` unsigned APK is generated and found by recipe `output`; confirm `AntiFeatures: NonFreeNet` is accepted; check if Android Auto metadata requires any reviewer note/change.
  - Acceptance: lint/build passes or all environment gaps documented with exact commands.

- [x] `[P4-T3][handoff]` Produce owner handoff checklist (no git actions performed by this plan):
  - Owner publishes repo publicly with LICENSE, commits/tags releases (`v1.0.0`), then submits fdroiddata MR (or RFP issue first) using prepared metadata + fastlane files.
  - Respond to F-Droid reviewer questions (backend `NonFreeNet`, Android Auto metadata, Node/Capacitor build, asset licenses).
  - Acceptance: handoff checklist in `docs/FDROID_SUBMISSION.md`; all plan tasks complete.

---

## Risks / notes

- **Node/Vite/Tailwind native binaries on F-Droid buildserver:** Vite/Tailwind v4/esbuild/Rollup optional native packages may complicate `npm ci`/scanning; verify in Phase 4, keep `package-lock.json` committed, and document/build in the `build:` phase (not `prebuild:`). If the buildserver cannot run Node 20.19+/22.12+ required by Vite 7, evaluate committing generated `dist`/Cap assets or adjusting build tool versions.
- **F-Droid signing:** default F-Droid-signed APK differs from Play-signed APK; users cannot switch installs without uninstalling. Reproducible upstream-signed builds are a separate optional phase if same-signature parity is wanted.
- **6-month public-development guideline:** F-Droid looks for active public development; owner handles publishing/public history and may need to note existing project history.
- **Repo size:** large tracked content/screenshots may slow F-Droid builds/review; decide in Phase 2 before submission.
- **Android Auto/GMS metadata:** runtime does not depend on GMS, but manifest contains Android Auto metadata; document rather than silently removing Android Auto support unless F-Droid review requires a flavor.
- **No secrets in source:** keep `keystore.properties`, keystores, API keys, `.env` untracked; F-Droid builds unsigned/source only.
