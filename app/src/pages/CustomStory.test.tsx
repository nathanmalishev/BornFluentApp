import { beforeEach, describe, expect, test } from 'vitest';
import { fireEvent, within } from '@testing-library/react';
import { renderApp, screen, waitFor, defaultApiMock } from '../test/utils';
import { testStories } from '../test/fixtures';
import type { CustomStoryRequest } from '../lib/api';
import type { Story } from '../lib/types';
import {
  customWordTagFilterParams,
  parseCustomWordTagFilter,
} from './CustomDetailsPage';

const DEFAULT_OPTIONS = {
  voices: [
    { id: 'zh-CN-XiaoxiaoNeural', label: 'Xiaoxiao · warm female' },
    { id: 'zh-CN-YunxiNeural', label: 'Yunxi · warm male' },
  ],
  max_story_tokens: { min: 30, max: 500, default: 90 },
  credit_cost_per_token: 1,
};

interface RequestLog {
  createBodies: any[];
  validateTexts: string[];
}

function customApi(handlers: {
  user?: any;
  options?: any;
  requests?: () => any;
  validate?: (body: any) => any;
  create?: (body: any) => any;
  community?: () => any;
  log?: RequestLog;
}) {
  const base = defaultApiMock({ signedIn: true });
  return (req: Parameters<typeof base>[0]) => {
    if (req.path === '/api/v1/me' && req.method === 'GET' && handlers.user) {
      return { user: handlers.user, settings: null };
    }
    if (req.path === '/api/v1/custom/options' && req.method === 'GET') {
      return handlers.options ?? DEFAULT_OPTIONS;
    }
    if (req.path === '/api/v1/custom/word-list/validate' && req.method === 'POST') {
      handlers.log?.validateTexts.push(String(req.body?.text ?? ''));
      if (handlers.validate) return handlers.validate(req.body);
      return { recognized: [], unrecognized: [], hsk_level_hint: { suggested: null, words: [] } };
    }
    if (req.path === '/api/v1/custom/requests' && req.method === 'POST') {
      handlers.log?.createBodies.push(req.body);
      if (handlers.create) return handlers.create(req.body);
      return { __status: 422, body: { error: { code: 'validation_error', message: 'Invalid' } } };
    }
    if (req.path === '/api/v1/custom/requests' && req.method === 'GET') {
      if (handlers.requests) return handlers.requests();
      return { requests: [], credits: 150 };
    }
    if (req.path === '/api/v1/community/stories' && req.method === 'GET') {
      if (handlers.community) return handlers.community();
      return { stories: [], liked: [] };
    }
    return base(req);
  };
}

function makeRequest(overrides: Partial<CustomStoryRequest> = {}): CustomStoryRequest {
  return {
    id: 501,
    title: 'My School Day',
    kind: 'word_list',
    format: 'dialogue',
    prompt: null,
    hskLevel: 1,
    maxStoryTokens: 120,
    creditsCharged: 120,
    vocabPreference: 'my_words',
    voice: 'zh-CN-YunxiNeural',
    wordList: ['学校', '老师'],
    status: 'queued',
    error: null,
    storyId: null,
    createdAt: '2026-01-05T10:00:00Z',
    updatedAt: '2026-01-05T10:00:00Z',
    ...overrides,
  };
}

beforeEach(() => {
  sessionStorage.clear();
  localStorage.removeItem('bf:custom-terms-accepted');
});

