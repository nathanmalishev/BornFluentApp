# Bottom-nav responsiveness

Measured with `npm run perf:nav` (`app/scripts/perf-bottom-nav.mjs`):

- Production build (`vite preview`) + mock API, mobile viewport `393×852` @3x DPR.
- Playwright Chromium with `4x` CDP CPU throttling to approximate a phone WebView.
- Sync responses inject 6 / 1,000 / 3,000 saved words.
- Metric: click → route mounted → painted frame (two rAF), median of 3 taps per button.

## Before / after (median click → painted, ms)

| Scenario | Library | Vocab | Practice | Settings | Account |
|---|---:|---:|---:|---:|---:|
| 3,000 words @1x — before | 46 | **414** | 58 | 47 | 46 |
| 3,000 words @1x — after | 47 | **44** | 46 | 49 | 40 |
| 1,000 words @4x — before | 83 | **553** | 69 | 150 | 47 |
| 1,000 words @4x — after | 78 | **50** | 48 | 147 | 47 |
| 3,000 words @4x — before | 72 | **1472** | 200 | 158 | 50 |
| 3,000 words @4x — after | 73 | **68** | 48 | 167 | 52 |

At 3,000 words the Vocab tap dropped from **1,472ms → 68ms** under 4x CPU
throttling (414ms → 44ms unthrottled), well inside the 100ms budget. Every
bottom-nav destination is now within the 100–200ms budget (Settings is the
slowest page to paint at ~167ms under 4x throttling because it renders the full
preferences form; unthrottled it is ~49ms).

## What changed

- **Vocab list renders incrementally** (`VocabPage.tsx`): only 12 cards mount
  initially; more load via an IntersectionObserver sentinel / "Show more words"
  button. Rows are memoized and off-screen cards use `content-visibility: auto`.
  Before, 3,000 cards were built in one commit (the 1–2s freeze).
- **All bottom-nav destinations are eagerly imported** (`App.tsx`): Library,
  Vocab, Practice, Settings and Account no longer wait on a lazy chunk or
  Suspense fallback.
- **No-op sync pulls keep object identity** (`syncQueue.ts`, `store.tsx`): a
  background refresh with identical server data no longer replaces the state
  map, re-persists IndexedDB, or re-renders the whole context tree.
- **Sync status patches are de-duplicated** (`store.tsx`), and bottom-nav taps
  use `touch-manipulation` with a 100ms active-press transition.

Reproduce with `cd app && npm run perf:nav`.
