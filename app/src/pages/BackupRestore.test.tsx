import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { defaultApiMock, renderApp, waitFor, type MockApiHandler } from '../test/utils';
import { kvGet } from '../lib/db';
import { parseBackupJson, serializeBackup, type BackupSnapshot } from '../lib/backup';

const byId = (id: string) => document.getElementById(id);

beforeAll(() => {
  (indexedDB as any).deleteDatabase = () => undefined;
});

afterEach(() => {
  vi.restoreAllMocks();
});

function word(entryId: number, status: string, updatedAt = '2026-01-02T00:00:00.000Z') {
  return {
    dictionaryEntryId: entryId,
    status,
    dueAt: null,
    intervalDays: 1,
    easeFactor: 2.5,
    reps: 1,
    lapses: 0,
    knownStreak: 0,
    lastReviewedAt: null,
    categoryId: null,
    referenceSentenceId: null,
    updatedAt,
  } as any;
}

function backupSnapshot(): BackupSnapshot {
  return {
    settings: {
      pinyinMode: 'smart',
      showEnglish: false,
      toneColors: true,
      theme: 'light',
      fontSize: 'medium',
      script: 'traditional',
      playbackSpeed: 1,
      autoScroll: true,
      continuousReading: true,
      flashcardMode: 'read',
      shadowReading: false,
      shadowPauseSeconds: 3,
      repeatSentence: false,
      repeatPauseSeconds: 3,
    },
    wordProgress: {
      '6': word(6, 'known'),
      '13': word(13, 'learning'),
    },
    storyProgress: {
      '1': {
        storyId: 1,
        chapterId: 101,
        sentenceId: 101001,
        percentComplete: 100,
        completedAt: '2026-01-02T00:00:00.000Z',
        lastReadAt: '2026-01-02T00:00:00.000Z',
        updatedAt: '2026-01-02T00:00:00.000Z',
      },
    },
    categories: [{ id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00.000Z' }],
    customDictionaryEntries: [
      {
        id: 900001,
        simplified: '测试',
        traditional: '測試',
        pinyin: 'cèshì',
        definitions: ['test'],
        hskLevel: 2,
        pos: 'N',
        frequencyRank: null,
        audioKey: null,
      },
    ],
    listeningMisses: {
      '5': {
        sentenceId: 5,
        missCount: 2,
        lastScore: 40,
        lastMissedAt: '2026-01-02T00:00:00.000Z',
      },
    },
    retention: {
      dailyGoalReviews: 8,
      dailyGoalMinutes: 20,
      reminderEnabled: false,
      reminderTime: '20:00',
      quietHoursStart: '20:00',
      quietHoursEnd: '08:00',
      graceDays: 1,
      analyticsEnabled: true,
    },
  };
}

function readBlobText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

describe('BackupRestore', () => {
  it('exports a clean whitelisted JSON backup', async () => {
    let captured: Blob | null = null;
    const createObjectURL = vi.fn((blob: Blob) => {
      captured = blob;
      return 'blob:backup';
    });
    const revokeObjectURL = vi.fn();
    (URL as any).createObjectURL = createObjectURL;
    (URL as any).revokeObjectURL = revokeObjectURL;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    await renderApp({
      route: '/settings',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        settings: { script: 'traditional' },
        wordProgress: { '6': word(6, 'known') },
      },
    });

    fireEvent.click(byId('backup-export-button')!);
    await waitFor(() => expect(byId('backup-status')).not.toBeNull());
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(captured).not.toBeNull();
    const text = await readBlobText(captured!);
    const parsed = parseBackupJson(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.envelope.app).toBe('bornfluent');
    expect(parsed.envelope.version).toBe(2);
    expect(parsed.envelope.data.settings.script).toBe('traditional');
    expect(parsed.preview.wordProgress).toBe(1);
    expect(text).not.toContain('sessionToken');
    expect(text).not.toContain('serverRevision');

    // Prefixed prefix cleanup happens asynchronously; ensure revoke was queued.
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith('blob:backup'));
  });

  it('validates first, previews counts, confirms apply, and surfaces invalid JSON errors', async () => {
    await renderApp({
      route: '/settings',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });

    // Invalid JSON surfaces an alert and no preview.
    const invalid = new File(['{not json'], 'bad.json', { type: 'application/json' });
    fireEvent.change(byId('backup-import-input')!, { target: { files: [invalid] } });
    await waitFor(() => {
      expect(byId('backup-error')?.textContent).toContain('not valid JSON');
    });
    expect(byId('backup-preview')).toBeNull();

    // Valid backup shows a preview and only applies after confirmation.
    const json = serializeBackup(backupSnapshot(), {
      now: new Date('2026-03-14T12:00:00.000Z'),
    });
    const file = new File([json], 'backup.json', { type: 'application/json' });
    fireEvent.change(byId('backup-import-input')!, { target: { files: [file] } });
    await waitFor(() => expect(byId('backup-preview')).not.toBeNull());
    expect(byId('backup-preview-word-progress')?.textContent).toBe('2');
    expect(byId('backup-preview-story-progress')?.textContent).toBe('1');
    expect(byId('backup-preview-categories')?.textContent).toBe('1');
    expect(byId('backup-preview-custom-entries')?.textContent).toBe('1');
    expect(byId('backup-preview-listening-misses')?.textContent).toBe('1');
    expect(byId('backup-preview-exported')?.textContent).toContain('2026-03-14');

    // Nothing applied until confirm.
    let stateBeforeApply: any = await kvGet('app-state-v1');
    expect(stateBeforeApply.wordProgress['6']).toBeUndefined();

    fireEvent.click(byId('backup-mode-replace')!);
    expect(byId('backup-mode-replace')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(byId('backup-confirm-import')!);
    await waitFor(() => expect(byId('backup-status')).not.toBeNull());
    expect(byId('backup-status')?.textContent).toContain('Restored backup');

    await waitFor(async () => {
      const saved: any = await kvGet('app-state-v1');
      expect(saved.settings.script).toBe('traditional');
      expect(saved.wordProgress['6'].status).toBe('known');
      expect(saved.wordProgress['13'].status).toBe('learning');
      expect(saved.storyProgress['1'].percentComplete).toBe(100);
      expect(saved.categories).toHaveLength(1);
      expect(saved.categories[0].name).toBe('Food');
      expect(saved.customDictionaryEntries).toHaveLength(1);
      expect(saved.listeningMisses['5'].missCount).toBe(2);
      expect(saved.retention.dailyGoalReviews).toBe(8);
    });
  });

  it('rejects imported custom entries whose id collides with a bundled entry', async () => {
    await renderApp({
      route: '/settings',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
    });
    const backup = backupSnapshot();
    backup.customDictionaryEntries = [
      {
        ...backup.customDictionaryEntries[0],
        id: 1,
        simplified: '伪',
        traditional: '偽',
        definitions: ['fake'],
      },
    ];
    const file = new File([serializeBackup(backup)], 'collision.json', {
      type: 'application/json',
    });
    fireEvent.change(byId('backup-import-input')!, { target: { files: [file] } });
    await waitFor(() => {
      expect(byId('backup-error')?.textContent).toContain(
        'conflicts with a built-in dictionary entry',
      );
    });
    expect(byId('backup-preview')).toBeNull();
    const saved: any = await kvGet('app-state-v1');
    expect(saved?.customDictionaryEntries || []).toHaveLength(0);
    expect(saved?.wordProgress?.['6']).toBeUndefined();
  });

  it('updates visible Settings controls immediately after importing a backup', async () => {
    await renderApp({
      route: '/settings',
      signedIn: true,
      api: defaultApiMock({ signedIn: true }),
      state: {
        settings: {
          script: 'simplified',
          pinyinMode: 'full',
          showEnglish: true,
          toneColors: false,
          theme: 'dark',
        },
      },
    });
    const settingsPage = byId('settings-page');
    expect(byId('script-simplified')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('pinyin-mode-full')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('theme-dark')).toHaveAttribute('aria-pressed', 'true');

    const json = serializeBackup(backupSnapshot());
    const file = new File([json], 'settings-backup.json', { type: 'application/json' });
    fireEvent.change(byId('backup-import-input')!, { target: { files: [file] } });
    await waitFor(() => expect(byId('backup-preview')).not.toBeNull());
    fireEvent.click(byId('backup-confirm-import')!);
    await waitFor(() => expect(byId('backup-status')).not.toBeNull());

    // No remount: same Settings DOM node, but controls reflect imported values.
    expect(byId('settings-page')).toBe(settingsPage);
    expect(byId('script-traditional')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('script-simplified')).toHaveAttribute('aria-pressed', 'false');
    expect(byId('pinyin-mode-smart')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('theme-light')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('show-english-input')).not.toBeChecked();
    expect(byId('tone-colors-input')).toBeChecked();
  });

  it('reconciles replace restores with sync deletions/tombstones and keeps removed data suppressed', async () => {
    const base = defaultApiMock({ signedIn: true });
    let serveRemote = false;
    let syncGetCount = 0;
    const api: MockApiHandler = ({ method, path, query, body, headers }) => {
      if (path === '/api/v1/sync' && method === 'GET') {
        syncGetCount += 1;
        if (!serveRemote) {
          return {
            revision: 0,
            settings: null,
            wordProgress: [],
            categories: [],
            storyProgress: [],
            listeningMisses: [],
            votes: [],
          };
        }
        return {
          revision: 5,
          settings: null,
          wordProgress: [
            word(1, 'known', '2030-01-01T00:00:00.000Z'),
            word(8, 'known', '2030-01-01T00:00:00.000Z'),
          ],
          categories: [
            { id: 99, name: 'Local only', createdAt: '2026-01-01T00:00:00.000Z' },
          ],
          storyProgress: [
            {
              storyId: 10,
              chapterId: 101,
              sentenceId: 101001,
              percentComplete: 90,
              completedAt: null,
              lastReadAt: '2030-01-01T00:00:00.000Z',
              updatedAt: '2030-01-01T00:00:00.000Z',
            },
          ],
          listeningMisses: [
            {
              sentenceId: 5,
              missCount: 5,
              lastScore: 10,
              lastMissedAt: '2030-01-01T00:00:00.000Z',
            },
          ],
          votes: [],
        };
      }
      if (path === '/api/v1/sync' && method === 'POST') {
        // Keep pending outbox entries around for assertions.
        return {
          __status: 422,
          body: { error: { code: 'validation_failed', message: 'Try later' } },
        };
      }
      return base({ method, path, query, body, headers });
    };

    await renderApp({
      route: '/settings',
      signedIn: true,
      api,
      state: {
        wordProgress: {
          '1': word(1, 'needs_practice', '2026-01-01T00:00:00.000Z'),
        },
        storyProgress: {
          '10': {
            storyId: 10,
            chapterId: 101,
            sentenceId: 101001,
            percentComplete: 50,
            completedAt: null,
            lastReadAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        },
        categories: [
          { id: 99, name: 'Local only', createdAt: '2026-01-01T00:00:00.000Z' },
        ],
        listeningMisses: {
          '5': {
            sentenceId: 5,
            missCount: 2,
            lastScore: 40,
            lastMissedAt: '2026-01-01T00:00:00.000Z',
          },
        },
      },
    });

    const incoming = backupSnapshot();
    incoming.wordProgress = {
      '7': word(7, 'learning', '2026-01-03T00:00:00.000Z'),
    };
    incoming.storyProgress = {};
    incoming.categories = [];
    incoming.listeningMisses = {};
    incoming.customDictionaryEntries = [];
    const file = new File([serializeBackup(incoming)], 'smaller.json', {
      type: 'application/json',
    });
    fireEvent.change(byId('backup-import-input')!, { target: { files: [file] } });
    await waitFor(() => expect(byId('backup-preview')).not.toBeNull());
    fireEvent.click(byId('backup-mode-replace')!);
    fireEvent.click(byId('backup-confirm-import')!);
    await waitFor(() => expect(byId('backup-status')).not.toBeNull());

    await waitFor(async () => {
      const outbox: any = await kvGet('bf:sync-outbox-v1');
      expect(outbox.deletedCategories['99']?.value).toEqual({
        id: 99,
        name: 'Local only',
      });
      expect(outbox.deletedListeningMisses['5']?.value).toBe(5);
      expect(outbox.suppressedWordProgress['1']?.value).toBe(1);
      expect(outbox.suppressedStoryProgress['10']?.value).toBe(10);
    });

    // A server pull containing the removed records must not resurrect them.
    serveRemote = true;
    const getsBefore = syncGetCount;
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(syncGetCount).toBeGreaterThan(getsBefore));
    await waitFor(async () => {
      const saved: any = await kvGet('app-state-v1');
      // Remote-only record proves the pull was applied.
      expect(saved.wordProgress['8']?.status).toBe('known');
      // Removed records stay gone.
      expect(saved.wordProgress['1']).toBeUndefined();
      expect(saved.wordProgress['7']?.status).toBe('learning');
      expect(saved.storyProgress['10']).toBeUndefined();
      expect(saved.categories.some((c: any) => c.id === 99)).toBe(false);
      expect(saved.listeningMisses['5']).toBeUndefined();
    });

    // Re-adding the tombstoned word locally clears suppression and shows it again.
    fireEvent.click(byId('nav-library')!);
    await waitFor(() => expect(byId('story-grid')).toBeInTheDocument());
    const storyLink = document.querySelector<HTMLAnchorElement>(
      '#story-grid a[href="/stories/1"]',
    );
    expect(storyLink).not.toBeNull();
    fireEvent.click(storyLink!);
    await waitFor(() => expect(byId('reader-page')).toBeInTheDocument());
    const token = document.querySelector<HTMLElement>(
      '[data-token-id][data-entry-id="1"]',
    );
    expect(token).not.toBeNull();
    fireEvent.click(token!);
    await waitFor(() => expect(byId('mark-known-button')).toBeInTheDocument());
    fireEvent.click(byId('mark-known-button')!);
    await waitFor(async () => {
      const outbox: any = await kvGet('bf:sync-outbox-v1');
      expect(outbox.suppressedWordProgress?.['1']).toBeUndefined();
      expect(outbox.wordProgress['1']).toBeTruthy();
      const saved: any = await kvGet('app-state-v1');
      expect(saved.wordProgress['1']?.status).toBe('known');
    });
  });
});
