import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fireEvent } from '@testing-library/react';
import {
  defaultApiMock,
  renderApp,
  testEsCatalog,
  testEsStories,
  waitFor,
} from '../test/utils';

const byId = (id: string) => document.getElementById(id);
const realEsDictionary = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/content/es/dictionary.json'), 'utf8'),
);
const realEsForms = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/content/es/forms.json'), 'utf8'),
);

function esRender(route: string, opts: Record<string, any> = {}) {
  return renderApp({
    route,
    language: 'es',
    signedIn: true,
    api: defaultApiMock({ signedIn: true }),
    ...opts,
  });
}

function esCatalogWithAllLevels() {
  const base = testEsStories[0];
  const extra = [3, 4, 5, 6].map((level) => ({
    ...base,
    id: 100 + level,
    slug: `es${level}-1`,
    hskLevel: level,
    titleZh: `Nivel ${level}`,
    titleEn: `Level ${level}`,
  }));
  return {
    ...testEsCatalog,
    stories: [...testEsStories, ...extra],
  };
}

function esDueState() {
  const dueAt = new Date(Date.now() - 60_000).toISOString();
  const progress = (dictionaryEntryId: number) => ({
    dictionaryEntryId,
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
  });
  return {
    languages: {
      zh: {
        wordProgress: {},
        storyProgress: {},
        listeningMisses: {},
        customDictionaryEntries: [],
        activity: [],
      },
      es: {
        wordProgress: {
          '1': progress(1),
          '11': progress(11),
        },
        storyProgress: {},
        listeningMisses: {},
        customDictionaryEntries: [],
        activity: [],
      },
    },
  };
}

