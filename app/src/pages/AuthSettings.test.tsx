import { describe, expect, it } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderApp, defaultApiMock } from '../test/utils';
import { testDictionary } from '../test/fixtures';

function futureWordProgress(entries: Array<{ simplified: string; status: string; dueAt?: string | null }>) {
  const out: Record<string, any> = {};
  for (const item of entries) {
    const entry = testDictionary.find((e) => e.simplified === item.simplified)!;
    out[String(entry.id)] = {
      dictionaryEntryId: entry.id,
      status: item.status,
      dueAt: item.dueAt ?? null,
      intervalDays: 1,
      easeFactor: 2.5,
      reps: 0,
      lapses: 0,
      knownStreak: 0,
      lastReviewedAt: null,
      categoryId: null,
      referenceSentenceId: null,
      updatedAt: '2026-01-01T00:00:00Z',
    };
  }
  return out;
}

describe('LoginPage', () => {
  it('logs in with username and password and redirects', async () => {
    await renderApp({ route: '/users/log-in', signedIn: false });
    expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'demo' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password1234' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Welcome back' })).not.toBeInTheDocument();
    });
    expect(localStorage.getItem('bf:token')).toBe('test-token');
  });

  it('shows API error messages', async () => {
    await renderApp({
      route: '/users/log-in',
      signedIn: false,
      api: ({ path, method }) => {
        if (path === '/api/v1/auth/login' && method === 'POST') {
          return {
            __status: 401,
            body: { error: { code: 'invalid_credentials', message: 'Invalid username or password' } },
          };
        }
        return undefined;
      },
    });
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'nobody' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrongpass' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid username or password');
  });
});

describe('RegisterPage', () => {
  it('renders the registration form and submits', async () => {
    await renderApp({ route: '/users/register', signedIn: false });
    expect(screen.getByRole('heading', { name: 'Create your account' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'new_learner' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password1234' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'password1234' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Create your account' })).not.toBeInTheDocument();
    });
  });

  it('shows validation errors from the API', async () => {
    await renderApp({
      route: '/users/register',
      signedIn: false,
      api: ({ path, method }) => {
        if (path === '/api/v1/auth/register' && method === 'POST') {
          return {
            __status: 422,
            body: {
              error: {
                code: 'validation_failed',
                message: 'Please check the form.',
                fields: { username: ['has invalid format'], password: ['should be at least 8 character(s)'] },
              },
            },
          };
        }
        return undefined;
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('has invalid format')).toBeInTheDocument();
    expect(screen.getByText('should be at least 8 character(s)')).toBeInTheDocument();
  });
});

