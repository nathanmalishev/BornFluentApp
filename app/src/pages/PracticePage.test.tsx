import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, screen, waitFor, defaultApiMock } from '../test/utils';
import { DEFAULT_SETTINGS } from '../lib/settings';

vi.mock('../lib/audio/clipPlayer', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/audio/clipPlayer')>();
  return {
    ...actual,
    playWordClip: vi.fn(async () => undefined),
    playSentenceClip: vi.fn(async () => undefined),
    stopClip: vi.fn(),
  };
});

import { playSentenceClip, playWordClip } from '../lib/audio/clipPlayer';
import { PracticeResultView } from '../components/practice/PracticeResult';
import { PitchChart } from '../components/practice/PitchChart';
import type { PracticeResult } from '../components/practice/practiceTypes';

const restoreFns: Array<() => void> = [];

function restoreAll() {
  while (restoreFns.length > 0) {
    const fn = restoreFns.pop();
    try {
      fn?.();
    } catch {
      /* ignore restore failures */
    }
  }
}

function setGlobal(target: any, key: string, value: any) {
  const descriptor = Object.getOwnPropertyDescriptor(target, key);
  try {
    Object.defineProperty(target, key, { value, configurable: true, writable: true });
    restoreFns.push(() => {
      if (descriptor) Object.defineProperty(target, key, descriptor);
      else {
        try {
          delete target[key];
        } catch {
          target[key] = undefined;
        }
      }
    });
  } catch {
    target[key] = value;
    restoreFns.push(() => {
      target[key] = descriptor?.value;
    });
  }
}

afterEach(() => {
  cleanup();
  restoreAll();
  vi.clearAllMocks();
});

const wordResult: PracticeResult = {
  attempt_id: 42,
  kind: 'word',
  text: '你',
  assessable: true,
  'assessable?': true,
  reason: null,
  message: null,
  provider: 'fake',
  duration_ms: 1000,
  'test?': true,
  scores: {
    overall: 86,
    pronunciation: 86,
    initial: 91,
    final: 89,
    tone: 88,
    fluency: 90,
    integrity: 96,
  },
  syllables: [
    {
      index: 0,
      hanzi: '你',
      pinyin: 'ni3',
      citation_pinyin: 'nǐ',
      surface_pinyin: 'ní',
      citation_tone: 3,
      surface_tone: 2,
      expected_tone: 3,
      heard_tone: 2,
      accept_set: [2, 3],
      rule_fired: 't3_t3',
      outcome: 'accepted_variant',
      policy_outcome: 'accepted_variant',
      color_class: 'green',
      label: 'Accepted',
      copy: 'Third-tone sandhi accepted: tone 3 → 2.',
      style_note: null,
      coach_hint: null,
      tone_decision: 'no_correction',
    },
  ],
  sandhi_notes: ['Third-tone sandhi: nǐ hǎo → ní hǎo'],
  notes: ['Third-tone sandhi: nǐ hǎo → ní hǎo'],
  summary: {
    assessable: true,
    dimensions: {
      overall: { score: 86, decision: 'no_correction' },
      pronunciation: { score: 86, decision: 'no_correction' },
      tone: { score: 88, decision: 'no_correction' },
      initial: { score: 91, decision: 'no_correction' },
      final: { score: 89, decision: 'no_correction' },
    },
    worst_tip: 'Focus on the tone shape — listen once more, then try mirroring the contour.',
  },
  chart: {
    duration_ms: 1000,
    spans: [
      {
        index: 0,
        hanzi: '你',
        citation_tone: 3,
        surface_tone: 2,
        expected_tone: 3,
        heard_tone: 2,
        policy_outcome: 'accepted_variant',
        start_ms: 200,
        end_ms: 780,
        accept_set: [2, 3],
        approximate: false,
      },
    ],
    expected: {
      '0': {
        line: [
          [0, -0.8],
          [0.25, -1],
          [0.7, 0.8],
          [1, 2.6],
        ],
        band: [
          [0, -1.8, 0.2],
          [0.25, -2, 0],
          [0.7, -0.2, 1.8],
          [1, 1.6, 3.6],
        ],
      },
    },
    y_range: [-8, 8],
    reference: null,
    tone_colors: true,
  },
};

