# BornFluent — App Store & Google Play listing requirements

Practical checklist for listing the existing mobile app (`dev.bornfluent.app`, BornFluent) on
the Apple App Store and Google Play. It covers store listing assets/metadata **and** the
product/privacy/account pieces that store review will block on.

Current app facts assumed by this document:

- Capacitor 7 React app targeting iOS 15+ and Android 23–35; API is
  `https://bornfluent.fly.dev` by default.
- Features: graded Mandarin library/reader, offline mode/downloads, background audio, car
  mode, vocabulary SRS/flashcards, tone guesser, sentence & number listening games, speaking
  practice (microphone), community/custom AI stories with upvotes, username/password accounts,
  local-first sync.
- No ads, no analytics SDK, no third-party login, no in-app purchasing flow today. Progress
  analytics/streaks/goals are local-only (stored on device, never transmitted).
- Privacy policy and terms exist in-app; app is not directed to children under 13.

---

## 1. Accounts, fees, and enrollment

### Apple App Store
- Enroll in the **Apple Developer Program** ($99/year; individual or organization).
- App Store Connect app record with bundle ID `dev.bornfluent.app`.
- Distribution certificate (Apple Distribution) + App Store provisioning profile (or Xcode
  automatic signing with the team).
- Build/upload via Xcode Archive → Validate → **TestFlight** → submit for review.
- Export compliance: `ITSAppUsesNonExemptEncryption` is already `false`; HTTPS/standard
  encryption is exempt. Answer the export-compliance questions consistently at submission.

### Google Play
- **Google Play Developer account** ($25 one-time).
- Create app with package `dev.bornfluent.app`, default language English, app name BornFluent.
- Create a **release upload keystore** and enroll in **Play App Signing**; keep keystore and
  passwords offline/backed up. Build an Android **App Bundle (`.aab`)**, not only a debug APK.
- If using a **new personal developer account**, expect Google's closed-testing requirement
  before production access (currently 12 testers for 14 days — verify current threshold in
  Play Console).
- Target API 35 is currently configured (`compileSdk/targetSdk 35`), satisfying current Play
  target-API requirements; keep this updated each year.

### Build/version prerequisites (current repo gaps)
- [ ] Bump `versionCode` / `versionName` in `app/android/app/build.gradle` for every Play
  upload (currently `1` / `1.0`, only ever uploaded once per value).
- [ ] Set iOS `CFBundleVersion` / `MARKETING_VERSION` for every TestFlight/App Store upload.
- [ ] Configure release signing in Gradle (currently no release signing config; existing
  `builds/bornfluent-fly.apk` is a debug-signed sideload APK).
- [ ] Produce a release **AAB** (`bundleRelease`) for Play.
- [ ] Remove/restrict `android:usesCleartextTraffic="true"` and debug network-security-config
  exceptions for production release builds (keep cleartext only in debug if needed for the
  local mock API).
- [ ] Add iOS **Privacy Manifest** (`PrivacyInfo.xcprivacy`) covering app/required-reason APIs
  and any third-party SDK manifests required by current App Store rules.

---

## 2. Store listing assets

