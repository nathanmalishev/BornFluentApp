import { describe, expect, it } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { defaultApiMock, renderApp, screen, waitFor } from '../test/utils';
import { kvGet } from '../lib/db';

(indexedDB as any).deleteDatabase = () => undefined;

const byId = (id: string) => document.getElementById(id);

function wordProgress(dictionaryEntryId: number, categoryId: number | null) {
  return {
    dictionaryEntryId,
    status: 'learning',
    dueAt: new Date(Date.now() - 60_000).toISOString(),
    intervalDays: 0,
    easeFactor: 2.5,
    reps: 0,
    lapses: 0,
    knownStreak: 0,
    lastReviewedAt: null,
    categoryId,
    referenceSentenceId: null,
    updatedAt: new Date().toISOString(),
  };
}

describe('CategoriesPage', () => {
  it('renders the empty state, form, and back link', async () => {
    await renderApp({
      route: '/vocab/categories',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });

    expect(byId('categories-page')).not.toBeNull();
    expect(byId('categories-back-link')?.getAttribute('href')).toBe('/vocab');
    expect(byId('category-new-form')).not.toBeNull();
    expect(byId('categories-empty')).not.toBeNull();
    expect(byId('categories-count')?.textContent).toBe('0');
    expect(byId('categories-list')).toBeNull();
  });

  it('creates a category and rejects blank/duplicate names', async () => {
    await renderApp({
      route: '/vocab/categories',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        categories: [{ id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00Z' }],
      },
    });

    fireEvent.change(byId('category-new-name')!, { target: { value: '   ' } });
    fireEvent.click(byId('category-create-submit')!);
    expect(byId('category-new-error')?.textContent).toContain("can't be blank");
    expect(byId('categories-count')?.textContent).toBe('1');

    fireEvent.change(byId('category-new-name')!, { target: { value: 'food' } });
    fireEvent.click(byId('category-create-submit')!);
    expect(byId('category-new-error')?.textContent).toContain('has already been taken');
    expect(byId('categories-count')?.textContent).toBe('1');

    fireEvent.change(byId('category-new-name')!, { target: { value: '  Lesson 1  ' } });
    fireEvent.click(byId('category-create-submit')!);
    await waitFor(() => {
      expect(byId('categories-count')?.textContent).toBe('2');
    });
    expect(byId('category-new-name')).toHaveValue('');
    expect(document.querySelector('#categories-list')?.textContent).toContain('Lesson 1');
    expect(screen.getByText('Created "Lesson 1".')).toBeInTheDocument();
  });

  it('shows the number of words in each category', async () => {
    await renderApp({
      route: '/vocab/categories',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        categories: [
          { id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00Z' },
          { id: 2, name: 'Empty', createdAt: '2026-01-01T00:00:00Z' },
        ],
        wordProgress: {
          '14': wordProgress(14, 1),
          '15': wordProgress(15, 1),
          '16': wordProgress(16, null),
        },
      },
    });

    expect(byId('category-word-count-1')?.textContent).toBe('2 words');
    expect(byId('category-word-count-2')?.textContent).toBe('No words');
  });

  it('renames a category, validates duplicates, and restores edit mode from the URL', async () => {
    await renderApp({
      route: '/vocab/categories?edit=1',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        categories: [
          { id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00Z' },
          { id: 2, name: 'Travel', createdAt: '2026-01-01T00:00:00Z' },
        ],
      },
    });

    expect(byId('category-edit-form-1')).not.toBeNull();
    expect(byId('category-edit-name-1')).toHaveValue('Food');

    fireEvent.change(byId('category-edit-name-1')!, { target: { value: 'Travel' } });
    fireEvent.click(byId('category-save-1')!);
    expect(byId('category-edit-error-1')?.textContent).toContain('has already been taken');
    expect(byId('category-edit-form-1')).not.toBeNull();

    fireEvent.change(byId('category-edit-name-1')!, { target: { value: '  Meals  ' } });
    fireEvent.click(byId('category-save-1')!);
    await waitFor(() => {
      expect(byId('category-edit-form-1')).toBeNull();
    });
    expect(byId('category-name-1')?.textContent).toBe('Meals');
    expect(screen.getByText('Renamed category to "Meals".')).toBeInTheDocument();
  });

  it('cancels an edit', async () => {
    await renderApp({
      route: '/vocab/categories?edit=1',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        categories: [{ id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00Z' }],
      },
    });
    fireEvent.click(byId('category-cancel-1')!);
    await waitFor(() => {
      expect(byId('category-edit-form-1')).toBeNull();
    });
    expect(byId('category-name-1')?.textContent).toBe('Food');
  });

  it('removes a category and leaves its words uncategorized', async () => {
    await renderApp({
      route: '/vocab/categories',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        categories: [{ id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00Z' }],
        wordProgress: {
          '14': wordProgress(14, 1),
          '15': wordProgress(15, 1),
        },
      },
    });

    fireEvent.click(byId('category-delete-1')!);
    await waitFor(() => {
      expect(byId('categories-empty')).not.toBeNull();
    });
    expect(byId('categories-count')?.textContent).toBe('0');
    expect(screen.getByText('Removed "Food". Its words are now uncategorized.')).toBeInTheDocument();

    await waitFor(async () => {
      const saved: any = await kvGet('app-state-v1');
      expect(saved.categories).toEqual([]);
      expect(saved.wordProgress['14'].categoryId).toBeNull();
      expect(saved.wordProgress['15'].categoryId).toBeNull();
    });
  });
});
