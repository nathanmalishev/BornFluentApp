import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent } from '@testing-library/react';
import { renderApp, screen, waitFor, defaultApiMock } from '../test/utils';
import { testStories } from '../test/fixtures';
import type { CommunityStory, Story } from '../lib/types';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
}

function cloneStory(story: Story, mutate: (copy: Story) => void): Story {
  const copy: Story = JSON.parse(JSON.stringify(story));
  mutate(copy);
  return copy;
}

describe('CarModePage', () => {
  it('renders the select step with fixture stories, search, categories, and selection', async () => {
    await renderApp({ route: '/car-mode/stories', signedIn: false });

    expect(byId('car-mode-title')).toHaveTextContent('Select stories');
    expect(byId('car-category-hsk-1')).toBeInTheDocument();
    expect(byId('car-category-hsk-2')).toBeInTheDocument();
    expect(byId('car-category-hsk-1')).toHaveTextContent('2');
    expect(byId('car-category-hsk-2')).toHaveTextContent('1');

    expect(byId('car-story-option-1')).toBeInTheDocument();
    expect(byId('car-story-option-2')).toBeInTheDocument();
    expect(byId('car-story-option-3')).toBeInTheDocument();
    expect(byId('car-story-option-1')).toHaveTextContent('My First Day');
    expect(byId('car-story-option-1')).toHaveTextContent('我的第一天');
    expect(byId('car-story-option-1')).toHaveTextContent('HSK 1');
    expect(byId('car-story-option-1')).toHaveTextContent('2 chapters');
    expect(byId('car-story-option-1')).toHaveTextContent('Official');

    expect(byId('car-selected-count')).toHaveTextContent('No stories selected');
    expect(byId('car-continue-button')).toBeDisabled();
    expect(byId('car-story-range')).toHaveTextContent('1-3 of 3');
    expect(byId('car-story-page-label')).toHaveTextContent('Page 1 of 1');
    expect(byId('car-story-prev-page')).toBeDisabled();
    expect(byId('car-story-next-page')).toBeDisabled();

    // Category toggle selects all HSK 1 stories, clicking again clears them.
    fireEvent.click(byId('car-category-hsk-1'));
    expect(byId('car-story-option-1')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('car-story-option-2')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('car-story-option-3')).toHaveAttribute('aria-pressed', 'false');
    expect(byId('car-category-hsk-1')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('car-selected-count')).toHaveTextContent('2 stories selected');
    expect(byId('car-continue-button')).toBeEnabled();

    fireEvent.click(byId('car-category-hsk-1'));
    expect(byId('car-selected-count')).toHaveTextContent('No stories selected');
    expect(byId('car-continue-button')).toBeDisabled();

    // Manual selection + clear.
    fireEvent.click(byId('car-story-option-1'));
    expect(byId('car-story-option-1')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('car-selected-count')).toHaveTextContent('1 story selected');
    expect(byId('car-clear-selection')).toBeInTheDocument();
    fireEvent.click(byId('car-clear-selection'));
    expect(byId('car-story-option-1')).toHaveAttribute('aria-pressed', 'false');
    expect(byId('car-selected-count')).toHaveTextContent('No stories selected');

    // Search filters the list and has an empty state with clear button.
    const search = byId<HTMLInputElement>('car-story-search');
    fireEvent.change(search, { target: { value: 'Friend' } });
    expect(byId('car-story-option-2')).toBeInTheDocument();
    expect(document.getElementById('car-story-option-1')).toBeNull();
    expect(byId('car-story-range')).toHaveTextContent('1-1 of 1');
    expect(byId('car-story-page-label')).toHaveTextContent('Page 1 of 1');

    fireEvent.change(search, { target: { value: 'zzz-no-match' } });
    expect(byId('car-stories-search-empty')).toBeInTheDocument();
    expect(document.getElementById('car-story-list')).toBeNull();
    fireEvent.click(byId('car-clear-story-search'));
    expect(byId('car-story-range')).toHaveTextContent('1-3 of 3');
    expect(byId('car-story-option-1')).toBeInTheDocument();
  });

  it('includes community stories with author and kind pill (best-effort API)', async () => {
    const communityStory = cloneStory(testStories[2], (copy) => {
      copy.id = 42;
      copy.slug = 'community-tale';
      copy.titleEn = 'Community Tale';
      copy.titleZh = '社区故事';
      copy.hskLevel = 1;
      copy.source = 'custom';
    });
    const upstream = defaultApiMock({ signedIn: false });
    const communityItem: CommunityStory = {
      story: communityStory,
      author_username: 'alice',
      word_list: ['故事'],
      upvotes_count: 3,
      upvoted: false,
      created_at: '2026-01-01T00:00:00Z',
    };
    await renderApp({
      route: '/car-mode/stories',
      signedIn: false,
      api: (req) => {
        if (req.path === '/api/v1/community/stories' && req.method === 'GET') {
          return { stories: [communityItem], liked: [] };
        }
        return upstream(req);
      },
    });

    await waitFor(() => expect(byId('car-story-option-42')).toBeInTheDocument());
    expect(byId('car-story-option-42')).toHaveTextContent('Community Tale');
    expect(byId('car-story-option-42')).toHaveTextContent('Community');
    expect(byId('car-story-option-42')).toHaveTextContent('@alice');
    expect(byId('car-category-hsk-1')).toHaveTextContent('3');
    expect(byId('car-story-range')).toHaveTextContent('1-4 of 4');

    fireEvent.click(byId('car-category-hsk-1'));
    expect(byId('car-selected-count')).toHaveTextContent('3 stories selected');
    expect(byId('car-story-option-42')).toHaveAttribute('aria-pressed', 'true');
  });

  it('navigates to options, toggles English/Shadow/Repeat options, and starts playback', async () => {
    await renderApp({ route: '/car-mode/stories', signedIn: false });

    fireEvent.click(byId('car-story-option-1'));
    fireEvent.click(byId('car-continue-button'));

    expect(byId('car-mode-title')).toHaveTextContent('Set up playback');
    expect(byId('car-mode-options')).toBeInTheDocument();
    expect(byId('car-options-selected-count')).toHaveTextContent('1 story selected');

    // English mode toggle + pause presets/custom.
    expect(byId('car-english-mode-toggle')).toHaveAttribute('aria-checked', 'false');
    expect(document.getElementById('car-english-mode-pause-controls')).toBeNull();
    fireEvent.click(byId('car-english-mode-toggle'));
    expect(byId('car-english-mode-toggle')).toHaveAttribute('aria-checked', 'true');
    expect(byId('car-english-mode-pause-controls')).toBeInTheDocument();
    expect(byId('car-english-mode-pause-label')).toHaveTextContent('3s');

    fireEvent.click(byId('car-english-mode-pause-option-5'));
    expect(byId('car-english-mode-pause-option-5')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('car-english-mode-pause-label')).toHaveTextContent('5s');

    fireEvent.click(byId('car-english-mode-pause-option-custom'));
    expect(byId('car-english-mode-pause-seconds')).toBeInTheDocument();
    expect(byId('car-english-mode-pause-option-5')).toHaveAttribute('aria-pressed', 'false');
    fireEvent.change(byId('car-english-mode-pause-seconds'), { target: { value: '7.5' } });
    expect(byId('car-english-mode-pause-label')).toHaveTextContent('7.5s');
    fireEvent.change(byId('car-english-mode-pause-seconds'), { target: { value: '99' } });
    expect(byId('car-english-mode-pause-label')).toHaveTextContent('7.5s');
    expect(byId<HTMLInputElement>('car-english-mode-pause-seconds').value).toBe('7.5');

    fireEvent.click(byId('car-english-mode-toggle'));
    expect(document.getElementById('car-english-mode-pause-controls')).toBeNull();
    fireEvent.click(byId('car-english-mode-toggle'));
    expect(byId('car-english-mode-pause-label')).toHaveTextContent('7.5s');

    // Shadow mode toggles independently and has its own pause value (default 3s,
    // independent of the English mode pause of 7.5s).
    expect(document.getElementById('car-shadow-pause-controls')).toBeNull();
    fireEvent.click(byId('car-shadow-mode-toggle'));
    expect(byId('car-shadow-mode-toggle')).toHaveAttribute('aria-checked', 'true');
    expect(byId('car-english-mode-toggle')).toHaveAttribute('aria-checked', 'true');
    expect(byId('car-shadow-pause-controls')).toBeInTheDocument();
    expect(byId('car-shadow-pause-label')).toHaveTextContent('3s');
    expect(byId('car-english-mode-pause-label')).toHaveTextContent('7.5s');
    fireEvent.click(byId('car-shadow-pause-option-5'));
    expect(byId('car-shadow-pause-option-5')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('car-shadow-pause-label')).toHaveTextContent('5s');
    // Changing shadow pause does not alter the English pause.
    expect(byId('car-english-mode-pause-label')).toHaveTextContent('7.5s');

    // Toggling English mode off leaves Shadow mode on.
    fireEvent.click(byId('car-english-mode-toggle'));
    expect(byId('car-english-mode-toggle')).toHaveAttribute('aria-checked', 'false');
    expect(byId('car-shadow-mode-toggle')).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(byId('car-english-mode-toggle'));
    expect(byId('car-english-mode-toggle')).toHaveAttribute('aria-checked', 'true');
    expect(byId('car-english-mode-pause-label')).toHaveTextContent('7.5s');

    // Repeat sentence + repeat pause presets/custom.
    expect(document.getElementById('car-repeat-pause-controls')).toBeNull();
    fireEvent.click(byId('car-repeat-sentence-toggle'));
    expect(byId('car-repeat-sentence-toggle')).toHaveAttribute('aria-checked', 'true');
    expect(byId('car-repeat-pause-controls')).toBeInTheDocument();
    expect(byId('car-repeat-pause-label')).toHaveTextContent('3s');
    fireEvent.click(byId('car-repeat-pause-option-5'));
    expect(byId('car-repeat-pause-option-5')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('car-repeat-pause-label')).toHaveTextContent('5s');
    fireEvent.click(byId('car-repeat-pause-option-custom'));
    fireEvent.change(byId('car-repeat-pause-seconds'), { target: { value: '6.5' } });
    expect(byId('car-repeat-pause-label')).toHaveTextContent('6.5s');

    // Repeat story + count validation (default 2, range 2..50).
    expect(document.getElementById('car-repeat-story-controls')).toBeNull();
    fireEvent.click(byId('car-repeat-story-toggle'));
    expect(byId('car-repeat-story-toggle')).toHaveAttribute('aria-checked', 'true');
    expect(byId<HTMLInputElement>('car-repeat-story-count').value).toBe('2');
    fireEvent.change(byId('car-repeat-story-count'), { target: { value: '3' } });
    expect(byId<HTMLInputElement>('car-repeat-story-count').value).toBe('3');
    fireEvent.change(byId('car-repeat-story-count'), { target: { value: '0' } });
    expect(byId<HTMLInputElement>('car-repeat-story-count').value).toBe('3');
    fireEvent.change(byId('car-repeat-story-count'), { target: { value: '51' } });
    expect(byId<HTMLInputElement>('car-repeat-story-count').value).toBe('3');
    fireEvent.change(byId('car-repeat-story-count'), { target: { value: '1' } });
    expect(byId<HTMLInputElement>('car-repeat-story-count').value).toBe('3');

    fireEvent.click(byId('car-start-button'));

    expect(byId('car-mode-title')).toHaveTextContent('Now playing');
    expect(byId('car-player')).toBeInTheDocument();
    expect(document.getElementById('bottom-nav')).toBeNull();
    expect(byId('car-player')).toHaveAttribute('data-shadow-enabled', 'true');
    expect(byId('car-player')).toHaveAttribute('data-english-mode', 'true');
    expect(byId('car-player')).toHaveAttribute('data-shadow-mode', 'true');
    expect(byId('car-player')).toHaveAttribute('data-english-mode-pause-seconds', '7.5');
    expect(byId('car-player')).toHaveAttribute('data-shadow-pause-seconds', '5.0');
    expect(byId('car-player')).toHaveAttribute('data-repeat-sentence', 'true');
    expect(byId('car-player')).toHaveAttribute('data-repeat-pause-seconds', '6.5');
    expect(byId('car-player')).toHaveAttribute('data-speed', '1.0');
    expect(byId('car-story-play-progress')).toHaveTextContent('Play 1/3');
    expect(byId('car-current-story-title')).toHaveTextContent('My First Day');
    expect(byId('car-current-zh-text')).toHaveTextContent('你好，我是学生。');

    await waitFor(() => {
      const checkpoint = JSON.parse(localStorage.getItem('bornfluent-car-checkpoint') || 'null');
      expect(checkpoint).toMatchObject({
        chapter_id: '101',
        story_id: '1',
        sentence_id: '101001',
        playing: true,
      });
    });
  });

  it('renders the play step and drives sentence/story controls', async () => {
    await renderApp({ route: '/car-mode/stories', signedIn: false });

    fireEvent.click(byId('car-story-option-1'));
    fireEvent.click(byId('car-continue-button'));
    fireEvent.click(byId('car-start-button'));

    await waitFor(() => expect(byId('car-player')).toBeInTheDocument());
    expect(document.getElementById('bottom-nav')).toBeNull();
    expect(byId('car-mode-title')).toHaveTextContent('Now playing');
    expect(byId('car-current-story-title')).toHaveTextContent('My First Day');
    expect(byId('car-current-story-subtitle')).toHaveTextContent('我的第一天');
    expect(byId('car-story-progress')).toHaveTextContent('Story 1/1');
    expect(byId('car-player')).toHaveAttribute(
      'data-media-artist',
      '1/1 · Chapter One · 1/2',
    );
    expect(byId('car-chapter-progress')).toHaveTextContent('Chapter 1/2');
    expect(byId('car-sentence-progress')).toHaveTextContent('Sentence 1/2');
    expect(byId('car-current-zh-text')).toHaveTextContent('你好，我是学生。');
    expect(byId('car-current-pinyin')).toHaveTextContent('nǐ hǎo, wǒ shì xuésheng.');
    expect(byId('car-current-en')).toHaveTextContent('Hello, I am a student.');

    expect(byId('car-prev-story-button')).toBeDisabled();
    expect(byId('car-prev-sentence-button')).toBeDisabled();
    expect(byId('car-next-sentence-button')).toBeEnabled();
    expect(byId('car-next-story-button')).toBeDisabled();

    // Play/pause toggles.
    expect(byId('car-play-button')).toHaveAttribute('aria-label', 'Pause car mode');
    fireEvent.click(byId('car-play-button'));
    await waitFor(() =>
      expect(byId('car-play-button')).toHaveAttribute('aria-label', 'Play car mode'),
    );
    expect(byId('car-player')).toHaveAttribute('data-playing', 'false');
    fireEvent.click(byId('car-play-button'));
    await waitFor(() =>
      expect(byId('car-play-button')).toHaveAttribute('aria-label', 'Pause car mode'),
    );

    // Next sentence within chapter.
    fireEvent.click(byId('car-next-sentence-button'));
    await waitFor(() =>
      expect(byId('car-current-zh-text')).toHaveTextContent('我喜欢学习。'),
    );
    expect(byId('car-sentence-progress')).toHaveTextContent('Sentence 2/2');
    expect(byId('car-prev-sentence-button')).toBeEnabled();

    // Next sentence crosses into the next chapter.
    fireEvent.click(byId('car-next-sentence-button'));
    await waitFor(() =>
      expect(byId('car-current-zh-text')).toHaveTextContent('我们去学校。'),
    );
    expect(byId('car-chapter-progress')).toHaveTextContent('Chapter 2/2');
    expect(byId('car-sentence-progress')).toHaveTextContent('Sentence 1/1');

    // Previous sentence crosses back to the previous chapter's last sentence.
    fireEvent.click(byId('car-prev-sentence-button'));
    await waitFor(() =>
      expect(byId('car-current-zh-text')).toHaveTextContent('我喜欢学习。'),
    );
    expect(byId('car-chapter-progress')).toHaveTextContent('Chapter 1/2');
    expect(byId('car-sentence-progress')).toHaveTextContent('Sentence 2/2');

    // Hidden sentence data mirrors reference data attributes.
    const sentenceData = document.querySelector('#car-sentence-data [data-car-sentence-id="101002"]');
    expect(sentenceData).toBeTruthy();
    expect(sentenceData).toHaveAttribute('data-en-text', 'I like to study.');
    expect(sentenceData).toHaveAttribute('data-en-audio-key');

    // Exit returns to select and shows nav again.
    fireEvent.click(byId('car-exit-button'));
    expect(byId('car-mode-title')).toHaveTextContent('Select stories');
    expect(document.getElementById('bottom-nav')).toBeInTheDocument();
    expect(byId('car-story-option-1')).toHaveAttribute('aria-pressed', 'true');
  });

  it('navigates between selected stories with prev/next story controls', async () => {
    await renderApp({ route: '/car-mode/stories', signedIn: false });

    fireEvent.click(byId('car-story-option-1'));
    fireEvent.click(byId('car-story-option-2'));
    fireEvent.click(byId('car-continue-button'));
    fireEvent.click(byId('car-start-button'));

    await waitFor(() => expect(byId('car-player')).toBeInTheDocument());
    expect(byId('car-story-progress')).toHaveTextContent('Story 1/2');
    expect(byId('car-player')).toHaveAttribute(
      'data-media-artist',
      '1/2 · Chapter One · 1/2',
    );
    expect(byId('car-prev-story-button')).toBeDisabled();
    expect(byId('car-next-story-button')).toBeEnabled();

    fireEvent.click(byId('car-next-story-button'));
    await waitFor(() =>
      expect(byId('car-current-story-title')).toHaveTextContent('My Friend'),
    );
    expect(byId('car-story-progress')).toHaveTextContent('Story 2/2');
    expect(byId('car-player')).toHaveAttribute(
      'data-media-artist',
      '2/2 · Chapter One · 1/1',
    );
    expect(byId('car-current-zh-text')).toHaveTextContent('我的朋友喜欢猫。');
    expect(byId('car-prev-story-button')).toBeEnabled();
    expect(byId('car-next-story-button')).toBeDisabled();

    fireEvent.click(byId('car-prev-story-button'));
    await waitFor(() =>
      expect(byId('car-current-story-title')).toHaveTextContent('My First Day'),
    );
    expect(byId('car-story-progress')).toHaveTextContent('Story 1/2');
    expect(byId('car-chapter-progress')).toHaveTextContent('Chapter 1/2');
    expect(byId('car-sentence-progress')).toHaveTextContent('Sentence 1/2');
  });

  it('restores options and playback position from URL params', async () => {
    await renderApp({
      route:
        '/car-mode/stories?step=options&stories=1&shadow=1&english_pause=7.5&english_custom=1&pause=5&shadow_mode=1&repeat_sentence=1&repeat_pause=6.5&repeat_story=1&repeat_count=3&speed=0.75',
      signedIn: false,
    });

    expect(byId('car-mode-options')).toBeInTheDocument();
    expect(byId('car-english-mode-toggle')).toHaveAttribute('aria-checked', 'true');
    expect(byId('car-english-mode-pause-label')).toHaveTextContent('7.5s');
    expect(byId<HTMLInputElement>('car-english-mode-pause-seconds').value).toBe('7.5');
    expect(byId('car-shadow-mode-toggle')).toHaveAttribute('aria-checked', 'true');
    expect(byId('car-shadow-pause-option-5')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('car-shadow-pause-label')).toHaveTextContent('5s');
    expect(byId('car-repeat-sentence-toggle')).toHaveAttribute('aria-checked', 'true');
    expect(byId('car-repeat-pause-label')).toHaveTextContent('6.5s');
    expect(byId('car-repeat-story-toggle')).toHaveAttribute('aria-checked', 'true');
    expect(byId<HTMLInputElement>('car-repeat-story-count').value).toBe('3');

    fireEvent.click(byId('car-start-button'));
    await waitFor(() => expect(byId('car-player')).toBeInTheDocument());
    expect(byId('car-player')).toHaveAttribute('data-english-mode-pause-seconds', '7.5');
    expect(byId('car-player')).toHaveAttribute('data-shadow-pause-seconds', '5.0');
    expect(byId('car-player')).toHaveAttribute('data-repeat-pause-seconds', '6.5');
    expect(byId('car-player')).toHaveAttribute('data-speed', '0.75');
    expect(byId('car-story-play-progress')).toHaveTextContent('Play 1/3');
    expect(byId('car-current-zh-text')).toHaveTextContent('你好，我是学生。');
  });

  it('restores playback screen story/chapter/sentence/playing from URL', async () => {
    await renderApp({
      route:
        '/car-mode/stories?step=play&stories=1&story=0&story_id=1&story_play=1&chapter=1&sentence=0&t=1234&playing=0',
      signedIn: false,
    });

    await waitFor(() => expect(byId('car-player')).toBeInTheDocument());
    expect(byId('car-mode-title')).toHaveTextContent('Now playing');
    expect(byId('car-chapter-progress')).toHaveTextContent('Chapter 2/2');
    expect(byId('car-sentence-progress')).toHaveTextContent('Sentence 1/1');
    expect(byId('car-current-zh-text')).toHaveTextContent('我们去学校。');
    expect(byId('car-play-button')).toHaveAttribute('aria-label', 'Play car mode');
    expect(byId('car-player')).toHaveAttribute('data-playing', 'false');
    expect(byId('car-player')).toHaveAttribute('data-seek-ms', '1234');
  });

  it('integrates OS/web media buttons with car mode stories, play and pause', async () => {
    const handlers: Record<string, (details?: any) => void> = {};
    const fakeMediaSession = {
      metadata: null as unknown,
      playbackState: 'none',
      setActionHandler: (name: string, handler: (details?: any) => void) => {
        handlers[name] = handler;
      },
      setPositionState: () => {},
    };
    Object.defineProperty(navigator, 'mediaSession', {
      configurable: true,
      value: fakeMediaSession,
    });

    // jsdom's default media stubs leave `paused` true forever, which hides
    // play/pause snapshot reflections. Track it like a real media element.
    const proto = HTMLMediaElement.prototype as any;
    const originalPlay = proto.play;
    const originalPause = proto.pause;
    const originalPaused = Object.getOwnPropertyDescriptor(proto, 'paused');
    proto.play = function (this: any) {
      this.__bfPaused = false;
      return Promise.resolve();
    };
    proto.pause = function (this: any) {
      this.__bfPaused = true;
    };
    Object.defineProperty(proto, 'paused', {
      configurable: true,
      get(this: any) {
        return this.__bfPaused !== false;
      },
    });

    try {
      await renderApp({ route: '/car-mode/stories', signedIn: false });
      fireEvent.click(byId('car-story-option-1'));
      fireEvent.click(byId('car-story-option-2'));
      fireEvent.click(byId('car-continue-button'));
      // English mode creates multiple clips per sentence (zh, en, zh replay),
      // so media next/previous must skip whole stories, not individual clips.
      fireEvent.click(byId('car-english-mode-toggle'));
      fireEvent.click(byId('car-start-button'));

      await waitFor(() => expect(byId('car-player')).toBeInTheDocument());
      expect(byId('car-current-story-title')).toHaveTextContent('My First Day');
      expect(byId('car-sentence-progress')).toHaveTextContent('Sentence 1/2');
      expect(byId('car-current-zh-text')).toHaveTextContent('你好，我是学生。');

      expect(typeof handlers.nexttrack).toBe('function');
      expect(typeof handlers.previoustrack).toBe('function');
      expect(typeof handlers.play).toBe('function');
      expect(typeof handlers.pause).toBe('function');

      await act(async () => {
        handlers.nexttrack?.();
        await Promise.resolve();
      });
      await waitFor(() =>
        expect(byId('car-current-story-title')).toHaveTextContent('My Friend'),
      );
      expect(byId('car-current-zh-text')).toHaveTextContent('我的朋友喜欢猫。');

      await act(async () => {
        handlers.previoustrack?.();
        await Promise.resolve();
      });
      await waitFor(() =>
        expect(byId('car-current-story-title')).toHaveTextContent('My First Day'),
      );
      expect(byId('car-current-zh-text')).toHaveTextContent('你好，我是学生。');
      expect(byId('car-sentence-progress')).toHaveTextContent('Sentence 1/2');

      expect(byId('car-play-button')).toHaveAttribute('aria-label', 'Pause car mode');
      await act(async () => {
        handlers.pause?.();
        await Promise.resolve();
      });
      await waitFor(() =>
        expect(byId('car-play-button')).toHaveAttribute('aria-label', 'Play car mode'),
      );
      expect(byId('car-player')).toHaveAttribute('data-playing', 'false');

      await act(async () => {
        handlers.play?.();
        await Promise.resolve();
      });
      await waitFor(() =>
        expect(byId('car-play-button')).toHaveAttribute('aria-label', 'Pause car mode'),
      );
    } finally {
      delete (navigator as any).mediaSession;
      proto.play = originalPlay;
      proto.pause = originalPause;
      if (originalPaused) {
        Object.defineProperty(proto, 'paused', originalPaused);
      } else {
        delete proto.paused;
      }
    }
  });

  it('hides stories without playable audio and goes straight from options into playback', async () => {
    await renderApp({ route: '/ru/car-mode/stories', signedIn: false, language: 'ru' });

    await waitFor(() => expect(byId('car-story-option-2')).toBeInTheDocument());
    // Story 1 is a text-only Russian fixture with no audio keys; it used to
    // start an empty queue that bounced the user back to the select step.
    expect(document.getElementById('car-story-option-1')).toBeNull();

    fireEvent.click(byId('car-story-option-2'));
    fireEvent.click(byId('car-continue-button'));
    expect(byId('car-mode-title')).toHaveTextContent('Set up playback');
    fireEvent.click(byId('car-start-button'));

    await waitFor(() => expect(byId('car-player')).toBeInTheDocument());
    expect(byId('car-mode-page')).toHaveAttribute('data-step', 'play');
    expect(byId('car-mode-title')).toHaveTextContent('Now playing');
    expect(byId('car-player')).toHaveAttribute('data-story-id', '2');
  });

  it('ignores a finished URL state and starts at the car mode selection step', async () => {
    await renderApp({
      route: '/car-mode/stories?step=play&stories=1&finished=1',
      signedIn: false,
    });

    await waitFor(() => expect(byId('car-mode-title')).toHaveTextContent('Select stories'));
    expect(document.getElementById('car-finished')).toBeNull();
    expect(document.getElementById('car-player')).toBeNull();
    expect(byId('car-story-option-1')).toHaveAttribute('aria-pressed', 'true');
    expect(document.getElementById('bottom-nav')).toBeInTheDocument();
  });
});
