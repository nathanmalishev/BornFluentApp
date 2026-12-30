import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent } from '@testing-library/react';
import { defaultApiMock, renderApp, waitFor } from '../test/utils';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const byId = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
};

describe('CarModeHomePage', () => {
  it('shows Vocab and Stories choices and opens the stories car mode', async () => {
    await renderApp({ route: '/car-mode', signedIn: false });

    await waitFor(() => expect(byId('car-mode-home')).toBeInTheDocument());
    expect(byId('car-mode-home-title')).toHaveTextContent('Choose what to play');
    expect(byId('car-mode-home-back-link')).toHaveAttribute('href', '/');
    expect(byId('car-mode-vocab-link')).toHaveAttribute('href', '/car-mode/vocab');
    expect(byId('car-mode-stories-link')).toHaveAttribute('href', '/car-mode/stories');
    expect(byId('car-mode-vocab-link')).toHaveTextContent('Vocab');
    expect(byId('car-mode-stories-link')).toHaveTextContent('Stories');

    fireEvent.click(byId('car-mode-stories-link'));
    await waitFor(() => expect(byId('car-mode-page')).toBeInTheDocument());
    expect(byId('car-mode-title')).toHaveTextContent('Select stories');
    expect(byId('car-mode-home-link')).toHaveAttribute('href', '/car-mode');
  });

  it('opens the vocab car mode from the Vocab choice', async () => {
    await renderApp({
      route: '/car-mode',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        wordProgress: {
          '14': {
            dictionaryEntryId: 14,
            status: 'learning',
            dueAt: null,
            intervalDays: 0,
            easeFactor: 2.5,
            reps: 0,
            lapses: 0,
            knownStreak: 0,
            lastReviewedAt: null,
            categoryId: null,
            referenceSentenceId: null,
            updatedAt: '2026-01-01T00:00:00Z',
          },
        },
      },
    });

    await waitFor(() => expect(byId('car-mode-home')).toBeInTheDocument());
    fireEvent.click(byId('car-mode-vocab-link'));
    await waitFor(() => expect(byId('vocab-car-page')).toBeInTheDocument());
    expect(byId('vocab-car-title')).toHaveTextContent('Select words');
    expect(byId('vocab-car-word-14')).toBeInTheDocument();
  });

  it('keeps the car mode chooser under the Russian prefix', async () => {
    await renderApp({ route: '/ru/car-mode', signedIn: false, language: 'ru' });

    await waitFor(() => expect(byId('car-mode-home')).toBeInTheDocument());
    expect(byId('car-mode-home-back-link')).toHaveAttribute('href', '/ru');
    expect(byId('car-mode-vocab-link')).toHaveAttribute('href', '/ru/car-mode/vocab');
    expect(byId('car-mode-stories-link')).toHaveAttribute('href', '/ru/car-mode/stories');
  });
});
