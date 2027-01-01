import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fireEvent } from '@testing-library/react';
import {
  defaultApiMock,
  renderApp,
  testEsCatalog,
  testEsStories,
  waitFor,
} from '../test/utils';
import type { Catalog, Story } from '../lib/types';
import { serializeBackup } from '../lib/backup';

const byId = (id: string) => document.getElementById(id);

// Mirrors ListeningGamePage.test: fake-indexeddb blocks deleteDatabase while
// another connection is open, and every renderApp seeds full state via kvSet.
const realDeleteDatabase = indexedDB.deleteDatabase.bind(indexedDB);
beforeAll(() => {
  (indexedDB as any).deleteDatabase = () => undefined;
});
afterAll(() => {
  (indexedDB as any).deleteDatabase = realDeleteDatabase;
});

function esRender(route: string, opts: Record<string, any> = {}) {
  return renderApp({
    route,
    language: 'es',
    signedIn: true,
    api: defaultApiMock({ signedIn: true }),
    ...opts,
  });
}

function makeEsListeningCatalog(): Catalog {
  const stories: Story[] = JSON.parse(JSON.stringify(testEsStories));
  const chapter = stories[1].chapters[0];
  const template = chapter.sentences[0];
  for (let index = 0; index < 8; index += 1) {
    chapter.sentences.push({
      ...template,
      id: 930001 + index,
      position: 10 + index,
      zhText: `Hola, soy una niña número ${index + 1}.`,
      pinyin: `Hóla, soy úna níña número ${index + 1}.`,
      enText: `Hello, I am girl number ${index + 1}.`,
      audioKey: `es/seed/audio/es1-2/chapter-1/sentence-${index + 10}.mp3`,
      tokens: [],
    });
  }
  return { ...testEsCatalog, stories };
}

function makeEsSoyCatalog(): Catalog {
  const stories: Story[] = JSON.parse(JSON.stringify(testEsStories));
  const story = stories[0];
  story.chapters = [
    {
      ...story.chapters[0],
      sentences: [
        {
          ...story.chapters[0].sentences[0],
          id: 990001,
          position: 0,
          zhText: 'Soy una mujer.',
          pinyin: 'Soy úna mujér.',
          enText: 'I am a woman.',
          tokens: [
            {
              position: 0,
              surface: 'Soy',
              pinyin: 'soy',
              hskLevel: 1,
              charStart: 0,
              charEnd: 3,
              startMs: 0,
              endMs: 100,
              dictionaryEntryId: 2,
            },
          ],
        },
      ],
    },
  ];
  return { ...testEsCatalog, stories: [story] };
}

