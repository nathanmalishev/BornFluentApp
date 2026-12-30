import { describe, expect, it } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { defaultApiMock, renderApp, screen, waitFor } from '../test/utils';

// Shared test harness calls `indexedDB.deleteDatabase` while connections opened
// by earlier tests in this file remain open, which blocks fake-indexeddb.
// Every renderApp run overwrites the `app-state-v1` key, so no-op the delete.
(indexedDB as any).deleteDatabase = () => undefined;


const PAST = new Date(Date.now() - 60_000).toISOString();
const FUTURE = new Date(Date.now() + 86_400_000).toISOString();

function wordProgress(
  dictionaryEntryId: number,
  status: string,
  opts: {
    dueAt?: string | null;
    intervalDays?: number;
    reps?: number;
    categoryId?: number | null;
  } = {},
) {
  return {
    dictionaryEntryId,
    status,
    dueAt:
      opts.dueAt !== undefined
        ? opts.dueAt
        : status === 'learning' || status === 'needs_practice'
          ? PAST
          : null,
    intervalDays: opts.intervalDays ?? 0,
    easeFactor: 2.5,
    reps: opts.reps ?? 0,
    lapses: 0,
    knownStreak: 0,
    lastReviewedAt: null,
    categoryId: opts.categoryId ?? null,
    referenceSentenceId: null,
    updatedAt: new Date().toISOString(),
  };
}

const byId = (id: string) => document.getElementById(id);

