# Backend work required for store listing approval

The mobile app now calls these endpoints/links. They are implemented in `api-mock/` and covered by
tests, but the production Phoenix API (`https://bornfluent.app`, separate repo) must implement
them before store submission.

## 1. Account deletion

`DELETE /api/v1/me` (Bearer auth required)

Request body:
```json
{ "confirm": "DELETE" }
```

Behavior:
- `422 validation_error` with `fields.confirm` when `confirm` is missing/wrong.
- Delete/erase the user account and associated data: username/password hash, mobile + web tokens,
  settings, word progress, story progress, tags, listening misses, practice attempts/results
  (and per-syllable results), votes/upvotes, custom story requests/generated stories owned by the
  user, reports submitted by the user, block list. Keep anonymous moderation records required for
  abuse handling only where allowed by law (document in privacy policy).
- Return `204 No Content`. All existing tokens become invalid (`401` on subsequent `/me`).
- Tests: confirm validation, auth required, data removal, token invalidation, login fails after.

## 2. UGC moderation

### Report a story
`POST /api/v1/community/stories/:id/report` (Bearer auth required)

Body:
```json
{ "reason": "spam|offensive|inaccurate|harmful|other", "details": "optional <=1000 chars" }
```

- `404 story_not_found` if story id is not a published community story.
- `422 validation_error` with `fields.reason`/`fields.details` on invalid input.
- Store report with reporter id, story id, reason, details, timestamp for moderator review.
- Return `201 { "reported": true }`.

### Block / unblock an author
`POST /api/v1/community/users/:username/block` (Bearer auth required)
`DELETE /api/v1/community/users/:username/block` (Bearer auth required)

- Store per-viewer blocked author usernames.
- Return `200 { "blocked": true|false, "username": "..." }`.
- `GET /api/v1/community/stories` and `/community/liked` must exclude stories whose
  `author_username` is blocked by the authenticated viewer; anonymous requests are unaffected.
- Validate username (non-empty <=30 chars).

### Delete own community story
`DELETE /api/v1/community/stories/:id` (Bearer auth required)

- Owner-only (`403 forbidden` for another user's story); unknown/non-community story → `404 story_not_found`.
- Return `200 { "deleted": true, "story_id": <mobile story id> }`; deleted stories disappear from
  community/liked lists, level counts, upvotes, and report lookups.

## 3. Public web pages for store listing

These public URLs are referenced by the app and store listings (no login required), matching the
mobile app routes `/support` and `/data-deletion`:

- `GET /support` — support page (`support@bornfluent.app`), how to report community content,
  account deletion help, links to Privacy/Terms.
- `GET /data-deletion` — public data-deletion instructions (in-app Account → Delete account,
  type DELETE; email deletion requests; data removed; backup retention <=30 days).
- Update `GET /privacy` and `GET /terms` templates with the same deletion/contact/moderation
  language now in `app/src/pages/LegalPage.tsx`.
- Ensure legal pages are indexed/reachable without auth; add to sitemap if applicable.

## 4. Support mailbox

The app and listings use `support@bornfluent.app` as the support contact everywhere (and
`https://bornfluent.app/support` / `https://bornfluent.app/data-deletion` as the public
URLs). Monitor the `support@bornfluent.app` mailbox before submission.