const sentenceResult: PracticeResult = {
  attempt_id: 77,
  kind: 'sentence',
  sentence_id: 101001,
  text: '你好，我是学生。',
  assessable: true,
  'assessable?': true,
  reason: null,
  message: null,
  provider: 'fake',
  'test?': true,
  scores: {
    overall: 86,
    pronunciation: 88,
    fluency: 89,
    tone: 87,
    initial: 90,
    final: 89,
    integrity: 95,
  },
  syllables: [],
  characters: [
    {
      index: 0,
      grapheme_index: 0,
      hanzi: '你',
      token_position: 0,
      syllable: {
        index: 0,
        hanzi: '你',
        pinyin: 'ni3',
        citation_pinyin: 'nǐ',
        surface_pinyin: 'ní',
        citation_tone: 3,
        surface_tone: 2,
        expected_tone: 3,
        heard_tone: 2,
        accept_set: [2, 3],
        outcome: 'accepted_variant',
        policy_outcome: 'accepted_variant',
        label: 'Accepted',
        copy: 'Third-tone sandhi accepted: tone 3 → 2.',
      },
    },
    {
      index: 1,
      grapheme_index: 1,
      hanzi: '好',
      token_position: 0,
      syllable: {
        index: 1,
        hanzi: '好',
        pinyin: 'hao3',
        citation_pinyin: 'hǎo',
        surface_pinyin: 'hǎo',
        citation_tone: 3,
        surface_tone: 3,
        expected_tone: 3,
        heard_tone: 3,
        accept_set: [3],
        outcome: 'exact',
        policy_outcome: 'exact',
        label: 'Correct',
        copy: 'Correct tone 3.',
      },
    },
    {
      index: 2,
      grapheme_index: 3,
      hanzi: '我',
      token_position: 1,
      syllable: {
        index: 2,
        hanzi: '我',
        pinyin: 'wo3',
        citation_pinyin: 'wǒ',
        surface_pinyin: 'wǒ',
        citation_tone: 3,
        surface_tone: 3,
        expected_tone: 3,
        heard_tone: 3,
        accept_set: [3],
        outcome: 'exact',
        policy_outcome: 'exact',
        label: 'Correct',
        copy: 'Correct tone 3.',
      },
    },
    {
      index: 3,
      grapheme_index: 4,
      hanzi: '是',
      token_position: 2,
      syllable: {
        index: 3,
        hanzi: '是',
        pinyin: 'shi4',
        citation_pinyin: 'shì',
        surface_pinyin: 'shì',
        citation_tone: 4,
        surface_tone: 4,
        expected_tone: 4,
        heard_tone: 4,
        accept_set: [4],
        outcome: 'exact',
        policy_outcome: 'exact',
        label: 'Correct',
        copy: 'Correct tone 4.',
      },
    },
    {
      index: 4,
      grapheme_index: 5,
      hanzi: '学',
      token_position: 3,
      syllable: {
        index: 4,
        hanzi: '学',
        pinyin: 'xue2',
        citation_pinyin: 'xué',
        surface_pinyin: 'xué',
        citation_tone: 2,
        surface_tone: 2,
        expected_tone: 2,
        heard_tone: 2,
        accept_set: [2],
        outcome: 'exact',
        policy_outcome: 'exact',
        label: 'Correct',
        copy: 'Correct tone 2.',
      },
    },
    {
      index: 5,
      grapheme_index: 6,
      hanzi: '生',
      token_position: 3,
      syllable: {
        index: 5,
        hanzi: '生',
        pinyin: 'sheng1',
        citation_pinyin: 'shēng',
        surface_pinyin: 'shēng',
        citation_tone: 1,
        surface_tone: 1,
        expected_tone: 1,
        heard_tone: 1,
        accept_set: [1],
        outcome: 'exact',
        policy_outcome: 'exact',
        label: 'Correct',
        copy: 'Correct tone 1.',
      },
    },
  ],
  sandhi_notes: ['Third-tone sandhi: nǐ hǎo → ní hǎo'],
  notes: ['Third-tone sandhi: nǐ hǎo → ní hǎo'],
  summary: {
    assessable: true,
    dimensions: {
      overall: { score: 86, decision: 'no_correction' },
      pronunciation: { score: 88, decision: 'no_correction' },
      fluency: { score: 89, decision: 'no_correction' },
      tone: { score: 87, decision: 'no_correction' },
      initial: { score: 90, decision: 'no_correction' },
      final: { score: 89, decision: 'no_correction' },
    },
    worst_tip: 'Focus on the tone shape — listen once more, then try mirroring the contour.',
  },
};

