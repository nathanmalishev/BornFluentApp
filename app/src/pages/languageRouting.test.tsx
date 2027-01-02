import { describe, expect, it } from 'vitest';
import { fireEvent } from '@testing-library/react';
import {
  defaultApiMock,
  renderApp,
  screen,
  testEsCatalog,
  testEsDictionaryFile,
  testEsForms,
  waitFor,
} from '../test/utils';
import { kvGet } from '../lib/db';
import { loadPersisted } from '../lib/store';
import { languageFromPath, languagePath } from '../lib/languages';
import type { Catalog } from '../lib/types';

const byId = (id: string) => document.getElementById(id);

const ruDictionary = {
  schemaVersion: 1,
  entries: [
    {
      id: 1,
      simplified: 'я',
      traditional: null,
      pinyin: 'я́',
      definitions: ['I'],
      hskLevel: 1,
      pos: 'pronoun',
      frequencyRank: 1,
      audioKey: null,
    },
    {
      id: 2,
      simplified: 'дом',
      traditional: null,
      pinyin: 'до́м',
      definitions: ['house', 'home'],
      hskLevel: 1,
      pos: 'noun',
      frequencyRank: 2,
      audioKey: null,
    },
  ],
};

const ruCatalog: Catalog = {
  schemaVersion: 1,
  generatedAt: null,
  stories: [
    {
      id: 1,
      slug: 'ru1-1',
      titleZh: 'Мой день',
      titleEn: 'My Day',
      description: 'A Russian story.',
      hskLevel: 1,
      source: 'seed',
      status: 'published',
      publishedAt: null,
      cast: null,
      coverKey: null,
      coverUrl: null,
      chapters: [
        {
          id: 101,
          position: 0,
          titleZh: 'Часть 1',
          titleEn: 'Chapter 1',
          audioKey: null,
          audioDurationMs: null,
          sentences: [
            {
              id: 101001,
              position: 0,
              zhText: 'Это мой дом.',
              pinyin: 'Э́то мой дом.',
              enText: 'This is my house.',
              speaker: 'narrator',
              audioKey: null,
              englishAudioKey: null,
              audioStartMs: 0,
              audioEndMs: 0,
              tokens: [],
            },
          ],
        },
      ],
    },
  ],
};

async function renderWithRu(route: string, opts: Record<string, any> = {}) {
  return renderApp({
    route,
    signedIn: true,
    ruCatalog,
    ruDictionary,
    api: defaultApiMock({ signedIn: true }),
    ...opts,
  });
}

async function renderWithEs(route: string, opts: Record<string, any> = {}) {
  return renderApp({
    route,
    signedIn: true,
    esCatalog: testEsCatalog,
    esDictionary: testEsDictionaryFile,
    esForms: testEsForms,
    api: defaultApiMock({ signedIn: true }),
    ...opts,
  });
}