describe('VocabPage', () => {
  it('renders due count, stats, and saved word cards from state', async () => {
    await renderApp({
      route: '/vocab',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        wordProgress: {
          '14': wordProgress(14, 'needs_practice', { dueAt: PAST }),
          '13': wordProgress(13, 'learning', {
            dueAt: FUTURE,
            intervalDays: 1,
            reps: 1,
          }),
          '6': wordProgress(6, 'known', { dueAt: null }),
        },
      },
    });

    expect(byId('due-count')?.textContent).toBe('1');
    expect(byId('saved-count')?.textContent).toBe('3');
    expect(byId('learning-count')?.textContent).toBe('1');
    expect(byId('known-count')?.textContent).toBe('1');

    const reviewLink = byId('start-review-link') as HTMLAnchorElement;
    expect(reviewLink.getAttribute('href')).toBe('/vocab/review');
    expect(reviewLink.textContent).toContain('Start review');
    expect(reviewLink.textContent).toContain('1 due');

    expect(byId('tone-guess-link')).toBeNull();
    expect(byId('listening-game-link')).toBeNull();
    expect(byId('vocab-car-mode-link')).toBeNull();
    expect(byId('daily-challenge-link')).toBeNull();
    expect(byId('cloze-link')).toBeNull();
    expect(byId('vocab-manage-categories-link')?.getAttribute('href')).toBe('/vocab/categories');

    const dueCard = byId('vocab-word-14');
    expect(dueCard).not.toBeNull();
    expect(dueCard?.textContent).toContain('苹果');
    expect(dueCard?.textContent).toContain('píngguǒ');
    expect(dueCard?.textContent).toContain('apple');
    expect(dueCard?.textContent).toContain('HSK 1');
    expect(dueCard?.textContent).toContain('Needs practice');
    expect(dueCard?.textContent).toContain('Due now');

    const learningCard = byId('vocab-word-13');
    expect(learningCard?.textContent).toContain('书');
    expect(learningCard?.textContent).toContain('1d interval');

    const knownCard = byId('vocab-word-6');
    expect(knownCard?.textContent).toContain('学习');
    expect(knownCard?.textContent).toContain('Known');
    expect(byId('vocab-empty')).toBeNull();

    const pleco = byId('vocab-pleco-14');
    expect(pleco?.tagName).toBe('A');
    expect(pleco?.getAttribute('href')).toContain('plecoapi://x-callback-url/df?hw=%E8%8B%B9%E6%9E%9C');
    expect(pleco?.getAttribute('href')).toContain('sec=dict');
  });

  it('filters by status pill and searches hanzi, pinyin, and English', async () => {
    await renderApp({
      route: '/vocab',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        wordProgress: {
          '14': wordProgress(14, 'needs_practice', { dueAt: PAST }),
          '13': wordProgress(13, 'learning', { dueAt: FUTURE }),
          '15': wordProgress(15, 'known', { dueAt: null }),
        },
      },
    });

    fireEvent.click(byId('vocab-filter-needs_practice')!);
    expect(byId('vocab-word-14')).not.toBeNull();
    expect(byId('vocab-word-13')).toBeNull();
    expect(byId('vocab-word-15')).toBeNull();
    expect(byId('vocab-filter-needs_practice')?.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(byId('vocab-filter-learning')!);
    expect(byId('vocab-word-13')).not.toBeNull();
    expect(byId('vocab-word-14')).toBeNull();
    expect(byId('vocab-word-15')).toBeNull();

    fireEvent.click(byId('vocab-filter-known')!);
    expect(byId('vocab-word-15')).not.toBeNull();
    expect(byId('vocab-word-14')).toBeNull();
    expect(byId('vocab-word-13')).toBeNull();

    fireEvent.click(byId('vocab-filter-all')!);
    expect(byId('vocab-word-14')).not.toBeNull();
    expect(byId('vocab-word-13')).not.toBeNull();
    expect(byId('vocab-word-15')).not.toBeNull();

    const search = byId('vocab-search') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'PING' } });
    expect(byId('vocab-word-14')).not.toBeNull();
    expect(byId('vocab-word-13')).toBeNull();
    expect(byId('vocab-word-15')).toBeNull();

    fireEvent.change(search, { target: { value: '书' } });
    expect(byId('vocab-word-13')).not.toBeNull();
    expect(byId('vocab-word-14')).toBeNull();

    fireEvent.change(search, { target: { value: 'CAT' } });
    expect(byId('vocab-word-15')).not.toBeNull();
    expect(byId('vocab-word-14')).toBeNull();

    fireEvent.change(search, { target: { value: 'zzz-no-match' } });
    expect(byId('vocab-empty')?.textContent).toContain('No matching words');
    expect(byId('vocab-reset-filters')).not.toBeNull();

    fireEvent.click(byId('vocab-reset-filters')!);
    expect(byId('vocab-word-14')).not.toBeNull();
    expect(byId('vocab-word-13')).not.toBeNull();
    expect(byId('vocab-word-15')).not.toBeNull();
    expect((byId('vocab-search') as HTMLInputElement).value).toBe('');
  });

  it('scopes due count and review link to the selected category', async () => {
    await renderApp({
      route: '/vocab',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        categories: [
          { id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00Z' },
          { id: 2, name: 'Travel', createdAt: '2026-01-01T00:00:00Z' },
        ],
        wordProgress: {
          '14': wordProgress(14, 'needs_practice', { dueAt: PAST, categoryId: 1 }),
          '13': wordProgress(13, 'learning', { dueAt: PAST, categoryId: null }),
        },
      },
    });

    expect(byId('due-count')?.textContent).toBe('2');
    const select = byId('vocab-category-filter') as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual([
      'All categories',
      'Uncategorized',
      'Food',
      'Travel',
    ]);

    fireEvent.change(select, { target: { value: '1' } });
    expect(byId('due-count')?.textContent).toBe('1');
    expect(byId('start-review-link')?.getAttribute('href')).toBe('/vocab/review?category=1');
    expect(byId('vocab-word-14')).not.toBeNull();
    expect(byId('vocab-word-13')).toBeNull();
    expect(byId('vocab-category-14')?.textContent).toContain('Food');

    fireEvent.change(select, { target: { value: 'uncategorized' } });
    expect(byId('due-count')?.textContent).toBe('1');
    expect(byId('start-review-link')?.getAttribute('href')).toBe(
      '/vocab/review?category=uncategorized',
    );
    expect(byId('vocab-word-13')).not.toBeNull();
    expect(byId('vocab-word-14')).toBeNull();

    fireEvent.change(select, { target: { value: 'all' } });
    expect(byId('due-count')?.textContent).toBe('2');
    expect(byId('start-review-link')?.getAttribute('href')).toBe('/vocab/review');
  });

  it('offers reviewing every word in a selected category even when none are due', async () => {
    await renderApp({
      route: '/vocab',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        categories: [{ id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00Z' }],
        wordProgress: {
          '14': wordProgress(14, 'learning', { dueAt: FUTURE, categoryId: 1 }),
          '13': wordProgress(13, 'known', { dueAt: null, categoryId: 1 }),
          '6': wordProgress(6, 'needs_practice', { dueAt: PAST, categoryId: null }),
        },
      },
    });

    expect(byId('review-entire-category-link')).toBeNull();
    const select = byId('vocab-category-filter') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: '1' } });

    expect(byId('due-count')?.textContent).toBe('0');
    expect((byId('start-review-link') as HTMLButtonElement).disabled).toBe(true);
    const reviewAll = byId('review-entire-category-link') as HTMLAnchorElement;
    expect(reviewAll).not.toBeNull();
    expect(reviewAll.getAttribute('href')).toBe('/vocab/review?category=1&all=true');
    expect(reviewAll.textContent).toContain('Review entire category');
    expect(reviewAll.textContent).toContain('2 words');
  });

  it('marks a word as known or needs practice from the list', async () => {
    await renderApp({
      route: '/vocab',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        wordProgress: {
          '14': wordProgress(14, 'needs_practice', { dueAt: PAST }),
        },
      },
    });

    expect(byId('mark-known-14')).not.toBeNull();
    expect(byId('mark-practice-14')).toBeNull();

    fireEvent.click(byId('mark-known-14')!);

    expect(byId('known-count')?.textContent).toBe('1');
    expect(byId('due-count')?.textContent).toBe('0');
    expect(byId('mark-known-14')).toBeNull();
    expect(byId('mark-practice-14')).not.toBeNull();
    expect(byId('vocab-word-14')?.textContent).toContain('Known');
    expect(byId('start-review-link')?.textContent).toContain('All caught up');

    fireEvent.click(byId('mark-practice-14')!);

    expect(byId('due-count')?.textContent).toBe('1');
    expect(byId('mark-known-14')).not.toBeNull();
    expect(byId('vocab-word-14')?.textContent).toContain('Needs practice');
    expect(byId('start-review-link')?.getAttribute('href')).toBe('/vocab/review');
  });

  it('imports words via the import panel, reports validation, and closes on success', async () => {
    await renderApp({
      route: '/vocab',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });

    expect(byId('vocab-import-panel')).toBeNull();
    fireEvent.click(byId('vocab-import-toggle')!);
    expect(byId('vocab-import-panel')).not.toBeNull();
    expect(byId('vocab-import-toggle')?.getAttribute('aria-expanded')).toBe('true');

    // Empty submission keeps the panel open and reports the error.
    fireEvent.change(byId('vocab-import-words')!, { target: { value: ' , ' } });
    fireEvent.click(byId('vocab-import-submit')!);
    expect(byId('vocab-import-panel')).not.toBeNull();
    expect(screen.getAllByText('Enter at least one Chinese word separated by commas.').length).toBeGreaterThan(0);

    // Import two fixture words into a new category, with one invalid token.
    fireEvent.change(byId('vocab-import-words')!, { target: { value: '猫, 狗, hello' } });
    fireEvent.change(byId('vocab-import-status')!, { target: { value: 'learning' } });
    fireEvent.change(byId('vocab-import-new-category')!, { target: { value: 'Lesson 1' } });
    fireEvent.click(byId('vocab-import-submit')!);

    await waitFor(() => {
      expect(byId('vocab-import-panel')).toBeNull();
    });
    expect(byId('saved-count')?.textContent).toBe('2');
    expect(byId('vocab-word-15')?.textContent).toContain('猫');
    expect(byId('vocab-word-16')?.textContent).toContain('狗');
    expect(byId('vocab-category-15')?.textContent).toContain('Lesson 1');
    expect(byId('vocab-category-16')?.textContent).toContain('Lesson 1');
    expect(
      screen.getByText('Imported 2 words into Lesson 1 · skipped 1 invalid'),
    ).toBeInTheDocument();

    const select = byId('vocab-category-filter') as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.textContent)).toContain('Lesson 1');
  });

  it('creates a local dictionary entry for unknown Chinese words and only imports exact tokens', async () => {
    await renderApp({
      route: '/vocab',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });

    fireEvent.click(byId('vocab-import-toggle')!);
    // '学' is not in the fixture dictionary but is a valid Han token. Its
    // compounds (学习/学校) must not be imported alongside it.
    fireEvent.change(byId('vocab-import-words')!, { target: { value: '学' } });
    fireEvent.click(byId('vocab-import-submit')!);

    await waitFor(() => {
      expect(byId('saved-count')?.textContent).toBe('1');
    });
    expect(document.querySelectorAll('#vocab-list article').length).toBe(1);
    expect(byId('vocab-list')?.textContent).toContain('学');
    expect(byId('vocab-list')?.textContent).not.toContain('学习');
    expect(byId('vocab-list')?.textContent).not.toContain('学校');
  });

  it('fills category first by moving existing words without changing status or schedule', async () => {
    const PAST_TIME = '2020-01-01T00:00:00.000Z';
    await renderApp({
      route: '/vocab',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        categories: [
          { id: 1, name: 'Old', createdAt: '2026-01-01T00:00:00Z' },
          { id: 2, name: 'Target', createdAt: '2026-01-01T00:00:00Z' },
        ],
        wordProgress: {
          '15': {
            ...wordProgress(15, 'known'),
            intervalDays: 12,
            reps: 3,
            categoryId: 1,
            updatedAt: PAST_TIME,
          },
        },
      },
    });

    fireEvent.click(byId('vocab-import-toggle')!);
    expect(byId('vocab-import-fill-category')).not.toBeNull();
    fireEvent.change(byId('vocab-import-words')!, { target: { value: '猫, 狗' } });
    fireEvent.change(byId('vocab-import-category')!, { target: { value: '2' } });
    fireEvent.click(byId('vocab-import-fill-category')!);
    fireEvent.click(byId('vocab-import-submit')!);

    await waitFor(() => {
      expect(byId('vocab-import-panel')).toBeNull();
    });
    expect(byId('vocab-category-15')?.textContent).toContain('Target');
    expect(byId('vocab-category-16')?.textContent).toContain('Target');
    expect(screen.getByText(/Imported 2 words into Target/)).toBeInTheDocument();
    const saved: any = await new Promise((resolve) => {
      // read persisted state once the write flushes
      setTimeout(async () => {
        const { kvGet } = await import('../lib/db');
        resolve(await kvGet('app-state-v1'));
      }, 30);
    });
    expect(saved.wordProgress['15'].status).toBe('known');
    expect(saved.wordProgress['15'].intervalDays).toBe(12);
    expect(saved.wordProgress['15'].reps).toBe(3);
    expect(saved.wordProgress['15'].categoryId).toBe(2);
  });

  it('shows a moved-only flash when fill category first moves existing words', async () => {
    await renderApp({
      route: '/vocab',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        categories: [
          { id: 1, name: 'Old', createdAt: '2026-01-01T00:00:00Z' },
          { id: 2, name: 'Target', createdAt: '2026-01-01T00:00:00Z' },
        ],
        wordProgress: {
          '15': { ...wordProgress(15, 'learning'), categoryId: 1 },
        },
      },
    });

    fireEvent.click(byId('vocab-import-toggle')!);
    fireEvent.change(byId('vocab-import-words')!, { target: { value: '猫' } });
    fireEvent.change(byId('vocab-import-category')!, { target: { value: '2' } });
    fireEvent.click(byId('vocab-import-fill-category')!);
    fireEvent.click(byId('vocab-import-submit')!);

    await waitFor(() => {
      expect(byId('vocab-import-panel')).toBeNull();
    });
    expect(screen.getByText('Moved 1 word into Target')).toBeInTheDocument();
    expect(byId('saved-count')?.textContent).toBe('1');
  });

  it('prefers a typed new category over the selected existing category', async () => {
    await renderApp({
      route: '/vocab',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        categories: [{ id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00Z' }],
      },
    });

    fireEvent.click(byId('vocab-import-toggle')!);
    fireEvent.change(byId('vocab-import-words')!, { target: { value: '猫' } });
    fireEvent.change(byId('vocab-import-category')!, { target: { value: '1' } });
    fireEvent.change(byId('vocab-import-new-category')!, { target: { value: 'Animals' } });
    fireEvent.click(byId('vocab-import-submit')!);

    await waitFor(() => {
      expect(byId('vocab-import-panel')).toBeNull();
    });
    expect(byId('vocab-category-15')?.textContent).toContain('Animals');
    expect(screen.getByText('Imported 1 word into Animals')).toBeInTheDocument();
  });

  it('renders large vocabularies incrementally and loads more on demand', async () => {
    const rows: Record<string, ReturnType<typeof wordProgress>> = {};
    for (let id = 1; id <= 24; id += 1) {
      rows[String(id)] = wordProgress(id, 'known');
    }

    await renderApp({
      route: '/vocab',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: { wordProgress: rows },
    });

    expect(byId('saved-count')?.textContent).toBe('24');
    expect(document.querySelectorAll('#vocab-list article').length).toBe(12);
    const loadMore = byId('vocab-load-more');
    expect(loadMore).not.toBeNull();
    expect(loadMore?.textContent).toContain('12 remaining');

    fireEvent.click(loadMore!);
    expect(document.querySelectorAll('#vocab-list article').length).toBe(24);
    expect(byId('vocab-load-more')).toBeNull();
  });

  it('shows the empty state and disabled review CTA when no words are saved', async () => {
    await renderApp({
      route: '/vocab',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });

    expect(byId('due-count')?.textContent).toBe('0');
    const cta = byId('start-review-link') as HTMLButtonElement;
    expect(cta.tagName).toBe('BUTTON');
    expect(cta.disabled).toBe(true);
    expect(byId('vocab-empty')?.textContent).toContain('No saved words yet');
    expect(document.querySelectorAll('#vocab-list article').length).toBe(0);
    expect(byId('tone-guess-link')).toBeNull();
    expect(byId('listening-game-link')).toBeNull();
    expect(byId('vocab-car-mode-link')).toBeNull();
    expect(byId('daily-challenge-link')).toBeNull();
    expect(byId('cloze-link')).toBeNull();
  });
});
