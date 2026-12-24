import { afterEach, describe, expect, it } from 'vitest';
import { cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, screen, waitFor, defaultApiMock } from '../test/utils';

afterEach(() => {
  cleanup();
});

describe('PracticeSetupPage', () => {
  it('renders header, mode tabs, HSK pills, mic setup, and words ordered by frequency', async () => {
    await renderApp({
      route: '/practice/setup',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });

    expect(screen.getByText('Speaking')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Practice setup' })).toBeInTheDocument();

    const back = document.getElementById('practice-setup-back-link')!;
    expect(back).toHaveAttribute('href', '/practice?mode=words&level=1&id=1');

    expect(screen.getByRole('tab', { name: 'Words' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Sentences' })).toHaveAttribute(
      'aria-selected',
      'false',
    );

    for (let level = 1; level <= 9; level += 1) {
      expect(document.getElementById(`practice-level-${level}`)).toBeInTheDocument();
    }
    expect(document.getElementById('practice-level-1')).toHaveAttribute('aria-pressed', 'true');
    expect(document.getElementById('practice-level-2')).toHaveAttribute('aria-pressed', 'false');

    expect(document.getElementById('practice-item-list')).toBeInTheDocument();
    expect(document.querySelectorAll('#practice-item-list > a')).toHaveLength(19);

    const first = document.getElementById('practice-item-1')!;
    expect(first).toHaveAttribute('aria-current', 'true');
    expect(first).toHaveAttribute('href', '/practice?mode=words&level=1&id=1');
    expect(first).toHaveTextContent('你');
    expect(first).toHaveTextContent('nǐ');
    expect(first).toHaveTextContent('HSK 1');

    const second = document.getElementById('practice-item-2')!;
    expect(second).toHaveAttribute('aria-current', 'false');
    expect(second).toHaveAttribute('href', '/practice?mode=words&level=1&id=2');
    expect(second).toHaveTextContent('好');

    // Microphone setup card
    expect(document.getElementById('practice-mic-setup')).toHaveTextContent('TonePerfect');
    expect(document.getElementById('practice-mic-select')).toBeInTheDocument();
    expect(document.getElementById('practice-mic-test-button')).toBeInTheDocument();
    expect(document.getElementById('practice-mic-level')).toBeInTheDocument();
    expect(document.getElementById('practice-mic-level-bar')).toBeInTheDocument();
    expect(document.getElementById('practice-mic-setup-status')).toHaveTextContent(
      'Saved on this device',
    );
  });

  it('shows the reference unavailable state when microphone access is unavailable', async () => {
    const user = userEvent.setup();
    const originalDescriptor = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
    Object.defineProperty(navigator, 'mediaDevices', {
      value: undefined,
      configurable: true,
      writable: true,
    });
    try {
      await renderApp({
        route: '/practice/setup',
        signedIn: true,
        api: defaultApiMock({ signedIn: true }),
      });

      await user.click(document.getElementById('practice-mic-test-button')!);

      await waitFor(() => {
        expect(document.getElementById('practice-mic-setup-status')).toHaveTextContent(
          'Microphone access is not available in this browser.',
        );
      });
      expect(document.getElementById('practice-mic-test-button')).toHaveTextContent('Test');
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(navigator, 'mediaDevices', originalDescriptor);
      } else {
        Object.defineProperty(navigator, 'mediaDevices', {
          value: undefined,
          configurable: true,
          writable: true,
        });
      }
    }
  });

  it('switches modes and HSK levels with route params and opens practice when tapping an item', async () => {
    const user = userEvent.setup();
    await renderApp({
      route: '/practice/setup?mode=words&level=1&id=1',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });

    await user.click(screen.getByRole('tab', { name: 'Sentences' }));
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'Sentences' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
    });

    const sentence1 = document.getElementById('practice-item-101001')!;
    expect(sentence1).toHaveAttribute('href', '/practice?mode=sentences&level=1&id=101001');
    expect(sentence1).toHaveTextContent('你好，我是学生。');
    expect(sentence1).toHaveTextContent('Ch. 1');
    expect(document.getElementById('practice-item-101002')).toHaveTextContent('我喜欢学习。');
    expect(document.getElementById('practice-item-102001')).toHaveTextContent('我们去学校。');
    expect(document.getElementById('practice-item-102001')).toHaveTextContent('Ch. 2');
    expect(document.querySelectorAll('#practice-item-list > a')).toHaveLength(5);
    expect(screen.getByRole('heading', { name: 'Choose a sentence' })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Words' }));
    await waitFor(() => {
      expect(document.getElementById('practice-item-1')).toBeInTheDocument();
    });

    await user.click(document.getElementById('practice-level-2')!);
    await waitFor(() => {
      expect(document.getElementById('practice-item-20')).toBeInTheDocument();
    });
    expect(document.getElementById('practice-level-2')).toHaveAttribute('aria-pressed', 'true');
    expect(document.getElementById('practice-item-20')).toHaveTextContent('中国');
    expect(document.getElementById('practice-item-20')).toHaveAttribute(
      'href',
      '/practice?mode=words&level=2&id=20',
    );

    await user.click(document.getElementById('practice-level-9')!);
    await waitFor(() => {
      expect(document.getElementById('practice-empty')).toBeInTheDocument();
    });
    expect(document.getElementById('practice-empty')).toHaveTextContent(
      'No practice words for HSK 9 yet.',
    );

    await user.click(document.getElementById('practice-level-1')!);
    await waitFor(() => {
      expect(document.getElementById('practice-item-2')).toBeInTheDocument();
    });
    await user.click(document.getElementById('practice-item-2')!);
    await waitFor(() => {
      expect(document.getElementById('practice-word-hanzi')).toHaveTextContent('好');
    });
    expect(document.getElementById('practice-setup-link')).toHaveAttribute(
      'href',
      '/practice/setup?mode=words&level=1&id=2',
    );
  });

  it('canonicalizes invalid setup params and shows the canonical first item', async () => {
    await renderApp({
      route: '/practice/setup?mode=bogus&level=99&id=999',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });

    await waitFor(() => {
      expect(document.getElementById('practice-item-1')).toHaveAttribute('aria-current', 'true');
    });
    expect(document.getElementById('practice-setup-page')).toHaveAttribute('data-mode', 'words');
    expect(document.getElementById('practice-setup-page')).toHaveAttribute('data-level', '1');
    expect(document.getElementById('practice-setup-back-link')).toHaveAttribute(
      'href',
      '/practice?mode=words&level=1&id=1',
    );
  });
});
