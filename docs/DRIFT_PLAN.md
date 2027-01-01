# Cross-repo drift remediation plan

**Scope:** reconcile `language_device` **`master`** with `language_app` **`main`** only.

**Baseline inspected:**

- Device: `master` @ `19a45d86` (`Seed manifest (#16)` + `Add english mode to vocab (#17)`)
- Backend: `main` @ `5dc8b8db` (`hover_dict` + `vocab-sentence-links`)

**Implementation status:** device-side Phase 4/1.4 cleanup is implemented on `feature/drift-remediation`; backend Phase 1.1/1.2/2 is tracked in the backend repo (`docs/STORE_PUBLISH_BACKEND.md` / PR #62). Remaining backend Phase 1.3/3 and feature-parity decisions are open.

**Related documents:**

- Device: `docs/BACKEND_LISTING_ENDPOINTS.md`, `docs/MOBILE_API_PLAN.md`, `docs/APP_STORE_LISTING.md`
- Backend: `docs/STORE_PUBLISH_BACKEND.md`, `docs/MOBILE_API.md`, `docs/CONTENT.md`

---

## 0. Already aligned after the `seed-manifest` merge

Do not redo these, but keep them covered by tests:

- [x] Chinese seed manifest matches backend:
  - `content/stories.json` == backend `priv/repo/seed_data/stories.json`
  - 156 stories / 310 chapters / 2,400 sentences
  - appended story IDs 124–156; legacy 1–123 order preserved
  - 33 new covers/audio dirs present
- [x] Russian manifest matches backend:
  - `content/ru/stories.json` == backend `priv/repo/seed_data/ru/stories.json`
  - bundled catalog is 9 stories with IDs 1–9, matching backend legacy manifest prefix
- [x] Dictionary/word files match (`hsk_words.json`, `ru/words.json`)
- [x] `app/public/content/ru/catalog.json` first-sentence anchor matches backend legacy order

> Note: the 10-story Russian catalog mismatch is **not** fully resolved — see Phase 2.

---

## Phase 1 — Backend `main`: listing-compliance API endpoints (P0)

Device `app/src/lib/api.ts`, UI, and `api-mock` already implement these; backend `main` returns 404.
Full implementation notes are already written in `docs/STORE_PUBLISH_BACKEND.md`.

### 1.1 Account deletion: `DELETE /api/v1/me`

- [ ] Add route under `:mobile_api_auth` in `lib/language_app_web/router.ex` beside `GET /me`.
- [ ] Implement `MeController.delete/2` (or `Accounts.delete_account/1` + controller action).
  - Body `{"confirm": "DELETE"}`; missing/wrong → `422 validation_error` with `fields.confirm`.
  - Success → `204` empty body.
  - Transactional:
    1. delete stories authored by the user (`stories.author_id` is `nilify_all`, not cascade);
    2. delete the user so tokens/settings/progress/tags/listening/practice/votes/custom requests cascade;
    3. delete/clean up new moderation rows.
  - Verify all existing tokens are invalid afterwards; login fails.
- [ ] Add tests:
  - unauthenticated → 401
  - missing/wrong confirm → 422, user still exists
  - successful delete → 204; user-owned rows gone; other users untouched; old token 401; login fails
  - authored community story disappears from `/community/stories` and `/community/liked`

### 1.2 UGC moderation: report + block/unblock

- [ ] Add migrations/schemas/contexts:
  - `user_story_reports` (`reporter_id`, `story_id`, `reason`, `details`, `status`, timestamps; indexes)
  - `user_blocked_authors` (`blocker_id`, `blocked_username`, timestamps; unique `(blocker_id, blocked_username)`)
  - FKs `on_delete: :delete_all` so account deletion cleans them up.
- [ ] Add routes in authenticated mobile scope:
  - `POST /api/v1/community/stories/:id/report`
  - `POST /api/v1/community/users/:username/block`
  - `DELETE /api/v1/community/users/:username/block`
- [ ] Implement validation/behaviour per `docs/STORE_PUBLISH_BACKEND.md`:
  - report id = mobile community story ID; published custom story in current language; else `404 story_not_found`
  - reasons `spam|offensive|inaccurate|harmful|other`; details optional ≤ 1000 chars; success `201 {"reported": true}`
  - block username trimmed, non-empty ≤ 30 chars; POST/DELETE idempotent; response `{blocked, username}`
- [ ] Filter blocked authors from:
  - `GET /api/v1/community/stories` (`stories` and `liked`)
  - `GET /api/v1/community/liked`
  - community levels counts where feasible
  - anonymous viewers unaffected
- [ ] Add controller/context tests covering auth, validation, 404 wrong-language/draft, idempotency, filtering, unblock restore, account-deletion cleanup, CORS preflight.

### 1.3 Owner delete community story: `DELETE /api/v1/community/stories/:id`

Device `api.ts:374`, `CommunityPage.tsx`, and `api-mock` already call/implement this; backend has no route.
Contract is in device `docs/MOBILE_API_PLAN.md`.

- [ ] Add route under `:mobile_api_auth` (`CommunityController`).
- [ ] Decode custom story ID with `ContentIds.decode_custom_story_id/1`; require published custom story in current language else `404 story_not_found`.
- [ ] Author-only: non-author → `403 forbidden`.
- [ ] On success return `200 {"deleted": true, "story_id": <storyId>}`; story disappears from community/liked/levels/upvote/report lookups.
- [ ] Decide implementation: hard-delete story/children (check cascades) or soft-delete/archive; keep behavior consistent with mock and tests.
- [ ] Document endpoint in `docs/MOBILE_API.md` and `docs/STORE_PUBLISH_BACKEND.md` (currently missing there).
- [ ] Add tests: auth, not found, non-owner 403, owner 200, subsequent lists/upvote behave correctly.

### 1.4 Contract-test coverage

- [x] Extend device `app/src/lib/api.contract.test.ts` with cleanup-safe coverage for:
  - `DELETE /api/v1/me` (disposable registered user, deleted in cleanup)
  - report story
  - block/unblock + feed filtering (stories/liked/anonymous)
  - owner delete community story guards (403/404; positive owner delete covered by api-mock/backend tests)
- [x] Add mock-backed contract suite job to device CI (`.github/workflows/ci.yml`).
- [ ] Extend backend `test/language_app_web/controllers/mobile/contract_parity_test.exs` if applicable so these cannot regress.

---

## Phase 2 — Backend `main`: public legal/support pages (P0)

Device `LegalPage.tsx` already contains updated privacy/terms/support/data-deletion text; backend lacks routes and has stale templates.

- [ ] Add public routes before the language-onboarding gate (in the public `:browser` scope alongside `/privacy`, `/terms`):
  - `GET /support`
  - `GET /data-deletion`
- [ ] Add `LegalController.support/2` + `data_deletion/2` and HEEx templates `support.html.heex`, `data_deletion.html.heex` using existing legal layout/styling.
- [ ] `/support`: `support@bornfluent.app` mailto, reporting/blocking instructions, account deletion instructions, links to privacy/terms/data-deletion/attribution.
- [ ] `/data-deletion`: in-app steps (Account → Delete account → type DELETE), what is deleted, email fallback, retention ≤ 30 days, backup/moderation note.
- [ ] Update `privacy.html.heex` and `terms.html.heex` to match device `LegalPage.tsx` material content:
  - support contact and public URLs
  - account deletion steps, immediate active-system deletion, 30-day backup purge
  - community/custom-story data, moderation reports, blocked-author lists
  - local-only analytics/streaks/reminders/offline packs (not uploaded)
  - providers: TonePerfect, DeepSeek, Azure Speech, Fly.io/R2
  - Russian/Mandarin wording where needed
  - UGC/AI prohibitions, moderation/removal, account termination
- [ ] Update `SitemapController` to include `/support` and `/data-deletion`; confirm `robots.txt` allows them; consider adding to `llms.txt`.
- [ ] Add tests: both pages 200 for guests without redirect, contain support email/steps/links; sitemap contains URLs; privacy/terms render.

---

## Phase 3 — Align Russian catalog publication (P0/P1 decision)

**Current drift:**

- Device intentionally bundles **9** Russian stories (`app/public/content/ru/catalog.json`) and contract test asserts `stories.length === 9`.
- Backend `main` publishes/serves all **19** manifest stories (9 legacy + 10 appended).
- The 10 appended stories fail the device speaker-continuity filter (shared voices, gender mismatch, quoted speech in narrator lines) and are excluded from mobile.
- Backend `GET /api/v1/catalog?language=ru` therefore returns 19 and fails the device contract expectation.

**Decision required before coding.** Recommended option:

- [ ] **Option A (recommended):** remove/exclude the 10 defective stories from backend published Russian seed content/manifest, keeping the 9 legacy stories first (IDs 1–9 unchanged).
  - update backend `priv/repo/seed_data/ru/stories.json`, `docs/CONTENT.md`, `russian_content_test.exs`, `content_ids`/legacy fixtures/tests as needed
  - update device `content/ru/stories.json` copy if manifest changes; adjust `scripts/validate-content.mjs` counts and `docs/RUSSIAN_LANGUAGE_SUPPORT.md`
  - keep media files only if media-manifest contract should remain 992 keys; otherwise update device contract/mock/docs consistently
- [ ] **Option B:** keep 19 on backend and intentionally bundle/fix 19 on device (requires fixing the 10 dialogue/speaker issues first; not recommended as an immediate sync fix).
- [ ] Whichever option: add a backend mobile catalog test asserting the Russian story count/IDs match the device bundled catalog.

---

## Phase 4 — Device `master`: repo hygiene, legal, domain, validation (P1)

### 4.1 Repo hygiene

- [x] Remove accidentally tracked symlink in device `master`:
  - `git rm --cached app/node_modules` (the tree entry is a symlink to an absolute local path)
  - verify `.gitignore` still ignores `app/node_modules/`
- [x] Verify no other local-only artifacts are tracked (`git ls-files | grep -E 'node_modules|\.DS_Store|\.db$'`).

### 4.2 Legal/license files

- [x] Sync device `LICENSE` and `TRADEMARK.md` with backend `main` (backend includes contribution-fork/private-instance carve-outs missing from device).
- [ ] Decide whether backend should also carry `NOTICE` (device has it); keep notices consistent.
- [ ] If hover dictionary is ported to device (Phase 5), update device `ASSET_LICENSES.md`, `LegalPage.tsx` attribution, and bundle makemeahanzi/LGPL/GPL license texts.

### 4.3 Canonical domain

- [x] Standardize on `https://bornfluent.app` (backend `fly.toml` / `docs/DEPLOYMENT.md` canonical) or deliberately keep `bornfluent.fly.dev`:
  - update device `app/src/lib/api.ts` (`PRODUCTION_API_BASE_URL`)
  - update `app/src/lib/support.ts` (`SUPPORT_URL`, `DATA_DELETION_URL`)
  - update device tests/docs/store listings/e2e expectations referencing `bornfluent.fly.dev`
  - align backend `STORE_PUBLISH_BACKEND.md` / deployment notes if needed

### 4.4 Content validation & docs

- [x] Extend `scripts/validate-content.mjs` to validate Chinese outputs too:
  - source manifest 156 stories / 310 chapters / 2,400 sentences / expected tokens
  - built catalog 156 stories, unique sequential IDs, covers/media checks
- [x] Update stale device docs:
  - `docs/MOBILE_API_PLAN.md`: status is implemented, not “planned, not implemented”; add `DELETE /api/v1/me`, report, block/unblock, delete community story
  - `README.md`: content media size is no longer 225 MB; review feature list for new features
  - review `docs/VERIFICATION.md` for stale counts/results
- [ ] Update stale backend docs:
  - `docs/MOBILE_API.md`: current mobile snapshot is 156 stories, not 123; endpoint table/docs should include the new listing-compliance endpoints + delete community story
  - `docs/CONTENT.md`: remove “no in-app attribution/licensing screen” (attribution route exists); update Russian counts if Phase 3 changes them

---

## Phase 5 — Feature parity decisions & implementation (P1/P2)

### 5.1 Backend feature missing on device: hover dictionary / character breakdown

Backend PR #61 added `hanzi_components.json`, `HanziComponents`, `WordBreakdown`, reader word cards with character breakdown/radicals/etymology, hover popover, URL `?word=` state.

- [ ] Product decision: port to device reader or explicitly mark mobile web as not supporting hover?
- [ ] If porting:
  - bundle/derive the character breakdown data for device (components dataset + character definitions source from CC-CEDICT/backend)
  - implement word breakdown UI in device `WordSheet`/reader (tap card + hover where pointer available)
  - add attribution/license updates: makemeahanzi (LGPL-3.0-or-later + GPL-3.0/Unihan notices), `ASSET_LICENSES.md`, `LegalPage.tsx`, `licenses/`
  - add unit/component tests and screenshot coverage

### 5.2 Device features missing on backend `main`

- [ ] Decide for each: backport to web or document as intentionally mobile-only (update `MISSING_FEATURES.md`/README decision notes):
  - Vocab Car Mode (`/car-mode/vocab`, `/vocab/car-mode`) incl. new English mode (#17)
  - Cloze (`/vocab/cloze`)
  - Daily Challenge (`/vocab/daily`)
  - local retention/analytics/streaks/reminders/offline packs/sync-conflict UX
  - `/feedback`, `/more`, `/rules`, `/license` pages
- [ ] If backporting vocab car + English mode: add backend CarModeLive vocab queue/options/TTS English playback + tests.
- [ ] Feedback page currently uses mailto to support; ensure backend support page covers this flow; no API needed unless desired.

---

## Phase 6 — Verification & acceptance

### Backend

- [ ] `mix format --check-formatted`
- [ ] `mix compile --warnings-as-errors`
- [ ] Targeted tests:
  - `test/language_app_web/controllers/mobile/me_controller_test.exs`
  - `test/language_app_web/controllers/mobile/community_controller_test.exs`
  - `test/language_app_web/controllers/mobile/catalog_controller_test.exs`
  - `test/language_app_web/controllers/legal_controller_test.exs` (new)
  - relevant Russian content/content_ids tests
- [ ] Full `mix precommit`
- [ ] Run device contract suite against seeded backend:
  - `cd ~/coding/language_app/language_app && mix dev.seed`
  - `PRACTICE_ENABLED=false PORT=4010 mix phx.server`
  - `cd <device>/app && RUN_API_CONTRACT=1 API_BASE_URL=http://localhost:4010 npx vitest run src/lib/api.contract.test.ts`

### Device

- [x] `cd app && npm run typecheck`
- [x] `cd app && npm test`
- [x] `node scripts/validate-content.mjs`
- [x] `cd api-mock && npm test`
- [ ] targeted e2e/playwright for reader/community/account/legal if touched
- [ ] Verify clean clone has no `app/node_modules` tracked symlink

### Cross-repo acceptance checklist

- [ ] Device `api.ts` endpoints all exist on backend `main` with matching status codes/envelopes.
- [ ] `/support` and `/data-deletion` return 200 for guests; privacy/terms updated.
- [ ] Russian mobile catalog matches device bundle (9 stories, IDs 1–9) and contract test passes against backend.
- [ ] Device `master` has no tracked local-only files/symlinks; LICENSE/TRADEMARK synced.
- [ ] Support/API URLs use one canonical domain across both repos/docs.
- [ ] Feature-parity decisions for hover dictionary, vocab car mode/Cloze/Daily are recorded and either implemented or explicitly documented as out-of-scope.
- [ ] Device contract suite covers delete-account/report/block/delete-community-story so backend drift cannot recur silently.
