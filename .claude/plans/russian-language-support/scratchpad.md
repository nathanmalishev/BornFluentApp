# Scratchpad — Russian language support plan

Status: RESEARCH COMPLETE (plan generated, not started)

## Goal
Plan porting ALL Russian-language features from reference app `~/coding/language_app/language_app` into the mobile app (`language_device`), preserving exact visual parity where applicable and losing no features.

## Research tracks
- [x] T1 Reference Russian backend/mobile API contract → `research/t1-reference-api-contract.md`
- [x] T2 Reference Russian web UI/UX + screenshot visual parity → `research/t2-reference-ui-parity.md` (+ 53 screenshots `research/ref-ru-screens/`)
- [x] T3 Reference Russian content/data/assets inventory + licensing → `research/t3-reference-content-assets.md`
- [x] T4 Mobile app current architecture/gap analysis + screenshot harness → `research/t4-mobile-gap-analysis.md`
- [x] T5 Reference Russian feature matrix/tests/edge cases → `research/t5-reference-feature-matrix-tests.md`

## Decisions
- Two study languages zh (default) + ru; unprefixed routes remain zh (reference behavior), `/ru` prefix for Russian; `/zh` aliases accepted.
- Reference onboarding `/welcome` ported for fresh installs; existing state migrates to zh and skips onboarding.
- Device-local language preference; reference mobile API has no `defaultLanguage` field; settings wire stays 13 keys.
- Bundle RU JSON/covers in `app/public/content/ru` + `covers/ru`; keep RU audio in `content/ru/seed` (served by api-mock/R2-style/offline downloads, not in app shell).
- Include all 23 stories/317 dictionary entries/992 assets verbatim; gracefully handle 4 coverless/no-audio stories, 43 missing word clips, 630 unresolved tokens.
- CEFR A1–C2 mapping on integer `hskLevel` 1–6; language config controls all labels/ranges.
- Russian feature flags: Cloze + Daily (cloze+meaning only) enabled; Tone Guess, Listening Game, Number games, Practice disabled with exact reference redirect flashes; Car/Custom/Community/Flashcards/Reader/Library/Vocab enabled; hide Pleco/tone-colors/traditional-script/number packs.
- Per-language local state/outbox/backup because zh/ru numeric IDs collide; backup v2 multi-language with v1 zh compat; sync query `language=ru` (omit for zh) and per-language suppression/watermarks.
- Screenshot parity: reference RU screenshots as baseline, add automated reference comparison + existing web/iOS/Android parity suite; intentional copy fixes documented (fix leftover Mandarin strings for RU, keep Chinese unchanged).
- No production backend changes assumed; update `api-mock` for local/contract/e2e coverage.

## Dead ends / constraints
- Do not translate Chinese seed content or generate paid Russian content.
- Do not make unprefixed routes render active RU language (reference renders zh for unprefixed non-home routes).
- Do not use Node string UTF-16 slicing for stress-marked Russian tokens; use grapheme-safe helpers.
- Do not mix zh/ru content IDs in progress, sync outbox, or backups.
- Reference server gaps to tolerate (no `language` field, no feature endpoint, user-global sync revision, `ru/seed` cache header) — not mobile blockers.
