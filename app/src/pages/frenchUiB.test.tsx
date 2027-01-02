import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fireEvent } from '@testing-library/react';
import {
  defaultApiMock,
  renderApp,
  testFrCatalog,
  testFrStories,
  waitFor,
} from '../test/utils';
import type { Catalog, Story } from '../lib/types';
import { serializeBackup } from '../lib/backup';

const byId = (id: string) => document.getElementById(id);

const realDeleteDatabase = indexedDB.deleteDatabase.bind(indexedDB);
beforeAll(() => {
  (indexedDB as any).deleteDatabase = () => undefined;
});
afterAll(() => {
  (indexedDB as any).deleteDatabase = realDeleteDatabase;
});

function frRender(route: string, opts: Record<string, any> = {}) {
  return renderApp({
    route,
    language: 'fr',
    signedIn: true,
    api: defaultApiMock({ signedIn: true }),
    ...opts,
  });
}

function makeFrListeningCatalog(): Catalog {
  const stories: Story[] = JSON.parse(JSON.stringify(testFrStories));
  const chapter = stories[1].chapters[0];
  const template = chapter.sentences[0];
  for (let index = 0; index < 8; index += 1) {
    chapter.sentences.push({
      ...template,
      id: 930001 + index,
      position: 10 + index,
      zhText: `Bonjour, je suis une enfant numéro ${index + 1}.`,
      pinyin: `Bonjour, je suis une enfant numéro ${index + 1}.`,
      enText: `Hello, I am child number ${index + 1}.`,
      audioKey: `fr/seed/audio/fr1-2/chapter-1/sentence-${index + 10}.mp3`,
      tokens: [],
    });
  }
  return { ...testFrCatalog, stories };
}

function makeFrHabiteCatalog(): Catalog {
  const stories: Story[] = JSON.parse(JSON.stringify(testFrStories));
  const story = stories[0];
  story.chapters = [
    {
      ...story.chapters[0],
      sentences: [
        {
          ...story.chapters[0].sentences[1],
          id: 990001,
          position: 0,
          zhText: "J'habite.",
          pinyin: "J'habite.",
          enText: 'I live.',
          tokens: [
            {
              position: 0,
              surface: 'habite',
              pinyin: 'habite',
              hskLevel: 1,
              charStart: 2,
              charEnd: 8,
              startMs: 0,
              endMs: 100,
              dictionaryEntryId: 12,
            },
          ],
        },
      ],
    },
  ];
  return { ...testFrCatalog, stories: [story] };
}

