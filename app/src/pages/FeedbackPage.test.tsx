import { describe, expect, it, vi } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { renderApp, waitFor } from '../test/utils';

const byId = (id: string) => document.getElementById(id) as HTMLElement | null;

describe('FeedbackPage', () => {
  it('renders the form and validates message/email before preparing an email', async () => {
    await renderApp({ route: '/feedback' });
    await waitFor(() => expect(byId('feedback-page')).toBeInTheDocument());

    expect(byId('feedback-title')).toHaveTextContent('Send feedback');
    expect(byId('feedback-back-link')).toHaveAttribute('href', '/settings');
    expect(byId('feedback-kind-feedback')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('feedback-kind-feature')).toHaveAttribute('aria-pressed', 'false');
    expect(byId('feedback-kind-bug')).toHaveAttribute('aria-pressed', 'false');
    expect(byId('feedback-message-count')).toHaveTextContent('0/4000');

    fireEvent.click(byId('feedback-submit')!);
    await waitFor(() => expect(byId('feedback-message-error')).toBeInTheDocument());
    expect(byId('feedback-ready')).toBeNull();

    fireEvent.change(byId('feedback-message')!, {
      target: { value: 'Please add weekend review scheduling.' },
    });
    fireEvent.change(byId('feedback-email')!, { target: { value: 'not-an-email' } });
    expect(byId('feedback-message-error')).toBeNull();
    fireEvent.click(byId('feedback-submit')!);
    await waitFor(() => expect(byId('feedback-email-error')).toBeInTheDocument());
    expect(byId('feedback-ready')).toBeNull();
  });

  it('prepares a mailto link with context and copies the message', async () => {
    const clicked: string[] = [];
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        clicked.push(this.getAttribute('href') || '');
      });
    const writeText = vi.fn().mockResolvedValue(undefined);
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    try {
      await renderApp({ route: '/feedback', signedIn: true });
      await waitFor(() => expect(byId('feedback-page')).toBeInTheDocument());

      fireEvent.click(byId('feedback-kind-feature')!);
      expect(byId('feedback-kind-feature')).toHaveAttribute('aria-pressed', 'true');
      fireEvent.change(byId('feedback-message')!, {
        target: { value: 'Let me schedule reviews for the weekend.' },
      });
      fireEvent.change(byId('feedback-email')!, {
        target: { value: 'learner@example.com' },
      });
      expect(byId('feedback-message-count')).toHaveTextContent('40/4000');

      fireEvent.click(byId('feedback-submit')!);
      await waitFor(() => expect(byId('feedback-ready')).toBeInTheDocument());

      expect(clicked.length).toBe(1);
      const url = clicked[0];
      expect(url.startsWith('mailto:support@bornfluent.app?subject=')).toBe(true);
      const decoded = decodeURIComponent(url);
      expect(decoded).toContain('subject=[Feature request] BornFluent');
      expect(decoded).toContain('Study language: Chinese');
      expect(decoded).toContain('Username: demo');
      expect(decoded).toContain('Reply-to: learner@example.com');
      expect(decoded).toContain('Let me schedule reviews for the weekend.');
      expect(byId('feedback-open-email')).toHaveAttribute('href', url);
      expect(byId('feedback-ready-subject')).toHaveTextContent('[Feature request] BornFluent');
      expect(byId('feedback-ready')).toHaveTextContent('Let me schedule reviews for the weekend.');
      expect(byId('feedback-support-email')).toHaveAttribute(
        'href',
        'mailto:support@bornfluent.app',
      );

      fireEvent.click(byId('feedback-copy')!);
      await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
      expect(writeText.mock.calls[0][0]).toContain('To: support@bornfluent.app');
      await waitFor(() =>
        expect(byId('feedback-copy-status')).toHaveTextContent('Message copied to clipboard.'),
      );
    } finally {
      clickSpy.mockRestore();
      if (originalClipboard) {
        Object.defineProperty(navigator, 'clipboard', originalClipboard);
      } else {
        delete (navigator as any).clipboard;
      }
    }
  });

  it('is linked from settings with the language prefix and uses Russian context', async () => {
    await renderApp({ route: '/settings', signedIn: true });
    await waitFor(() => expect(byId('settings-page')).toBeInTheDocument());
    expect(byId('settings-feedback-link')).toHaveAttribute('href', '/feedback');
    expect(byId('settings-feedback-section')).toHaveTextContent('Send feedback');

    await renderApp({ route: '/ru/settings', signedIn: true, language: 'ru' });
    await waitFor(() => expect(byId('settings-page')).toBeInTheDocument());
    expect(byId('settings-feedback-link')).toHaveAttribute('href', '/ru/feedback');

    await renderApp({ route: '/ru/feedback', language: 'ru' });
    await waitFor(() => expect(byId('feedback-page')).toBeInTheDocument());
    expect(byId('feedback-back-link')).toHaveAttribute('href', '/ru/settings');
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    try {
      fireEvent.change(byId('feedback-message')!, {
        target: { value: 'Отличное приложение!' },
      });
      fireEvent.click(byId('feedback-submit')!);
      await waitFor(() => expect(byId('feedback-ready')).toBeInTheDocument());
      expect(byId('feedback-ready')).toHaveTextContent('Study language: Russian');
    } finally {
      clickSpy.mockRestore();
    }
  });
});
