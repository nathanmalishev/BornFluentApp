import { describe, expect, it } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { defaultApiMock, renderApp, screen, waitFor } from '../test/utils';
import { kvGet } from '../lib/db';

// Shared test harness calls `indexedDB.deleteDatabase` while connections opened
// by earlier tests remain open, which blocks fake-indexeddb.
(indexedDB as any).deleteDatabase = () => undefined;

const PAST = new Date(Date.now() - 60_000).toISOString();

function wordProgress(
  dictionaryEntryId: number,
  status: string,
  opts: { referenceSentenceId?: number | null } = {},
) {
  return {
    dictionaryEntryId,
    status,
    dueAt: PAST,
    intervalDays: 0,
    easeFactor: 2.5,
    reps: 0,
    lapses: 0,
    knownStreak: 0,
    lastReviewedAt: null,
    categoryId: null,
    referenceSentenceId: opts.referenceSentenceId ?? null,
    updatedAt: new Date().toISOString(),
  };
}

const byId = (id: string) => document.getElementById(id);

describe('Simplified/Traditional display preference', () => {
  it('persists the setting from Settings and survives reload', async () => {
    await renderApp({ route: '/settings', signedIn: true, api: defaultApiMock({ signedIn: true }) });

    expect(byId('script-simplified')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('script-traditional')).toHaveAttribute('aria-pressed', 'false');
    expect(byId('settings-form')?.textContent).toContain('changes the display only');

    fireEvent.click(byId('script-traditional')!);

    expect(byId('script-traditional')).toHaveAttribute('aria-pressed', 'true');
    let persistedSettings: any = null;
    await waitFor(async () => {
      const state: any = await kvGet('app-state-v1');
      expect(state?.settings?.script).toBe('traditional');
      persistedSettings = state.settings;
    });

    // Simulated reload with the persisted settings.
    await renderApp({
      route: '/settings',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: { settings: persistedSettings },
    });
    expect(byId('script-traditional')).toHaveAttribute('aria-pressed', 'true');
  });

  it('changes reader token surfaces and word sheet display while keeping canonical Pleco input', async () => {
    await renderApp({
      route: '/stories/1',
      signedIn: true,
      state: { settings: { script: 'traditional' } },
    });

    const token = await screen.findByRole('button', { name: '學習' });
    expect(token).toHaveAttribute('data-surface', '學習');
    expect(token).toHaveAttribute('data-entry-id', '6');

    fireEvent.click(token);
    expect(byId('word-sheet-surface')?.textContent).toContain('學習');
    const pleco = byId('word-sheet-pleco');
    expect(pleco?.getAttribute('href')).toContain(encodeURIComponent('学习'));
    expect(pleco?.getAttribute('href')).toContain(encodeURIComponent('xuéxí'));
  });

  it('changes vocab cards, flashcard text, and reference sentences', async () => {
    await renderApp({
      route: '/vocab',
      signedIn: true,
      state: {
        settings: { script: 'traditional' },
        wordProgress: { '6': wordProgress(6, 'learning') },
      },
    });

    const card = byId('vocab-word-6');
    expect(card?.textContent).toContain('學習');
    expect(card?.textContent).not.toContain('学习');
    const pleco = byId('vocab-pleco-6');
    expect(pleco?.getAttribute('href')).toContain(encodeURIComponent('学习'));

    await renderApp({
      route: '/vocab/review',
      signedIn: true,
      state: {
        settings: { script: 'traditional' },
        wordProgress: {
          '6': wordProgress(6, 'learning', { referenceSentenceId: 101002 }),
        },
      },
    });

    expect(byId('flashcard-hanzi')?.textContent?.trim()).toBe('學習');
    fireEvent.click(byId('show-answer-button')!);
    await waitFor(() => expect(byId('flashcard-pinyin')?.textContent).toBe('xuéxí'));
    expect(byId('flashcard-sentence-text')?.textContent).toContain('我喜歡學習。');
    expect(byId('flashcard-pleco')?.getAttribute('href')).toContain(encodeURIComponent('学习'));
  });
});
