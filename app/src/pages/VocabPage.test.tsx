import { describe, expect, it } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { defaultApiMock, renderApp, screen, waitFor } from '../test/utils';
import { LOCAL_TAG_ID_BASE } from '../lib/syncQueue';

const NEW_TAG_ID = String(LOCAL_TAG_ID_BASE);

// Shared test harness calls `indexedDB.deleteDatabase` while connections opened
// by earlier tests in this file remain open, which blocks fake-indexeddb.
// Every renderApp run overwrites the `app-state-v1` key, so no-op the delete.
(indexedDB as any).deleteDatabase = () => undefined;

const PAST = new Date(Date.now() - 60_000).toISOString();
const FUTURE = new Date(Date.now() + 86_400_000).toISOString();

function tag(id: number, name: string) {
  return { id, name, createdAt: '2026-01-01T00:00:00Z' };
}

function wordProgress(
  dictionaryEntryId: number,
  status: string,
  opts: {
    dueAt?: string | null;
    intervalDays?: number;
    reps?: number;
    tagIds?: number[];
    updatedAt?: string;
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
    tagIds: opts.tagIds ?? [],
    referenceSentenceId: null,
    updatedAt: opts.updatedAt ?? new Date().toISOString(),
  };
}

const byId = (id: string) => document.getElementById(id);