describe('Custom story wizard', () => {
  test('requires accepting custom-story terms before showing the wizard', async () => {
    const user = {
      id: 1,
      username: 'demo',
      credits: 150,
      termsAcceptedAt: null,
      createdAt: '2026-01-01T00:00:00Z',
    };
    const { container } = await renderApp({
      route: '/custom',
      signedIn: true,
      state: { user },
      api: customApi({ user }),
    });

    expect(container.querySelector('#custom-terms-gate')).toBeInTheDocument();
    expect(container.querySelector('#custom-terms-link')).toHaveAttribute(
      'href',
      '/terms#custom-stories',
    );
    expect(container.querySelector('#custom-kind-step')).not.toBeInTheDocument();

    // Unchecked agreement is rejected.
    fireEvent.click(container.querySelector('#custom-terms-accept')!);
    await waitFor(() =>
      expect(
        screen.getByText('You must agree to the Terms of Service to continue.'),
      ).toBeInTheDocument(),
    );
    expect(container.querySelector('#custom-terms-gate')).toBeInTheDocument();
    expect(localStorage.getItem('bf:custom-terms-accepted')).toBeNull();

    fireEvent.click(container.querySelector('#custom-terms-checkbox')!);
    fireEvent.click(container.querySelector('#custom-terms-accept')!);
    await waitFor(() => expect(container.querySelector('#custom-kind-step')).toBeInTheDocument());
    expect(container.querySelector('#custom-terms-gate')).not.toBeInTheDocument();
    expect(localStorage.getItem('bf:custom-terms-accepted')).toBe('true');
    expect(screen.getByText('Terms of Service accepted.')).toBeInTheDocument();
  });

  test('step 1 links to each kind and lists existing requests', async () => {
    const existing = makeRequest({ status: 'published', storyId: 9001 });
    let requestCalls = 0;
    const { container } = await renderApp({
      route: '/custom',
      signedIn: true,
      api: customApi({
        requests: () => {
          requestCalls += 1;
          return { requests: [existing], credits: requestCalls === 1 ? 42 : 150 };
        },
      }),
    });

    expect(container.querySelector('#custom-brand')).toHaveAttribute('href', '/');
    expect(container.querySelector('#custom-community-link')).toHaveAttribute('href', '/community');
    expect(container.querySelector('#custom-kind-prompt')).toHaveAttribute(
      'href',
      '/custom/new/prompt',
    );
    expect(container.querySelector('#custom-kind-word_list')).toHaveAttribute(
      'href',
      '/custom/new/word_list',
    );
    expect(container.querySelector('#custom-kind-known_words')).toHaveAttribute(
      'href',
      '/custom/new/known_words',
    );

    await waitFor(() =>
      expect(container.querySelector('#custom-view-stories')).toBeInTheDocument(),
    );
    expect(container.querySelector('#custom-credits-balance')).toHaveTextContent('42');
    expect(container.querySelector('#custom-view-stories')).toHaveAttribute('href', '/custom/stories');

    fireEvent.click(container.querySelector('#custom-kind-word_list')!);
    await waitFor(() =>
      expect(container.querySelector('#custom-details-step')).toBeInTheDocument(),
    );
    await waitFor(() =>
      expect(
        container.querySelector('#custom-voice option[value="zh-CN-YunxiNeural"]'),
      ).toBeInTheDocument(),
    );

    expect(container.querySelector('#custom-details-back')).toHaveAttribute('href', '/custom');
    expect(container.querySelector('#custom-story-title')).toBeInTheDocument();
    expect(container.querySelector('#custom-word-list')).toBeInTheDocument();
    expect(container.querySelector('#custom-hsk-level option[value="1"]')).toBeInTheDocument();
    expect(container.querySelector('#custom-hsk-level option[value="9"]')).toBeInTheDocument();
    expect(container.querySelector('#custom-voice option[value="zh-CN-XiaoxiaoNeural"]')).toBeInTheDocument();
    expect(container.querySelector('#custom-max-story-tokens')).not.toBeInTheDocument();
    expect(container.querySelector('#custom-story-length-short')).toBeInTheDocument();
    expect(container.querySelector('#custom-story-length-medium')).toBeChecked();
    expect(container.querySelector('#custom-story-length-long')).toBeInTheDocument();
    expect(container.querySelector('#custom-story-length-super_long')).toBeInTheDocument();
    expect(container.querySelector('#custom-story-length-tokens-short')).toHaveTextContent(
      '≈ 60 tokens',
    );
    expect(container.querySelector('#custom-story-length-cost-short')).toHaveTextContent(
      '60 credits',
    );
    expect(container.querySelector('#custom-story-length-tokens-super_long')).toHaveTextContent(
      '≈ 300 tokens',
    );
    expect(container.querySelector('#custom-cost-summary')).toHaveTextContent(
      'Medium · ≈ 120 tokens · 120 credits',
    );
    expect(container.querySelector('#custom-story-submit')).not.toBeDisabled();
    expect(container.querySelector('#custom-format-story')).toBeChecked();
    expect(container.querySelector('#custom-format-dialogue')).toBeInTheDocument();
    expect(container.querySelector('#custom-vocab-preference-level')).toBeChecked();
    expect(container.querySelector('#custom-vocab-preference-my_words')).toBeInTheDocument();
    expect(container.querySelector('#custom-vocab-preference-known')).not.toBeInTheDocument();
    expect(container.querySelector('#custom-story-form')).toHaveTextContent('Story / Dialogue');
    expect(container.querySelector('#custom-story-form')).toHaveTextContent('Main voice');
  });

  test('renders kind-specific fields and restores a URL draft', async () => {
    const { container } = await renderApp({
      route: '/custom/new/prompt',
      signedIn: true,
      api: customApi({}),
    });

    await waitFor(() =>
      expect(container.querySelector('#custom-story-prompt')).toBeInTheDocument(),
    );
    expect(container.querySelector('#custom-word-list')).not.toBeInTheDocument();
    expect(container.querySelector('#custom-story-prompt')).toHaveAttribute('rows', '4');

    const restored = await renderApp({
      route:
        '/custom/new/word_list?title=My%20Trip&format=dialogue&word_list=%E5%AD%A6%E6%A0%A1&hsk_level=2&length=long&vocab_preference=my_words&voice=zh-CN-YunxiNeural',
      signedIn: true,
      api: customApi({}),
    });
    await waitFor(() =>
      expect(restored.container.querySelector('#custom-details-step')).toBeInTheDocument(),
    );
    expect(restored.container.querySelector('#custom-story-title')).toHaveValue('My Trip');
    expect(restored.container.querySelector('#custom-word-list')).toHaveValue('学校');
    expect(restored.container.querySelector('#custom-format-dialogue')).toBeChecked();
    expect(restored.container.querySelector('#custom-hsk-level')).toHaveValue('2');
    expect(restored.container.querySelector('#custom-story-length-long')).toBeChecked();
    expect(restored.container.querySelector('#custom-vocab-preference-my_words')).toBeChecked();
    await waitFor(() =>
      expect(restored.container.querySelector('#custom-voice')).toHaveValue('zh-CN-YunxiNeural'),
    );

    const known = await renderApp({
      route: '/custom/new/known_words',
      signedIn: true,
      state: {
        wordProgress: {
          '1': { dictionaryEntryId: 1, status: 'known' },
          '2': { dictionaryEntryId: 2, status: 'saved' },
        },
      },
      api: customApi({}),
    });
    await waitFor(() =>
      expect(known.container.querySelector('#custom-known-words-info')).toBeInTheDocument(),
    );
    expect(known.container.querySelector('#custom-known-words-info')).toHaveTextContent(
      'Using 2 word(s) from all tags. Auto level: HSK 1',
    );
    expect(known.container.querySelector('#custom-word-list')).not.toBeInTheDocument();
    expect(known.container.querySelector('#custom-story-prompt')).toBeInTheDocument();
    expect(known.container.querySelector('#custom-word-tags')).toBeInTheDocument();
    expect(known.container.querySelector('#custom-hsk-level')).not.toBeInTheDocument();
    expect(known.container.querySelector('#custom-auto-level')).toHaveTextContent('Auto · HSK 1');
    expect(known.container.querySelector('#custom-vocab-preference-level')).not.toBeInTheDocument();
  });

  test('validates the word list, lists unrecognized words, suggests a higher HSK and shows 422 field errors', async () => {
    const log: RequestLog = { createBodies: [], validateTexts: [] };
    const { container } = await renderApp({
      route: '/custom/new/word_list',
      signedIn: true,
      api: customApi({
        log,
        validate: (body) => ({
          recognized: ['学校', '咖啡'],
          unrecognized: ['火星词'],
          hsk_level_hint: {
            suggested: 3,
            words: [
              { word: '学校', level: 1 },
              { word: '咖啡', level: 3 },
            ],
          },
        }),
        create: () => ({
          __status: 422,
          body: {
            error: {
              code: 'validation_error',
              message: 'Validation failed',
              fields: { word_list: ['add at least one Chinese word'] },
            },
          },
        }),
      }),
    });

    await waitFor(() =>
      expect(container.querySelector('#custom-voice option[value="zh-CN-YunxiNeural"]')).toBeInTheDocument(),
    );

    fireEvent.change(container.querySelector('#custom-word-list')!, {
      target: { value: '学校 火星词 咖啡' },
    });

    await waitFor(() =>
      expect(container.querySelector('#custom-unrecognized-words')).toBeInTheDocument(),
    );
    const unrecognized = container.querySelector('#custom-unrecognized-words') as HTMLElement;
    expect(within(unrecognized).getByText('火星词')).toBeInTheDocument();
    expect(within(unrecognized).queryByText('学校')).not.toBeInTheDocument();
    expect(container.querySelector('#custom-word-list-recognized')).toHaveTextContent(
      '2 recognized word(s)',
    );
    expect(log.validateTexts).toContain('学校 火星词 咖啡');

    // Default HSK 3 shows no suggestion; lowering to HSK 1 surfaces the hint.
    expect(container.querySelector('#custom-hsk-suggestion')).not.toBeInTheDocument();
    fireEvent.change(container.querySelector('#custom-hsk-level')!, { target: { value: '1' } });
    await waitFor(() =>
      expect(container.querySelector('#custom-hsk-suggestion')).toBeInTheDocument(),
    );
    const hint = container.querySelector('#custom-hsk-suggestion') as HTMLElement;
    expect(hint).toHaveTextContent('HSK 1');
    expect(hint).toHaveTextContent('HSK 3');
    expect(hint).toHaveTextContent('咖啡');
    expect(hint).toHaveTextContent('will use fewer');

    fireEvent.click(container.querySelector('#custom-story-submit')!);
    await waitFor(() =>
      expect(container.querySelector('#custom-word-list-error')).toHaveTextContent(
        'add at least one Chinese word',
      ),
    );
    expect(container.querySelector('#custom-details-step')).toBeInTheDocument();
    expect(log.createBodies).toHaveLength(1);
    expect(log.createBodies[0]).toMatchObject({
      kind: 'word_list',
      format: 'story',
      title: '',
      prompt: '',
      word_list_text: '学校 火星词 咖啡',
      hsk_level: 1,
      vocab_preference: 'level',
      voice: 'zh-CN-XiaoxiaoNeural',
      max_story_tokens: 120,
    });
  });

  test('shows credit notice and disables submit when the token budget exceeds credits', async () => {
    const user = {
      id: 1,
      username: 'demo',
      credits: 60,
      termsAcceptedAt: '2026-01-01T00:00:00Z',
      createdAt: '2026-01-01T00:00:00Z',
    };
    const { container } = await renderApp({
      route: '/custom/new/word_list',
      signedIn: true,
      state: { user },
      api: customApi({ user, requests: () => ({ requests: [], credits: 60 }) }),
    });

    await waitFor(() =>
      expect(container.querySelector('#custom-credits-notice')).toBeInTheDocument(),
    );
    expect(container.querySelector('#custom-credits-balance')).toHaveTextContent('60');
    expect(container.querySelector('#custom-story-submit')).toBeDisabled();
    expect(container.querySelector('#custom-story-submit')).toHaveAttribute(
      'aria-disabled',
      'true',
    );

    fireEvent.click(container.querySelector('#custom-story-length-short')!);
    await waitFor(() =>
      expect(container.querySelector('#custom-credits-notice')).not.toBeInTheDocument(),
    );
    expect(container.querySelector('#custom-story-submit')).not.toBeDisabled();
    expect(container.querySelector('#custom-cost-summary')).toHaveTextContent(
      'Short · ≈ 60 tokens · 60 credits',
    );

    fireEvent.click(container.querySelector('#custom-story-length-medium')!);
    await waitFor(() =>
      expect(container.querySelector('#custom-credits-notice')).toBeInTheDocument(),
    );
    expect(container.querySelector('#custom-story-submit')).toBeDisabled();
  });

  test('known_words uses a prompt, filters by tags, averages the level, and guards empty tags', async () => {
    const log: RequestLog = { createBodies: [], validateTexts: [] };
    const { container } = await renderApp({
      route: '/custom/new/known_words',
      signedIn: true,
      state: {
        tags: [
          { id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00Z' },
          { id: 2, name: 'Travel', createdAt: '2026-01-01T00:00:00Z' },
          { id: 3, name: 'Empty', createdAt: '2026-01-01T00:00:00Z' },
        ],
        wordProgress: {
          '1': { dictionaryEntryId: 1, status: 'known', tagIds: [1] },
          '20': { dictionaryEntryId: 20, status: 'learning', tagIds: [1] },
          '21': { dictionaryEntryId: 21, status: 'saved', tagIds: [2] },
          '22': { dictionaryEntryId: 22, status: 'new', tagIds: [2] },
        },
      },
      api: customApi({
        log,
        create: (body) => ({
          __status: 201,
          body: {
            request: makeRequest({
              id: 77,
              title: body.title || null,
              kind: body.kind,
              format: body.format,
              prompt: body.prompt || null,
              hskLevel: body.hsk_level,
              maxStoryTokens: body.max_story_tokens,
              creditsCharged: body.max_story_tokens,
              vocabPreference: body.vocab_preference,
              voice: body.voice,
              wordList: ['你', '中国'],
              status: 'queued',
            }),
          },
        }),
      }),
    });

    await waitFor(() =>
      expect(container.querySelector('#custom-word-tags')).toBeInTheDocument(),
    );
    const tagFilters = container.querySelector('#custom-word-tag-filters') as HTMLElement;
    expect(container.querySelector('#custom-word-tag-all')).toHaveTextContent('All tags (3)');
    const foodTag = container.querySelector('#custom-word-tag-1') as HTMLElement;
    const travelTag = container.querySelector('#custom-word-tag-2') as HTMLElement;
    const emptyTag = container.querySelector('#custom-word-tag-3') as HTMLElement;
    expect(foodTag).toHaveTextContent('Food');
    expect(foodTag).toHaveTextContent('2');
    expect(travelTag).toHaveTextContent('Travel');
    expect(travelTag).toHaveTextContent('1');
    expect(emptyTag).toHaveTextContent('Empty');
    expect(emptyTag).toHaveTextContent('0');
    expect(container.querySelector('#custom-word-tag-untagged')).toBeNull();
    expect(container.querySelector('#custom-hsk-level')).not.toBeInTheDocument();
    expect(within(tagFilters).getByText('Food')).toBeInTheDocument();

    fireEvent.click(foodTag);
    await waitFor(() =>
      expect(container.querySelector('#custom-known-words-info')).toHaveTextContent(
        'Using 2 word(s) from Food. Auto level: HSK 2 (average of the selected words).',
      ),
    );
    const preview = container.querySelector('#custom-known-words-preview') as HTMLElement;
    expect(within(preview).getByText('你')).toBeInTheDocument();
    expect(within(preview).getByText('中国')).toBeInTheDocument();

    // Deselect Food and select the empty tag -> guard disabled submit.
    fireEvent.click(foodTag);
    fireEvent.click(emptyTag);
    await waitFor(() =>
      expect(container.querySelector('#custom-no-words-notice')).toBeInTheDocument(),
    );
    expect(container.querySelector('#custom-no-words-notice')).toHaveTextContent(
      'No saved words in Empty.',
    );
    expect(container.querySelector('#custom-story-submit')).toBeDisabled();

    fireEvent.click(emptyTag);
    fireEvent.click(foodTag);
    fireEvent.change(container.querySelector('#custom-story-prompt')!, {
      target: { value: 'A day at the market' },
    });
    expect(container.querySelector('#custom-story-submit')).not.toBeDisabled();
    fireEvent.click(container.querySelector('#custom-story-submit')!);

    await waitFor(() =>
      expect(container.querySelector('#custom-stories-step')).toBeInTheDocument(),
    );
    expect(log.createBodies).toHaveLength(1);
    expect(log.createBodies[0]).toMatchObject({
      kind: 'known_words',
      prompt: 'A day at the market',
      hsk_level: 2,
      max_story_tokens: 120,
      vocab_preference: 'my_words',
      voice: 'zh-CN-XiaoxiaoNeural',
    });
    expect(log.createBodies[0]).not.toHaveProperty('category_id');
    const selectedWords = String(log.createBodies[0].word_list_text).split(/\s+/).sort();
    expect(selectedWords).toEqual(['中国', '你'].sort());
  });

  test('saved-word tag picker supports legacy category URLs, untagged, and ANY/ALL matching', async () => {
    const log: RequestLog = { createBodies: [], validateTexts: [] };
    const { container } = await renderApp({
      route: '/custom/new/known_words?category=1',
      signedIn: true,
      state: {
        tags: [
          { id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00Z' },
          { id: 2, name: 'Travel', createdAt: '2026-01-01T00:00:00Z' },
          { id: 3, name: 'Empty', createdAt: '2026-01-01T00:00:00Z' },
        ],
        wordProgress: {
          '1': { dictionaryEntryId: 1, status: 'known', tagIds: [1] },
          '20': { dictionaryEntryId: 20, status: 'learning', tagIds: [1, 2] },
          '21': { dictionaryEntryId: 21, status: 'saved', tagIds: [2] },
          '23': { dictionaryEntryId: 23, status: 'known', tagIds: [] },
        },
      },
      api: customApi({
        log,
        create: (body) => ({
          __status: 201,
          body: {
            request: makeRequest({
              id: 78,
              kind: body.kind,
              format: body.format,
              prompt: body.prompt || null,
              hskLevel: body.hsk_level,
              maxStoryTokens: body.max_story_tokens,
              creditsCharged: body.max_story_tokens,
              vocabPreference: body.vocab_preference,
              voice: body.voice,
              wordList: ['中国'],
              status: 'queued',
            }),
          },
        }),
      }),
    });

    await waitFor(() =>
      expect(container.querySelector('#custom-word-tags')).toBeInTheDocument(),
    );
    expect(container.querySelector('#custom-word-tag-all')).toHaveTextContent('All tags (4)');
    expect(container.querySelector('#custom-word-tag-1')).toHaveTextContent('2');
    expect(container.querySelector('#custom-word-tag-2')).toHaveTextContent('2');
    expect(container.querySelector('#custom-word-tag-untagged')).toHaveTextContent(
      'Untagged (1)',
    );

    // Legacy ?category=1 selects tag 1 on load.
    expect(container.querySelector('#custom-word-tag-1')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await waitFor(() =>
      expect(container.querySelector('#custom-known-words-info')).toHaveTextContent(
        'Using 2 word(s) from Food.',
      ),
    );

    // Untagged clears the selected tags and shows the untagged word.
    fireEvent.click(container.querySelector('#custom-word-tag-untagged')!);
    expect(container.querySelector('#custom-word-tag-1')).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await waitFor(() =>
      expect(container.querySelector('#custom-known-words-info')).toHaveTextContent(
        'Using 1 word(s) from untagged words.',
      ),
    );
    let preview = container.querySelector('#custom-known-words-preview') as HTMLElement;
    expect(within(preview).getByText('故事')).toBeInTheDocument();

    // Select Food + Travel -> defaults to ANY (3 words).
    fireEvent.click(container.querySelector('#custom-word-tag-1')!);
    fireEvent.click(container.querySelector('#custom-word-tag-2')!);
    expect(container.querySelector('#custom-word-tag-match-any')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await waitFor(() =>
      expect(container.querySelector('#custom-known-words-info')).toHaveTextContent(
        'Using 3 word(s) from Food, Travel.',
      ),
    );

    // ALL requires both tags -> only 中国 (entry 20).
    fireEvent.click(container.querySelector('#custom-word-tag-match-all')!);
    await waitFor(() =>
      expect(container.querySelector('#custom-known-words-info')).toHaveTextContent(
        'Using 1 word(s) from Food + Travel.',
      ),
    );
    preview = container.querySelector('#custom-known-words-preview') as HTMLElement;
    expect(within(preview).getByText('中国')).toBeInTheDocument();
    expect(within(preview).queryByText('你')).not.toBeInTheDocument();

    fireEvent.click(container.querySelector('#custom-story-submit')!);
    await waitFor(() =>
      expect(container.querySelector('#custom-stories-step')).toBeInTheDocument(),
    );
    expect(log.createBodies).toHaveLength(1);
    expect(log.createBodies[0]).toMatchObject({
      kind: 'known_words',
      hsk_level: 2,
      vocab_preference: 'my_words',
    });
    expect(log.createBodies[0]).not.toHaveProperty('category_id');
    expect(log.createBodies[0].word_list_text).toBe('中国');
  });

  test('canonicalizes saved-word tag URL params and replaces legacy category links', () => {
    expect(parseCustomWordTagFilter(new URLSearchParams('category=2'))).toEqual({
      tagIds: [2],
      untagged: false,
      match: 'any',
    });
    expect(
      customWordTagFilterParams(parseCustomWordTagFilter(new URLSearchParams('category=2'))),
    ).toEqual({ tags: '2' });
    expect(
      customWordTagFilterParams(
        parseCustomWordTagFilter(new URLSearchParams('category=uncategorized')),
      ),
    ).toEqual({ tags: 'untagged' });

    const multi = parseCustomWordTagFilter(
      new URLSearchParams('tags=3,1&tag_match=all'),
    );
    expect(multi).toEqual({ tagIds: [1, 3], untagged: false, match: 'all' });
    expect(customWordTagFilterParams(multi)).toEqual({ tags: '1,3', tag_match: 'all' });

    const single = parseCustomWordTagFilter(new URLSearchParams('tags=2&tag_match=all'));
    expect(single.match).toBe('any');
    expect(customWordTagFilterParams(single)).toEqual({ tags: '2' });
    expect(
      parseCustomWordTagFilter(new URLSearchParams('tags=untagged&tag_match=all')),
    ).toEqual({ tagIds: [], untagged: true, match: 'any' });
    expect(customWordTagFilterParams({ tagIds: [], untagged: false, match: 'any' })).toEqual(
      {},
    );
  });

  test('prompt and word_list requests can pick saved-word tags as preferred vocabulary', async () => {
    const log: RequestLog = { createBodies: [], validateTexts: [] };
    const state = {
      tags: [
        { id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00Z' },
        { id: 2, name: 'Travel', createdAt: '2026-01-01T00:00:00Z' },
      ],
      wordProgress: {
        '1': { dictionaryEntryId: 1, status: 'known', tagIds: [1] },
        '20': { dictionaryEntryId: 20, status: 'learning', tagIds: [1] },
        '21': { dictionaryEntryId: 21, status: 'saved', tagIds: [2] },
      },
    };
    const create = (body: any) => ({
      __status: 201,
      body: {
        request: makeRequest({
          id: 91,
          kind: body.kind,
          format: body.format,
          title: body.title || null,
          prompt: body.prompt || null,
          hskLevel: body.hsk_level,
          maxStoryTokens: body.max_story_tokens,
          creditsCharged: Number(body.max_story_tokens),
          vocabPreference: body.vocab_preference,
          voice: body.voice,
          wordList: ['你', '中国'],
          status: 'queued',
        }),
      },
    });

    const prompt = await renderApp({
      route: '/custom/new/prompt',
      signedIn: true,
      state,
      api: customApi({ log, create }),
    });
    await waitFor(() =>
      expect(
        prompt.container.querySelector('#custom-voice option[value="zh-CN-YunxiNeural"]'),
      ).toBeInTheDocument(),
    );
    expect(prompt.container.querySelector('#custom-word-tags')).not.toBeInTheDocument();
    fireEvent.change(prompt.container.querySelector('#custom-story-prompt')!, {
      target: { value: 'A day at the market' },
    });
    fireEvent.click(prompt.container.querySelector('#custom-vocab-preference-my_words')!);
    await waitFor(() =>
      expect(prompt.container.querySelector('#custom-word-tags')).toBeInTheDocument(),
    );
    const promptFoodTag = prompt.container.querySelector('#custom-word-tag-1') as HTMLElement;
    expect(promptFoodTag).toHaveTextContent('Food');
    expect(promptFoodTag).toHaveTextContent('2');
    fireEvent.click(promptFoodTag);
    await waitFor(() =>
      expect(
        prompt.container.querySelector('#custom-known-words-info'),
      ).toHaveTextContent('Using 2 word(s) from Food as preferred vocabulary.'),
    );
    fireEvent.click(prompt.container.querySelector('#custom-story-submit')!);
    await waitFor(() =>
      expect(prompt.container.querySelector('#custom-stories-step')).toBeInTheDocument(),
    );
    expect(log.createBodies).toHaveLength(1);
    expect(log.createBodies[0]).toMatchObject({
      kind: 'prompt',
      prompt: 'A day at the market',
      vocab_preference: 'my_words',
    });
    expect(log.createBodies[0]).not.toHaveProperty('category_id');
    expect(
      String(log.createBodies[0].word_list_text).split(/[\s,]+/).filter(Boolean).sort(),
    ).toEqual(['中国', '你'].sort());

    log.createBodies.length = 0;
    const wordList = await renderApp({
      route: '/custom/new/word_list',
      signedIn: true,
      state,
      api: customApi({ log, create }),
    });
    await waitFor(() =>
      expect(
        wordList.container.querySelector('#custom-voice option[value="zh-CN-YunxiNeural"]'),
      ).toBeInTheDocument(),
    );
    fireEvent.change(wordList.container.querySelector('#custom-word-list')!, {
      target: { value: '学校' },
    });
    fireEvent.click(wordList.container.querySelector('#custom-vocab-preference-my_words')!);
    await waitFor(() =>
      expect(wordList.container.querySelector('#custom-word-tags')).toBeInTheDocument(),
    );
    fireEvent.click(wordList.container.querySelector('#custom-word-tag-1')!);
    fireEvent.click(wordList.container.querySelector('#custom-story-submit')!);
    await waitFor(() =>
      expect(wordList.container.querySelector('#custom-stories-step')).toBeInTheDocument(),
    );
    expect(log.createBodies).toHaveLength(1);
    expect(log.createBodies[0]).toMatchObject({
      kind: 'word_list',
      vocab_preference: 'my_words',
    });
    expect(log.createBodies[0]).not.toHaveProperty('category_id');
    const payloadWords = String(log.createBodies[0].word_list_text)
      .split(/[\s,]+/)
      .filter(Boolean);
    expect(payloadWords).toContain('学校');
    expect(payloadWords).toContain('你');
    expect(payloadWords).toContain('中国');
  });

  test(
    'creates a request, navigates to the stories list, polls status transitions, updates credits and links the published story',
    async () => {
      const log: RequestLog = { createBodies: [], validateTexts: [] };
      let credits = 150;
      let requests: CustomStoryRequest[] = [];
      let stage = 0;
      const communityStory: Story = {
        ...testStories[0],
        id: 9001,
        titleEn: 'My Community Story',
        titleZh: '我的社区故事',
      };

      const { container } = await renderApp({
        route: '/custom/new/word_list',
        signedIn: true,
        api: customApi({
          log,
          requests: () => {
            if (requests.length === 0) return { requests: [], credits };
            stage += 1;
            if (stage === 1) {
              requests = [{ ...requests[0], status: 'queued' }];
            } else if (stage === 2) {
              requests = [{ ...requests[0], status: 'processing' }];
            } else {
              requests = [{ ...requests[0], status: 'published', storyId: 9001 }];
            }
            return { requests, credits };
          },
          create: (body) => {
            credits = 150 - Number(body.max_story_tokens);
            const request = makeRequest({
              id: 501,
              title: body.title,
              kind: body.kind,
              format: body.format,
              prompt: body.prompt || null,
              hskLevel: body.hsk_level,
              maxStoryTokens: body.max_story_tokens,
              creditsCharged: Number(body.max_story_tokens),
              vocabPreference: body.vocab_preference,
              voice: body.voice,
              wordList: ['学校', '老师'],
              status: 'queued',
            });
            requests = [request];
            stage = 0;
            return { __status: 201, body: { request } };
          },
          community: () => ({
            stories: [
              {
                story: communityStory,
                author_username: 'demo',
                word_list: [],
                upvotes_count: 0,
                upvoted: false,
                created_at: '2026-01-05T10:00:00Z',
              },
            ],
            liked: [],
          }),
        }),
      });

      await waitFor(() =>
        expect(
          container.querySelector('#custom-voice option[value="zh-CN-YunxiNeural"]'),
        ).toBeInTheDocument(),
      );

      fireEvent.change(container.querySelector('#custom-story-title')!, {
        target: { value: 'My School Day' },
      });
      fireEvent.change(container.querySelector('#custom-word-list')!, {
        target: { value: '学校 老师' },
      });
      fireEvent.click(container.querySelector('#custom-format-dialogue')!);
      fireEvent.change(container.querySelector('#custom-hsk-level')!, { target: { value: '1' } });
      fireEvent.change(container.querySelector('#custom-voice')!, {
        target: { value: 'zh-CN-YunxiNeural' },
      });
      fireEvent.click(container.querySelector('#custom-story-length-medium')!);
      fireEvent.click(container.querySelector('#custom-vocab-preference-my_words')!);

      fireEvent.click(container.querySelector('#custom-story-submit')!);

      await waitFor(() =>
        expect(container.querySelector('#custom-stories-step')).toBeInTheDocument(),
      );
      await waitFor(() =>
        expect(container.querySelector('#custom-request-501')).toBeInTheDocument(),
      );
      expect(log.createBodies).toHaveLength(1);
      expect(log.createBodies[0]).toMatchObject({
        kind: 'word_list',
        format: 'dialogue',
        title: 'My School Day',
        prompt: '',
        word_list_text: '学校 老师',
        hsk_level: 1,
        vocab_preference: 'my_words',
        voice: 'zh-CN-YunxiNeural',
        max_story_tokens: 120,
      });

      const requestCard = container.querySelector('#custom-request-501') as HTMLElement;
      expect(within(requestCard).getByText('Queued')).toBeInTheDocument();
      expect(within(requestCard).getByText('My School Day')).toBeInTheDocument();
      expect(within(requestCard).getByText('Dialogue')).toBeInTheDocument();
      expect(within(requestCard).getByText('HSK 1')).toBeInTheDocument();
      expect(within(requestCard).getByText('Medium')).toBeInTheDocument();
      expect(within(requestCard).getByText('≤ 120 tokens')).toBeInTheDocument();
      expect(within(requestCard).getByText('学校')).toBeInTheDocument();
      expect(container.querySelector('#custom-credits-balance')).toHaveTextContent('30');

      await waitFor(
        () =>
          expect(container.querySelector('#custom-request-status-501')).toHaveTextContent(
            'Generating',
          ),
        { timeout: 4000 },
      );

      await waitFor(
        () =>
          expect(container.querySelector('#custom-request-status-501')).toHaveTextContent(
            'Published',
          ),
        { timeout: 4000 },
      );

      await waitFor(() =>
        expect(container.querySelector('#custom-request-link-501')).toBeInTheDocument(),
      );
      await waitFor(() =>
        expect(container.querySelector('#custom-request-link-501')).toHaveTextContent(
          'My Community Story',
        ),
      );
      expect(container.querySelector('#custom-request-link-501')).toHaveAttribute(
        'href',
        '/stories/9001',
      );
      const stored = JSON.parse(sessionStorage.getItem('bf:external-story:9001') || 'null');
      expect(stored).toMatchObject({ id: 9001, titleEn: 'My Community Story' });
    },
    20000,
  );

  test('stories page handles errors with retry and shows failed requests', async () => {
    let fail = true;
    const failed = makeRequest({
      status: 'failed',
      error: 'Generation failed because the AI service timed out.',
    });
    const api = customApi({
      requests: () =>
        fail
          ? { __status: 500, body: { error: { code: 'server_error', message: 'Boom' } } }
          : { requests: [failed], credits: 40 },
    });

    const { container } = await renderApp({
      route: '/custom/stories',
      signedIn: true,
      api,
    });

    await waitFor(() => expect(container.querySelector('#custom-load-error')).toBeInTheDocument());
    expect(container.querySelector('#custom-load-error')).toHaveTextContent('Boom');

    fail = false;
    fireEvent.click(container.querySelector('#custom-load-retry')!);
    await waitFor(() =>
      expect(container.querySelector('#custom-request-501')).toBeInTheDocument(),
    );
    expect(container.querySelector('#custom-load-error')).not.toBeInTheDocument();
    expect(container.querySelector('#custom-request-status-501')).toHaveTextContent('Failed');
    expect(container.querySelector('#custom-request-error-501')).toHaveTextContent(
      'Generation failed because the AI service timed out.',
    );
    expect(container.querySelector('#custom-credits-balance')).toHaveTextContent('40');
    expect(container.querySelector('#custom-create-another')).toHaveAttribute('href', '/custom');
    expect(screen.getByText('Community gallery')).toHaveAttribute('href', '/community');
  });
});