describe('onboarding and language routing', () => {
  it('shows /welcome on a fresh install with no nav or footer', async () => {
    await renderApp({ route: '/', freshInstall: true });
    expect(byId('welcome-page')).toBeInTheDocument();
    expect(byId('welcome-brand')).toBeInTheDocument();
    expect(byId('welcome-language-form')).toBeInTheDocument();
    expect(byId('welcome-language-zh')).toHaveTextContent('中文');
    expect(byId('welcome-language-zh')).toHaveTextContent('CHINESE');
    expect(byId('welcome-language-zh')).toHaveTextContent(
      'HSK 1–9 · Pinyin, tones, tone guesser, numbers',
    );
    expect(byId('welcome-language-ru')).toHaveTextContent('Русский');
    expect(byId('welcome-language-ru')).toHaveTextContent('RUSSIAN');
    expect(byId('welcome-language-ru')).toHaveTextContent(
      'CEFR A1–C2 · Stress marks, Russian audio',
    );
    expect(screen.getByText('Which language do you want to study?')).toBeInTheDocument();
    expect(byId('bottom-nav')).toBeNull();
    expect(byId('site-footer')).toBeNull();
  });

  it('persists the chosen language and navigates to its home', async () => {
    await renderApp({ route: '/', freshInstall: true, ruCatalog, ruDictionary });
    fireEvent.click(byId('welcome-language-ru')!);
    await waitFor(() => expect(byId('library-page')).toBeInTheDocument());
    expect(byId('nav-vocab')).toHaveAttribute('href', '/ru/vocab');
    expect(byId('site-footer')).toHaveTextContent('Russian graded reader');
    const saved: any = await kvGet('app-state-v1');
    expect(saved.preferredLanguage).toBe('ru');
    expect(saved.languageChosen).toBe(true);
    expect(saved.schemaVersion).toBe(4);
    expect(saved.languages.ru).toBeTruthy();
  });

  it('shows the Spanish onboarding card with CEFR copy', async () => {
    await renderApp({ route: '/', freshInstall: true });
    expect(byId('welcome-language-es')).toBeInTheDocument();
    expect(byId('welcome-language-es')).toHaveTextContent('Español');
    expect(byId('welcome-language-es')).toHaveTextContent('SPANISH');
    expect(byId('welcome-language-es')).toHaveTextContent(
      'CEFR A1–C2 · Listening games, Spanish audio',
    );
  });

  it('persists the chosen Spanish language and navigates to /es', async () => {
    await renderApp({
      route: '/',
      freshInstall: true,
      esCatalog: testEsCatalog,
      esDictionary: testEsDictionaryFile,
      esForms: testEsForms,
    });
    fireEvent.click(byId('welcome-language-es')!);
    await waitFor(() => expect(byId('library-page')).toBeInTheDocument());
    expect(byId('nav-vocab')).toHaveAttribute('href', '/es/vocab');
    expect(byId('site-footer')).toHaveTextContent('Spanish graded reader');
    const saved: any = await kvGet('app-state-v1');
    expect(saved.preferredLanguage).toBe('es');
    expect(saved.languageChosen).toBe(true);
    expect(saved.schemaVersion).toBe(4);
    expect(saved.languages.es).toBeTruthy();
  });

  it('remembers the language across reloads', async () => {
    await renderApp({ route: '/', freshInstall: true, ruCatalog, ruDictionary });
    fireEvent.click(byId('welcome-language-ru')!);
    await waitFor(() => expect(byId('library-page')).toBeInTheDocument());
    await renderApp({
      route: '/',
      preserveData: true,
      signedIn: false,
      ruCatalog,
      ruDictionary,
      api: defaultApiMock({ signedIn: false }),
    });
    await waitFor(() => expect(byId('nav-vocab')).toHaveAttribute('href', '/ru/vocab'));
    expect(byId('welcome-page')).toBeNull();
  });

  it('keeps unprefixed routes Chinese even when the persisted preference is Russian', async () => {
    await renderWithRu('/vocab', { language: 'ru' });
    await waitFor(() => expect(byId('vocab-page')).toBeInTheDocument());
    expect(byId('nav-vocab')).toHaveAttribute('href', '/vocab');
    expect(byId('site-footer')).toHaveTextContent('Mandarin graded reader');
  });

  it('renders the literal /zh alias in Chinese', async () => {
    await renderWithRu('/zh/vocab');
    await waitFor(() => expect(byId('vocab-page')).toBeInTheDocument());
    expect(byId('nav-vocab')).toHaveAttribute('href', '/vocab');
  });

  it('renders /ru deep links in Russian regardless of stored preference', async () => {
    await renderWithRu('/ru', { language: 'zh' });
    await waitFor(() => expect(byId('library-page')).toBeInTheDocument());
    expect(byId('nav-vocab')).toHaveAttribute('href', '/ru/vocab');
    expect(byId('site-footer')).toHaveTextContent('Russian graded reader');
  });

  it('keeps unprefixed / Chinese for the default and preferred zh language', async () => {
    await renderApp({ route: '/', signedIn: true });
    await waitFor(() => expect(byId('library-page')).toBeInTheDocument());
    expect(byId('nav-vocab')).toHaveAttribute('href', '/vocab');
    expect(byId('site-footer')).toHaveTextContent('Mandarin graded reader');

    await renderApp({ route: '/', signedIn: true, language: 'zh' });
    await waitFor(() => expect(byId('library-page')).toBeInTheDocument());
    expect(byId('nav-vocab')).toHaveAttribute('href', '/vocab');
    expect(byId('site-footer')).toHaveTextContent('Mandarin graded reader');
  });

  it('renders /es deep links in Spanish regardless of stored preference', async () => {
    await renderWithEs('/es', { language: 'zh' });
    await waitFor(() => expect(byId('library-page')).toBeInTheDocument());
    expect(byId('library-greeting')?.textContent).toBe('Hola, demo');
    expect(byId('nav-vocab')).toHaveAttribute('href', '/es/vocab');
    expect(byId('site-footer')).toHaveTextContent('Spanish graded reader');
    expect(byId('library-more-link')).toHaveAttribute('href', '/es/more');
    expect(byId('library-car-mode-link')).toHaveAttribute('href', '/es/car-mode');
    expect(byId('library-tone-guess-link')).toBeNull();
    expect(byId('filter-hsk-1')).toHaveTextContent('A1');
    expect(byId('filter-hsk-6')).toHaveTextContent('C2');
    expect(byId('story-card-1')).toBeInTheDocument();
    expect(byId('story-card-1')?.textContent).toContain('A1');
    expect(byId('story-card-1')?.textContent).not.toContain('HSK');
  });

  it('preserves /es on settings cross-links and language switching', async () => {
    await renderWithEs('/es/settings', { language: 'es' });
    await waitFor(() => expect(byId('settings-page')).toBeInTheDocument());
    expect(byId('settings-language-section')).toBeInTheDocument();
    expect(byId('settings-language-es')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('settings-language-es')).toHaveTextContent('Español');
    expect(byId('settings-language-es')).toHaveTextContent(
      'CEFR A1–C2 · Listening games, Spanish audio',
    );
    expect(byId('settings-language-zh')).toHaveAttribute('aria-pressed', 'false');
    expect(byId('settings-language-ru')).toHaveAttribute('aria-pressed', 'false');
    expect(byId('nav-vocab')).toHaveAttribute('href', '/es/vocab');
    expect(byId('settings-rules-link')).toHaveAttribute('href', '/es/rules');
    expect(byId('settings-feedback-link')).toHaveAttribute('href', '/es/feedback');
    expect(byId('pinyin-mode-label')).toHaveTextContent('Stress marks mode');

    // Switching away and back through the language cards keeps the route in sync.
    fireEvent.click(byId('settings-language-zh')!);
    await waitFor(() => expect(byId('nav-vocab')).toHaveAttribute('href', '/vocab'));
    fireEvent.click(byId('settings-language-es')!);
    await waitFor(() => expect(byId('nav-vocab')).toHaveAttribute('href', '/es/vocab'));
    expect(byId('settings-rules-link')).toHaveAttribute('href', '/es/rules');
  });

  it('redirects /welcome home when a language has already been chosen', async () => {
    await renderWithRu('/welcome', { language: 'ru' });
    await waitFor(() => expect(byId('library-page')).toBeInTheDocument());
    expect(byId('welcome-page')).toBeNull();
    expect(byId('nav-vocab')).toHaveAttribute('href', '/ru/vocab');
  });

  it('preserves the /ru prefix on login redirects and register links', async () => {
    await renderApp({
      route: '/ru/account',
      signedIn: false,
      ruCatalog,
      ruDictionary,
    });
    await waitFor(() => expect(byId('login-form')).toBeInTheDocument());
    expect(byId('auth-brand')).toBeInTheDocument();
    const registerLink = Array.from(document.querySelectorAll('a')).find(
      (a) => a.textContent?.includes('Create an account'),
    );
    expect(registerLink).toHaveAttribute('href', '/ru/users/register');
  });

  it('shows a clear unsupported-language page for unknown language segments', async () => {
    await renderApp({ route: '/de/vocab' });
    expect(screen.getByText('Unsupported language')).toBeInTheDocument();
    expect(byId('nav-vocab')).toBeNull();
  });

  it('mentions all supported languages in the unsupported-language page copy', async () => {
    await renderApp({ route: '/de/vocab' });
    expect(screen.getByText('Unsupported language')).toBeInTheDocument();
    expect(screen.getByText(/Chinese, Russian, Spanish or French/)).toBeInTheDocument();
    expect(byId('nav-vocab')).toBeNull();
  });

  it('exposes language route helpers matching the reference behavior', () => {
    expect(languagePath('ru', '/settings')).toBe('/ru/settings');
    expect(languagePath('zh', '/settings')).toBe('/settings');
    expect(languageFromPath('/ru/settings')).toBe('ru');
    expect(languageFromPath('/zh/settings')).toBe('zh');
    expect(languageFromPath('/settings')).toBe('zh');
  });
});

