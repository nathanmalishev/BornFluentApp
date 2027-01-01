import { describe, expect, it } from 'vitest';
import { fireEvent } from '@testing-library/react';
import {
  defaultApiMock,
  renderApp,
  screen,
  testDictionary,
  testCatalog,
  testRuCatalog,
  testRuDictionary,
  testRuDictionaryFile,
  testRuForms,
  waitFor,
} from '../test/utils';

const byId = (id: string) => document.getElementById(id);

function ruRender(route: string, opts: Record<string, any> = {}) {
  return renderApp({
    route,
    signedIn: true,
    catalog: testCatalog,
    dictionary: { schemaVersion: 1, entries: testDictionary },
    ruCatalog: testRuCatalog,
    ruDictionary: testRuDictionaryFile,
    ruForms: testRuForms,
    api: defaultApiMock({ signedIn: true }),
    ...opts,
  });
}

describe('Russian UI parity', () => {
  it('renders onboarding cards, language section and Russian reading aid settings', async () => {
    await renderApp({ route: '/', freshInstall: true });
    expect(byId('welcome-language-zh')).toBeInTheDocument();
    expect(byId('welcome-language-ru')).toBeInTheDocument();

    await ruRender('/ru/settings');
    await waitFor(() => expect(byId('settings-page')).toBeInTheDocument());
    expect(byId('settings-language-section')).toBeInTheDocument();
    expect(byId('settings-language-zh')).toHaveAttribute('aria-pressed', 'false');
    expect(byId('settings-language-ru')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('settings-language-ru')).toHaveTextContent('Русский');
    expect(byId('settings-language-ru')).toHaveTextContent('CEFR A1–C2 · Stress marks, Russian audio');
    expect(byId('pinyin-mode-label')).toHaveTextContent('Stress marks mode');
    expect(byId('pinyin-mode-off')).toHaveTextContent('No stress marks');
    expect(byId('tone-colors-input')).toBeNull();
    expect(byId('script-simplified')).toBeNull();
    expect(byId('offline-section')).not.toHaveTextContent('number audio');
    expect(byId('pack-list')).not.toHaveTextContent('number audio');
    expect(byId('offline-section')).toHaveTextContent('community stories');
    expect(byId('nav-practice')).toBeNull();
    expect(byId('nav-vocab')).toHaveAttribute('href', '/ru/vocab');

    fireEvent.click(byId('settings-language-zh')!);
    await waitFor(() => expect(byId('pinyin-mode-label')).toHaveTextContent('Pinyin mode'));
    expect(byId('nav-vocab')).toHaveAttribute('href', '/vocab');
    expect(byId('tone-colors-input')).toBeInTheDocument();
  });

  it('renders Russian library greeting, CEFR filters, search copy and hides games', async () => {
    await ruRender('/ru');
    await waitFor(() => expect(byId('library-page')).toBeInTheDocument());
    expect(byId('library-greeting')?.textContent).toBe('Привет, demo');
    expect(byId('library-search-input')).toHaveAttribute(
      'placeholder',
      'Search English, stress marks, or Russian words…',
    );
    expect(byId('hsk-filters')).toBeInTheDocument();
    expect(byId('filter-hsk-1')).toHaveTextContent('A1');
    expect(byId('filter-hsk-6')).toHaveTextContent('C2');
    expect(byId('library-more-link')).toHaveAttribute('href', '/ru/more');
    expect(byId('library-car-mode-link')).toHaveAttribute('href', '/ru/car-mode');
    expect(byId('library-tone-guess-link')).toBeNull();
    expect(byId('library-listening-game-link')).toBeNull();
    expect(byId('library-cloze-link')).toBeNull();
    expect(byId('story-card-1')?.textContent).toContain('A1');
    expect(byId('story-card-1')?.textContent).not.toContain('HSK');
    expect(byId('site-footer')).toHaveTextContent('Russian graded reader');

    await ruRender('/ru/more');
    await waitFor(() => expect(byId('more-page')).toBeInTheDocument());
    expect(byId('more-cloze-link')).toHaveAttribute('href', '/ru/vocab/cloze');
    expect(byId('more-tone-guess-link')).toBeNull();
    expect(byId('more-listening-game-link')).toBeNull();
    expect(byId('more-number-listen-link')).toBeNull();
    expect(byId('more-number-spot-link')).toBeNull();
    expect(byId('more-practice-link')).toBeNull();
  });

  it('renders Russian reader word sheet with A1 badge and stress reading settings', async () => {
    await ruRender('/ru/stories/1');
    await waitFor(() => expect(byId('reader-page')).toBeInTheDocument());
    const token = document.querySelector('[data-token-id]') as HTMLElement;
    expect(token).toBeTruthy();
    fireEvent.click(token);
    await waitFor(() => expect(byId('word-sheet')).toBeInTheDocument());
    expect(byId('word-sheet-hsk')?.textContent).toBe('A1');
    expect(byId('word-sheet-pleco')).toBeNull();
    fireEvent.click(byId('word-sheet-close')!);
    fireEvent.click(byId('reader-settings-button')!);
    await waitFor(() => expect(byId('reader-settings-sheet')).toBeInTheDocument());
    expect(byId('reader-settings-sheet')).toHaveTextContent('Stress marks');
    expect(byId('tone-colors-toggle')).toBeNull();
    expect(byId('pinyin-mode-off')).toBeInTheDocument();
  });

  it('gates Chinese-only Russian routes and shows the reference flash copy', async () => {
    await ruRender('/ru/vocab/tone-guess');
    await waitFor(() => expect(byId('library-page')).toBeInTheDocument());
    expect(byId('flash-group')).toHaveTextContent(
      'This feature is not available for Russian yet.',
    );

    await ruRender('/ru/practice/setup');
    await waitFor(() => expect(byId('library-page')).toBeInTheDocument());
    expect(byId('flash-group')).toHaveTextContent(
      'Pronunciation practice is not available for Russian yet.',
    );

    await ruRender('/ru/vocab/listen/numbers');
    await waitFor(() => expect(byId('library-page')).toBeInTheDocument());
    expect(byId('flash-group')).toHaveTextContent(
      'Number games are not available for Russian yet.',
    );
  });

  it('shows Russian vocab import copy and Cloze CEFR setup', async () => {
    await ruRender('/ru/vocab');
    await waitFor(() => expect(byId('vocab-page')).toBeInTheDocument());
    expect(byId('tone-guess-link')).toBeNull();
    expect(byId('listening-game-link')).toBeNull();
    expect(byId('vocab-car-mode-link')).toBeNull();
    expect(byId('daily-challenge-link')).toBeNull();
    expect(byId('cloze-link')).toBeNull();
    expect(byId('vocab-search')).toHaveAttribute(
      'placeholder',
      'Cyrillic, stress marks, or English',
    );
    fireEvent.click(byId('vocab-import-toggle')!);
    expect(byId('vocab-import-panel')).toBeInTheDocument();
    expect(byId('vocab-import-panel')).toHaveTextContent(
      'Paste Russian words separated by commas and choose zero or more tags.',
    );
    expect(byId('vocab-import-words')).toHaveAttribute('placeholder', 'мама, папа, книга');

    await ruRender('/ru/vocab/cloze');
    await waitFor(() => expect(byId('cloze-setup')).toBeInTheDocument());
    expect(byId('cloze-level-1')).toHaveTextContent('A1');
    expect(byId('cloze-level-6')).toHaveTextContent('C2');
    expect(byId('cloze-level-7')).toBeNull();
    expect(byId('cloze-setup')).toHaveTextContent('CEFR level');
  });

  it('keeps Russian review, progress, and car links under /ru using CEFR labels', async () => {
    const dueAt = new Date(Date.now() - 60_000).toISOString();
    const ruProgress = {
      dictionaryEntryId: 2,
      status: 'learning',
      dueAt,
      intervalDays: 0,
      easeFactor: 2.5,
      reps: 0,
      lapses: 0,
      knownStreak: 0,
      lastReviewedAt: null,
      categoryId: null,
      referenceSentenceId: null,
      updatedAt: new Date().toISOString(),
    };
    const ruState = {
      languages: {
        zh: {
          wordProgress: {},
          storyProgress: {},
          listeningMisses: {},
          customDictionaryEntries: [],
          activity: [],
        },
        ru: {
          wordProgress: { '2': ruProgress },
          storyProgress: {},
          listeningMisses: {},
          customDictionaryEntries: [],
          activity: [],
        },
      },
    };

    await ruRender('/ru/vocab', { state: ruState });
    await waitFor(() => expect(byId('vocab-page')).toBeInTheDocument());
    expect(byId('start-review-link')).toHaveAttribute('href', '/ru/vocab/review');
    expect(byId('vocab-word-2')?.textContent).toContain('A1');

    await ruRender('/ru/progress', { state: ruState });
    await waitFor(() => expect(byId('progress-page')).toBeInTheDocument());
    expect(byId('progress-recap-next-link')).toHaveAttribute(
      'href',
      '/ru/vocab/review',
    );
    expect(byId('progress-listening-avg')).toBeNull();
    expect(byId('progress-tone-avg')).toBeNull();
    expect(byId('progress-practice-avg')).toBeNull();

    await ruRender('/ru/car-mode/vocab', { state: ruState });
    await waitFor(() => expect(byId('vocab-car-page')).toBeInTheDocument());
    expect(byId('vocab-car-word-2')?.textContent).toContain('A1');
    expect(byId('vocab-car-word-2')?.textContent).not.toContain('HSK');
  });

  it('keeps Chinese screens unchanged', async () => {
    await renderApp({ route: '/', signedIn: true, api: defaultApiMock({ signedIn: true }) });
    await waitFor(() => expect(byId('library-page')).toBeInTheDocument());
    expect(byId('library-greeting')?.textContent).toBe('你好，demo');
    expect(byId('library-search-input')).toHaveAttribute(
      'placeholder',
      'Search English, pinyin, or Chinese characters…',
    );
    expect(byId('filter-hsk-1')).toHaveTextContent('HSK 1');
    expect(byId('nav-practice')).toBeInTheDocument();
    expect(byId('library-more-link')).toHaveAttribute('href', '/more');
    expect(byId('library-tone-guess-link')).toBeInTheDocument();
    expect(byId('site-footer')).toHaveTextContent('Mandarin graded reader');
  });
});
