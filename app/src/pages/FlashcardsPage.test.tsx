import { describe, expect, it } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { defaultApiMock, renderApp, screen, waitFor } from '../test/utils';

// Shared test harness calls `indexedDB.deleteDatabase` while connections opened
// by earlier tests in this file remain open, which blocks fake-indexeddb.
// Every renderApp run overwrites the `app-state-v1` key, so no-op the delete.
(indexedDB as any).deleteDatabase = () => undefined;

import { kvGet } from '../lib/db';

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
const hanzi = () => byId('flashcard-hanzi')?.textContent?.trim() ?? '';

describe('FlashcardsPage', () => {
  it('shows a due card, reveals it, applies a rating, and shows the completed summary', async () => {
    await renderApp({
      route: '/vocab/review',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        wordProgress: {
          '14': wordProgress(14, 'needs_practice', { dueAt: PAST }),
        },
      },
    });

    expect(byId('flashcards-page')).not.toBeNull();
    expect(byId('flashcard')).not.toBeNull();
    expect(hanzi()).toBe('苹果');
    expect(byId('flashcard')?.textContent).toContain('HSK 1');
    expect(byId('flashcard')?.textContent).toContain('Needs practice');
    expect(byId('flashcard-progress')?.textContent).toBe('Reviewed 0 of 1');
    expect(byId('flashcard-remaining')?.textContent).toBe('1 remaining');
    expect(byId('show-answer-button')).not.toBeNull();
    expect(byId('rate-good')).toBeNull();
    expect(byId('flashcard-pinyin')).toBeNull();
    expect(byId('flashcard-pleco')).toBeNull();

    fireEvent.click(byId('show-answer-button')!);

    await waitFor(() => {
      expect(byId('flashcard-pinyin')?.textContent).toBe('píngguǒ');
    });
    const pleco = byId('flashcard-pleco');
    expect(pleco?.tagName).toBe('A');
    expect(pleco?.getAttribute('href')).toContain(
      'plecoapi://x-callback-url/df?hw=%E8%8B%B9%E6%9E%9C&py=p%C3%ADnggu%C7%92&sec=dict',
    );
    expect(byId('flashcard')?.textContent).toContain('apple');
    expect(byId('rate-again')?.textContent).toContain('Again');
    expect(byId('rate-again')?.textContent).toContain('10m');
    expect(byId('rate-hard')?.textContent).toContain('12h');
    expect(byId('rate-good')?.textContent).toContain('1d');
    expect(byId('rate-easy')?.textContent).toContain('4d');
    expect(byId('show-answer-button')).toBeNull();

    fireEvent.click(byId('rate-good')!);

    await waitFor(() => {
      expect(byId('flashcard-summary')).not.toBeNull();
    });
    expect(byId('flashcard')).toBeNull();
    expect(byId('summary-good-count')?.textContent).toBe('1');
    expect(byId('summary-again-count')?.textContent).toBe('0');
    expect(byId('summary-hard-count')?.textContent).toBe('0');
    expect(byId('summary-easy-count')?.textContent).toBe('0');
    expect(byId('flashcards-summary-back-link')?.getAttribute('href')).toBe('/vocab');

    await waitFor(async () => {
      const saved: any = await kvGet('app-state-v1');
      const row = saved?.wordProgress?.['14'];
      expect(row).toBeTruthy();
      expect(row.status).toBe('learning');
      expect(row.reps).toBe(1);
      expect(row.intervalDays).toBe(1);
      expect(row.easeFactor).toBe(2.5);
      expect(Date.parse(row.dueAt)).toBeGreaterThan(Date.now());
    });
  });

  it('requeues Again cards within the session and finishes after Good ratings', async () => {
    await renderApp({
      route: '/vocab/review',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        wordProgress: {
          '14': wordProgress(14, 'needs_practice', { dueAt: PAST }),
          '13': wordProgress(13, 'learning', { dueAt: PAST }),
        },
      },
    });

    expect(byId('flashcard')).not.toBeNull();
    const firstHanzi = hanzi();
    expect(['苹果', '书']).toContain(firstHanzi);

    fireEvent.click(byId('show-answer-button')!);
    fireEvent.click(byId('rate-again')!);

    await waitFor(() => {
      expect(hanzi()).not.toBe(firstHanzi);
    });
    expect(byId('flashcard-summary')).toBeNull();
    expect(byId('flashcard-progress')?.textContent).toBe('Reviewed 1 of 2');
    expect(byId('flashcard-remaining')?.textContent).toBe('2 remaining');
    expect(byId('show-answer-button')).not.toBeNull();

    fireEvent.click(byId('show-answer-button')!);
    fireEvent.click(byId('rate-good')!);

    await waitFor(() => {
      expect(byId('flashcard-progress')?.textContent).toBe('Reviewed 2 of 2');
    });
    expect(byId('flashcard-remaining')?.textContent).toBe('1 remaining');
    expect(hanzi()).toBe(firstHanzi);
    expect(byId('flashcard-summary')).toBeNull();

    fireEvent.click(byId('show-answer-button')!);
    fireEvent.click(byId('rate-good')!);

    await waitFor(() => {
      expect(byId('flashcard-summary')).not.toBeNull();
    });
    expect(byId('summary-good-count')?.textContent).toBe('2');
    expect(byId('summary-again-count')?.textContent).toBe('1');
    expect(byId('flashcard')).toBeNull();
  });

  it('shows the full reference sentence without truncating it after reveal', async () => {
    await renderApp({
      route: '/vocab/review',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        wordProgress: {
          '14': { ...wordProgress(14, 'needs_practice', { dueAt: PAST }), referenceSentenceId: 101001 },
        },
      },
    });

    fireEvent.click(byId('show-answer-button')!);
    await waitFor(() => {
      expect(byId('flashcard-sentence-text')?.textContent).toBe('你好，我是学生。');
    });
    const sentence = byId('flashcard-sentence-text')!;
    expect(sentence.className).not.toContain('truncate');
    expect(sentence.className).toContain('whitespace-normal');
    expect(sentence.className).toContain('break-words');
  });

  it('reviews all words in a category when all=true, ignoring due dates and status', async () => {
    await renderApp({
      route: '/vocab/review?category=1&all=true',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        categories: [{ id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00Z' }],
        wordProgress: {
          '14': wordProgress(14, 'needs_practice', { dueAt: PAST, categoryId: 1 }),
          '13': wordProgress(13, 'learning', { dueAt: FUTURE, categoryId: 1 }),
          '6': wordProgress(6, 'known', { dueAt: null, categoryId: 1 }),
          '15': wordProgress(15, 'saved', { dueAt: null, categoryId: 1 }),
          '20': wordProgress(20, 'needs_practice', { dueAt: PAST, categoryId: null }),
        },
      },
    });

    expect(byId('flashcard-all-words-label')?.textContent).toContain('All words');
    expect(byId('flashcard-progress')?.textContent).toBe('Reviewed 0 of 4');
    expect(byId('flashcard-remaining')?.textContent).toBe('4 remaining');

    fireEvent.click(byId('show-answer-button')!);
    fireEvent.click(byId('rate-good')!);
    await waitFor(() => {
      expect(byId('flashcard-progress')?.textContent).toBe('Reviewed 1 of 4');
    });
    expect(byId('flashcard-remaining')?.textContent).toBe('3 remaining');
  });

  it('can switch from reviewing all words in a category to due-only cards', async () => {
    await renderApp({
      route: '/vocab/review?category=1&all=true',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        categories: [{ id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00Z' }],
        wordProgress: {
          '14': wordProgress(14, 'needs_practice', { dueAt: PAST, categoryId: 1 }),
          '13': wordProgress(13, 'learning', { dueAt: FUTURE, categoryId: 1 }),
          '6': wordProgress(6, 'known', { dueAt: null, categoryId: 1 }),
          '15': wordProgress(15, 'saved', { dueAt: null, categoryId: 1 }),
          '20': wordProgress(20, 'needs_practice', { dueAt: PAST, categoryId: null }),
        },
      },
    });

    expect(byId('flashcard-all-words-label')?.textContent).toContain('All words');
    expect(byId('flashcard-progress')?.textContent).toBe('Reviewed 0 of 4');
    expect(byId('flashcard-review-due-only')).not.toBeNull();

    fireEvent.click(byId('flashcard-review-due-only')!);
    await waitFor(() => {
      expect(byId('flashcard-all-words-label')).toBeNull();
    });
    expect(byId('flashcard-progress')?.textContent).toBe('Reviewed 0 of 1');
  });

  it('shows the empty state when no words are due', async () => {
    await renderApp({
      route: '/vocab/review',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        wordProgress: {
          '13': wordProgress(13, 'learning', { dueAt: FUTURE }),
          '14': wordProgress(14, 'known', { dueAt: null }),
        },
      },
    });

    expect(byId('flashcard-empty')).not.toBeNull();
    expect(byId('flashcard-empty')?.textContent).toContain('No words due');
    expect(byId('flashcards-empty-back-link')?.getAttribute('href')).toBe('/vocab');
    expect(byId('flashcard')).toBeNull();
  });

  it('switches study mode chips, updates settings, and restores the saved mode', async () => {
    const { unmount } = await renderApp({
      route: '/vocab/review',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        settings: { flashcardMode: 'read' },
        wordProgress: {
          '14': wordProgress(14, 'needs_practice', { dueAt: PAST }),
        },
      },
    });

    expect(byId('flashcard-mode-read')?.getAttribute('aria-pressed')).toBe('true');
    expect(byId('flashcard-mode-listen')?.getAttribute('aria-pressed')).toBe('false');
    expect(hanzi()).toBe('苹果');
    expect(byId('flashcard-play-audio')).toBeNull();

    fireEvent.click(byId('flashcard-mode-listen')!);

    await waitFor(() => {
      expect(byId('flashcard-mode-listen')?.getAttribute('aria-pressed')).toBe('true');
    });
    expect(byId('flashcard-mode-read')?.getAttribute('aria-pressed')).toBe('false');
    expect(byId('flashcard-hanzi')).toBeNull();
    expect(byId('flashcard-play-audio')).not.toBeNull();
    expect(byId('flashcard-study')?.getAttribute('data-mode')).toBe('listen');
    expect(byId('flashcard-study')?.getAttribute('data-text')).toBe('苹果');
    await waitFor(async () => {
      const saved: any = await kvGet('app-state-v1');
      expect(saved?.settings?.flashcardMode).toBe('listen');
    });

    fireEvent.click(byId('flashcard-mode-both')!);
    await waitFor(() => {
      expect(byId('flashcard-mode-both')?.getAttribute('aria-pressed')).toBe('true');
    });
    expect(byId('flashcard-study')?.getAttribute('data-mode')).toBe('both');
    expect(hanzi()).toBe('苹果');
    expect(byId('flashcard-play-audio')).not.toBeNull();

    unmount();

    await renderApp({
      route: '/vocab/review',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        settings: { flashcardMode: 'listen' },
        wordProgress: {
          '14': wordProgress(14, 'needs_practice', { dueAt: PAST }),
        },
      },
    });

    await waitFor(() => {
      expect(byId('flashcard-mode-listen')?.getAttribute('aria-pressed')).toBe('true');
    });
    expect(byId('flashcard-hanzi')).toBeNull();
    expect(byId('flashcard-play-audio')).not.toBeNull();
  });

  it('filters by HSK level and category, and exposes deck settings in the mobile sheet', async () => {
    await renderApp({
      route: '/vocab/review',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        categories: [
          { id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00Z' },
          { id: 2, name: 'Travel', createdAt: '2026-01-01T00:00:00Z' },
        ],
        wordProgress: {
          '14': wordProgress(14, 'needs_practice', { dueAt: PAST, categoryId: 1 }),
          '20': wordProgress(20, 'needs_practice', { dueAt: PAST, categoryId: 1 }),
          '13': wordProgress(13, 'needs_practice', { dueAt: PAST, categoryId: null }),
        },
      },
    });

    expect(byId('flashcard-filters')).not.toBeNull();
    const select = byId('flashcard-category-select') as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual([
      'All categories (3)',
      'Uncategorized (1)',
      'Food (2)',
      'Travel (0)',
    ]);
    expect(byId('flashcard-level-all')?.textContent).toContain('3');
    expect(byId('flashcard-level-1')?.textContent).toContain('HSK 1');
    expect(byId('flashcard-level-2')?.textContent).toContain('HSK 2');

    fireEvent.click(byId('flashcard-level-2')!);
    await waitFor(() => {
      expect(byId('flashcard-progress')?.textContent).toBe('Reviewed 0 of 1');
    });
    expect(hanzi()).toBe('中国');
    expect(byId('flashcard-level-2')?.getAttribute('aria-pressed')).toBe('true');
    expect(byId('flashcard-level-all')?.getAttribute('aria-pressed')).toBe('false');
    expect(byId('flashcard-level-label')?.textContent).toContain('HSK 2');
    expect(byId('flashcard-filter-reset')).not.toBeNull();

    fireEvent.change(select, { target: { value: '1' } });
    await waitFor(() => {
      expect(byId('flashcard-category-label')?.textContent).toContain('Food');
    });
    expect(byId('flashcard-level-label')?.textContent).toContain('HSK 2');
    expect(byId('flashcard-progress')?.textContent).toBe('Reviewed 0 of 1');
    expect(hanzi()).toBe('中国');

    fireEvent.click(byId('flashcard-filter-reset')!);
    await waitFor(() => {
      expect(byId('flashcard-progress')?.textContent).toBe('Reviewed 0 of 3');
    });
    expect(byId('flashcard-category-label')).toBeNull();
    expect(byId('flashcard-level-label')).toBeNull();
    expect(byId('flashcard-level-all')?.getAttribute('aria-pressed')).toBe('true');

    // Mobile deck settings sheet.
    expect(byId('flashcard-settings-modal')).toBeNull();
    fireEvent.click(byId('flashcard-mobile-settings-button')!);
    expect(byId('flashcard-settings-modal')).not.toBeNull();
    expect(byId('flashcard-settings-title')?.textContent).toBe('Deck settings');
    expect(byId('flashcard-mobile-level-filters')).not.toBeNull();
    expect(byId('flashcard-mobile-mode-listen')).not.toBeNull();

    fireEvent.click(byId('flashcard-mobile-mode-listen')!);
    await waitFor(() => {
      expect(byId('flashcard-mobile-mode-listen')?.getAttribute('aria-pressed')).toBe('true');
    });
    expect(byId('flashcard-mode-listen')?.getAttribute('aria-pressed')).toBe('true');
    expect(byId('flashcard-settings-modal')).not.toBeNull();

    expect(byId('flashcard-mobile-category-menu')).toBeNull();
    fireEvent.click(byId('flashcard-mobile-category-button')!);
    expect(byId('flashcard-mobile-category-menu')).not.toBeNull();
    expect(byId('flashcard-mobile-category-option-1')).not.toBeNull();
    fireEvent.click(byId('flashcard-mobile-category-option-1')!);
    await waitFor(() => {
      expect(byId('flashcard-category-label')?.textContent).toContain('Food');
    });
    expect(byId('flashcard-mobile-category-menu')).toBeNull();
    expect(byId('flashcard-settings-modal')).not.toBeNull();
    expect(byId('flashcard-progress')?.textContent).toBe('Reviewed 0 of 2');
    expect(byId('flashcard-mobile-filter-reset')).not.toBeNull();

    fireEvent.click(byId('flashcard-settings-done')!);
    expect(byId('flashcard-settings-modal')).toBeNull();
  });
});
