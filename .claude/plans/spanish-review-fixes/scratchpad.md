# Scratchpad — Spanish review fixes

**Status:** PLAN READY
**Input:** `/skill:phx-review` findings from the Spanish (`es`) language-support change in this worktree (uncommitted diff vs `d6b6bec5`).
**Research note:** Planning from review — Iron Law #7: the review findings ARE the research. No additional research tracks were run; no subagents spawned to rediscover findings.

## Concern-track checklist (planning from review)

- [x] Baseline review findings captured with `path:line`, evidence, impact, and smallest correction
- [x] Requirements source recorded: conversation context (copy Spanish support from backend `language_app` commits `4f429705`, `0071c675`, `0e9825dc`, `feaf9890`) + review findings
- [x] Completeness check: every review finding mapped to a task (none deferred)
- [x] Split decision: single plan (phases 1–3), pre-existing race fixes kept in a separate phase so they can be cherry-picked independently
- [x] Verification commands identified (content build/validate, typecheck, vitest, api-mock tests, contract, build, Playwright e2e)
- [x] Breadboarding: N/A (React/Vite/Capacitor app, not LiveView); data-flow map recorded in plan
- [x] Self-check questions answered in plan Risks section (deep depth)

## Finding → task map

| Review finding | Severity | Task | Notes |
|---|---|---|---|
| F1 Spanish Cloze/Daily render dictionary lemma instead of inflected token | BLOCKER | `[FIX-F1][cloze]` | Affects 1,614/4,967 (32.5%) tokens, e.g. `Soy` → `ser` |
| F2 `forms.json` form-over-headword precedence; mock level shadowing | WARNING | `[FIX-F2][content]` | 9 colliding headwords; regenerate forms; validate headword equality |
| F3 Spanish rules cheat sheet factual/stress/spelling errors | WARNING | `[FIX-F3][rules]` | Lines 49, 54, 59, 81, 163, 193, 446 etc. |
| F4 Cross-language number packs visible in offline Settings | WARNING | `[FIX-F4][packs-ui]` | `PackList.tsx:93` |
| F5 api-mock Spanish custom-request accepts missing `hsk_level` / wrong error message | WARNING | `[FIX-F5][api-mock]` | `api-mock/src/app.mjs:1781-1790` |
| F6 Reader token `tone` computed without language | SUGGESTION | `[FIX-F6][reader]` | `readerModel.ts:179`, thread `language` |
| F7 Spanish number result duplicates answer in variants row | SUGGESTION | `[FIX-F7][numbers-ui]` | `NumberListeningPage.tsx:636-638` |
| F8 `perf-bottom-nav` es 1000-word scenario has out-of-range ids | SUGGESTION | `[FIX-F8][perf]` | 549 es ids vs 1000 words (ru same pre-existing) |
| F9 api-mock word-list validation alias/hint drift | SUGGESTION | `[FIX-F9][api-mock]` | Extra `message`, alias order/nil skipping |
| F10 Validation/contract assertions weaker than documented | SUGGESTION | `[FIX-F10][validation]` | Voice whitelist, audio per sentence, forms mapping, audioKey |
| P1 flushOutbox mutates global `apiLanguage` across await | PRE-EXISTING WARNING | `[FIX-P1][sync]` | `store.tsx:1823-1828` |
| P2 Sync pull applies response to current active language | PRE-EXISTING WARNING | `[FIX-P2][sync]` | `store.tsx:1963-1990`, `:2034-2060` |
| P3 Merge backup import fallback enqueues unrelated languages | PRE-EXISTING WARNING | `[FIX-P3][backup]` | `store.tsx:2734-2739` |
| P4 getMediaManifest cache/fetch language race | PRE-EXISTING SUGGESTION | `[FIX-P4][packs]` | `packs.ts:159-196` |

## Decisions locked for implementation

1. Keep Chinese and Russian visible copy/IDs/behavior byte-identical; all fixes are additive or Spanish-only.
2. No Phoenix backend edits in this plan — the mobile app and local `api-mock` must mirror the backend contract. `api-mock` changes follow backend controllers/changesets.
3. `forms.json` must be regenerated deterministically from `content/es/words.json`; zh/ru build outputs must stay byte-identical.
4. Cloze/Daily fix carries the inflected token surface into the round rather than restricting Spanish blanks to un-inflected headwords (keeps full exercise coverage).
5. Pre-existing concurrency/backup findings P1–P4 are included as Phase 2 tasks so nothing from the review is lost; they touch shared sync/backup code and need extra regression tests.
6. Deferred: nothing. Every review finding has a task in this plan.