### Required for Apple App Store Connect
| Asset | Requirement |
|---|---|
| App icon | 1024×1024 PNG, no alpha/transparency, no rounded corners pre-applied. Already have an icon set; verify export. |
| iPhone screenshots | Required for current largest iPhone size (6.9" — e.g. 1320×2868 / 1290×2796; check App Store Connect's current required slot). Minimum 3, maximum 10. Current 1179×2556 captures are 6.1"-class and are not sufficient for the required 6.9" slot. |
| iPad screenshots | Required only if iPad is enabled (app supports iPad orientations); otherwise disable iPad in the build if not supported. If enabled, provide 13" iPad screenshots. |
| App preview video | Optional, 15–30s, actual app footage. |
| Name | Up to 30 characters, e.g. **BornFluent: Learn Chinese**. |
| Subtitle | Up to 30 characters, e.g. **Read, listen & review Mandarin**. |
| Promotional text | Up to 170 characters (editable without review). |
| Description | Up to 4,000 characters. |
| Keywords | Up to 100 characters, comma-separated (avoid duplicates of app name/category; e.g. `mandarin,chinese,learn chinese,HSK,graded reader,flashcards,pinyin`). |
| Support URL | **Required** — `https://bornfluent.fly.dev/support` (email `support@bornfluent.app`). |
| Marketing URL | Optional landing page. |
| Privacy Policy URL | **Required** — public URL; app routes exist at `/privacy` and `/terms`; confirm they are reachable publicly at `https://bornfluent.fly.dev/privacy` (or host dedicated policy). |
| Copyright | Owner/company name. |

Recommended screenshot set (actual app screens, localized if desired):
1. Library / graded story discovery
2. Reader with tap-to-lookup word sheet
3. Vocabulary / flashcards review
4. Tone guesser / listening game
5. Number listening / Spot Your Number
6. Car mode / hands-free listening
7. Speaking practice / pronunciation feedback
8. Community or custom story creation

### Required for Google Play Console
| Asset | Requirement |
|---|---|
| App icon | 512×512 PNG, 32-bit, no transparency, max 1024 KB. |
| Feature graphic | 1024×500 PNG/JPEG, no alpha; required for most layouts. |
| Phone screenshots | Minimum 2, maximum 8; PNG/JPEG 320–3840 px; use accepted phone aspect ratios (capture at 1080×1920/1080×2400-class proportion per current Play Console guidance). |
| Tablet screenshots | Required if targeting tablets/large screens (app currently supports tablet layout/orientations; either provide 7"/10" screenshots or restrict device support). |
| Promo video | Optional YouTube URL. |
| App name | Up to 30 characters. |
| Short description | Up to 80 characters, e.g. **Mandarin graded stories, audio, SRS flashcards & listening games.** |
| Full description | Up to 4,000 characters. |
| Contact details | Support email + website/phone; **required**. |

### Suggested listing copy
- **Apple subtitle:** `Read, listen & review Mandarin`
- **Play short description:** `Mandarin graded stories, audio, SRS flashcards & listening games.`
- **Description bullets:** HSK 1–9 graded stories with synced audio; tap-to-look-up words;
  offline downloads and background/ car-mode listening; spaced-repetition vocabulary and
  flashcards; tone, listening and number games; pronunciation practice; community/AI custom
  stories; progress sync across devices.

---

## 3. App Store Connect / Google Play metadata & categories

- **Primary category:** Education. Secondary (optional): Reference or Entertainment (games
  are learning-focused; keep Education primary).
- **Primary language:** English (UI is currently English with Chinese learning content).
- **Age rating questionnaire:**
  - Contains user-generated content / community posts: answer truthfully.
  - AI-generated content: explain automated generation + moderation.
  - No ads, no gambling, no mature themes.
  - Expect at least **12+ / Teen**; if unmoderated UGC is accessible, Apple may require
    17+ or require moderation controls (implement reporting/blocking first — see gaps).
  - Google uses IARC questionnaire; complete all sections (violence, sexuality, language,
    controlled substances, gambling, UGC, ads, interactive elements).
- **Content rights:** dictionary/HSK data includes **CC-CEDICT (CC BY-SA)** and HSK lists
  (MIT); keep attribution in legal/README/about and answer the content-rights question
  accordingly.
- **App Access / Review credentials (required):** protected screens require an account.
  Provide a working reviewer account, e.g. `demo` / `password1234` (or a dedicated review
  account) with terms already accepted; do not give an admin account. Keep it valid and
  funded with credits for custom-story testing.
- **Review notes:** mention microphone use for pronunciation practice, background audio for
  Car Mode/reader playback, AI-generated custom/community stories and terms gate, offline
  mode, and how to reach community stories/custom wizard/number games.

---

## 4. Compliance blockers / app changes needed before listing

### A. In-app account deletion and support contact (blocking)
- **Apple Guideline 5.1.1(v):** apps allowing account creation must offer **in-app account
  deletion**.
- **Google Play:** apps with accounts must provide an in-app deletion path and a public
  **data deletion request URL**.
- Current app has login/register/logout but **no delete-account UI/API**, and the privacy
  policy says “contact the site operator” without an email/URL.
- Needed:
  - [x] Add “Delete account” in Account with DELETE confirmation; calls `DELETE /api/v1/me`
    (implemented in `api-mock`; production backend change required).
  - [x] Public account/data deletion page in app (`/data-deletion`) + support email
    (`support@bornfluent.app`) in Privacy Policy/Terms/Account/Support; host public URLs on
    the production backend. Support mailbox is `support@bornfluent.app` (monitor it).
  - [x] Update Privacy Policy with contact email, deletion instructions, retention, moderation data.

### B. User-generated & AI-generated content moderation (blocking risk)
Community stories are generated from learner prompts/word lists and published to a public
gallery with upvotes. Apple Guideline **1.2 UGC** and Google Play **UGC / AI-Generated
Content** policies expect:
- [ ] Terms/EULA prohibiting objectionable content (already partially in Terms).
- [ ] Content filtering/automated checks before publication (existing generation checks are
  a start; document them).
- [x] In-app **Report story** mechanism in community gallery + reader (`POST /community/stories/:id/report` in mock; backend endpoint required) with moderator review process.
- [x] **Block author** control that hides their stories (`POST/DELETE /community/users/:username/block` in mock; backend endpoint required).
- [ ] Published support contact and moderation contact visible in app or store listing.
- [ ] Review notes explaining AI generation + automated validation + moderation.
Without reporting/blocking, Apple review can reject under UGC rules and may push age rating
to 17+.

### C. Microphone / privacy disclosures
- iOS `NSMicrophoneUsageDescription` exists; Android has `RECORD_AUDIO`.
- [ ] Ensure the app requests microphone permission at point of use with a clear
  pre-permission explanation (prominent disclosure), especially Play Console's sensitive
  permission policy.
- [ ] Privacy Policy accurately describes Practice audio sent to TonePerfect (scoring), not
  stored by operator, retention details.
- [ ] Complete Apple App Privacy nutrition labels and Play **Data safety** form:
  - Data collected/linked: username/account identifier, learning progress (word/story
    progress, categories, listening misses), custom story prompts/word lists and published
    stories, votes/upvotes; microphone/audio data when Practice is enabled and configured.
  - Data shared: TonePerfect (pronunciation scoring audio/results), Fly.io/Cloudflare R2
    hosting, AI content provider for custom stories (prompt/word list/settings — not
    account data per policy); document providers in privacy policy.
  - Data encrypted in transit (HTTPS); deletion request path available.
  - No ads/analytics SDKs currently; do not declare tracking.
  - **Local-only analytics/streaks/goals/reminders:** the activity log, goals, streak grace
    days, and reminder schedules stay in app-private/IndexedDB storage on the device and are
    never uploaded. Answer Apple App Privacy / Play Data safety as no analytics data collected
    unless a future opt-in sync/export is added.
  - **Notifications:** local review reminders only (no push/APNs/FCM). Android declares
    `POST_NOTIFICATIONS` and requests it in context only when the user enables reminders;
    iOS needs no Info.plist key or Push capability. Do **not** declare `SCHEDULE_EXACT_ALARM` or
    `USE_EXACT_ALARM` (reminders are inexact/best-effort).
  - **Offline packs:** media is stored in the app-private media directory (`Directory.Data` /
    Android internal files, never Documents/ExternalStorage), excluded from iCloud backup via
    `excludeMediaFromBackup` (`isExcludedFromBackup`) and from Android Auto Backup/device
    transfer via `backup_rules.xml` + `data_extraction_rules.xml` (both exclude `media/`).
- [x] `POST_NOTIFICATIONS` declared in Android manifest and requested only when reminders are
  enabled (local notifications only; no exact-alarm permissions).
- [ ] Play Console foreground-service declaration for `mediaPlayback`
  (`FOREGROUND_SERVICE_MEDIA_PLAYBACK`, `WAKE_LOCK`) — explain reader/Car Mode background
  playback; keep demo/instruction for reviewers.
- [ ] iOS `UIBackgroundModes: audio` — reviewer notes must explain actual audio playback
  (Car Mode/reader).

### D. Payments / credits
- App currently has a **credits** balance (seeded/added by operator; custom stories cost
  credits) but **no purchase flow**.
- Do not link out to external payment or mention “ask admin to add credits” in store-facing
  copy unless compliant.
- If credits or subscriptions will be sold in-app:
  - [ ] Apple: use **StoreKit / In-App Purchase** for digital credits/subscriptions
    (Guideline 3.1.1); include restore purchases; update App Privacy/terms.
  - [ ] Google Play: use **Google Play Billing** and declare in Data safety/listing.
- Launching without selling credits is acceptable if credits are not purchasable and listing
  copy does not advertise purchases.

### E. Store-specific declarations
- **Ads:** No ads → declare “No” on both stores.
- **Tracking:** No ATT prompt/analytics SDK → App Privacy “Data used to track you: No”;
  Google “No ads/analytics tracking” as applicable.
- **Children:** Privacy policy says not directed to children under 13 → do not enroll in
  Apple Kids Category or Google Families program; set target audience 13+ (or higher per
  rating) and answer Play content questions accordingly.
- **Encryption/export:** `ITSAppUsesNonExemptEncryption=false` already set; standard HTTPS
  qualifies for exemption.
- **Content rights:** Confirm dictionary attribution visible (Legal/README); answer
  third-party content question.

### F. Technical crash/quality gates
- [ ] TestFlight/Google internal testing build on physical iPhone + Android device
  (iPhone 6.9" and standard Android phone/tablet).
- [ ] Verify production API (`https://bornfluent.fly.dev`) login/register, sync, custom
  story creation/polling, community, practice config/assessment disabled state, and number
  audio URLs from a clean install.
- [ ] Verify app icon has no alpha for App Store; verify Android 512 icon + 1024×500 feature
  graphic.
- [ ] Verify release build does **not** point at local mock (`10.0.2.2:8787` /
  `localhost:8787`); production build must contain `https://bornfluent.fly.dev` only.
- [ ] Privacy Policy & Terms URLs load publicly without login; support email monitored.

---

## 5. Submission sequence

### Apple
1. Add account deletion + support contact + UGC reporting/blocking (if required before
   review).
2. Add Privacy Manifest; complete App Privacy in App Store Connect.
3. Archive release build with distribution profile; upload to TestFlight; test.
4. Fill app info, pricing (free or paid), availability, age rating, export compliance.
5. Upload 6.9" screenshots + icon; paste metadata/support/privacy URLs; add review notes +
   demo credentials.
6. Submit for review; respond to Guideline 1.2/5.1.1 questions with moderation/account
   deletion details.

### Google Play
1. Build signed release **AAB** with release keystore + Play App Signing.
2. Create Play Console app; complete App content:
   - Privacy policy URL, Data safety, Ads (No), Content rating (IARC), Target audience
     (13+), App access (demo credentials), UGC/generative AI declarations.
3. Upload 512 icon, 1024×500 feature graphic, phone/tablet screenshots, short/full
   description, category Education, contact email/website.
4. Run internal/closed testing (personal accounts: satisfy tester/duration requirement).
5. Promote to production; monitor pre-launch report and policy responses.

---

## 6. Pre-submission checklist (repo/app gaps)

| Item | Status in repo today |
|---|---|
| Production HTTPS API in app | Yes (`https://bornfluent.fly.dev`) |
| Privacy policy / terms pages | Yes in-app; confirm public URLs + add contact email |
| In-app account deletion | Implemented in app (`Account → Delete account`) + api-mock; production backend `DELETE /api/v1/me` still required — see `docs/BACKEND_LISTING_ENDPOINTS.md` |
| Data deletion request URL | Mobile app route `/data-deletion` + email flow implemented; host public page at `https://bornfluent.fly.dev/data-deletion` |
| Support email / support URL | App route `/support` + `support@bornfluent.app` implemented; mailbox in use; host public `/support` at `https://bornfluent.fly.dev/support` |
| UGC reporting/blocking/moderation | Implemented in community gallery + reader (`Report`, block author) + api-mock; production backend report/block endpoints still required |
| AI-generated content disclosures | Terms/privacy updated + moderation/reporting; add review notes |
| Microphone permission strings | iOS key present; Android manifest present; add prominent disclosure |
| Background audio declarations | Config present; add reviewer notes |
| Release signing / AAB / iOS distribution | **Not configured in repo** (debug builds only) |
| Version numbers | `versionCode 1`, `versionName 1.0`; bump per upload |
| 1024 App Store icon | Asset exists (`AppIcon-512@2x.png`); verify no alpha |
| 512 Play icon + 1024×500 feature graphic | Need export/create Play graphics |
| Store screenshots at required sizes | Existing captures 1179×2556 (6.1"); capture required 6.9" iOS and Play-compliant phone/tablet sets |
| Demo/reviewer account | Ensure production account exists with terms accepted/credits |
| Release cleartext HTTP disabled | Done — cleartext moved to debug manifest overlay; release manifest verified clean |
| Privacy Manifest (`PrivacyInfo.xcprivacy`) | Added and bundled in iOS app target |
| Release signing / AAB | Gradle signing config reads `app/android/keystore.properties`; example added; generate upload keystore + signed AAB |
| Ads/analytics declarations | No ads/analytics SDKs; local-only analytics/streaks/goals never transmitted |


---

## 7. Generated listing assets and support links (current state)

Generated store assets are under `store-assets/` and can be regenerated with
`node scripts/generate-store-assets.mjs` (uses mock API on 8788 and preview on 4174):

- Apple App Store:
  - `store-assets/app-store/icon-1024.png`
  - `store-assets/app-store/screenshots/01-library.png` … `08-spot-your-number.png`
    (1320×2868, 6.9" required size)
- Google Play:
  - `store-assets/google-play/icon-512.png`
  - `store-assets/google-play/feature-graphic-1024x500.png`
  - `store-assets/google-play/screenshots/01-library.png` … `08-spot-your-number.png`
    (1080×1920 phone)
  - `store-assets/google-play/screenshots/tablet/01-library.png` … `06-listening-game.png`
    (1600×2560 tablet)

App support/legal routes and links:

- `/support` — public support page at `https://bornfluent.fly.dev/support` (email `support@bornfluent.app`)
- `/data-deletion` — public account/data deletion instructions at `https://bornfluent.fly.dev/data-deletion`
- `app/src/lib/support.ts` — single source for support email and public URLs
- Production backend must host the matching public `/support` and `/data-deletion` pages and
  implement `DELETE /api/v1/me`, story reporting, and author blocking — see
  [`docs/BACKEND_LISTING_ENDPOINTS.md`](BACKEND_LISTING_ENDPOINTS.md).