describe('French UI parity (B)', () => {
  it('renders the French listening game with CEFR levels and French copy', async () => {
    await frRender('/fr/vocab/listen', { frCatalog: makeFrListeningCatalog() });
    await waitFor(() => expect(byId('listening-setup')).toBeInTheDocument());

    expect(byId('listening-setup-heading')).toHaveTextContent('Choose your CEFR level');
    expect(byId('listening-setup-intro')).toHaveTextContent(
      'Each game has 10 listening questions. Answer in French or English. You pass a question with a score of 80 or higher. Only a correct French sentence can score 100; English answers are capped at 90.',
    );
    expect(byId('listening-levels-heading')).toHaveTextContent('CEFR levels');
    expect(byId('listening-level-1')).toHaveTextContent('A1');
    expect(byId('listening-level-6')).toHaveTextContent('C2');
    expect(byId('listening-level-7')).toBeNull();

    fireEvent.click(byId('listening-level-1')!);
    await waitFor(() => expect(byId('listening-question')).toBeInTheDocument());
    expect(byId('listening-selection-label')).toHaveTextContent('A1 · 10 questions');
    expect(byId('listening-question')?.getAttribute('data-audio-url')).toContain(
      'fr/seed/audio/',
    );
    expect(byId('listen-answer-hint')).toHaveTextContent(
      'Write the sentence in French or English. A score of 100 requires a correct French sentence; English answers are capped at 90.',
    );

    fireEvent.submit(byId('listen-answer-form')!);
    await waitFor(() =>
      expect(byId('listen-answer-error')).toHaveTextContent(
        'Type what you heard before checking your answer.',
      ),
    );

    fireEvent.change(byId('listen-answer-input')!, {
      target: { value: 'a'.repeat(301) },
    });
    fireEvent.submit(byId('listen-answer-form')!);
    await waitFor(() =>
      expect(byId('listen-answer-error')).toHaveTextContent(
        'Your answer must be 1 to 300 characters. Enter what you heard in French or English.',
      ),
    );

    fireEvent.change(byId('listen-answer-input')!, {
      target: { value: 'Bonjour, je suis une enfant.' },
    });
    fireEvent.submit(byId('listen-answer-form')!);
    await waitFor(() => expect(byId('listen-result')).toBeInTheDocument());
    expect(byId('listen-result')).toHaveAttribute('data-passed', 'true');
    expect(byId('listen-score')).toHaveTextContent('100 / 100');
    expect(byId('listen-correct-pinyin')).toBeNull();
  });

  it('uses the CEFR empty-level copy when French levels have too few sentences', async () => {
    await frRender('/fr/vocab/listen');
    await waitFor(() => expect(byId('listening-empty')).toBeInTheDocument());
    expect(byId('listening-empty')).toHaveTextContent('Not enough sentences yet');
    expect(byId('listening-empty-copy')).toHaveTextContent(
      'A listening game needs at least 10 published sentences at one CEFR level.',
    );
    expect(byId('listening-level-1')).toBeDisabled();
  });

  it('renders the French cloze setup with CEFR levels and French story copy', async () => {
    await frRender('/fr/vocab/cloze');
    await waitFor(() => expect(byId('cloze-setup')).toBeInTheDocument());
    expect(byId('cloze-setup')).toHaveTextContent(
      'Practice reading comprehension with sentences from French stories or your own saved words. Works offline.',
    );
    expect(byId('cloze-setup')).toHaveTextContent('CEFR level');
    expect(byId('cloze-setup')).not.toHaveTextContent('HSK');
    expect(byId('cloze-setup')).toHaveTextContent('Sentences from French stories');
    expect(byId('cloze-level-1')).toHaveTextContent('A1');
    expect(byId('cloze-level-6')).toHaveTextContent('C2');
    expect(byId('cloze-level-7')).toBeNull();

    fireEvent.click(byId('cloze-level-1')!);
    fireEvent.click(byId('cloze-start')!);
    await waitFor(() => expect(byId('cloze-arena')).toBeInTheDocument());
    expect(byId('cloze-selection-label')).toHaveTextContent('A1 · Stories');
    expect(byId('cloze-sentence-card')).toBeInTheDocument();
    expect(byId('cloze-options')?.querySelectorAll('button').length).toBeGreaterThanOrEqual(3);
  });

  it('shows the inflected French token surface in cloze options and the answered blank', async () => {
    await frRender('/fr/vocab/cloze', { frCatalog: makeFrHabiteCatalog() });
    await waitFor(() => expect(byId('cloze-setup')).toBeInTheDocument());
    fireEvent.click(byId('cloze-start')!);
    await waitFor(() => expect(byId('cloze-arena')).toBeInTheDocument());

    const correctOption = byId('cloze-option-12');
    expect(correctOption).not.toBeNull();
    expect(correctOption).toHaveAttribute('aria-label', 'Choose habite');
    expect(correctOption).toHaveTextContent('habite');
    expect(correctOption).not.toHaveTextContent('habiter');

    fireEvent.click(correctOption!);
    await waitFor(() => expect(byId('cloze-blank')).toHaveTextContent('habite'));
    expect(byId('cloze-sentence-text')).toHaveTextContent("J'habite.");
    // French reading aid disabled: no reading line or reading labels.
    expect(byId('cloze-sentence-pinyin')).toBeNull();
  });

  it('shows the inflected French token surface in daily cloze options and blank', async () => {
    await frRender('/fr/vocab/daily', { frCatalog: makeFrHabiteCatalog() });
    await waitFor(() => expect(byId('daily-status')).toBeInTheDocument());
    fireEvent.click(byId('daily-start')!);
    await waitFor(() => expect(byId('daily-arena')).toBeInTheDocument());

    let guard = 0;
    while (
      byId('daily-arena')?.getAttribute('data-question-type') !== 'cloze' &&
      guard < 15
    ) {
      guard += 1;
      const key = byId('daily-arena')!.getAttribute('data-question-key');
      const option = byId('daily-options')?.querySelector('button') as HTMLButtonElement | null;
      expect(option).not.toBeNull();
      fireEvent.click(option!);
      await waitFor(() => expect(byId('daily-feedback')).toBeInTheDocument());
      fireEvent.click(byId('daily-next')!);
      await waitFor(() => {
        const current = byId('daily-arena');
        if (!current) return;
        if (current.getAttribute('data-question-key') === key) {
          throw new Error('waiting for next question');
        }
      });
    }
    expect(byId('daily-arena')?.getAttribute('data-question-type')).toBe('cloze');

    const correctOption = byId('daily-option-12');
    expect(correctOption).not.toBeNull();
    expect(correctOption).toHaveAttribute('aria-label', 'Choose habite');
    expect(correctOption).toHaveTextContent('habite');
    expect(correctOption).not.toHaveTextContent('habiter');
    // Reading aid disabled: correct cloze sublabel reading is hidden.
    expect(correctOption!.querySelectorAll('span').length).toBe(1);
    fireEvent.click(correctOption!);
    await waitFor(() => expect(byId('daily-blank')).toHaveTextContent('habite'));
    expect(byId('daily-cloze-sentence')).toHaveTextContent("J'habite.");
  });

  it('renders the French daily challenge with the non-listening mix copy', async () => {
    await frRender('/fr/vocab/daily');
    await waitFor(() => expect(byId('daily-status')).toBeInTheDocument());
    expect(byId('daily-page')).toHaveTextContent(
      'One short mixed challenge each day — a little reading and review.',
    );
    expect(byId('daily-page')).not.toHaveTextContent('listening');
    expect(byId('daily-status')).toHaveTextContent('Mixes cloze reading and meaning questions.');
    fireEvent.click(byId('daily-start')!);
    await waitFor(() => expect(byId('daily-arena')).toBeInTheDocument());
    expect(['cloze', 'meaning']).toContain(
      byId('daily-arena')?.getAttribute('data-question-type'),
    );
  });

  it('gates Chinese-only French routes with French flash copy', async () => {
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

  it('renders French custom story options with French voices, CEFR level 1 default and Paris copy', async () => {
    await frRender('/fr/custom');
    await waitFor(() => expect(byId('custom-kind-step')).toBeInTheDocument());
    expect(byId('custom-kind-word_list')).toHaveTextContent(
      'Give us your own French words or phrases as a pool.',
    );

    fireEvent.click(byId('custom-kind-word_list')!);
    await waitFor(() => expect(byId('custom-details-step')).toBeInTheDocument());
    expect(byId('custom-details-step')).toHaveTextContent(
      'Add a pool of French words to weave into the story.',
    );

    const levelSelect = byId('custom-hsk-level') as HTMLSelectElement;
    expect(levelSelect.value).toBe('1');
    expect(Array.from(levelSelect.options).map((option) => option.textContent)).toEqual([
      'A1',
      'A2',
      'B1',
      'B2',
      'C1',
      'C2',
    ]);
    expect(byId('custom-details-step')).toHaveTextContent('CEFR level');

    const voiceSelect = byId('custom-voice') as HTMLSelectElement;
    expect(voiceSelect.value).toBe('fr-FR-DeniseNeural');
    expect(
      document.querySelector('#custom-voice option[value="fr-FR-EloiseNeural"]'),
    ).toBeInTheDocument();
    expect(
      document.querySelector('#custom-voice option[value="fr-FR-HenriNeural"]'),
    ).toBeInTheDocument();

    expect(byId('custom-story-title')).toHaveAttribute('placeholder', 'Mon voyage à Paris');
    expect(byId('custom-word-list')).toHaveAttribute('placeholder', 'bonjour, mère, maison');
    expect(byId('custom-word-list-help')).toHaveTextContent(
      'Separate French words or phrases with spaces, commas or new lines.',
    );
    expect(byId('custom-word-list-help')).toHaveTextContent('chosen CEFR level');
    expect(byId('custom-details-step')).toHaveTextContent('Level vocabulary');

    fireEvent.change(byId('custom-word-list')!, { target: { value: 'bonjour, zzz' } });
    await waitFor(() => expect(byId('custom-unrecognized-words')).toBeInTheDocument(), {
      timeout: 2000,
    });
    expect(byId('custom-unrecognized-words')).toHaveTextContent(
      "These words aren't in the French dictionary and will be discarded when you generate the story.",
    );
  });

  it('renders the French prompt custom story copy with Paris placeholder', async () => {
    await frRender('/fr/custom/new/prompt');
    await waitFor(() => expect(byId('custom-details-step')).toBeInTheDocument());
    expect(byId('custom-details-step')).toHaveTextContent(
      'Shape the scenario, then pick a format, voice, and length for your French story.',
    );
    expect(byId('custom-story-prompt')).toHaveAttribute(
      'placeholder',
      'A story about a student who gets lost in Paris and makes a new friend.',
    );
    expect(byId('custom-details-step')).toHaveTextContent(
      "We'll keep the language within your chosen CEFR level.",
    );
  });

  it('renders French community stories with CEFR filters', async () => {
    const base = defaultApiMock({ signedIn: true });
    const api = (req: Parameters<typeof base>[0]) => {
      if (req.path === '/api/v1/community/levels' && req.method === 'GET') {
        return { levels: [1, 2, 3, 4, 5, 6].map((level) => ({ level, count: 1 })) };
      }
      return base(req);
    };
    await frRender('/fr/community', { api });
    await waitFor(() => expect(byId('community-page')).toBeInTheDocument());
    expect(byId('community-hsk-filters')).toHaveAttribute(
      'aria-label',
      'Filter community stories by level',
    );
    await waitFor(() => expect(byId('community-filter-hsk-1')).toBeInTheDocument());
    expect(byId('community-filter-hsk-1')).toHaveTextContent('A1');
    expect(byId('community-filter-hsk-6')).toHaveTextContent('C2');
    expect(byId('community-filter-hsk-7')).toBeNull();
    expect(byId('community-create-link')).toHaveAttribute('href', '/fr/custom');
  });

  it('plays French car mode stories with CEFR categories, French audio keys and no pinyin', async () => {
    await frRender('/fr/car-mode', { signedIn: false });
    await waitFor(() => expect(byId('car-mode-home')).toBeInTheDocument());
    expect(byId('car-mode-vocab-link')).toHaveAttribute('href', '/fr/car-mode/vocab');
    expect(byId('car-mode-stories-link')).toHaveAttribute('href', '/fr/car-mode/stories');

    await frRender('/fr/car-mode/stories', { signedIn: false });
    await waitFor(() => expect(byId('car-mode-select')).toBeInTheDocument());
    expect(byId('car-mode-select')).toHaveTextContent(
      'Choose whole CEFR categories or pick individual stories to play automatically.',
    );
    expect(byId('car-category-hsk-1')).toHaveTextContent('A1');
    expect(byId('car-category-hsk-1')).not.toHaveTextContent('HSK');
    expect(byId('car-story-option-1')).toHaveTextContent('A1');
    expect(byId('car-story-option-1')).toHaveTextContent('My Family');

    fireEvent.click(byId('car-story-option-1'));
    fireEvent.click(byId('car-continue-button'));
    await waitFor(() => expect(byId('car-mode-options')).toBeInTheDocument());
    expect(byId('car-mode-options')).toHaveTextContent(
      'Play each sentence in French, play English, then play French again.',
    );

    fireEvent.click(byId('car-start-button'));
    await waitFor(() => expect(byId('car-player')).toBeInTheDocument());
    expect(byId('car-player')).toHaveAttribute(
      'data-audio-url',
      'http://api.test/api/v1/media/fr/seed/audio/fr1-1/chapter-1.mp3',
    );
    expect(byId('car-current-zh-text')).toHaveTextContent(
      "Bonjour, je suis une enfant.",
    );
    expect(byId('car-current-pinyin')).toBeNull();
    expect(byId('car-current-en')).toHaveTextContent('Hello, I am a child.');
  });

  it('renders French rules with French examples and fr-FR language tags', async () => {
    await frRender('/fr/rules');
    await waitFor(() => expect(byId('rules-page')).toBeInTheDocument());
    expect(byId('rules-title')).toHaveTextContent('French rules');
    expect(byId('rules-back-link')).toHaveAttribute('href', '/fr');
    expect(byId('rules-quick-facts')).toBeInTheDocument();
    expect(byId('rules-topic-progress')).toHaveTextContent('1 of 7');
    expect(byId('rule-alphabet')).toHaveTextContent('Bonjour');
    expect(byId('rule-alphabet')?.querySelector('[lang="fr-FR"]')).toBeInTheDocument();
    expect(byId('rule-alphabet')).not.toHaveTextContent('HSK');

    const topic = (id: string) =>
      byId('rules-toc')?.querySelector(`a[href="#rule-${id}"]`) as HTMLElement;
    fireEvent.click(topic('past'));
    await waitFor(() => expect(byId('rule-past')).toBeInTheDocument());
    expect(byId('rule-past')).toHaveTextContent('passé composé');
    expect(byId('rule-past')).toHaveTextContent('imparfait');
    expect(byId('rule-past')).not.toHaveTextContent('HSK');
  });

  it('adds the French attribution and French privacy/terms copy', async () => {
    await frRender('/fr/attribution');
    await waitFor(() => expect(byId('attribution-page')).toBeInTheDocument());
    const page = byId('attribution-page')!;
    expect(page).toHaveTextContent('French vocabulary and stories');
    const frenchSection = byId('attribution-french');
    expect(frenchSection).toBeInTheDocument();
    expect(frenchSection).toHaveTextContent(/Azure AI Speech French neural voices/);
    expect(frenchSection).toHaveTextContent(/fr-FR-DeniseNeural/);
    expect(frenchSection).toHaveTextContent(/content\/fr\/ATTRIBUTION.md/);
    expect(page).toHaveTextContent('Chinese vocabulary and stories');
    expect(page).toHaveTextContent('Russian vocabulary and stories');
    expect(page).toHaveTextContent('Spanish vocabulary and stories');

    await frRender('/fr/privacy');
    await waitFor(() => expect(byId('privacy-page')).toBeInTheDocument());
    expect(byId('privacy-page')).toHaveTextContent('French graded-reading app');
    expect(byId('privacy-page')).toHaveTextContent('CEFR level');
    expect(byId('privacy-page')).not.toHaveTextContent('HSK level');

    await frRender('/fr/terms');
    await waitFor(() => expect(byId('terms-page')).toBeInTheDocument());
    expect(byId('terms-page')).toHaveTextContent('French graded reader');
    expect(byId('terms-page')).toHaveTextContent('French vocabulary data');
  });

  it('renders French More and account/progress CEFR copy with feature-gated links', async () => {
    await frRender('/fr/more');
    await waitFor(() => expect(byId('more-page')).toBeInTheDocument());
    expect(byId('more-rules-link')).toHaveTextContent('French rules');
    expect(byId('more-rules-link')).toHaveAttribute('href', '/fr/rules');
    expect(byId('more-listening-game-link')).toHaveAttribute('href', '/fr/vocab/listen');
    expect(byId('more-number-listen-link')).toHaveAttribute('href', '/fr/vocab/listen/numbers');
    expect(byId('more-number-spot-link')).toHaveAttribute(
      'href',
      '/fr/vocab/listen/numbers/spot',
    );
    expect(byId('more-custom-link')).toHaveAttribute('href', '/fr/custom');
    expect(byId('more-custom-stories-link')).toHaveAttribute('href', '/fr/custom/stories');
    expect(byId('more-tone-guess-link')).toBeNull();
    expect(byId('more-practice-link')).toBeNull();
    expect(byId('more-group-speaking')).toBeNull();

    await frRender('/fr/account');
    await waitFor(() => expect(byId('account-page')).toBeInTheDocument());
    expect(byId('account-settings-link')).toHaveTextContent('Theme, font size, and audio');
    expect(byId('account-settings-link')).not.toHaveTextContent('Stress marks');
    expect(byId('account-progress-link')).toHaveAttribute('href', '/fr/progress');

    await frRender('/fr/progress');
    await waitFor(() => expect(byId('progress-page')).toBeInTheDocument());
    expect(byId('progress-page')).toHaveTextContent('Vocabulary by CEFR level');
    expect(byId('progress-page')).not.toHaveTextContent('Vocabulary by HSK level');
  });

  it('lists French in backup restore preview labels', async () => {
    await frRender('/fr/settings');
    await waitFor(() => expect(byId('settings-page')).toBeInTheDocument());
    const emptyBucket = {
      wordProgress: {},
      storyProgress: {},
      customDictionaryEntries: [],
      listeningMisses: {},
    };
    const json = serializeBackup({
      settings: {},
      tags: [],
      retention: {},
      languages: { zh: emptyBucket, ru: emptyBucket, es: emptyBucket, fr: emptyBucket },
    } as any);
    const file = new File([json], 'french-backup.json', { type: 'application/json' });
    fireEvent.change(byId('backup-import-input')!, { target: { files: [file] } });
    await waitFor(() => expect(byId('backup-preview')).not.toBeNull());
    expect(byId('backup-preview-fr')).toHaveTextContent(
      'French: 0 words · 0 stories · 0 custom',
    );
    expect(byId('backup-preview-es')).toHaveTextContent('Spanish:');
  });
});