describe('Spanish UI parity (A)', () => {
  it('renders onboarding cards, language section and Spanish reading aid settings', async () => {
    await renderApp({ route: '/', freshInstall: true });
    expect(byId('welcome-language-zh')).toBeInTheDocument();
    expect(byId('welcome-language-ru')).toBeInTheDocument();
    expect(byId('welcome-language-es')).toBeInTheDocument();
    expect(byId('welcome-language-es')).toHaveTextContent('Español');
    expect(byId('welcome-language-es')).toHaveTextContent(
      'CEFR A1–C2 · Listening games, Spanish audio',
    );

    await esRender('/es/settings');
    await waitFor(() => expect(byId('settings-page')).toBeInTheDocument());
    expect(byId('settings-language-section')).toBeInTheDocument();
    expect(byId('settings-language-es')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('settings-language-zh')).toHaveAttribute('aria-pressed', 'false');
    expect(byId('settings-language-ru')).toHaveAttribute('aria-pressed', 'false');
    expect(byId('settings-language-es')).toHaveTextContent('Español');
    expect(byId('settings-language-es')).toHaveTextContent(
      'CEFR A1–C2 · Listening games, Spanish audio',
    );
    expect(byId('settings-rules-link')).toHaveAttribute('href', '/es/rules');
    expect(byId('settings-rules-link')).toHaveTextContent('Spanish rules');
    expect(byId('settings-rules-link')).toHaveTextContent(
      'Pronunciation, gender, verbs and spelling traps.',
    );

    expect(byId('pinyin-mode-label')).toHaveTextContent('Stress marks mode');
    expect(byId('pinyin-mode-off')).toHaveTextContent('No stress marks');
    expect(byId('pinyin-mode-full')).toHaveTextContent('Always shown');
    expect(byId('settings-page')).toHaveTextContent(
      'How Spanish text and translations appear in the reader.',
    );
    expect(byId('settings-page')).toHaveTextContent(
      'Show stress marks above words as you read.',
    );
    expect(byId('tone-colors-input')).toBeNull();
    expect(byId('script-simplified')).toBeNull();

    expect(byId('offline-section')).toHaveTextContent('flashcards and games');
    expect(byId('offline-section')).toHaveTextContent(
      'Extra offline downloads for number audio and community stories.',
    );
    expect(byId('nav-practice')).toBeNull();
    expect(byId('nav-vocab')).toHaveAttribute('href', '/es/vocab');
  });

  it('renders Spanish library greeting, CEFR filters, search copy and hides tone guesser', async () => {
    await esRender('/es', { esCatalog: esCatalogWithAllLevels() });
    await waitFor(() => expect(byId('library-page')).toBeInTheDocument());

    expect(byId('library-greeting')?.textContent).toBe('Hola, demo');
    expect(byId('library-header')).toHaveTextContent('Stories');
    expect(byId('library-header')).not.toHaveTextContent('读故事');
    expect(byId('library-search-input')).toHaveAttribute(
      'placeholder',
      'Search English, stress marks, or Spanish words…',
    );
    expect(byId('library-search-hint')).toHaveTextContent(
      'Find stories by meaning, stress marks, or Spanish words — ranked by how often the word appears.',
    );
    expect(byId('hsk-filters')).toHaveAttribute('aria-label', 'Filter by level');
    expect(byId('filter-hsk-1')).toHaveTextContent('A1');
    expect(byId('filter-hsk-2')).toHaveTextContent('A2');
    expect(byId('filter-hsk-3')).toHaveTextContent('B1');
    expect(byId('filter-hsk-6')).toHaveTextContent('C2');
    expect(byId('filter-hsk-7')).toBeNull();

    expect(byId('library-category-library')).toHaveTextContent(
      'CEFR A1–C2 graded stories',
    );
    expect(byId('library-category-library')).not.toHaveTextContent('HSK');
    expect(byId('library-more-link')).toHaveAttribute('href', '/es/more');
    expect(byId('library-car-mode-link')).toHaveAttribute('href', '/es/car-mode');
    expect(byId('library-tone-guess-link')).toBeNull();
    expect(byId('story-card-1')?.textContent).toContain('A1');
    expect(byId('story-card-1')?.textContent).not.toContain('HSK');
    expect(byId('site-footer')).toHaveTextContent('Spanish graded reader');
  });

  it('uses neutral empty-state copy on Spanish library filters', async () => {
    await esRender('/es');
    await waitFor(() => expect(byId('library-page')).toBeInTheDocument());
    fireEvent.change(byId('library-search-input')!, {
      target: { value: 'zzzzqqq' },
    });
    await waitFor(() => expect(byId('library-empty')).toBeInTheDocument());
    expect(byId('library-empty')).toHaveTextContent(
      'Try another level, category, or search term.',
    );
    expect(byId('library-empty')).not.toHaveTextContent('HSK');
  });

  it('renders Spanish vocab import copy, imports words, and shows CEFR badges without Pleco', async () => {
    await esRender('/es/vocab');
    await waitFor(() => expect(byId('vocab-page')).toBeInTheDocument());
    expect(byId('vocab-search')).toHaveAttribute(
      'placeholder',
      'Spanish, stress marks, or English',
    );

    fireEvent.click(byId('vocab-import-toggle')!);
    expect(byId('vocab-import-panel')).toHaveTextContent(
      'Paste Spanish words separated by commas and choose zero or more tags.',
    );
    expect(byId('vocab-import-panel')).toHaveTextContent('Spanish words');
    expect(byId('vocab-import-words')).toHaveAttribute(
      'placeholder',
      'hola, madre, casa',
    );

    // Empty input error uses Spanish copy.
    fireEvent.change(byId('vocab-import-words')!, { target: { value: '123' } });
    fireEvent.click(byId('vocab-import-submit')!);
    await waitFor(() =>
      expect(byId('vocab-import-error')).toHaveTextContent(
        'Enter at least one Spanish word separated by commas.',
      ),
    );

    // Invalid token (too long) error uses Spanish copy.
    fireEvent.change(byId('vocab-import-words')!, {
      target: { value: 'supercalifragilisticoexpialidoso' },
    });
    fireEvent.click(byId('vocab-import-submit')!);
    await waitFor(() =>
      expect(byId('vocab-import-error')).toHaveTextContent(
        'No words were imported. Make sure each entry contains Spanish letters.',
      ),
    );

    // Import real Spanish words.
    fireEvent.change(byId('vocab-import-words')!, {
      target: { value: 'hola, casa' },
    });
    fireEvent.click(byId('vocab-import-submit')!);
    await waitFor(() => expect(byId('vocab-word-1')).toBeInTheDocument());
    expect(byId('vocab-word-1')).toHaveTextContent('A1');
    expect(byId('vocab-word-1')).toHaveTextContent('hóla');
    expect(byId('vocab-word-1')).not.toHaveTextContent('HSK');
    expect(byId('vocab-pleco-1')).toBeNull();
    expect(byId('vocab-word-3')).toBeInTheDocument();
  });

  it('resolves a capitalized Spanish form to its dictionary headword on import', async () => {
    await esRender('/es/vocab', {
      esDictionary: realEsDictionary,
      esForms: realEsForms,
    });
    await waitFor(() => expect(byId('vocab-page')).toBeInTheDocument());
    fireEvent.click(byId('vocab-import-toggle')!);
    fireEvent.change(byId('vocab-import-words')!, { target: { value: 'Como' } });
    fireEvent.click(byId('vocab-import-submit')!);
    await waitFor(() => expect(byId('vocab-word-27')).toBeInTheDocument());
    expect(byId('vocab-word-27')).toHaveTextContent('cómo');
    expect(byId('vocab-word-26')).toBeNull();
    expect(byId('vocab-word-10000001')).toBeNull();
  });

  it('renders Spanish reader stress reading, CEFR word sheet, and reading settings', async () => {
    await esRender('/es/stories/1');
    await waitFor(() => expect(byId('reader-page')).toBeInTheDocument());

    const token = document.querySelector('[data-token-id]') as HTMLElement;
    expect(token).toBeTruthy();
    expect(token).toHaveAttribute('data-surface', 'Hola');
    expect(token).not.toHaveAttribute('data-tone');
    const unaToken = document.querySelector('[data-surface="una"]') as HTMLElement;
    expect(unaToken).toBeTruthy();
    expect(unaToken).not.toHaveAttribute('data-tone');
    const tokenKey = token.getAttribute('data-token-id');
    const reading = byId(`token-${tokenKey}-pinyin`);
    expect(reading).toBeTruthy();
    expect(reading).toHaveTextContent('Hóla');
    expect(byId('reader-page')).toHaveAttribute('data-tone-colors', 'false');

    fireEvent.click(token);
    await waitFor(() => expect(byId('word-sheet')).toBeInTheDocument());
    expect(byId('word-sheet-hsk')?.textContent).toBe('A1');
    expect(byId('word-sheet-pinyin')).toHaveTextContent('Hóla');
    expect(byId('word-sheet-surface')).toHaveTextContent('Hola');
    expect(byId('word-sheet-pleco')).toBeNull();
    expect(byId('word-sheet')).not.toHaveTextContent('HSK');

    fireEvent.click(byId('word-sheet-close')!);
    fireEvent.click(byId('reader-settings-button')!);
    await waitFor(() =>
      expect(byId('reader-settings-sheet')).toBeInTheDocument(),
    );
    const sheet = byId('reader-settings-sheet')!;
    expect(sheet).toHaveTextContent('Stress marks');
    expect(sheet).not.toHaveTextContent('Pinyin');
    expect(byId('tone-colors-toggle')).toBeNull();
    expect(byId('pinyin-mode-off')).toBeInTheDocument();
    expect(byId('pinyin-mode-smart')).toBeInTheDocument();
    expect(byId('pinyin-mode-full')).toBeInTheDocument();

    fireEvent.click(byId('pinyin-mode-off')!);
    await waitFor(() =>
      expect(byId('reader-settings-sheet')).toHaveTextContent('No stress marks'),
    );

    fireEvent.click(byId('pinyin-mode-full')!);
    await waitFor(() =>
      expect(byId('reader-settings-sheet')).toHaveTextContent(
        'Full stress marks',
      ),
    );
  });

  it('renders Spanish flashcards with CEFR labels, stress reading and no Pleco', async () => {
    await esRender('/es/vocab/review', { state: esDueState() });
    await waitFor(() => expect(byId('flashcard')).toBeInTheDocument());

    const card = byId('flashcard')!;
    expect(card.textContent).toMatch(/A1|C2/);
    expect(card.textContent).not.toContain('HSK');
    expect(card).not.toHaveTextContent('hóla');

    fireEvent.click(byId('show-answer-button')!);
    await waitFor(() =>
      expect(byId('flashcard-pinyin')).toBeInTheDocument(),
    );
    const reading = byId('flashcard-pinyin')!.textContent;
    expect(['hóla', 'fáro']).toContain(reading);
    expect(byId('flashcard-pleco')).toBeNull();
  });

  it('shows Spanish CEFR labels on vocab car mode without HSK wording', async () => {
    await esRender('/es/car-mode/vocab', { state: esDueState() });
    await waitFor(() => expect(byId('vocab-car-page')).toBeInTheDocument());
    expect(byId('vocab-car-word-1')).toHaveTextContent('A1');
    expect(byId('vocab-car-word-1')).not.toHaveTextContent('HSK');
    expect(byId('vocab-car-word-11')).toHaveTextContent('C2');
  });

  it('gates Chinese-only routes for Spanish with Spanish flash copy', async () => {
    await esRender('/es/vocab/tone-guess');
    await waitFor(() => expect(byId('library-page')).toBeInTheDocument());
    expect(byId('flash-group')).toHaveTextContent(
      'This feature is not available for Spanish yet.',
    );

    await esRender('/es/practice/setup');
    await waitFor(() => expect(byId('library-page')).toBeInTheDocument());
    expect(byId('flash-group')).toHaveTextContent(
      'Pronunciation practice is not available for Spanish yet.',
    );
  });
});
