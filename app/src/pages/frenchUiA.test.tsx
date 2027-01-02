import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fireEvent } from '@testing-library/react';
import {
  defaultApiMock,
  renderApp,
  testFrCatalog,
  testFrStories,
  waitFor,
} from '../test/utils';

const byId = (id: string) => document.getElementById(id);
const realFrDictionary = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/content/fr/dictionary.json'), 'utf8'),
);
const realFrForms = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/content/fr/forms.json'), 'utf8'),
);

function frRender(route: string, opts: Record<string, any> = {}) {
  return renderApp({
    route,
    language: 'fr',
    signedIn: true,
    api: defaultApiMock({ signedIn: true }),
    ...opts,
  });
}

function frCatalogWithAllLevels() {
  const base = testFrStories[0];
  const extra = [3, 4, 5, 6].map((level) => ({
    ...base,
    id: 100 + level,
    slug: `fr${level}-1`,
    hskLevel: level,
    titleZh: `Niveau ${level}`,
    titleEn: `Level ${level}`,
  }));
  return {
    ...testFrCatalog,
    stories: [...testFrStories, ...extra],
  };
}

function frDueState() {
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
    tagIds: [],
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
      fr: {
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

describe('French UI parity (A)', () => {
  it('renders onboarding cards, language section and hides French reading aid settings', async () => {
    await renderApp({ route: '/', freshInstall: true });
    expect(byId('welcome-language-zh')).toBeInTheDocument();
    expect(byId('welcome-language-ru')).toBeInTheDocument();
    expect(byId('welcome-language-es')).toBeInTheDocument();
    expect(byId('welcome-language-fr')).toBeInTheDocument();
    expect(byId('welcome-language-fr')).toHaveTextContent('Français');
    expect(byId('welcome-language-fr')).toHaveTextContent('FRENCH');
    expect(byId('welcome-language-fr')).toHaveTextContent(
      'CEFR A1–C2 · Listening games, French audio',
    );

    await frRender('/fr/settings');
    await waitFor(() => expect(byId('settings-page')).toBeInTheDocument());
    expect(byId('settings-language-section')).toBeInTheDocument();
    expect(byId('settings-language-fr')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('settings-language-zh')).toHaveAttribute('aria-pressed', 'false');
    expect(byId('settings-language-ru')).toHaveAttribute('aria-pressed', 'false');
    expect(byId('settings-language-es')).toHaveAttribute('aria-pressed', 'false');
    expect(byId('settings-language-fr')).toHaveTextContent('Français');
    expect(byId('settings-language-fr')).toHaveTextContent(
      'CEFR A1–C2 · Listening games, French audio',
    );
    expect(byId('settings-rules-link')).toHaveAttribute('href', '/fr/rules');
    expect(byId('settings-rules-link')).toHaveTextContent('French rules');
    expect(byId('settings-rules-link')).toHaveTextContent(
      'Pronunciation, gender, verbs and spelling traps.',
    );

    // French has no reading aid control (no stress marks / pinyin).
    expect(byId('pinyin-mode-label')).toBeNull();
    expect(byId('pinyin-mode-off')).toBeNull();
    expect(byId('tone-colors-input')).toBeNull();
    expect(byId('script-simplified')).toBeNull();
    expect(byId('show-english-input')).toBeInTheDocument();
    expect(byId('settings-page')).toHaveTextContent(
      'How French text and translations appear in the reader.',
    );
    expect(byId('settings-page')).not.toHaveTextContent('stress marks');

    expect(byId('offline-section')).toHaveTextContent('flashcards and games');
    expect(byId('offline-section')).toHaveTextContent(
      'Extra offline downloads for number audio and community stories.',
    );
    expect(byId('nav-practice')).toBeNull();
    expect(byId('nav-vocab')).toHaveAttribute('href', '/fr/vocab');
  });

  it('renders French library greeting, CEFR filters, search copy and hides tone guesser', async () => {
    await frRender('/fr', { frCatalog: frCatalogWithAllLevels() });
    await waitFor(() => expect(byId('library-page')).toBeInTheDocument());

    expect(byId('library-greeting')?.textContent).toBe('Bonjour, demo');
    expect(byId('library-header')).toHaveTextContent('Stories');
    expect(byId('library-search-input')).toHaveAttribute(
      'placeholder',
      'Search English, French, or accents…',
    );
    expect(byId('library-search-hint')).toHaveTextContent(
      'Find stories by meaning or words — ranked by how often the word appears.',
    );
    expect(byId('filter-hsk-1')).toHaveTextContent('A1');
    expect(byId('filter-hsk-2')).toHaveTextContent('A2');
    expect(byId('filter-hsk-3')).toHaveTextContent('B1');
    expect(byId('filter-hsk-6')).toHaveTextContent('C2');
    expect(byId('filter-hsk-7')).toBeNull();

    expect(byId('library-category-library')).toHaveTextContent(
      'CEFR A1–C2 graded stories',
    );
    expect(byId('library-more-link')).toHaveAttribute('href', '/fr/more');
    expect(byId('library-car-mode-link')).toHaveAttribute('href', '/fr/car-mode');
    expect(byId('library-tone-guess-link')).toBeNull();
    expect(byId('story-card-1')?.textContent).toContain('A1');
    expect(byId('story-card-1')?.textContent).not.toContain('HSK');
    expect(byId('site-footer')).toHaveTextContent('French graded reader');
  });

  it('renders French vocab import copy, imports words, and hides readings without Pleco', async () => {
    await frRender('/fr/vocab');
    await waitFor(() => expect(byId('vocab-page')).toBeInTheDocument());
    expect(byId('vocab-search')).toHaveAttribute('placeholder', 'French or English');

    fireEvent.click(byId('vocab-import-toggle')!);
    expect(byId('vocab-import-panel')).toHaveTextContent(
      'Paste French words separated by commas and choose zero or more tags.',
    );
    expect(byId('vocab-import-panel')).toHaveTextContent('French words');
    expect(byId('vocab-import-words')).toHaveAttribute(
      'placeholder',
      'bonjour, mère, maison',
    );

    fireEvent.change(byId('vocab-import-words')!, { target: { value: '123' } });
    fireEvent.click(byId('vocab-import-submit')!);
    await waitFor(() =>
      expect(byId('vocab-import-error')).toHaveTextContent(
        'Enter at least one French word separated by commas.',
      ),
    );

    fireEvent.change(byId('vocab-import-words')!, {
      target: { value: 'supercalifragilisticoexpialidoso' },
    });
    fireEvent.click(byId('vocab-import-submit')!);
    await waitFor(() =>
      expect(byId('vocab-import-error')).toHaveTextContent(
        'No words were imported. Make sure each entry contains French letters or accents.',
      ),
    );

    fireEvent.change(byId('vocab-import-words')!, {
      target: { value: 'bonjour, maison' },
    });
    fireEvent.click(byId('vocab-import-submit')!);
    await waitFor(() => expect(byId('vocab-word-1')).toBeInTheDocument());
    expect(byId('vocab-word-1')).toHaveTextContent('A1');
    expect(byId('vocab-word-1')).toHaveTextContent('bonjour');
    expect(byId('vocab-word-1')).not.toHaveTextContent('HSK');
    expect(byId('vocab-pleco-1')).toBeNull();
    expect(byId('vocab-word-3')).toBeInTheDocument();
  });

  it('resolves a capitalized French form to its dictionary headword on import', async () => {
    await frRender('/fr/vocab', {
      frDictionary: realFrDictionary,
      frForms: realFrForms,
    });
    await waitFor(() => expect(byId('vocab-page')).toBeInTheDocument());
    fireEvent.click(byId('vocab-import-toggle')!);
    fireEvent.change(byId('vocab-import-words')!, { target: { value: 'Habite' } });
    fireEvent.click(byId('vocab-import-submit')!);
    await waitFor(() => expect(byId('vocab-word-169')).toBeInTheDocument());
    expect(byId('vocab-word-169')).toHaveTextContent('habiter');
    expect(byId('vocab-word-168')).toBeNull();
  });

  it('renders French reader without reading aid, CEFR word sheet, and hidden pinyin settings', async () => {
    await frRender('/fr/stories/1');
    await waitFor(() => expect(byId('reader-page')).toBeInTheDocument());

    expect(byId('reader-page')).toHaveAttribute('data-pinyin-mode', 'off');
    expect(byId('reader-page')).toHaveAttribute('data-tone-colors', 'false');
    const token = document.querySelector('[data-token-id]') as HTMLElement;
    expect(token).toBeTruthy();
    expect(token).toHaveAttribute('data-surface', 'Bonjour');
    expect(token).not.toHaveAttribute('data-tone');
    expect(token).not.toHaveAttribute('data-pinyin');
    expect(byId(`token-${token.getAttribute('data-token-id')}-pinyin`)).toBeNull();

    fireEvent.click(token);
    await waitFor(() => expect(byId('word-sheet')).toBeInTheDocument());
    expect(byId('word-sheet-hsk')?.textContent).toBe('A1');
    expect(byId('word-sheet-pinyin')).toBeNull();
    expect(byId('word-sheet-surface')).toHaveTextContent('Bonjour');
    expect(byId('word-sheet-pleco')).toBeNull();
    expect(byId('word-sheet')).not.toHaveTextContent('HSK');

    fireEvent.click(byId('word-sheet-close')!);
    fireEvent.click(byId('reader-settings-button')!);
    await waitFor(() =>
      expect(byId('reader-settings-sheet')).toBeInTheDocument(),
    );
    const sheet = byId('reader-settings-sheet')!;
    expect(sheet).not.toHaveTextContent('Pinyin');
    expect(sheet).not.toHaveTextContent('stress marks');
    expect(byId('pinyin-mode-off')).toBeNull();
    expect(byId('tone-colors-toggle')).toBeNull();
    expect(byId('show-english-toggle')).toBeInTheDocument();
  });

  it('renders French flashcards with CEFR labels and no reading aid or Pleco', async () => {
    await frRender('/fr/vocab/review', { state: frDueState() });
    await waitFor(() => expect(byId('flashcard')).toBeInTheDocument());

    const card = byId('flashcard')!;
    expect(card.textContent).toMatch(/A1|C2/);
    expect(card.textContent).not.toContain('HSK');

    fireEvent.click(byId('show-answer-button')!);
    await waitFor(() =>
      expect(byId('flashcard-ratings')).toBeInTheDocument(),
    );
    expect(byId('flashcard-pinyin')).toBeNull();
    expect(byId('flashcard-pleco')).toBeNull();
  });

  it('shows French CEFR labels on vocab car mode without reading aid or HSK wording', async () => {
    await frRender('/fr/car-mode/vocab', { state: frDueState() });
    await waitFor(() => expect(byId('vocab-car-page')).toBeInTheDocument());
    expect(byId('vocab-car-word-1')).toHaveTextContent('A1');
    expect(byId('vocab-car-word-1')).toHaveTextContent('bonjour');
    expect(byId('vocab-car-word-1')).not.toHaveTextContent('HSK');
    expect(byId('vocab-car-word-11')).toHaveTextContent('C2');
  });

  it('gates Chinese-only routes for French with French flash copy', async () => {
    await frRender('/fr/vocab/tone-guess');
    await waitFor(() => expect(byId('library-page')).toBeInTheDocument());
    expect(byId('flash-group')).toHaveTextContent(
      'This feature is not available for French yet.',
    );

    await frRender('/fr/practice/setup');
    await waitFor(() => expect(byId('library-page')).toBeInTheDocument());
    expect(byId('flash-group')).toHaveTextContent(
      'Pronunciation practice is not available for French yet.',
    );
  });
});