describe('language-scoped persisted state', () => {
  it('migrates legacy v2 state into the zh bucket without data loss', () => {
    const progress = {
      dictionaryEntryId: 1,
      status: 'known',
      dueAt: null,
      intervalDays: 1,
      easeFactor: 2.5,
      reps: 1,
      lapses: 0,
      knownStreak: 1,
      lastReviewedAt: '2026-01-01T00:00:00.000Z',
      tagIds: [7],
      referenceSentenceId: 101001,
      updatedAt: '2026-01-02T00:00:00.000Z',
    };
    const legacy = {
      schemaVersion: 2,
      sessionToken: 'tok',
      user: { id: 1, username: 'demo' },
      serverRevision: 4,
      settings: { theme: 'dark' },
      wordProgress: { '1': progress },
      storyProgress: {
        '2': {
          storyId: 2,
          chapterId: 201,
          sentenceId: 201001,
          percentComplete: 50,
          completedAt: null,
          lastReadAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      },
      tags: [{ id: 7, name: 'Lesson 1', createdAt: '2026-01-01T00:00:00.000Z' }],
      listeningMisses: {
        '101001': {
          sentenceId: 101001,
          missCount: 2,
          lastScore: 40,
          lastMissedAt: '2026-01-01T00:00:00.000Z',
        },
      },
      customDictionaryEntries: [{ id: 999999, simplified: '猫咪', pinyin: 'māomī', definitions: [] }],
      activity: [{ type: 'word_reviewed', count: 1, occurredAt: '2026-01-01T00:00:00.000Z' }],
      retention: { dailyGoalReviews: 12 },
      lastSyncedAt: '2026-01-02T00:00:00.000Z',
    };
    const loaded = loadPersisted(legacy);
    expect(loaded.schemaVersion).toBe(4);
    expect(loaded.preferredLanguage).toBe('zh');
    expect(loaded.languageChosen).toBe(true);
    expect(loaded.languages.zh.wordProgress['1']).toEqual(progress);
    expect(loaded.languages.zh.storyProgress['2'].percentComplete).toBe(50);
    expect(loaded.languages.zh.listeningMisses['101001'].missCount).toBe(2);
    expect(loaded.languages.zh.customDictionaryEntries).toHaveLength(1);
    expect(loaded.languages.zh.activity).toHaveLength(1);
    expect(loaded.languages.ru).toEqual({
      wordProgress: {},
      storyProgress: {},
      listeningMisses: {},
      customDictionaryEntries: [],
      activity: [],
      dailyChallenge: {},
    });
    // Top-level active view mirrors the migrated zh bucket.
    expect(loaded.wordProgress['1'].status).toBe('known');
    expect(loaded.tags[0].name).toBe('Lesson 1');
    expect(loaded.settings.theme).toBe('dark');
    expect(loaded.retention.dailyGoalReviews).toBe(12);
    expect(loaded.serverRevision).toBe(4);
    expect(loaded.sessionToken).toBe('tok');
  });

  it('keeps same numeric IDs isolated between zh and ru buckets', async () => {
    const zhProgress = {
      dictionaryEntryId: 1,
      status: 'learning',
      dueAt: new Date(Date.now() - 60_000).toISOString(),
      intervalDays: 0,
      easeFactor: 2.5,
      reps: 0,
      lapses: 0,
      knownStreak: 0,
      lastReviewedAt: null,
      tagIds: [],
      referenceSentenceId: null,
      updatedAt: new Date().toISOString(),
    };

    // Russian route: zh id 1 due row must not leak into the Russian deck.
    await renderWithRu('/ru/vocab/review', {
      language: 'zh',
      state: {
        languages: {
          zh: {
            wordProgress: { '1': zhProgress },
            storyProgress: {},
            listeningMisses: {},
            customDictionaryEntries: [],
            activity: [],
          },
          ru: {
            wordProgress: {},
            storyProgress: {},
            listeningMisses: {},
            customDictionaryEntries: [],
            activity: [],
          },
        },
      },
    });
    await waitFor(() => expect(byId('flashcards-page')).toBeInTheDocument());
    expect(byId('flashcard-empty')).toBeInTheDocument();

    // Chinese route still sees its own due row.
    await renderApp({
      route: '/vocab/review',
      signedIn: true,
      state: { wordProgress: { '1': zhProgress } },
      api: defaultApiMock({ signedIn: true }),
    });
    await waitFor(() => expect(byId('flashcard')).toBeInTheDocument());
  });
});