describe('Spanish UI parity (B)', () => {
  it('renders the Spanish listening game (enabled) with CEFR levels and Spanish copy', async () => {
    await esRender('/es/vocab/listen', { esCatalog: makeEsListeningCatalog() });
    await waitFor(() => expect(byId('listening-setup')).toBeInTheDocument());

    expect(byId('listening-setup-heading')).toHaveTextContent('Choose your CEFR level');
    expect(byId('listening-setup-intro')).toHaveTextContent(
      'Each game has 10 listening questions. Answer in Spanish or English. You pass a question with a score of 80 or higher. Only a correct Spanish sentence can score 100; English answers are capped at 90.',
    );
    expect(byId('listening-levels-heading')).toHaveTextContent('CEFR levels');
    expect(byId('listening-level-1')).toHaveTextContent('A1');
    expect(byId('listening-level-2')).toHaveTextContent('A2');
    expect(byId('listening-level-6')).toHaveTextContent('C2');
    expect(byId('listening-level-7')).toBeNull();
    expect(byId('listening-numbers-hub')).toBeInTheDocument();
    expect(byId('listening-numbers-practice-link')).toHaveAttribute(
      'href',
      '/es/vocab/listen/numbers',
    );
    expect(byId('listening-numbers-spot-link')).toHaveAttribute(
      'href',
      '/es/vocab/listen/numbers/spot',
    );

    fireEvent.click(byId('listening-level-1')!);
    await waitFor(() => expect(byId('listening-question')).toBeInTheDocument());
    expect(byId('listening-selection-label')).toHaveTextContent('A1 · 10 questions');
    expect(byId('listening-question')?.getAttribute('data-audio-url')).toContain(
      'es/seed/audio/',
    );
    expect(byId('listen-answer-hint')).toHaveTextContent(
      'Write the sentence in Spanish or English. A score of 100 requires a correct Spanish sentence; English answers are capped at 90.',
    );

    // Blank answer shows the Spanish blank-answer copy.
    fireEvent.submit(byId('listen-answer-form')!);
    await waitFor(() =>
      expect(byId('listen-answer-error')).toHaveTextContent(
        'Type what you heard before checking your answer.',
      ),
    );

    // Overlong answer shows the Spanish length copy.
    fireEvent.change(byId('listen-answer-input')!, {
      target: { value: 'a'.repeat(301) },
    });
    fireEvent.submit(byId('listen-answer-form')!);
    await waitFor(() =>
      expect(byId('listen-answer-error')).toHaveTextContent(
        'Your answer must be 1 to 300 characters. Enter what you heard in Spanish or English.',
      ),
    );

    // Submit an answer, grade it (API mock returns 100), and see the result.
    fireEvent.change(byId('listen-answer-input')!, {
      target: { value: 'Hola, soy una niña.' },
    });
    fireEvent.submit(byId('listen-answer-form')!);
    await waitFor(() => expect(byId('listen-result')).toBeInTheDocument());
    expect(byId('listen-result')).toHaveAttribute('data-passed', 'true');
    expect(byId('listen-score')).toHaveTextContent('100 / 100');
  });

  it('uses the CEFR empty-level copy when Spanish levels have too few sentences', async () => {
    await esRender('/es/vocab/listen');
    await waitFor(() => expect(byId('listening-empty')).toBeInTheDocument());
    expect(byId('listening-empty')).toHaveTextContent('Not enough sentences yet');
    expect(byId('listening-empty-copy')).toHaveTextContent(
      'A listening game needs at least 10 published sentences at one CEFR level.',
    );
    expect(byId('listening-level-1')).toBeDisabled();
  });

  it('renders the Spanish cloze setup with CEFR levels and Spanish story copy', async () => {
    await esRender('/es/vocab/cloze');
    await waitFor(() => expect(byId('cloze-setup')).toBeInTheDocument());
    expect(byId('cloze-setup')).toHaveTextContent(
      'Practice reading comprehension with sentences from Spanish stories or your own saved words. Works offline.',
    );
    expect(byId('cloze-setup')).toHaveTextContent('CEFR level');
    expect(byId('cloze-setup')).not.toHaveTextContent('HSK');
    expect(byId('cloze-setup')).toHaveTextContent('Sentences from Spanish stories');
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

  it('shows the inflected Spanish token surface in cloze options and the answered blank', async () => {
    await esRender('/es/vocab/cloze', { esCatalog: makeEsSoyCatalog() });
    await waitFor(() => expect(byId('cloze-setup')).toBeInTheDocument());
    fireEvent.click(byId('cloze-start')!);
    await waitFor(() => expect(byId('cloze-arena')).toBeInTheDocument());

    const correctOption = byId('cloze-option-2');
    expect(correctOption).not.toBeNull();
    expect(correctOption).toHaveAttribute('aria-label', 'Choose Soy');
    expect(correctOption).toHaveTextContent('Soy');
    expect(correctOption).not.toHaveTextContent('ser');

    fireEvent.click(correctOption!);
    await waitFor(() => expect(byId('cloze-blank')).toHaveTextContent('Soy'));
    expect(byId('cloze-sentence-text')).toHaveTextContent('Soy una mujer.');
  });

  it('shows the inflected Spanish token surface in daily cloze options and blank', async () => {
    await esRender('/es/vocab/daily', { esCatalog: makeEsSoyCatalog() });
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

    const correctOption = byId('daily-option-2');
    expect(correctOption).not.toBeNull();
    expect(correctOption).toHaveAttribute('aria-label', 'Choose Soy');
    expect(correctOption).toHaveTextContent('Soy');
    expect(correctOption).not.toHaveTextContent('ser');

    fireEvent.click(correctOption!);
    await waitFor(() => expect(byId('daily-blank')).toHaveTextContent('Soy'));
    expect(byId('daily-cloze-sentence')).toHaveTextContent('Soy una mujer.');
  });

  it('renders the Spanish daily challenge with the non-listening mix copy', async () => {
    await esRender('/es/vocab/daily');
    await waitFor(() => expect(byId('daily-status')).toBeInTheDocument());
    expect(byId('daily-page')).toHaveTextContent(
      'One short mixed challenge each day — a little reading and review.',
    );
    expect(byId('daily-page')).not.toHaveTextContent('listening');
    expect(byId('daily-status')).toHaveTextContent('Mixes cloze reading and meaning questions.');

    fireEvent.click(byId('daily-start')!);
    await waitFor(() => expect(byId('daily-arena')).toBeInTheDocument());
    const type = byId('daily-arena')?.getAttribute('data-question-type');
    expect(['cloze', 'meaning']).toContain(type);
  });

  it('gates Chinese-only Spanish routes with Spanish flash copy', async () => {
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

  it('renders Spanish custom story options with Spanish voices, CEFR level 1 default and Spanish copy', async () => {
    await esRender('/es/custom');
    await waitFor(() => expect(byId('custom-kind-step')).toBeInTheDocument());
    expect(byId('custom-kind-word_list')).toHaveTextContent(
      'Give us your own Spanish words or phrases as a pool.',
    );

    fireEvent.click(byId('custom-kind-word_list')!);
    await waitFor(() => expect(byId('custom-details-step')).toBeInTheDocument());
    expect(byId('custom-details-step')).toHaveTextContent(
      'Add a pool of Spanish words to weave into the story.',
    );

    // Level selector: CEFR A1..C2, default A1 (level 1).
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

    // Voices come from the Spanish options (Elvira default).
    const voiceSelect = byId('custom-voice') as HTMLSelectElement;
    expect(voiceSelect.value).toBe('es-ES-ElviraNeural');
    expect(
      document.querySelector('#custom-voice option[value="es-ES-XimenaNeural"]'),
    ).toBeInTheDocument();
    expect(
      document.querySelector('#custom-voice option[value="es-ES-AlvaroNeural"]'),
    ).toBeInTheDocument();

    expect(byId('custom-story-title')).toHaveAttribute('placeholder', 'Mi viaje a Madrid');
    expect(byId('custom-word-list')).toHaveAttribute('placeholder', 'hola, madre, casa');
    expect(byId('custom-word-list-help')).toHaveTextContent(
      'Separate Spanish words or phrases with spaces, commas or new lines.',
    );
    expect(byId('custom-word-list-help')).toHaveTextContent('chosen CEFR level');
    expect(byId('custom-details-step')).toHaveTextContent('Level vocabulary');
    expect(byId('custom-details-step')).toHaveTextContent(
      'Use the standard CEFR vocabulary for the chosen level.',
    );

    // Unrecognized Spanish words use the Spanish dictionary copy.
    fireEvent.change(byId('custom-word-list')!, { target: { value: 'hola, zzz' } });
    await waitFor(() => expect(byId('custom-unrecognized-words')).toBeInTheDocument(), {
      timeout: 2000,
    });
    expect(byId('custom-unrecognized-words')).toHaveTextContent(
      "These words aren't in the Spanish dictionary and will be discarded when you generate the story.",
    );
  });

  it('renders the Spanish prompt custom story copy with Madrid placeholder', async () => {
    await esRender('/es/custom/new/prompt');
    await waitFor(() => expect(byId('custom-details-step')).toBeInTheDocument());
    expect(byId('custom-details-step')).toHaveTextContent(
      'Shape the scenario, then pick a format, voice, and length for your Spanish story.',
    );
    expect(byId('custom-story-prompt')).toHaveAttribute(
      'placeholder',
      'A story about a student who gets lost in Madrid and makes a new friend.',
    );
    expect(byId('custom-details-step')).toHaveTextContent(
      "We'll keep the language within your chosen CEFR level.",
    );
  });

  it('renders Spanish community stories with CEFR filters', async () => {
    const base = defaultApiMock({ signedIn: true });
    const api = (req: Parameters<typeof base>[0]) => {
      if (req.path === '/api/v1/community/levels' && req.method === 'GET') {
        return { levels: [1, 2, 3, 4, 5, 6].map((level) => ({ level, count: 1 })) };
      }
      return base(req);
    };
    await esRender('/es/community', { api });
    await waitFor(() => expect(byId('community-page')).toBeInTheDocument());
    expect(byId('community-hsk-filters')).toHaveAttribute(
      'aria-label',
      'Filter community stories by level',
    );
    await waitFor(() => expect(byId('community-filter-hsk-1')).toBeInTheDocument());
    expect(byId('community-filter-hsk-1')).toHaveTextContent('A1');
    expect(byId('community-filter-hsk-6')).toHaveTextContent('C2');
    expect(byId('community-filter-hsk-7')).toBeNull();
    expect(byId('community-create-link')).toHaveAttribute('href', '/es/custom');
    expect(byId('community-offline-packs-link')).toHaveAttribute(
      'href',
      '/es/settings#offline-packs-section',
    );
  });

  it('plays Spanish car mode stories with CEFR categories and Spanish audio keys', async () => {
    await esRender('/es/car-mode', { signedIn: false });
    await waitFor(() => expect(byId('car-mode-home')).toBeInTheDocument());
    expect(byId('car-mode-vocab-link')).toHaveAttribute('href', '/es/car-mode/vocab');
    expect(byId('car-mode-stories-link')).toHaveAttribute('href', '/es/car-mode/stories');

    await esRender('/es/car-mode/stories', { signedIn: false });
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
      'Play each sentence in Spanish, play English, then play Spanish again.',
    );

    fireEvent.click(byId('car-start-button'));
    await waitFor(() => expect(byId('car-player')).toBeInTheDocument());
    expect(byId('car-player')).toHaveAttribute(
      'data-audio-url',
      'http://api.test/api/v1/media/es/seed/audio/es1-1/chapter-1.mp3',
    );
    expect(byId('car-current-zh-text')).toHaveTextContent('Hola, soy una niña.');
    expect(byId('car-current-en')).toHaveTextContent('Hello, I am a girl.');
  });

  it('renders Spanish rules with Spanish examples and es-ES language tags', async () => {
    await esRender('/es/rules');
    await waitFor(() => expect(byId('rules-page')).toBeInTheDocument());
    expect(byId('rules-title')).toHaveTextContent('Spanish rules');
    expect(byId('rules-back-link')).toHaveAttribute('href', '/es');
    expect(byId('rules-quick-facts')).toBeInTheDocument();
    expect(byId('rules-topic-progress')).toHaveTextContent('1 of 7');
    expect(byId('rule-alphabet')).toHaveTextContent('niño');
    expect(byId('rule-alphabet')?.querySelector('[lang="es-ES"]')).toBeInTheDocument();

    const topic = (id: string) =>
      byId('rules-toc')?.querySelector(`a[href="#rule-${id}"]`) as HTMLElement;
    fireEvent.click(topic('questions'));
    await waitFor(() => expect(byId('rule-questions')).toBeInTheDocument());
    expect(byId('rule-questions')).toHaveTextContent('¿Cómo estás?');
    expect(byId('rule-questions')).toHaveTextContent('¡Qué día tan bonito!');
    expect(byId('rule-questions')).not.toHaveTextContent('HSK');
  });

  it('adds the Spanish attribution and Spanish privacy/terms copy', async () => {
    await esRender('/es/attribution');
    await waitFor(() => expect(byId('attribution-page')).toBeInTheDocument());
    const page = byId('attribution-page')!;
    expect(page).toHaveTextContent('Spanish vocabulary and stories');
    expect(page).toHaveTextContent(
      'The bundled Spanish starter dictionary and seed stories are original curated development content; frequency ranks are derived from the hermitdave/FrequencyWords Spanish list (MIT). Audio is synthesized with Azure AI Speech Spanish neural voices. Full notices live in priv/data/es/ATTRIBUTION.md; the bundled copy is content/es/ATTRIBUTION.md.',
    );
    // Existing Chinese/Russian sections remain.
    expect(page).toHaveTextContent('Chinese vocabulary and stories');
    expect(page).toHaveTextContent('Russian vocabulary and stories');

    await esRender('/es/privacy');
    await waitFor(() => expect(byId('privacy-page')).toBeInTheDocument());
    expect(byId('privacy-page')).toHaveTextContent('Spanish graded-reading app');
    expect(byId('privacy-page')).toHaveTextContent('CEFR level');
    expect(byId('privacy-page')).not.toHaveTextContent('HSK level');

    await esRender('/es/terms');
    await waitFor(() => expect(byId('terms-page')).toBeInTheDocument());
    expect(byId('terms-page')).toHaveTextContent('Spanish graded reader');
    expect(byId('terms-page')).toHaveTextContent('hermitdave/FrequencyWords Spanish list');
  });

  it('renders Spanish More and account/progress CEFR copy with feature-gated links', async () => {
    await esRender('/es/more');
    await waitFor(() => expect(byId('more-page')).toBeInTheDocument());
    expect(byId('more-rules-link')).toHaveTextContent('Spanish rules');
    expect(byId('more-rules-link')).toHaveAttribute('href', '/es/rules');
    expect(byId('more-listening-game-link')).toHaveAttribute('href', '/es/vocab/listen');
    expect(byId('more-number-listen-link')).toHaveAttribute('href', '/es/vocab/listen/numbers');
    expect(byId('more-number-spot-link')).toHaveAttribute(
      'href',
      '/es/vocab/listen/numbers/spot',
    );
    expect(byId('more-custom-link')).toHaveAttribute('href', '/es/custom');
    expect(byId('more-custom-stories-link')).toHaveAttribute('href', '/es/custom/stories');
    expect(byId('more-tone-guess-link')).toBeNull();
    expect(byId('more-practice-link')).toBeNull();
    expect(byId('more-group-speaking')).toBeNull();

    await esRender('/es/account');
    await waitFor(() => expect(byId('account-page')).toBeInTheDocument());
    expect(byId('account-settings-link')).toHaveTextContent(
      'Stress marks, theme, font size, and audio',
    );
    expect(byId('account-progress-link')).toHaveAttribute('href', '/es/progress');

    await esRender('/es/progress');
    await waitFor(() => expect(byId('progress-page')).toBeInTheDocument());
    expect(byId('progress-page')).toHaveTextContent('Vocabulary by CEFR level');
    expect(byId('progress-page')).not.toHaveTextContent('Vocabulary by HSK level');
  });

  it('lists Spanish in backup restore preview labels', async () => {
    await esRender('/es/settings');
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
      languages: { zh: emptyBucket, ru: emptyBucket, es: emptyBucket },
    } as any);
    const file = new File([json], 'spanish-backup.json', { type: 'application/json' });
    fireEvent.change(byId('backup-import-input')!, { target: { files: [file] } });
    await waitFor(() => expect(byId('backup-preview')).not.toBeNull());
    expect(byId('backup-preview-es')).toHaveTextContent(
      'Spanish: 0 words · 0 stories · 0 custom',
    );
    expect(byId('backup-preview-zh')).toHaveTextContent('Chinese:');
    expect(byId('backup-preview-ru')).toHaveTextContent('Russian:');
  });

  it('shows the number-audio offline pack copy on Spanish settings', async () => {
    await esRender('/es/settings');
    await waitFor(() => expect(byId('settings-page')).toBeInTheDocument());
    await waitFor(() => expect(byId('pack-list')).toBeInTheDocument());
    expect(byId('pack-list')).toHaveTextContent(
      'Download number audio or community stories explicitly.',
    );
  });
});