function makeApi(opts: {
  enabled?: boolean;
  attempt?: (id: number) => any;
  assess?: (req: any) => any;
} = {}) {
  const base = defaultApiMock({ signedIn: true });
  return (req: any) => {
    if (req.method === 'GET' && req.path === '/api/v1/practice/config') {
      return { enabled: opts.enabled === true };
    }
    if (req.method === 'POST' && req.path === '/api/v1/practice/assess') {
      if (opts.assess) return opts.assess(req);
      return {
        __status: 503,
        body: {
          error: {
            code: 'assessment_unavailable',
            message: 'Speaking assessment is not configured.',
          },
        },
      };
    }
    const attemptMatch = /^\/api\/v1\/practice\/attempts\/(\d+)$/.exec(req.path);
    if (req.method === 'GET' && attemptMatch) {
      if (opts.attempt) return opts.attempt(Number(attemptMatch[1]));
      return {
        __status: 404,
        body: { error: { code: 'attempt_not_found', message: 'Practice attempt not found.' } },
      };
    }
    return base(req);
  };
}

function installFakeMedia() {
  const track = { stop: vi.fn() };
  const fakeStream = {
    getTracks: () => [track],
    getAudioTracks: () => [track],
  } as unknown as MediaStream;

  const mediaDevices = {
    getUserMedia: vi.fn(async () => fakeStream),
    enumerateDevices: vi.fn(async () => [
      { kind: 'audioinput', deviceId: 'mic-1', label: 'Built-in Microphone' },
    ]),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  setGlobal(navigator, 'mediaDevices', mediaDevices);

  class FakeAudioContext {
    state = 'running';
    createMediaStreamSource() {
      return { connect() {}, disconnect() {} };
    }
    createAnalyser() {
      return {
        fftSize: 512,
        connect() {},
        disconnect() {},
        getFloatTimeDomainData(buffer: Float32Array) {
          buffer.fill(0.1);
        },
      };
    }
    close() {
      return Promise.resolve();
    }
    resume() {
      return Promise.resolve();
    }
  }
  setGlobal(window, 'AudioContext', FakeAudioContext);

  class FakeMediaRecorder {
    static isTypeSupported = () => true;
    mimeType = 'audio/webm;codecs=opus';
    state = 'inactive';
    ondataavailable: ((event: any) => void) | null = null;
    onstop: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(_stream: MediaStream, _opts?: any) {
      /* ignore */
    }
    start() {
      this.state = 'recording';
    }
    stop() {
      this.state = 'inactive';
      const blob = new Blob(['fake-audio-bytes'], { type: this.mimeType });
      this.ondataavailable?.({ data: blob });
      this.onstop?.();
    }
  }
  setGlobal(globalThis, 'MediaRecorder', FakeMediaRecorder);
  setGlobal(URL, 'createObjectURL', vi.fn(() => 'blob:fake-recording'));
  setGlobal(URL, 'revokeObjectURL', vi.fn());

  return { track, mediaDevices };
}

async function recordAndStop(user: ReturnType<typeof userEvent.setup>) {
  const recordButton = document.getElementById('practice-record-button')!;
  await waitFor(() => {
    expect(recordButton).not.toBeDisabled();
  });
  await user.click(recordButton);
  await waitFor(() => {
    expect(recordButton).toHaveAttribute('data-state', 'recording');
  });
  await waitFor(
    () => {
      const text = document.getElementById('practice-recorder-status')?.textContent || '';
      const match = /Recording… ([0-9.]+)s/.exec(text);
      expect(match).not.toBeNull();
      expect(Number(match![1])).toBeGreaterThanOrEqual(0.2);
    },
    { timeout: 3000, interval: 50 },
  );
  await user.click(recordButton);
}

describe('PracticePage', () => {
  it('shows the disabled notice and still renders the word card, but disables recording', async () => {
    await renderApp({
      route: '/practice?mode=words&level=1&id=1',
      signedIn: true,
      api: makeApi({ enabled: false }),
    });

    expect(screen.getByRole('heading', { name: /Practice/ })).toBeInTheDocument();
    expect(document.getElementById('practice-set-summary')).toHaveTextContent(
      'HSK 1 · Words · 1/19',
    );
    expect(document.getElementById('practice-setup-link')).toHaveAttribute(
      'href',
      '/practice/setup?mode=words&level=1&id=1',
    );

    expect(document.getElementById('practice-disabled-notice')).toHaveTextContent(
      'Practice is not configured right now. You can browse items, but recording is disabled.',
    );
    expect(document.getElementById('practice-word-hanzi')).toHaveTextContent('你');
    expect(document.getElementById('practice-word-pinyin')).toHaveTextContent('nǐ');
    expect(document.getElementById('practice-word-hsk')).toHaveTextContent('HSK 1');
    expect(document.getElementById('practice-word-position')).toHaveTextContent('1 / 19');
    expect(document.getElementById('practice-word-definitions')).not.toBeInTheDocument();

    await waitFor(() => {
      expect(document.getElementById('practice-record-button')).toBeDisabled();
    });
    expect(document.getElementById('practice-chart-placeholder')).toHaveTextContent(
      'Tone chart and scores appear after you record.',
    );
    expect(document.getElementById('practice-result')).not.toBeInTheDocument();
  });

  it('keeps speaking practice available when offline mode is enabled but the device is online', async () => {
    await renderApp({
      route: '/practice?mode=words&level=1&id=1',
      signedIn: true,
      state: {
        offline: {
          offlineMode: true,
          autoCacheStories: true,
          vocabDownload: {
            status: 'complete',
            downloaded: 24,
            total: 24,
            failed: 0,
            updatedAt: null,
          },
        },
      },
      api: makeApi({ enabled: true }),
    });

    await waitFor(() => {
      expect(document.getElementById('practice-record-button')).not.toBeDisabled();
    });
    expect(document.getElementById('practice-offline-notice')).not.toBeInTheDocument();
    expect(document.getElementById('practice-disabled-notice')).not.toBeInTheDocument();
    expect(document.getElementById('practice-page')).toHaveAttribute(
      'data-assessment-enabled',
      'true',
    );
    expect(document.getElementById('practice-word-hanzi')).toHaveTextContent('你');
    expect(document.getElementById('practice-listen-button')).toBeInTheDocument();
  });

  it('canonicalizes invalid URL params to the first HSK 1 word', async () => {
    await renderApp({
      route: '/practice?mode=bogus&level=99&id=999&attempt=999&details=true',
      signedIn: true,
      api: makeApi({ enabled: false }),
    });

    await waitFor(() => {
      expect(document.getElementById('practice-word-hanzi')).toHaveTextContent('你');
    });
    expect(document.getElementById('practice-page')).toHaveAttribute('data-mode', 'words');
    expect(document.getElementById('practice-page')).toHaveAttribute('data-level', '1');
    expect(document.getElementById('practice-setup-link')).toHaveAttribute(
      'href',
      '/practice/setup?mode=words&level=1&id=1',
    );
    expect(document.getElementById('practice-result')).not.toBeInTheDocument();
  });

  it('renders the words card, plays model audio, and next/prev changes the item', async () => {
    const user = userEvent.setup();
    await renderApp({
      route: '/practice?mode=words&level=1&id=1',
      signedIn: true,
      api: makeApi({ enabled: true }),
    });

    await waitFor(() => {
      expect(document.getElementById('practice-record-button')).not.toBeDisabled();
    });
    expect(document.getElementById('practice-disabled-notice')).not.toBeInTheDocument();
    expect(document.getElementById('practice-word-hanzi')).toHaveTextContent('你');

    const listen = document.getElementById('practice-listen-button')!;
    expect(listen).toBeInTheDocument();
    await user.click(listen);
    expect(playWordClip).toHaveBeenCalled();
    expect((playWordClip as any).mock.calls[0][0].simplified).toBe('你');
    expect(document.getElementById('practice-model-audio')).toBeInTheDocument();

    await user.click(document.getElementById('practice-next-button')!);
    await waitFor(() => {
      expect(document.getElementById('practice-word-hanzi')).toHaveTextContent('好');
    });
    expect(document.getElementById('practice-word-pinyin')).toHaveTextContent('hǎo');
    expect(document.getElementById('practice-word-position')).toHaveTextContent('2 / 19');
    expect(document.getElementById('practice-setup-link')).toHaveAttribute(
      'href',
      '/practice/setup?mode=words&level=1&id=2',
    );

    await user.click(document.getElementById('practice-prev-button')!);
    await waitFor(() => {
      expect(document.getElementById('practice-word-hanzi')).toHaveTextContent('你');
    });
    expect(document.getElementById('practice-word-position')).toHaveTextContent('1 / 19');
    expect(document.getElementById('practice-prev-button')).toBeDisabled();
  });

  it('renders the sentence card with story/chapter metadata and sentence model audio', async () => {
    const user = userEvent.setup();
    await renderApp({
      route: '/practice?mode=sentences&level=1&id=101001',
      signedIn: true,
      api: makeApi({ enabled: true }),
    });

    expect(document.getElementById('practice-sentence-story')).toHaveTextContent('My First Day');
    expect(document.getElementById('practice-sentence-hanzi')).toHaveTextContent('你好，我是学生。');
    expect(document.getElementById('practice-sentence-pinyin')).toHaveTextContent(
      'nǐ hǎo, wǒ shì xuésheng.',
    );
    expect(document.getElementById('practice-sentence-english')).not.toBeInTheDocument();
    expect(document.getElementById('practice-sentence-hsk')).toHaveTextContent('HSK 1');
    expect(document.getElementById('practice-sentence-chapter')).toHaveTextContent('Ch. 1');
    expect(document.getElementById('practice-sentence-position')).toHaveTextContent('1 / 5');

    await user.click(document.getElementById('practice-listen-button-sentence')!);
    expect(playSentenceClip).toHaveBeenCalled();
    expect((playSentenceClip as any).mock.calls[0][0].id).toBe(101001);
    expect(document.getElementById('practice-model-audio-sentence')).toBeInTheDocument();

    await user.click(document.getElementById('practice-next-button')!);
    await waitFor(() => {
      expect(document.getElementById('practice-sentence-hanzi')).toHaveTextContent('我喜欢学习。');
    });
    expect(document.getElementById('practice-sentence-position')).toHaveTextContent('2 / 5');

    await user.click(document.getElementById('practice-prev-button')!);
    await waitFor(() => {
      expect(document.getElementById('practice-sentence-hanzi')).toHaveTextContent('你好，我是学生。');
    });
  });

  it('shows the sentence empty state for a level without sentences', async () => {
    await renderApp({
      route: '/practice?mode=sentences&level=9',
      signedIn: true,
      api: makeApi({ enabled: false }),
    });

    expect(document.getElementById('practice-set-summary')).toHaveTextContent('HSK 9 · Sentences');
    expect(document.getElementById('practice-empty-sentences')).toHaveTextContent(
      'No practice sentences for HSK 9 yet.',
    );
    expect(document.getElementById('practice-sentence-card')).not.toBeInTheDocument();
  });

  it('shows the microphone unavailable error when recording is unsupported', async () => {
    const user = userEvent.setup();
    setGlobal(navigator, 'mediaDevices', undefined);

    await renderApp({
      route: '/practice?mode=words&level=1&id=1',
      signedIn: true,
      api: makeApi({ enabled: true }),
    });

    await waitFor(() => {
      expect(document.getElementById('practice-record-button')).not.toBeDisabled();
    });
    await user.click(document.getElementById('practice-record-button')!);

    await waitFor(() => {
      expect(document.getElementById('practice-recorder-error')).toHaveTextContent(
        'Microphone access is not available in this browser.',
      );
    });
    expect(document.getElementById('practice-recorder-status')).toHaveTextContent('Ready');
    expect(document.getElementById('practice-record-button')).toHaveAttribute('data-state', 'idle');
    expect(document.getElementById('practice-record-button')).not.toBeDisabled();
  });

  it('shows a graceful error for 503 assessment_unavailable and allows retry', async () => {
    const user = userEvent.setup();
    await renderApp({
      route: '/practice?mode=words&level=1&id=1',
      signedIn: true,
      api: makeApi({ enabled: true }),
    });
    installFakeMedia();

    await recordAndStop(user);

    await waitFor(() => {
      expect(document.getElementById('practice-recorder-error')).toHaveTextContent(
        'Speaking assessment is not configured.',
      );
    });
    const recordButton = document.getElementById('practice-record-button')!;
    await waitFor(() => {
      expect(recordButton).not.toBeDisabled();
      expect(recordButton).toHaveAttribute('data-state', 'idle');
    });
    expect(document.getElementById('practice-result')).not.toBeInTheDocument();
  });

  it('shows a network error when assess fails and allows retry', async () => {
    const user = userEvent.setup();
    await renderApp({
      route: '/practice?mode=words&level=1&id=1',
      signedIn: true,
      api: makeApi({
        enabled: true,
        assess: () => {
          throw new Error('offline');
        },
      }),
    });
    installFakeMedia();

    await recordAndStop(user);

    await waitFor(() => {
      expect(document.getElementById('practice-recorder-error')).toHaveTextContent(
        'Could not reach practice scoring — check your connection and try again.',
      );
    });
    const recordButton = document.getElementById('practice-record-button')!;
    await waitFor(() => {
      expect(recordButton).not.toBeDisabled();
      expect(recordButton).toHaveAttribute('data-state', 'idle');
    });
  });

  it('uploads a recording, shows the pending state, and renders the result with chart + details', async () => {
    const user = userEvent.setup();
    let resolveAssessment: () => void = () => undefined;
    const assessmentGate = new Promise<void>((resolve) => {
      resolveAssessment = resolve;
    });

    await renderApp({
      route: '/practice?mode=words&level=1&id=1',
      signedIn: true,
      api: makeApi({
        enabled: true,
        assess: () => ({ attempt_id: 42, result: wordResult }),
      }),
    });
    installFakeMedia();

    const fetchMock = globalThis.fetch;
    globalThis.fetch = (async (input: any, init?: any) => {
      if (String(input).includes('/api/v1/practice/assess')) {
        await assessmentGate;
      }
      return fetchMock(input, init);
    }) as typeof fetch;
    restoreFns.push(() => {
      globalThis.fetch = fetchMock;
    });

    await recordAndStop(user);

    await waitFor(() => {
      expect(document.getElementById('practice-recorder-status')).toHaveTextContent(
        'Checking your pronunciation…',
      );
    });
    const recordButton = document.getElementById('practice-record-button')!;
    expect(recordButton).toHaveAttribute('data-state', 'processing');
    expect(recordButton).toBeDisabled();
    expect(document.getElementById('practice-result')).not.toBeInTheDocument();

    resolveAssessment();

    await waitFor(() => {
      expect(document.getElementById('practice-result')).toBeInTheDocument();
    });
    expect(document.getElementById('practice-overall-compact')).toHaveTextContent('86');
    expect(document.getElementById('practice-test-mode-notice')).toBeInTheDocument();
    expect(document.getElementById('practice-result-details')).toHaveClass('hidden');
    expect(document.getElementById('practice-details-toggle')).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(document.getElementById('practice-chart-svg')).toBeInTheDocument();
    expect(document.getElementById('practice-syllable-0')).toHaveTextContent('Accepted');
    expect(document.getElementById('practice-syllable-0')).toHaveTextContent(
      'expected 3 → heard 2',
    );
    expect(document.getElementById('practice-syllable-0')!.className).not.toMatch(/rose/);

    await user.click(document.getElementById('practice-details-toggle')!);
    await waitFor(() => {
      expect(document.getElementById('practice-details-toggle')).toHaveAttribute(
        'aria-expanded',
        'true',
      );
    });
    expect(document.getElementById('practice-result-details')).not.toHaveClass('hidden');
    expect(document.getElementById('practice-score-tone')).toHaveTextContent('88');
    expect(document.getElementById('practice-sandhi-note-0')).toHaveTextContent(
      'Third-tone sandhi: nǐ hǎo → ní hǎo',
    );
    expect(document.getElementById('practice-tip')).toHaveTextContent('Focus on the tone shape');

    await waitFor(() => {
      expect(document.getElementById('practice-record-button')).not.toBeDisabled();
    });
    await user.click(document.getElementById('practice-retry-button')!);
    await waitFor(() => {
      expect(document.getElementById('practice-result')).not.toBeInTheDocument();
    });
    expect(document.getElementById('practice-chart-placeholder')).toHaveTextContent(
      'Tone chart and scores appear after you record.',
    );
    expect(document.getElementById('practice-recorder-status')).toHaveTextContent('Ready');
  });

  it('restores a word attempt from the URL and supports details toggle + retry', async () => {
    const user = userEvent.setup();
    await renderApp({
      route: '/practice?mode=words&level=1&id=1&attempt=42',
      signedIn: true,
      api: makeApi({
        enabled: true,
        attempt: (id) => ({ attempt_id: id, result: wordResult }),
      }),
    });

    await waitFor(() => {
      expect(document.getElementById('practice-result')).toBeInTheDocument();
    });
    expect(document.getElementById('practice-overall-compact')).toHaveTextContent('86');
    expect(document.getElementById('practice-result-details')).toHaveClass('hidden');
    expect(document.getElementById('practice-chart-svg')).toBeInTheDocument();

    await user.click(document.getElementById('practice-details-toggle')!);
    await waitFor(() => {
      expect(document.getElementById('practice-details-toggle')).toHaveAttribute(
        'aria-expanded',
        'true',
      );
    });
    expect(document.getElementById('practice-result-details')).not.toHaveClass('hidden');
    expect(document.getElementById('practice-score-pronunciation')).toHaveTextContent('86');
    expect(document.getElementById('practice-score-initial')).toHaveTextContent('91');
    expect(document.getElementById('practice-score-final')).toHaveTextContent('89');
    expect(document.getElementById('practice-syllable-chip-0')).toHaveTextContent(
      'Accepted · expected 3 → heard 2',
    );
    expect(document.getElementById('practice-syllable-0')).toHaveTextContent('T3 → T2');

    await user.click(document.getElementById('practice-retry-button')!);
    await waitFor(() => {
      expect(document.getElementById('practice-result')).not.toBeInTheDocument();
    });
    expect(document.getElementById('practice-chart-placeholder')).toBeInTheDocument();
  });

  it('restores a sentence attempt from the URL with details open and graceful missing chart', async () => {
    await renderApp({
      route: '/practice?mode=sentences&level=1&id=101001&attempt=77&details=true',
      signedIn: true,
      api: makeApi({
        enabled: true,
        attempt: (id) => ({ attempt_id: id, result: sentenceResult }),
      }),
    });

    await waitFor(() => {
      expect(document.getElementById('practice-result')).toBeInTheDocument();
    });
    expect(document.getElementById('practice-result')).toHaveAttribute('data-kind', 'sentence');
    expect(document.getElementById('practice-details-toggle')).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(document.getElementById('practice-result-details')).not.toHaveClass('hidden');
    expect(document.getElementById('practice-score-fluency')).toHaveTextContent('89');
    expect(document.getElementById('practice-sentence-characters')).toHaveTextContent('，');
    expect(document.getElementById('practice-sentence-characters')).toHaveTextContent('。');

    const char0 = document.getElementById('practice-char-0')!;
    expect(char0).toHaveAttribute('data-outcome', 'accepted_variant');
    expect(char0).toHaveTextContent('你');
    expect(char0).toHaveTextContent('ní');
    expect(char0).toHaveTextContent('3→2');
    expect(char0.className).not.toMatch(/rose/);
    expect(document.getElementById('practice-char-1')).toHaveTextContent('好');
    expect(document.getElementById('practice-next-sentence-button')).toBeInTheDocument();

    // No chart payload in the restored result: chart placeholder is shown without crashing.
    expect(document.getElementById('practice-chart-placeholder')).toHaveTextContent(
      'Record to see your tone curve.',
    );
    expect(document.getElementById('practice-chart-svg')).not.toBeInTheDocument();
  });
});

describe('PracticeResultView component', () => {
  it('renders compact summary and switches details visibility via props', () => {
    const onToggle = vi.fn();
    const onRetry = vi.fn();
    const onNext = vi.fn();
    const { rerender } = render(
      <PracticeResultView
        result={wordResult}
        hasNext
        settings={DEFAULT_SETTINGS}
        detailsOpen={false}
        onToggleDetails={onToggle}
        onRetry={onRetry}
        onNext={onNext}
      />,
    );

    expect(document.getElementById('practice-overall-compact')).toHaveTextContent('86');
    expect(document.getElementById('practice-details-toggle')).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(document.getElementById('practice-result-details')).toHaveClass('hidden');

    rerender(
      <PracticeResultView
        result={wordResult}
        hasNext
        settings={DEFAULT_SETTINGS}
        detailsOpen
        onToggleDetails={onToggle}
        onRetry={onRetry}
        onNext={onNext}
      />,
    );
    expect(document.getElementById('practice-result-details')).not.toHaveClass('hidden');
    expect(document.getElementById('practice-score-overall')).toHaveTextContent('86');
    expect(document.getElementById('practice-score-tone')).toHaveTextContent('88');
    expect(document.getElementById('practice-syllable-0')).toHaveAttribute(
      'data-outcome',
      'accepted_variant',
    );
    expect(document.getElementById('practice-syllable-0')!.className).not.toMatch(/rose/);
    expect(document.getElementById('practice-next-word-button')).toBeInTheDocument();
  });

  it('renders sentence character chips and sentence dimensions', () => {
    render(
      <PracticeResultView
        result={sentenceResult}
        hasNext={false}
        settings={DEFAULT_SETTINGS}
        detailsOpen
        onToggleDetails={vi.fn()}
        onRetry={vi.fn()}
        onNext={vi.fn()}
      />,
    );

    expect(document.getElementById('practice-char-0')).toHaveTextContent('你');
    expect(document.getElementById('practice-char-0')).toHaveTextContent('3→2');
    expect(document.getElementById('practice-char-1')).toHaveTextContent('好');
    expect(document.getElementById('practice-score-fluency')).toHaveTextContent('89');
    expect(document.getElementById('practice-next-sentence-button')).toBeDisabled();
    expect(screen.getByText('Pronunciation notes')).toBeInTheDocument();
  });

  it('renders the unassessable message without score cards', () => {
    const unassessable: PracticeResult = {
      kind: 'word',
      assessable: false,
      'assessable?': false,
      message: "We didn't hear anything — check your mic and try again.",
      scores: {},
      syllables: [],
      sandhi_notes: [],
    };
    render(
      <PracticeResultView
        result={unassessable}
        hasNext
        settings={DEFAULT_SETTINGS}
        detailsOpen={false}
        onToggleDetails={vi.fn()}
        onRetry={vi.fn()}
        onNext={vi.fn()}
      />,
    );

    expect(document.getElementById('practice-result')).toHaveAttribute(
      'data-assessable',
      'false',
    );
    expect(document.getElementById('practice-unassessable-compact')).toHaveTextContent('No score');
    expect(document.getElementById('practice-unassessable-copy')).toHaveTextContent(
      "We didn't hear anything",
    );
    expect(document.getElementById('practice-score-overall')).not.toBeInTheDocument();
    expect(document.getElementById('practice-details-toggle')).not.toBeInTheDocument();
    expect(document.getElementById('practice-retry-button')).toBeInTheDocument();
  });
});

describe('PitchChart component', () => {
  it('draws target bands/curves and exposes the model playback callback', async () => {
    const user = userEvent.setup();
    const onPlayModel = vi.fn();
    render(
      <PitchChart
        payload={wordResult.chart || null}
        recording={{ blobUrl: 'blob:test-recording', durationMs: 1000 }}
        onPlayModel={onPlayModel}
      />,
    );

    expect(document.getElementById('practice-chart-svg')).toBeInTheDocument();
    expect(screen.getByText('你 T2→2')).toBeInTheDocument();
    expect(screen.getAllByText('Target').length).toBeGreaterThan(0);
    expect(screen.getAllByText('You').length).toBeGreaterThan(0);
    expect(document.getElementById('practice-play-recording')).not.toBeDisabled();

    await user.click(document.getElementById('practice-play-model')!);
    expect(onPlayModel).toHaveBeenCalled();
  });
});
