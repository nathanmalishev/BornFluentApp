import { describe, expect, it } from 'vitest';
import { fireEvent, within } from '@testing-library/react';
import { defaultApiMock, renderApp, screen, waitFor } from '../test/utils';
import { kvGet } from '../lib/db';

(indexedDB as any).deleteDatabase = () => undefined;

const byId = (id: string) => document.getElementById(id);

function wordProgress(
  dictionaryEntryId: number,
  tagIds: number[],
  overrides: Record<string, unknown> = {},
) {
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
    tagIds,
    referenceSentenceId: null,
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('TagsPage', () => {
  it('renders the empty state, form, summary, and back link', async () => {
    await renderApp({
      route: '/vocab/tags',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });

    expect(byId('tags-page')).not.toBeNull();
    expect(byId('tags-back-link')?.getAttribute('href')).toBe('/vocab');
    expect(byId('tag-new-panel')).not.toBeNull();
    expect(byId('tag-new-form')).not.toBeNull();
    const newName = byId('tag-new-name') as HTMLInputElement;
    expect(newName).not.toBeNull();
    expect(newName.getAttribute('placeholder')).toBe('e.g. Class 5 or Teacher Mary');
    expect(newName.getAttribute('maxlength')).toBe('40');
    expect(newName.getAttribute('autocomplete')).toBe('off');
    expect(byId('tag-create-submit')?.textContent).toContain('Create');

    const summary = byId('tags-summary')!;
    expect(summary).not.toBeNull();
    expect(within(summary).getByText('Tags')).toBeInTheDocument();
    expect(within(summary).getByText('Tagged words')).toBeInTheDocument();
    expect(summary.textContent?.replace(/\s+/g, '')).toContain('0/0');

    expect(byId('tags-count')?.textContent).toBe('0');
    expect(byId('tags-empty')).not.toBeNull();
    expect(byId('tags-list')).toBeNull();
  });

  it('creates a tag and rejects blank, too-long, and duplicate names', async () => {
    await renderApp({
      route: '/vocab/tags',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        tags: [{ id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00Z' }],
      },
    });

    fireEvent.change(byId('tag-new-name')!, { target: { value: '   ' } });
    fireEvent.click(byId('tag-create-submit')!);
    expect(byId('tag-new-error')?.textContent).toContain(
      'Enter a tag name between 1 and 40 characters.',
    );
    expect(byId('tags-count')?.textContent).toBe('1');

    fireEvent.change(byId('tag-new-name')!, { target: { value: 'a'.repeat(41) } });
    fireEvent.click(byId('tag-create-submit')!);
    expect(byId('tag-new-error')?.textContent).toContain(
      'Enter a tag name between 1 and 40 characters.',
    );
    expect(byId('tags-count')?.textContent).toBe('1');

    fireEvent.change(byId('tag-new-name')!, { target: { value: 'food' } });
    fireEvent.click(byId('tag-create-submit')!);
    expect(byId('tag-new-error')?.textContent).toContain(
      'You already have a tag with that name.',
    );
    expect(byId('tags-count')?.textContent).toBe('1');

    fireEvent.change(byId('tag-new-name')!, { target: { value: '  Lesson 1  ' } });
    fireEvent.click(byId('tag-create-submit')!);
    await waitFor(() => {
      expect(byId('tags-count')?.textContent).toBe('2');
    });
    expect(byId('tag-new-name')).toHaveValue('');
    expect(document.querySelector('#tags-list')?.textContent).toContain('Lesson 1');
    expect(screen.getByText('Created tag "Lesson 1".')).toBeInTheDocument();
  });

  it('shows per-tag word/due counts and tagged-words summary', async () => {
    const future = new Date(Date.now() + 60_000).toISOString();
    await renderApp({
      route: '/vocab/tags',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        tags: [
          { id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00Z' },
          { id: 2, name: 'Class 5', createdAt: '2026-01-01T00:00:00Z' },
          { id: 3, name: 'Empty', createdAt: '2026-01-01T00:00:00Z' },
          { id: 4, name: 'Future', createdAt: '2026-01-01T00:00:00Z' },
        ],
        wordProgress: {
          '14': wordProgress(14, [1, 2]),
          '15': wordProgress(15, [1]),
          '16': wordProgress(16, [], { dueAt: future }),
          '17': wordProgress(17, [1], { status: 'new', dueAt: null }),
          '18': wordProgress(18, [2, 4], { dueAt: future }),
        },
      },
    });

    expect(byId('tag-word-count-1')?.textContent).toBe('2 words');
    expect(byId('tag-due-count-1')?.textContent).toBe('2 due');
    expect(byId('tag-word-count-2')?.textContent).toBe('2 words');
    expect(byId('tag-due-count-2')?.textContent).toBe('1 due');
    expect(byId('tag-word-count-3')?.textContent).toBe('No words');
    expect(byId('tag-due-count-3')?.textContent).toBe('Nothing due');
    expect(byId('tag-word-count-4')?.textContent).toBe('1 word');
    expect(byId('tag-due-count-4')?.textContent).toBe('Nothing due');

    const summary = byId('tags-summary')!;
    expect(summary.textContent?.replace(/\s+/g, '')).toContain('3/4');
  });

  it('renames a tag, validates duplicates, and restores edit mode from the URL', async () => {
    await renderApp({
      route: '/vocab/tags?edit=1',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        tags: [
          { id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00Z' },
          { id: 2, name: 'Travel', createdAt: '2026-01-01T00:00:00Z' },
        ],
      },
    });

    expect(byId('tag-edit-form-1')).not.toBeNull();
    expect(byId('tag-edit-name-1')).toHaveValue('Food');

    fireEvent.change(byId('tag-edit-name-1')!, { target: { value: 'Travel' } });
    fireEvent.click(byId('tag-save-1')!);
    expect(byId('tag-edit-error-1')?.textContent).toContain(
      'You already have a tag with that name.',
    );
    expect(byId('tag-edit-form-1')).not.toBeNull();

    fireEvent.change(byId('tag-edit-name-1')!, { target: { value: 'a'.repeat(41) } });
    fireEvent.click(byId('tag-save-1')!);
    expect(byId('tag-edit-error-1')?.textContent).toContain(
      'Enter a tag name between 1 and 40 characters.',
    );

    fireEvent.change(byId('tag-edit-name-1')!, { target: { value: '  Meals  ' } });
    fireEvent.click(byId('tag-save-1')!);
    await waitFor(() => {
      expect(byId('tag-edit-form-1')).toBeNull();
    });
    expect(byId('tag-name-1')?.textContent).toBe('Meals');
    expect(screen.getByText('Renamed tag to "Meals".')).toBeInTheDocument();
  });

  it('opens edit mode from the Rename button and cancels an edit', async () => {
    await renderApp({
      route: '/vocab/tags',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        tags: [{ id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00Z' }],
      },
    });
    fireEvent.click(byId('tag-edit-1')!);
    await waitFor(() => {
      expect(byId('tag-edit-form-1')).not.toBeNull();
    });
    expect(byId('tag-edit-name-1')).toHaveValue('Food');
    fireEvent.click(byId('tag-cancel-1')!);
    await waitFor(() => {
      expect(byId('tag-edit-form-1')).toBeNull();
    });
    expect(byId('tag-name-1')?.textContent).toBe('Food');
  });

  it('removes a tag, keeps other tags, and untags words with no remaining tags', async () => {
    await renderApp({
      route: '/vocab/tags',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        tags: [
          { id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00Z' },
          { id: 2, name: 'Class 5', createdAt: '2026-01-01T00:00:00Z' },
        ],
        wordProgress: {
          '14': wordProgress(14, [1, 2]),
          '15': wordProgress(15, [1]),
        },
      },
    });

    fireEvent.click(byId('tag-delete-1')!);
    await waitFor(() => {
      expect(byId('tag-row-1')).toBeNull();
    });
    expect(byId('tags-count')?.textContent).toBe('1');
    expect(document.querySelector('#tags-summary')?.textContent?.replace(/\s+/g, '')).toContain(
      '1/2',
    );
    expect(screen.getByText('Removed "Food". Its words keep their other tags.')).toBeInTheDocument();

    await waitFor(async () => {
      const saved: any = await kvGet('app-state-v1');
      expect(saved.tags.map((tag: any) => tag.id)).toEqual([2]);
      expect(saved.wordProgress['14'].tagIds).toEqual([2]);
      expect(saved.wordProgress['15'].tagIds).toEqual([]);
    });
  });

  it('removes a tag while editing and canonicalizes invalid or missing edit ids', async () => {
    await renderApp({
      route: '/vocab/tags?edit=1',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        tags: [{ id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00Z' }],
      },
    });
    fireEvent.click(byId('tag-delete-1')!);
    await waitFor(() => {
      expect(byId('tags-empty')).not.toBeNull();
    });
    expect(byId('tag-edit-form-1')).toBeNull();
    expect(byId('tag-row-1')).toBeNull();

    await renderApp({
      route: '/vocab/tags?edit=999',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        tags: [{ id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00Z' }],
      },
    });
    await waitFor(() => {
      expect(byId('tag-edit-form-1')).toBeNull();
    });
    expect(byId('tag-name-1')?.textContent).toBe('Food');

    await renderApp({
      route: '/vocab/tags?edit=abc',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        tags: [{ id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00Z' }],
      },
    });
    await waitFor(() => {
      expect(byId('tag-edit-form-1')).toBeNull();
    });
    expect(byId('tag-name-1')?.textContent).toBe('Food');
  });

  it('redirects legacy /vocab/categories to /vocab/tags preserving query params', async () => {
    await renderApp({
      route: '/vocab/categories?edit=1',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        tags: [{ id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00Z' }],
      },
    });

    expect(byId('tags-page')).not.toBeNull();
    await waitFor(() => {
      expect(byId('tag-edit-form-1')).not.toBeNull();
    });
    expect(byId('tag-edit-name-1')).toHaveValue('Food');

    await renderApp({
      route: '/vocab/categories',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    expect(byId('tags-page')).not.toBeNull();
    expect(byId('tags-empty')).not.toBeNull();
  });

  it('supports language-prefixed tags and legacy routes', async () => {
    await renderApp({
      route: '/ru/vocab/tags',
      signedIn: true,
      language: 'ru',
      api: defaultApiMock({ signedIn: true }),
    });
    expect(byId('tags-page')).not.toBeNull();
    expect(byId('tags-back-link')?.getAttribute('href')).toBe('/ru/vocab');

    await renderApp({
      route: '/ru/vocab/categories',
      signedIn: true,
      language: 'ru',
      api: defaultApiMock({ signedIn: true }),
    });
    expect(byId('tags-page')).not.toBeNull();
    expect(byId('tags-back-link')?.getAttribute('href')).toBe('/ru/vocab');

    await renderApp({
      route: '/zh/vocab/tags',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    expect(byId('tags-page')).not.toBeNull();
    expect(byId('tags-back-link')?.getAttribute('href')).toBe('/vocab');
  });
});