describe('SettingsPage', () => {
  it('renders preferences, updates pending options and saves', async () => {
    await renderApp({
      route: '/settings',
      signedIn: true,
      state: {
        settings: {
          pinyinMode: 'smart',
          showEnglish: false,
          toneColors: true,
          theme: 'dark',
          fontSize: 'medium',
          playbackSpeed: 1,
          autoScroll: true,
          continuousReading: true,
          flashcardMode: 'read',
          shadowReading: false,
          shadowPauseSeconds: 3,
          repeatSentence: false,
          repeatPauseSeconds: 3,
        },
      },
    });
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Dark/ })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: /Full/ }));
    expect(screen.getByRole('button', { name: /Full/ })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: /Warm/ }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('warm');
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('Settings saved.')).toBeInTheDocument();
  });

  it('defaults to the soft white theme and allows switching between themes', async () => {
    await renderApp({ route: '/settings', signedIn: true });
    expect(screen.getByRole('button', { name: /White/ })).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');

    fireEvent.click(screen.getByRole('button', { name: /Warm/ }));
    expect(screen.getByRole('button', { name: /Warm/ })).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement.getAttribute('data-theme')).toBe('warm');

    fireEvent.click(screen.getByRole('button', { name: /Dark/ }));
    expect(screen.getByRole('button', { name: /Dark/ })).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    fireEvent.click(screen.getByRole('button', { name: /White/ }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('Settings saved.')).toBeInTheDocument();
  });

  it('renders the offline section and toggles auto-cache', async () => {
    await renderApp({ route: '/settings', signedIn: true });
    expect(screen.getByText('Offline & downloads')).toBeInTheDocument();
    const toggle = screen.getByLabelText('Cache stories after listening');
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    expect(toggle).not.toBeChecked();
    expect(screen.getByText(/0 of 24 words downloaded/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Download all vocabulary audio/ })).toBeInTheDocument();
  });

  it('offline mode downloads all official stories and every vocabulary word', async () => {
    await renderApp({ route: '/settings', signedIn: true });
    const toggle = screen.getByLabelText('Offline mode');
    expect(toggle).not.toBeChecked();
    fireEvent.click(toggle);
    expect(toggle).toBeChecked();

    await waitFor(
      () => {
        expect(document.getElementById('offline-mode-status')).toHaveTextContent('Offline ready');
      },
      { timeout: 4000 },
    );
    expect(document.getElementById('offline-mode-details')).toHaveTextContent('24/24 words');
    expect(document.getElementById('offline-mode-details')).toHaveTextContent(
      '3/3 official stories cached',
    );

    const { isCached, isStoryCached } = await import('../lib/mediaStore');
    const { testStories } = await import('../test/fixtures');
    for (const story of testStories) expect(isStoryCached(story)).toBe(true);
    expect(isCached(testDictionary[0].audioKey!)).toBe(true);

    // Turning offline mode off keeps the downloaded files but stops offline mode.
    fireEvent.click(toggle);
    expect(toggle).not.toBeChecked();
  });

  it('marks custom pauses separately from presets', async () => {
    await renderApp({ route: '/settings', signedIn: true });
    expect(screen.getAllByRole('button', { name: /^5s$/ }).length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole('button', { name: 'Custom' })[0]);
    expect(screen.getByLabelText('Custom pause (1–30 seconds)')).toBeInTheDocument();
  });
});

describe('AccountPage', () => {
  it('shows profile stats and logs out', async () => {
    await renderApp({
      route: '/account',
      signedIn: true,
      state: {
        user: {
          id: 1,
          username: 'demo',
          credits: 150,
          termsAcceptedAt: '2026-01-01T00:00:00Z',
          createdAt: '2026-01-01T12:00:00Z',
        },
        wordProgress: futureWordProgress([
          { simplified: '谢谢', status: 'known' },
          { simplified: '我们', status: 'learning', dueAt: '2026-01-01T00:00:00Z' },
          { simplified: '老师', status: 'saved' },
        ]),
        storyProgress: {
          '1': {
            storyId: 1,
            chapterId: 101,
            sentenceId: 101001,
            percentComplete: 35,
            completedAt: null,
            lastReadAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
          },
          '2': {
            storyId: 2,
            chapterId: 201,
            sentenceId: 201002,
            percentComplete: 100,
            completedAt: '2026-01-02T00:00:00Z',
            lastReadAt: '2026-01-02T00:00:00Z',
            updatedAt: '2026-01-02T00:00:00Z',
          },
        },
      },
    });
    expect(screen.getByRole('heading', { name: 'Account', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('demo')).toBeInTheDocument();
    expect(screen.getByText('D')).toBeInTheDocument();
    expect(screen.getByText(/Member since January 1, 2026/)).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('1', { selector: '#account-words-known' })).toBeInTheDocument();
    expect(screen.getByText('1', { selector: '#account-stories-completed' })).toBeInTheDocument();
    expect(screen.getByText('1', { selector: '#account-stories-in-progress' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Log out/ }));
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Account', level: 1 })).not.toBeInTheDocument();
    });
    expect(localStorage.getItem('bf:token')).toBeNull();
  });
});

describe('Legal pages', () => {
  it('renders privacy and terms', async () => {
    await renderApp({ route: '/privacy', signedIn: false });
    expect(screen.getByRole('heading', { name: 'Privacy Policy' })).toBeInTheDocument();
    expect(screen.getByText('Information we store')).toBeInTheDocument();
  });

  it('renders terms with custom stories section', async () => {
    await renderApp({ route: '/terms', signedIn: false });
    expect(screen.getByRole('heading', { name: 'Terms of Use' })).toBeInTheDocument();
    expect(screen.getByText('Custom and community-generated stories')).toBeInTheDocument();
  });
});
