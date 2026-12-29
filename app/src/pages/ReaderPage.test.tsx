import { afterEach, describe, expect, it } from 'vitest';
import userEvent from '@testing-library/user-event';
import { renderApp, screen, waitFor, testCatalog, defaultApiMock } from '../test/utils';
import { kvGet } from '../lib/db';
import { cancelAllPreloads, preloadedClipKeys } from '../lib/audio/clipPlayer';

afterEach(() => {
  try {
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('ReaderPage', () => {
  it('renders story title, chapters, sentences, tokens and the audio player', async () => {
    const { container } = await renderApp({ route: '/stories/1', signedIn: true });

    await waitFor(() => expect(document.title).toContain('My First Day'));
    expect(container.querySelector('#reader-page')).toHaveAttribute('data-chapter-id', '101');
    expect(container.querySelector('#reader-top-bar')).toBeInTheDocument();
    expect(container.querySelector('#reader-back-link')).toHaveAttribute('href', '/');
    expect(screen.getByText('第一章')).toBeInTheDocument();
    expect(screen.getByText('第二章')).toBeInTheDocument();
    expect(container.querySelector('#sentence-101001')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '你好' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '学习' })).toBeInTheDocument();
    expect(container.querySelector('#audio-player')).toBeInTheDocument();
    expect(container.querySelector('#audio-chapter-label')?.textContent).toContain('Chapter 1/2');
    expect(container.querySelector('#audio-word-total')?.textContent).toBe('6');
    expect(container.querySelector('#audio-current-word')?.textContent).toBe('你好');
    expect(container.querySelector('#site-footer')).toBeNull();
    expect(container.querySelector('#bottom-nav')).toBeNull();
  });

  it('opens the word sheet on token click and marks a word as known', async () => {
    const user = userEvent.setup();
    const { container } = await renderApp({ route: '/stories/1', signedIn: true });

    await user.click(screen.getByRole('button', { name: '你好' }));

    expect(container.querySelector('#word-sheet')).toBeInTheDocument();
    expect(container.querySelector('#word-sheet-surface')?.textContent).toBe('你好');
    expect(container.querySelector('#word-sheet-pinyin')?.textContent).toBe('nǐ hǎo');
    expect(container.querySelector('#word-sheet-hsk')?.textContent).toContain('HSK 1');
    expect(container.querySelector('#word-sheet-definitions')?.textContent).toContain('you');
    expect(container.querySelector('#word-sheet-status')?.textContent).toBe('Not saved yet');
    const pleco = container.querySelector('#word-sheet-pleco');
    expect(pleco?.tagName).toBe('A');
    expect(pleco?.getAttribute('href')).toContain('plecoapi://x-callback-url/df?hw=');
    expect(pleco?.getAttribute('href')).toContain('sec=dict');

    const knownButton = container.querySelector<HTMLButtonElement>('#mark-known-button');
    expect(knownButton).not.toBeNull();
    await user.click(knownButton!);

    expect(container.querySelector('#word-sheet-status')?.textContent).toBe('Known');
    expect(knownButton).toHaveAttribute('aria-pressed', 'true');
    const tokenButton = container.querySelector('[data-token-id][data-entry-id="1"]');
    expect(tokenButton).toHaveAttribute('data-status', 'known');
    expect(screen.getByText(/Marked “你好” as known\./)).toBeInTheDocument();

    await waitFor(async () => {
      const state = await kvGet<any>('app-state-v1');
      expect(state.wordProgress['1']?.status).toBe('known');
      expect(state.wordProgress['1']?.referenceSentenceId).toBe(101001);
    });
  });

  it('toggles pinyin mode, show English, and theme from the settings sheet and persists them', async () => {
    const user = userEvent.setup();
    const { container } = await renderApp({ route: '/stories/1', signedIn: true });
    const page = container.querySelector('#reader-page')!;

    expect(page).toHaveAttribute('data-pinyin-mode', 'smart');
    expect(page).toHaveAttribute('data-show-english', 'false');
    expect(page).toHaveAttribute('data-theme', 'light');
    expect(screen.queryByText('Hello, I am a student.')).toBeNull();

    await user.click(container.querySelector('#reader-settings-button')!);
    expect(container.querySelector('#reader-settings-sheet')).toBeInTheDocument();

    await user.click(container.querySelector('#pinyin-mode-full')!);
    expect(page).toHaveAttribute('data-pinyin-mode', 'full');
    expect(container.querySelector('#pinyin-mode-full')).toHaveAttribute('aria-pressed', 'true');

    await user.click(container.querySelector('#show-english-toggle')!);
    expect(page).toHaveAttribute('data-show-english', 'true');
    expect(screen.getByText('Hello, I am a student.')).toBeInTheDocument();

    await user.click(container.querySelector('#theme-warm')!);
    expect(page).toHaveAttribute('data-theme', 'warm');
    expect(document.documentElement.getAttribute('data-theme')).toBe('warm');

    await user.click(container.querySelector('#font-size-large')!);
    expect(page).toHaveAttribute('data-font-size', 'large');
    expect(container.querySelector('#sentence-101001 > div')?.className).toContain('text-3xl');

    // Whole-story toggle switches to single chapter with tabs.
    expect(page).toHaveAttribute('data-continuous-reading', 'true');
    expect(container.querySelector('#chapter-tabs')).toBeNull();
    await user.click(container.querySelector('#continuous-reading-toggle')!);
    expect(page).toHaveAttribute('data-continuous-reading', 'false');
    expect(container.querySelector('#chapter-tabs')).toBeInTheDocument();
    expect(container.querySelector('#sentence-102001')).toBeNull();

    // Shadow reading pause presets + custom input.
    await user.click(container.querySelector('#shadow-reading-toggle')!);
    expect(container.querySelector('#shadow-pause-controls')).toBeInTheDocument();
    await user.click(container.querySelector('#shadow-pause-option-5')!);
    expect(page).toHaveAttribute('data-shadow-pause-seconds', '5.0');
    await user.click(container.querySelector('#shadow-pause-option-custom')!);
    const shadowInput = container.querySelector<HTMLInputElement>('#shadow-pause-seconds')!;
    expect(shadowInput).toHaveValue(5);
    await user.clear(shadowInput);
    await user.type(shadowInput, '7.5');
    expect(page).toHaveAttribute('data-shadow-pause-seconds', '7.5');

    // Repeat sentence toggle + preset.
    expect(container.querySelector('#repeat-pause-controls')).toBeNull();
    await user.click(container.querySelector('#repeat-sentence-toggle')!);
    expect(container.querySelector('#repeat-pause-controls')).toBeInTheDocument();
    await user.click(container.querySelector('#repeat-pause-option-8')!);
    expect(page).toHaveAttribute('data-repeat-pause-seconds', '8.0');

    await waitFor(async () => {
      const state = await kvGet<any>('app-state-v1');
      expect(state.settings.pinyinMode).toBe('full');
      expect(state.settings.showEnglish).toBe(true);
      expect(state.settings.theme).toBe('warm');
      expect(state.settings.fontSize).toBe('large');
      expect(state.settings.continuousReading).toBe(false);
      expect(state.settings.shadowReading).toBe(true);
      expect(state.settings.shadowPauseSeconds).toBe(7.5);
      expect(state.settings.repeatSentence).toBe(true);
      expect(state.settings.repeatPauseSeconds).toBe(8);
    });
  });

  it('navigates chapters and persists reading progress', async () => {
    const user = userEvent.setup();
    const { container } = await renderApp({
      route: '/stories/1',
      signedIn: true,
      state: { settings: { continuousReading: false } },
    });
    const page = container.querySelector('#reader-page')!;

    expect(page).toHaveAttribute('data-chapter-id', '101');
    expect(container.querySelector('#chapter-tab-101')).toHaveAttribute('aria-selected', 'true');
    expect(container.querySelector('#sentence-101001')).toBeInTheDocument();
    expect(container.querySelector('#sentence-102001')).toBeNull();
    expect(container.querySelector('#chapter-prev-button')).toBeDisabled();

    await user.click(container.querySelector('#chapter-tab-102')!);

    expect(page).toHaveAttribute('data-chapter-id', '102');
    expect(container.querySelector('#chapter-tab-102')).toHaveAttribute('aria-selected', 'true');
    expect(container.querySelector('#chapter-tab-101')).toHaveAttribute('aria-selected', 'false');
    expect(container.querySelector('#sentence-102001')).toBeInTheDocument();
    expect(container.querySelector('#sentence-101001')).toBeNull();
    expect(container.querySelector('#reader-progress-label')?.textContent).toBe('2/2');
    expect(container.querySelector('#reader-chapter-position')?.textContent).toContain(
      'Chapter 2 / 2',
    );

    await waitFor(async () => {
      const state = await kvGet<any>('app-state-v1');
      expect(state.storyProgress['1']?.chapterId).toBe(102);
      expect(state.storyProgress['1']?.sentenceId).toBe(102001);
      expect(state.storyProgress['1']?.percentComplete).toBe(100);
      expect(state.storyProgress['1']?.lastReadAt).toBeTruthy();
    });

    await user.click(container.querySelector('#chapter-prev-button')!);
    expect(page).toHaveAttribute('data-chapter-id', '101');
    expect(container.querySelector('#sentence-101001')).toBeInTheDocument();

    await waitFor(async () => {
      const state = await kvGet<any>('app-state-v1');
      expect(state.storyProgress['1']?.chapterId).toBe(101);
      expect(state.storyProgress['1']?.sentenceId).toBe(101001);
      expect(state.storyProgress['1']?.percentComplete).toBe(33.3);
    });
  });

  it('clicking a sentence seeks the audio and updates current sentence + progress', async () => {
    const user = userEvent.setup();
    const { container } = await renderApp({ route: '/stories/1', signedIn: true });

    expect(container.querySelector('#sentence-101001')).toHaveAttribute('data-current', 'true');
    expect(container.querySelector('#sentence-101002')).toHaveAttribute('data-current', 'false');

    await user.click(container.querySelector('#sentence-101002')!);

    expect(container.querySelector('#sentence-101002')).toHaveAttribute('data-current', 'true');
    expect(container.querySelector('#sentence-101001')).toHaveAttribute('data-current', 'false');
    expect(container.querySelector('#audio-player')).toHaveAttribute('data-seek-ms', '1600');
    expect(container.querySelector('#audio-player')).toHaveAttribute('data-seek-request', '1');
    expect(container.querySelector('#reader-page')).toHaveAttribute('data-sentence-id', '101002');

    await waitFor(async () => {
      const state = await kvGet<any>('app-state-v1');
      expect(state.storyProgress['1']?.sentenceId).toBe(101002);
      expect(state.storyProgress['1']?.percentComplete).toBe(66.7);
    });
  });

  it('steps words and lines from the sticky audio player', async () => {
    const user = userEvent.setup();
    const { container } = await renderApp({
      route: '/stories/1',
      signedIn: true,
      state: { settings: { continuousReading: false } },
    });

    expect(container.querySelector('#audio-word-current')?.textContent).toBe('1');
    expect(container.querySelector('#audio-current-word')?.textContent).toBe('你好');

    await user.click(container.querySelector('#audio-next-button')!);
    await waitFor(() => {
      expect(container.querySelector('#audio-word-current')?.textContent).toBe('2');
    });
    expect(container.querySelector('#audio-current-word')?.textContent).toBe('我');

    await user.click(container.querySelector('#audio-next-10-button')!);
    await waitFor(() => {
      expect(container.querySelector('#sentence-101002')).toHaveAttribute('data-current', 'true');
    });
    expect(container.querySelector('#audio-player')).toHaveAttribute('data-seek-ms', '1600');
  });

  it('resumes from saved progress (chapter 2) on mount', async () => {
    const { container } = await renderApp({
      route: '/stories/1',
      signedIn: true,
      state: {
        settings: { continuousReading: false },
        storyProgress: {
          '1': {
            storyId: 1,
            chapterId: 102,
            sentenceId: 102001,
            percentComplete: 100,
            completedAt: null,
            lastReadAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
          },
        },
      },
    });

    expect(container.querySelector('#reader-page')).toHaveAttribute('data-chapter-id', '102');
    expect(container.querySelector('#chapter-tab-102')).toHaveAttribute('aria-selected', 'true');
    expect(container.querySelector('#sentence-102001')).toHaveAttribute('data-current', 'true');
    expect(container.querySelector('#audio-player')).toHaveAttribute('data-chapter-id', '102');
  });

  it('shows a sign-in prompt instead of mark buttons for guests', async () => {
    const user = userEvent.setup();
    const { container } = await renderApp({ route: '/stories/1', signedIn: false });

    await user.click(screen.getByRole('button', { name: '你好' }));

    expect(container.querySelector('#word-sheet')).toBeInTheDocument();
    expect(container.querySelector('#word-sheet-sign-in')).toBeInTheDocument();
    expect(container.querySelector('#word-sheet-sign-in-link')).toHaveAttribute(
      'href',
      '/users/log-in',
    );
    expect(container.querySelector('#mark-known-button')).toBeNull();
    expect(container.querySelector('#mark-learning-button')).toBeNull();
    expect(container.querySelector('#mark-needs-practice-button')).toBeNull();
    expect(container.querySelector('#word-sheet-definitions')?.textContent).toContain('you');

    await user.click(container.querySelector('#word-sheet-close')!);
    await user.click(container.querySelector('#reader-settings-button')!);
    expect(container.querySelector('#reader-settings-guest-note')).toBeInTheDocument();
  });

  it('gates external custom stories behind terms acceptance and supports upvoting', async () => {
    const user = userEvent.setup();
    const baseStory = testCatalog.stories[0];
    const customStory = {
      ...baseStory,
      id: 999,
      slug: 'custom-999',
      source: 'custom',
      titleZh: '定制故事',
      titleEn: 'Custom Tale',
      chapters: baseStory.chapters.map((chapter) => ({
        ...chapter,
        id: chapter.id + 9000,
        sentences: chapter.sentences.map((sentence) => ({
          ...sentence,
          id: sentence.id + 9_000_000,
        })),
      })),
    };
    sessionStorage.setItem('bf:external-story:999', JSON.stringify(customStory));

    const baseApi = defaultApiMock({ signedIn: true });
    const pendingUser = {
      id: 1,
      username: 'demo',
      credits: 150,
      termsAcceptedAt: null,
      createdAt: '2026-01-01T00:00:00Z',
    };
    const { container } = await renderApp({
      route: '/stories/999',
      signedIn: true,
      state: { user: pendingUser },
      api: ({ method, path, query, body, headers }) => {
        if (path === '/api/v1/me' && method === 'GET') {
          return { user: pendingUser, settings: null };
        }
        return baseApi({ method, path, query, body, headers });
      },
    });

    expect(container.querySelector('#reader-terms-gate')).toBeInTheDocument();
    expect(container.querySelector('#reader-terms-checkbox')).toBeRequired();
    expect(container.querySelector('#reader-terms-link')).toHaveAttribute(
      'href',
      '/terms#custom-stories',
    );
    expect(container.querySelector('#reader-content')).toBeNull();
    expect(container.querySelector('#audio-player')).toBeNull();
    expect(container.querySelector('#reader-upvote-button')).toBeNull();

    await user.click(container.querySelector('#reader-terms-checkbox')!);
    await user.click(container.querySelector('#reader-terms-accept')!);

    await waitFor(() => {
      expect(container.querySelector('#reader-terms-gate')).toBeNull();
    });
    expect(container.querySelector('#reader-content')).toBeInTheDocument();
    expect(container.querySelector('#audio-player')).toBeInTheDocument();
    expect(screen.getByText('Terms of Service accepted.')).toBeInTheDocument();

    const upvote = container.querySelector('#reader-upvote-button')!;
    expect(upvote).toHaveAttribute('aria-pressed', 'false');
    expect(container.querySelector('#reader-upvote-count')?.textContent).toBe('0');
    await user.click(upvote);
    await waitFor(() => {
      expect(container.querySelector('#reader-upvote-button')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    });
    expect(container.querySelector('#reader-upvote-count')?.textContent).toBe('1');
  });

  it('preloads the next sentence audio during idle time', async () => {
    cancelAllPreloads();
    await renderApp({ route: '/stories/1', signedIn: true });
    await waitFor(
      () => {
        expect(preloadedClipKeys()).toContain('seed/audio/test/chapter-1/sentence-2.mp3');
      },
      { timeout: 2500 },
    );
    cancelAllPreloads();
  });

  it('cancels pending preloads when leaving the reader', async () => {
    cancelAllPreloads();
    const { unmount } = await renderApp({ route: '/stories/1', signedIn: true });
    await waitFor(
      () => {
        expect(preloadedClipKeys()).toContain('seed/audio/test/chapter-1/sentence-2.mp3');
      },
      { timeout: 2500 },
    );
    unmount();
    await waitFor(() => expect(preloadedClipKeys()).toEqual([]));
  });
});