describe('VocabPage', () => {
  it('renders due count, stats, saved word cards, and tag chips from state', async () => {
    await renderApp({
      route: '/vocab',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        tags: [tag(1, 'Food'), tag(2, 'Travel')],
        wordProgress: {
          '14': wordProgress(14, 'needs_practice', {
            dueAt: PAST,
            tagIds: [1, 2],
          }),
          '13': wordProgress(13, 'learning', {
            dueAt: FUTURE,
            intervalDays: 1,
            reps: 1,
            tagIds: [1],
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
    expect(byId('vocab-manage-categories-link')).toBeNull();
    const tagsLink = byId('vocab-manage-tags-link') as HTMLAnchorElement;
    expect(tagsLink.getAttribute('href')).toBe('/vocab/tags');
    expect(tagsLink.textContent).toContain('Tags');

    const dueCard = byId('vocab-word-14');
    expect(dueCard).not.toBeNull();
    expect(dueCard?.textContent).toContain('苹果');
    expect(dueCard?.textContent).toContain('píngguǒ');
    expect(dueCard?.textContent).toContain('apple');
    expect(dueCard?.textContent).toContain('HSK 1');
    expect(dueCard?.textContent).toContain('Needs practice');
    expect(dueCard?.textContent).toContain('Due now');

    // Word cards show every attached tag chip.
    expect(byId('vocab-tags-14')?.textContent).toContain('Food');
    expect(byId('vocab-tags-14')?.textContent).toContain('Travel');
    expect(byId('vocab-tag-14-1')?.textContent).toContain('Food');
    expect(byId('vocab-tag-14-2')?.textContent).toContain('Travel');
    expect(byId('vocab-tag-13-1')?.textContent).toContain('Food');
    expect(byId('vocab-tag-13-2')).toBeNull();
    expect(byId('vocab-tags-6')).toBeNull();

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

    // Tag filter section: counts per tag from all saved rows.
    const filters = byId('vocab-tag-filters');
    expect(filters).not.toBeNull();
    expect(filters?.textContent).toContain('Filter by tags');
    expect(filters?.textContent).toContain('Select one or more tags to combine them.');
    expect(byId('vocab-tag-filter-all')?.textContent).toContain('3');
    expect(byId('vocab-tag-filter-1')?.textContent).toContain('Food');
    expect(byId('vocab-tag-filter-1')?.textContent).toContain('2');
    expect(byId('vocab-tag-filter-2')?.textContent).toContain('Travel');
    expect(byId('vocab-tag-filter-2')?.textContent).toContain('1');
    expect(byId('vocab-tag-filter-untagged')?.textContent).toContain('Untagged');
    expect(byId('vocab-tag-filter-untagged')?.textContent).toContain('1');

    expect(byId('vocab-page')?.textContent).not.toMatch(/categor/i);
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

    expect(byId('vocab-tag-filters')).toBeNull();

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

  it('filters by multiple tags with ANY / ALL matching and untagged scope', async () => {
    await renderApp({
      route: '/vocab',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        tags: [tag(1, 'Food'), tag(2, 'Travel'), tag(3, 'Empty')],
        wordProgress: {
          '14': wordProgress(14, 'needs_practice', { dueAt: PAST, tagIds: [1, 2] }),
          '13': wordProgress(13, 'learning', { dueAt: FUTURE, tagIds: [1] }),
          '15': wordProgress(15, 'known', { dueAt: null, tagIds: [2] }),
          '6': wordProgress(6, 'known', { dueAt: null }),
        },
      },
    });

    expect(byId('due-count')?.textContent).toBe('1');
    expect(byId('vocab-tag-filter-all')?.getAttribute('aria-pressed')).toBe('true');
    expect(byId('vocab-tag-match-toggle')).toBeNull();

    // Select Food: due + review links + word list scope to it.
    fireEvent.click(byId('vocab-tag-filter-1')!);
    expect(byId('vocab-tag-filter-1')?.getAttribute('aria-pressed')).toBe('true');
    expect(byId('vocab-tag-filter-all')?.getAttribute('aria-pressed')).toBe('false');
    expect(byId('due-count')?.textContent).toBe('1');
    expect(byId('start-review-link')?.getAttribute('href')).toBe('/vocab/review?tags=1');
    expect(byId('vocab-word-14')).not.toBeNull();
    expect(byId('vocab-word-13')).not.toBeNull();
    expect(byId('vocab-word-15')).toBeNull();
    expect(byId('vocab-word-6')).toBeNull();
    expect(byId('vocab-tag-match-toggle')).toBeNull();

    const reviewAll = byId('review-entire-tag-link') as HTMLAnchorElement;
    expect(reviewAll).not.toBeNull();
    expect(reviewAll.getAttribute('href')).toBe('/vocab/review?tags=1&all=true');
    expect(reviewAll.textContent).toContain('Review entire "Food"');
    expect(reviewAll.textContent).toContain('2 words');

    // Add Travel: ANY (union) is default and match toggle appears.
    fireEvent.click(byId('vocab-tag-filter-2')!);
    expect(byId('vocab-tag-filter-2')?.getAttribute('aria-pressed')).toBe('true');
    expect(byId('vocab-tag-match-toggle')).not.toBeNull();
    expect(byId('vocab-tag-match-any')?.getAttribute('aria-pressed')).toBe('true');
    expect(byId('vocab-tag-match-all')?.getAttribute('aria-pressed')).toBe('false');
    expect(byId('vocab-word-14')).not.toBeNull();
    expect(byId('vocab-word-13')).not.toBeNull();
    expect(byId('vocab-word-15')).not.toBeNull();
    expect(byId('vocab-word-6')).toBeNull();
    expect(byId('due-count')?.textContent).toBe('1');
    expect(byId('start-review-link')?.getAttribute('href')).toBe('/vocab/review?tags=1%2C2');
    expect(byId('review-entire-tag-link')?.getAttribute('href')).toBe(
      '/vocab/review?tags=1%2C2&all=true',
    );

    // Switch to ALL (intersection).
    fireEvent.click(byId('vocab-tag-match-all')!);
    expect(byId('vocab-tag-match-all')?.getAttribute('aria-pressed')).toBe('true');
    expect(byId('vocab-word-14')).not.toBeNull();
    expect(byId('vocab-word-13')).toBeNull();
    expect(byId('vocab-word-15')).toBeNull();
    expect(byId('vocab-word-6')).toBeNull();
    expect(byId('due-count')?.textContent).toBe('1');
    expect(byId('start-review-link')?.getAttribute('href')).toBe(
      '/vocab/review?tags=1%2C2&tag_match=all',
    );
    expect(byId('review-entire-tag-link')?.getAttribute('href')).toBe(
      '/vocab/review?tags=1%2C2&tag_match=all&all=true',
    );
    expect(byId('review-entire-tag-link')?.textContent).toContain('1 word');

    // Untagged clears selected tags and hides the match toggle.
    fireEvent.click(byId('vocab-tag-filter-untagged')!);
    expect(byId('vocab-tag-filter-untagged')?.getAttribute('aria-pressed')).toBe('true');
    expect(byId('vocab-tag-filter-1')?.getAttribute('aria-pressed')).toBe('false');
    expect(byId('vocab-tag-filter-2')?.getAttribute('aria-pressed')).toBe('false');
    expect(byId('vocab-tag-match-toggle')).toBeNull();
    expect(byId('vocab-word-6')).not.toBeNull();
    expect(byId('vocab-word-14')).toBeNull();
    expect(byId('vocab-word-13')).toBeNull();
    expect(byId('vocab-word-15')).toBeNull();
    expect(byId('due-count')?.textContent).toBe('0');
    expect(byId('review-entire-tag-link')?.getAttribute('href')).toBe(
      '/vocab/review?tags=untagged&all=true',
    );
    expect(byId('review-entire-tag-link')?.textContent).toContain('Review entire "Untagged"');

    // Selecting a tag clears untagged again.
    fireEvent.click(byId('vocab-tag-filter-1')!);
    expect(byId('vocab-tag-filter-untagged')?.getAttribute('aria-pressed')).toBe('false');
    expect(byId('vocab-tag-filter-1')?.getAttribute('aria-pressed')).toBe('true');
    expect(byId('vocab-word-14')).not.toBeNull();
    expect(byId('vocab-word-6')).toBeNull();

    // All clears everything.
    fireEvent.click(byId('vocab-tag-filter-all')!);
    expect(byId('vocab-tag-filter-all')?.getAttribute('aria-pressed')).toBe('true');
    expect(byId('vocab-tag-filter-1')?.getAttribute('aria-pressed')).toBe('false');
    expect(byId('due-count')?.textContent).toBe('1');
    expect(byId('start-review-link')?.getAttribute('href')).toBe('/vocab/review');
    expect(byId('review-entire-tag-link')).toBeNull();
    expect(byId('vocab-word-6')).not.toBeNull();
  });

  it('shows the review-entire scope link with tag scope counts and empty copy', async () => {
    await renderApp({
      route: '/vocab',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        tags: [tag(1, 'Food'), tag(2, 'Empty')],
        wordProgress: {
          '14': wordProgress(14, 'learning', { dueAt: null, tagIds: [1] }),
          '13': wordProgress(13, 'known', { dueAt: null, tagIds: [1] }),
          '6': wordProgress(6, 'needs_practice', { dueAt: PAST }),
        },
      },
    });

    expect(byId('review-entire-tag-link')).toBeNull();
    fireEvent.click(byId('vocab-tag-filter-1')!);

    expect(byId('due-count')?.textContent).toBe('0');
    expect((byId('start-review-link') as HTMLButtonElement).disabled).toBe(true);
    const reviewAll = byId('review-entire-tag-link') as HTMLAnchorElement;
    expect(reviewAll).not.toBeNull();
    expect(reviewAll.getAttribute('href')).toBe('/vocab/review?tags=1&all=true');
    expect(reviewAll.textContent).toContain('Review entire "Food"');
    expect(reviewAll.textContent).toContain('2 words');

    fireEvent.click(byId('vocab-tag-filter-1')!);
    fireEvent.click(byId('vocab-tag-filter-2')!);
    expect(byId('review-entire-tag-link')).toBeNull();
    expect(byId('review-entire-tag-empty')?.textContent).toContain('No words in "Empty"');
  });

  it('restores filters, tag editor, and import panel from the URL', async () => {
    await renderApp({
      route:
        '/vocab?filter=known&q=PING&tags=2,1,1,999&tag_match=all&edit_tags=14&import=1',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        tags: [tag(1, 'Food'), tag(2, 'Travel')],
        wordProgress: {
          '14': wordProgress(14, 'known', { dueAt: null, tagIds: [1, 2] }),
          '13': wordProgress(13, 'known', { dueAt: null, tagIds: [1] }),
        },
      },
    });

    expect(byId('vocab-filter-known')?.getAttribute('aria-pressed')).toBe('true');
    expect((byId('vocab-search') as HTMLInputElement).value).toBe('PING');
    expect(byId('vocab-tag-filter-1')?.getAttribute('aria-pressed')).toBe('true');
    expect(byId('vocab-tag-filter-2')?.getAttribute('aria-pressed')).toBe('true');
    expect(byId('vocab-tag-match-toggle')).not.toBeNull();
    expect(byId('vocab-tag-match-all')?.getAttribute('aria-pressed')).toBe('true');
    expect(byId('vocab-word-14')).not.toBeNull();
    expect(byId('vocab-word-13')).toBeNull();

    expect(byId('vocab-import-panel')).not.toBeNull();
    expect(byId('vocab-import-toggle')?.getAttribute('aria-expanded')).toBe('true');
    expect(byId('vocab-edit-tags-14')?.getAttribute('aria-expanded')).toBe('true');
    expect(byId('vocab-tag-editor-14')).not.toBeNull();
    expect(byId('vocab-tag-editor-13')).toBeNull();
  });

  it('updates the search filter while preserving tag scope and URL state', async () => {
    await renderApp({
      route: '/vocab?tags=1',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        tags: [tag(1, 'Food'), tag(2, 'Travel')],
        wordProgress: {
          '14': wordProgress(14, 'needs_practice', { dueAt: PAST, tagIds: [1, 2] }),
          '13': wordProgress(13, 'learning', { dueAt: PAST, tagIds: [1] }),
        },
      },
    });

    expect(byId('vocab-word-14')).not.toBeNull();
    expect(byId('vocab-word-13')).not.toBeNull();

    fireEvent.change(byId('vocab-search')!, { target: { value: '书' } });
    expect(byId('vocab-word-13')).not.toBeNull();
    expect(byId('vocab-word-14')).toBeNull();
    expect(byId('vocab-tag-filter-1')?.getAttribute('aria-pressed')).toBe('true');

    fireEvent.change(byId('vocab-search')!, { target: { value: '' } });
    expect(byId('vocab-word-14')).not.toBeNull();
    expect(byId('vocab-word-13')).not.toBeNull();

    // Explicit filter actions still push/update URL state normally.
    fireEvent.click(byId('vocab-tag-filter-1')!);
    expect(byId('vocab-word-14')).not.toBeNull();
    expect(byId('vocab-word-13')).not.toBeNull();
    fireEvent.click(byId('vocab-tag-filter-2')!);
    expect(byId('vocab-word-14')).not.toBeNull();
    expect(byId('vocab-word-13')).toBeNull();
    expect(byId('vocab-tag-filter-2')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('reads legacy category params and canonicalizes them into tag scope', async () => {
    await renderApp({
      route: '/vocab?category=1',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        tags: [tag(1, 'Food'), tag(2, 'Travel')],
        wordProgress: {
          '14': wordProgress(14, 'needs_practice', { dueAt: PAST, tagIds: [1] }),
          '13': wordProgress(13, 'learning', { dueAt: PAST, tagIds: [2] }),
        },
      },
    });

    expect(byId('vocab-tag-filter-1')?.getAttribute('aria-pressed')).toBe('true');
    expect(byId('vocab-word-14')).not.toBeNull();
    expect(byId('vocab-word-13')).toBeNull();
    expect(byId('due-count')?.textContent).toBe('1');
    expect(byId('start-review-link')?.getAttribute('href')).toBe('/vocab/review?tags=1');
    expect(byId('review-entire-tag-link')?.getAttribute('href')).toBe(
      '/vocab/review?tags=1&all=true',
    );

    await renderApp({
      route: '/vocab?category_filter=uncategorized',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        tags: [tag(1, 'Food')],
        wordProgress: {
          '14': wordProgress(14, 'needs_practice', { dueAt: PAST, tagIds: [1] }),
          '13': wordProgress(13, 'learning', { dueAt: PAST }),
        },
      },
    });

    expect(byId('vocab-tag-filter-untagged')?.getAttribute('aria-pressed')).toBe('true');
    expect(byId('vocab-tag-filter-1')?.getAttribute('aria-pressed')).toBe('false');
    expect(byId('vocab-word-13')).not.toBeNull();
    expect(byId('vocab-word-14')).toBeNull();
    expect(byId('start-review-link')?.getAttribute('href')).toBe('/vocab/review?tags=untagged');

    await renderApp({
      route: '/vocab?tags=1&tag_match=all&edit_tags=999',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        tags: [tag(1, 'Food')],
        wordProgress: {
          '14': wordProgress(14, 'needs_practice', { dueAt: PAST, tagIds: [1] }),
        },
      },
    });

    // tag_match is forced to any with a single tag, and invalid edit_tags is ignored.
    expect(byId('vocab-tag-match-toggle')).toBeNull();
    expect(byId('vocab-tag-editor-14')).toBeNull();
    expect(byId('vocab-tag-filter-1')?.getAttribute('aria-pressed')).toBe('true');
    expect(byId('start-review-link')?.getAttribute('href')).toBe('/vocab/review?tags=1');
  });

  it('toggles tags and creates new tags from the per-word editor', async () => {
    await renderApp({
      route: '/vocab',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        tags: [tag(1, 'Food'), tag(2, 'Travel')],
        wordProgress: {
          '14': wordProgress(14, 'needs_practice', { dueAt: PAST, tagIds: [1] }),
        },
      },
    });

    expect(byId('vocab-tag-editor-14')).toBeNull();
    expect(byId('vocab-edit-tags-14')?.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(byId('vocab-edit-tags-14')!);
    expect(byId('vocab-edit-tags-14')?.getAttribute('aria-expanded')).toBe('true');
    const editor = byId('vocab-tag-editor-14');
    expect(editor).not.toBeNull();
    expect(editor?.textContent).toContain('Tags for this word');
    expect(byId('vocab-tag-toggle-14-1')?.getAttribute('aria-pressed')).toBe('true');
    expect(byId('vocab-tag-toggle-14-2')?.getAttribute('aria-pressed')).toBe('false');

    // Toggle an existing tag off and on.
    fireEvent.click(byId('vocab-tag-toggle-14-2')!);
    expect(byId('vocab-tag-toggle-14-2')?.getAttribute('aria-pressed')).toBe('true');
    expect(byId('vocab-tag-14-2')?.textContent).toContain('Travel');
    expect(byId('vocab-tag-14-1')?.textContent).toContain('Food');

    fireEvent.click(byId('vocab-tag-toggle-14-1')!);
    expect(byId('vocab-tag-toggle-14-1')?.getAttribute('aria-pressed')).toBe('false');
    expect(byId('vocab-tag-14-1')).toBeNull();
    expect(byId('vocab-tags-14')?.textContent).toContain('Travel');

    fireEvent.click(byId('vocab-tag-toggle-14-2')!);
    expect(byId('vocab-tag-14-2')).toBeNull();
    expect(byId('vocab-tags-14')).toBeNull();

    // Create a new tag inline.
    const newTagInput = byId('vocab-new-tag-name-14') as HTMLInputElement;
    expect(newTagInput).not.toBeNull();
    expect(newTagInput.getAttribute('maxlength')).toBe('40');
    expect(byId('vocab-new-tag-form-14')).not.toBeNull();

    fireEvent.change(newTagInput, { target: { value: '   ' } });
    fireEvent.click(byId('vocab-new-tag-submit-14')!);
    expect(
      screen.getAllByText('Enter a tag name between 1 and 40 characters.').length,
    ).toBeGreaterThan(0);
    expect(byId(`vocab-tag-14-${NEW_TAG_ID}`)).toBeNull();

    fireEvent.change(newTagInput, { target: { value: 'a'.repeat(41) } });
    fireEvent.click(byId('vocab-new-tag-submit-14')!);
    expect(
      screen.getAllByText('Enter a tag name between 1 and 40 characters.').length,
    ).toBeGreaterThan(0);
    expect(byId(`vocab-tag-14-${NEW_TAG_ID}`)).toBeNull();

    fireEvent.change(newTagInput, { target: { value: '  Class 5  ' } });
    fireEvent.click(byId('vocab-new-tag-submit-14')!);
    expect(byId(`vocab-tag-14-${NEW_TAG_ID}`)?.textContent).toContain('Class 5');
    expect(byId(`vocab-tag-toggle-14-${NEW_TAG_ID}`)?.getAttribute('aria-pressed')).toBe('true');
    expect(
      screen.getAllByText('Added tag "Class 5" to this word.').length,
    ).toBeGreaterThan(0);
    expect((byId('vocab-new-tag-name-14') as HTMLInputElement).value).toBe('');

    // Creating the same tag again reports that it is already attached.
    fireEvent.change(byId('vocab-new-tag-name-14')!, { target: { value: 'class 5' } });
    fireEvent.click(byId('vocab-new-tag-submit-14')!);
    expect(
      screen.getAllByText('Tag "Class 5" is already on this word.').length,
    ).toBeGreaterThan(0);
    expect(byId(`vocab-tag-14-${NEW_TAG_ID}`)?.textContent).toContain('Class 5');

    // Filter by the newly created tag.
    expect(byId(`vocab-tag-filter-${NEW_TAG_ID}`)?.textContent).toContain('Class 5');

    fireEvent.click(byId('vocab-edit-tags-14')!);
    expect(byId('vocab-tag-editor-14')).toBeNull();
    expect(byId('vocab-edit-tags-14')?.getAttribute('aria-expanded')).toBe('false');
  });

  it('shows the empty tag editor message and creates the first tag', async () => {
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

    fireEvent.click(byId('vocab-edit-tags-14')!);
    expect(byId('vocab-tag-editor-14')?.textContent).toContain(
      'No tags yet. Create your first tag below.',
    );
    fireEvent.change(byId('vocab-new-tag-name-14')!, { target: { value: 'Class 5' } });
    fireEvent.click(byId('vocab-new-tag-submit-14')!);
    expect(byId(`vocab-tag-14-${NEW_TAG_ID}`)?.textContent).toContain('Class 5');
    expect(byId('vocab-tag-filters')).not.toBeNull();
    expect(byId(`vocab-tag-filter-${NEW_TAG_ID}`)?.textContent).toContain('Class 5');
  });

  it('imports words with existing and new tags and reports validation', async () => {
    await renderApp({
      route: '/vocab',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        tags: [tag(1, 'Food')],
      },
    });

    expect(byId('vocab-import-panel')).toBeNull();
    fireEvent.click(byId('vocab-import-toggle')!);
    expect(byId('vocab-import-panel')).not.toBeNull();
    expect(byId('vocab-import-toggle')?.getAttribute('aria-expanded')).toBe('true');

    const panel = byId('vocab-import-panel')!;
    expect(panel.textContent).toContain('Import words');
    expect(panel.textContent).toContain('choose zero or more tags');
    expect(panel.textContent).not.toMatch(/categor/i);
    expect(byId('vocab-import-tags')?.textContent).toContain('Tags');
    expect(byId('vocab-import-tag-1')).not.toBeNull();
    expect(byId('vocab-import-tag-label-1')?.textContent).toContain('Food');
    expect(byId('vocab-import-new-tags')).not.toBeNull();
    expect(panel.textContent).toContain(
      'Separate multiple new tag names with commas (max 40 characters each).',
    );
    expect(byId('vocab-import-add-existing')).not.toBeNull();
    expect(panel.textContent).toContain('Add these tags to words already saved');

    // Empty submission keeps the panel open and reports the error.
    fireEvent.change(byId('vocab-import-words')!, { target: { value: ' , ' } });
    fireEvent.click(byId('vocab-import-submit')!);
    expect(byId('vocab-import-panel')).not.toBeNull();
    expect(
      screen.getAllByText('Enter at least one Chinese word separated by commas.').length,
    ).toBeGreaterThan(0);
    expect(byId('vocab-import-error')?.textContent).toContain(
      'Enter at least one Chinese word separated by commas.',
    );

    // Import two fixture words with one existing tag and one new tag.
    fireEvent.change(byId('vocab-import-words')!, { target: { value: '猫, 狗, hello' } });
    fireEvent.change(byId('vocab-import-status')!, { target: { value: 'learning' } });
    fireEvent.click(byId('vocab-import-tag-label-1')!);
    expect((byId('vocab-import-tag-1') as HTMLInputElement).checked).toBe(true);
    fireEvent.change(byId('vocab-import-new-tags')!, { target: { value: 'Class 5' } });
    fireEvent.click(byId('vocab-import-submit')!);

    await waitFor(() => {
      expect(byId('vocab-import-panel')).toBeNull();
    });
    expect(byId('saved-count')?.textContent).toBe('2');
    expect(byId('vocab-word-15')?.textContent).toContain('猫');
    expect(byId('vocab-word-16')?.textContent).toContain('狗');
    expect(byId('vocab-tag-15-1')?.textContent).toContain('Food');
    expect(byId(`vocab-tag-15-${NEW_TAG_ID}`)?.textContent).toContain('Class 5');
    expect(byId('vocab-tag-16-1')?.textContent).toContain('Food');
    expect(byId(`vocab-tag-16-${NEW_TAG_ID}`)?.textContent).toContain('Class 5');
    expect(
      screen.getAllByText('Imported 2 words with tags: Food, Class 5 · skipped 1 invalid').length,
    ).toBeGreaterThan(0);

    // Filter controls now include the newly-created tag.
    expect(byId(`vocab-tag-filter-${NEW_TAG_ID}`)?.textContent).toContain('Class 5');
    expect(byId('vocab-page')?.textContent).not.toMatch(/categor/i);
  });

  it('adds tags to words already saved when add-to-existing is checked', async () => {
    await renderApp({
      route: '/vocab',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        tags: [tag(1, 'Food'), tag(2, 'Target')],
        wordProgress: {
          '15': {
            ...wordProgress(15, 'known', { dueAt: null, tagIds: [1] }),
            intervalDays: 12,
            reps: 3,
            updatedAt: '2020-01-01T00:00:00.000Z',
          },
        },
      },
    });

    fireEvent.click(byId('vocab-import-toggle')!);
    fireEvent.change(byId('vocab-import-words')!, { target: { value: '猫' } });
    fireEvent.click(byId('vocab-import-tag-2')!);
    fireEvent.click(byId('vocab-import-add-existing')!);
    fireEvent.click(byId('vocab-import-submit')!);

    await waitFor(() => {
      expect(byId('vocab-import-panel')).toBeNull();
    });
    expect(byId('saved-count')?.textContent).toBe('1');
    expect(screen.getAllByText('Added tags to 1 word: Target').length).toBeGreaterThan(0);
    expect(byId('vocab-tag-15-1')?.textContent).toContain('Food');
    expect(byId('vocab-tag-15-2')?.textContent).toContain('Target');
    expect(byId('vocab-word-15')?.textContent).toContain('Known');
  });

  it('shows the no-tags hint in import and validates invalid new tags', async () => {
    await renderApp({
      route: '/vocab',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });

    fireEvent.click(byId('vocab-import-toggle')!);
    expect(byId('vocab-import-tags')?.textContent).toContain(
      'No tags yet — create one below or on the Tags page.',
    );

    fireEvent.change(byId('vocab-import-words')!, { target: { value: '猫' } });
    fireEvent.change(byId('vocab-import-new-tags')!, { target: { value: 'a'.repeat(41) } });
    fireEvent.click(byId('vocab-import-submit')!);

    expect(byId('vocab-import-panel')).not.toBeNull();
    const message =
      'That tag is not available. Use owned tags or valid new names (1–40 characters).';
    expect(byId('vocab-import-error')?.textContent).toContain(message);
    expect(screen.getAllByText(message).length).toBeGreaterThan(0);
    expect(byId('saved-count')?.textContent).toBe('0');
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

  it('supports Russian-language copy, tags link, and review paths', async () => {
    await renderApp({
      route: '/ru/vocab',
      signedIn: true,
      language: 'ru',
      api: defaultApiMock({ signedIn: true }),
    });

    expect(byId('vocab-manage-tags-link')?.getAttribute('href')).toBe('/ru/vocab/tags');
    fireEvent.click(byId('vocab-import-toggle')!);
    expect(byId('vocab-import-panel')?.textContent).toContain(
      'Paste Russian words separated by commas and choose zero or more tags.',
    );
    expect(byId('vocab-import-panel')?.textContent).toContain('Russian words');
    fireEvent.change(byId('vocab-import-words')!, { target: { value: ' , ' } });
    fireEvent.click(byId('vocab-import-submit')!);
    expect(
      screen.getAllByText('Enter at least one Russian word separated by commas.').length,
    ).toBeGreaterThan(0);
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
    expect(byId('vocab-tag-filters')).toBeNull();
    expect(byId('tone-guess-link')).toBeNull();
    expect(byId('listening-game-link')).toBeNull();
    expect(byId('vocab-car-mode-link')).toBeNull();
    expect(byId('daily-challenge-link')).toBeNull();
    expect(byId('cloze-link')).toBeNull();
  });
});
