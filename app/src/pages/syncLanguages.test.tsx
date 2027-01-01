import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { defaultApiMock, renderApp, waitFor, type MockApiHandler } from '../test/utils';
import { api, getApiLanguage } from '../lib/api';
import { kvGet } from '../lib/db';
import { sanitizeStaleServerResponse } from '../lib/store';
import { serializeBackup, type BackupSnapshot } from '../lib/backup';
import {
  OUTBOX_KEY_V2,
  createEmptyMultiOutbox,
  enqueueWordProgress,
  outboxForLanguage,
  setOutboxForLanguage,
} from '../lib/syncQueue';

const byId = (id: string) => document.getElementById(id);

beforeAll(() => {
  (indexedDB as any).deleteDatabase = () => undefined;
});

afterEach(() => {
  vi.restoreAllMocks();
});

function word(entryId: number, status: string, updatedAt: string) {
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
    tagIds: [],
    referenceSentenceId: null,
    updatedAt,
  } as any;
}

function emptySync() {
  return {
    revision: 0,
    settings: null,
    wordProgress: [],
    tags: [],
    storyProgress: [],
    listeningMisses: [],
    votes: [],
  };
}

function backupSettings() {
  return {
    pinyinMode: 'smart',
    showEnglish: false,
    toneColors: true,
    theme: 'light',
    fontSize: 'medium',
    script: 'simplified',
    playbackSpeed: 1,
    autoScroll: true,
    continuousReading: true,
    flashcardMode: 'read',
    shadowReading: false,
    shadowPauseSeconds: 3,
    repeatSentence: false,
    repeatPauseSeconds: 3,
  };
}

function zhOnlyBackup(updatedAt = '2026-01-05T00:00:00.000Z'): BackupSnapshot {
  return {
    settings: backupSettings() as any,
    tags: [],
    retention: {} as any,
    languages: {
      zh: {
        wordProgress: { '1': word(1, 'known', updatedAt) },
        storyProgress: {},
        customDictionaryEntries: [],
        listeningMisses: {},
      },
    },
  };
}

function localState() {
  return {
    languages: {
      zh: {
        wordProgress: { '1': word(1, 'learning', '2026-01-01T00:00:00.000Z') },
        storyProgress: {},
        customDictionaryEntries: [],
        listeningMisses: {},
      },
      es: {
        wordProgress: { '1': word(1, 'learning', '2026-01-01T00:00:00.000Z') },
        storyProgress: {},
        customDictionaryEntries: [],
        listeningMisses: {},
      },
      ru: {
        wordProgress: { '1': word(1, 'learning', '2026-01-01T00:00:00.000Z') },
        storyProgress: {},
        customDictionaryEntries: [],
        listeningMisses: {},
      },
    },
  };
}

function blockingPostApi(): MockApiHandler {
  const base = defaultApiMock({ signedIn: true });
  return (req) => {
    if (req.path === '/api/v1/sync' && req.method === 'POST') {
      return {
        __status: 422,
        body: { error: { code: 'validation_failed', message: 'blocked in test' } },
      };
    }
    return base(req);
  };
}

async function importBackupText(
  text: string,
  mode: 'merge' | 'replace' = 'merge',
): Promise<void> {
  const file = new File([text], 'backup.json', { type: 'application/json' });
  fireEvent.change(byId('backup-import-input')!, { target: { files: [file] } });
  await waitFor(() => expect(byId('backup-preview')).not.toBeNull());
  fireEvent.click(
    byId(mode === 'replace' ? 'backup-mode-replace' : 'backup-mode-merge')!,
  );
  fireEvent.click(byId('backup-confirm-import')!);
  await waitFor(() => expect(byId('backup-status')).not.toBeNull());
}

describe('language-scoped sync requests (P1/P2)', () => {
  it('flushes an es outbox batch with explicit language while global and zh calls stay zh', async () => {
    const base = defaultApiMock({ signedIn: true });
    const meQueries: Array<string | null> = [];
    const apiHandler: MockApiHandler = (req) => {
      if (req.path === '/api/v1/me' && req.method === 'GET') {
        meQueries.push(req.query.get('language'));
      }
      return base(req);
    };
    let esOutbox = outboxForLanguage(createEmptyMultiOutbox(1), 'es');
    esOutbox = enqueueWordProgress(
      esOutbox,
      1,
      word(14, 'known', '2026-01-02T00:00:00.000Z'),
    );
    const seededOutbox = setOutboxForLanguage(createEmptyMultiOutbox(1), 'es', esOutbox);

    const postCalls: Array<{ opts?: { language?: string }; globalAtCall: string }> = [];
    let resolvePost: ((value: any) => void) | null = null;
    const postSpy = vi.spyOn(api, 'postSync').mockImplementation((_payload, opts) => {
      postCalls.push({ opts, globalAtCall: getApiLanguage() });
      return new Promise((resolve) => {
        resolvePost = resolve;
      });
    });

    await renderApp({
      route: '/settings',
      signedIn: true,
      language: 'zh',
      api: apiHandler,
      extraKv: { [OUTBOX_KEY_V2]: seededOutbox },
    });

    await waitFor(() => expect(postCalls).toHaveLength(1));
    expect(postCalls[0].opts?.language).toBe('es');
    expect(postCalls[0].globalAtCall).toBe('zh');
    expect(getApiLanguage()).toBe('zh');

    // A concurrent zh request must not inherit es from the in-flight flush.
    const meCallsBefore = meQueries.length;
    await api.me();
    expect(meQueries.length).toBe(meCallsBefore + 1);
    expect(meQueries[meQueries.length - 1]).toBeNull();

    resolvePost!({
      revision: 1,
      applied: 1,
      serverState: { ...emptySync(), revision: 1 },
    });
    await waitFor(() => expect(getApiLanguage()).toBe('zh'));
    postSpy.mockRestore();
  });

  async function expectPullMergedIntoCapturedLanguage(
    from: 'zh' | 'es',
    to: 'zh' | 'es',
  ) {
    const calls: Array<{ language?: string }> = [];
    let resolveSync: ((value: any) => void) | null = null;
    const spy = vi.spyOn(api, 'getSync').mockImplementation((opts = {}) => {
      calls.push(opts);
      if (!resolveSync) {
        return new Promise((resolve) => {
          resolveSync = resolve;
        });
      }
      return Promise.resolve(emptySync());
    });

    const route = from === 'zh' ? '/settings' : `/${from}/settings`;
    await renderApp({
      route,
      signedIn: true,
      language: from,
      api: defaultApiMock({ signedIn: true }),
    });

    await waitFor(() => expect(calls.length).toBeGreaterThanOrEqual(1));
    expect(calls[0].language).toBe(from);

    // Switch the active language while the pull is still in flight.
    fireEvent.click(byId(`settings-language-${to}`)!);
    await waitFor(() =>
      expect(byId(`settings-language-${to}`)).toHaveAttribute('aria-pressed', 'true'),
    );

    resolveSync!({
      ...emptySync(),
      revision: 3,
      wordProgress: [word(14, 'known', '2030-01-01T00:00:00.000Z')],
    });

    await waitFor(async () => {
      const saved: any = await kvGet('app-state-v1');
      expect(saved.languages[from].wordProgress['14']?.status).toBe('known');
      expect(saved.languages[to].wordProgress['14']).toBeUndefined();
    });
    const saved: any = await kvGet('app-state-v1');
    expect(saved.wordProgress['14']).toBeUndefined();
    spy.mockRestore();
  }

  it('merges an es pull into the es bucket after switching to zh', async () => {
    await expectPullMergedIntoCapturedLanguage('es', 'zh');
  });

  it('merges a zh pull into the zh bucket after switching to es', async () => {
    await expectPullMergedIntoCapturedLanguage('zh', 'es');
  });

  it('strips shared metadata only for older server revisions', () => {
    const me = {
      user: { id: 1, username: 'demo' },
      settings: { theme: 'warm' },
    };
    const stale = {
      ...emptySync(),
      revision: 1,
      settings: { theme: 'warm' },
      tags: [{ id: 5, name: 'Stale', createdAt: '2026-02-01T00:00:00.000Z' }],
      categories: [{ id: 5, name: 'Stale', createdAt: '2026-02-01T00:00:00.000Z' }],
    };
    const sanitized = sanitizeStaleServerResponse(stale as any, me as any, 2);
    expect(sanitized.sync?.revision).toBe(1);
    expect(sanitized.sync?.settings).toBeNull();
    expect(sanitized.sync?.tags).toBeUndefined();
    expect(sanitized.sync?.categories).toBeUndefined();
    expect(sanitized.me?.settings).toBeNull();
    expect(sanitized.me?.user).toEqual(me.user);

    const equal = sanitizeStaleServerResponse({ ...stale, revision: 2 } as any, me as any, 2);
    expect(equal.sync?.settings).toEqual({ theme: 'warm' });
    expect(equal.sync?.tags).toHaveLength(1);
    expect(equal.me?.settings).toEqual({ theme: 'warm' });

    const missingRevision = sanitizeStaleServerResponse(
      { ...stale, revision: undefined } as any,
      me as any,
      5,
    );
    expect(missingRevision.sync?.settings).toEqual({ theme: 'warm' });
  });

  it('keeps newer shared settings when an older language pull resolves late', async () => {
    const base = defaultApiMock({ signedIn: true });
    const initialSyncGets: Array<string | null> = [];
    const apiHandler: MockApiHandler = (req) => {
      if (req.path === '/api/v1/sync' && req.method === 'GET') {
        initialSyncGets.push(req.query.get('language'));
      }
      return base(req);
    };
    await renderApp({
      route: '/es/settings',
      signedIn: true,
      language: 'es',
      api: apiHandler,
    });
    await waitFor(() => expect(initialSyncGets.length).toBeGreaterThanOrEqual(1));

    let resolveEs: ((value: any) => void) | null = null;
    const pulled: string[] = [];
    let zhResponse: any = {
      ...emptySync(),
      revision: 2,
      settings: { theme: 'dark', pinyinMode: 'full' },
      tags: [{ id: 5, name: 'Fresh', createdAt: '2026-02-01T00:00:00.000Z' }],
    };
    const spy = vi.spyOn(api, 'getSync').mockImplementation((opts = {}) => {
      const lang = opts.language ?? 'zh';
      pulled.push(lang);
      if (lang === 'es' && !resolveEs) {
        return new Promise((resolve) => {
          resolveEs = resolve;
        });
      }
      if (lang === 'zh') return Promise.resolve(zhResponse);
      return Promise.resolve(emptySync());
    });

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    // Start the es pull, then switch to zh and complete the newer zh pull first.
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(pulled).toContain('es'));

    fireEvent.click(byId('settings-language-zh')!);
    await waitFor(() =>
      expect(byId('settings-language-zh')).toHaveAttribute('aria-pressed', 'true'),
    );
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(pulled.filter((l) => l === 'zh').length).toBeGreaterThan(0));
    await waitFor(async () => {
      const saved: any = await kvGet('app-state-v1');
      expect(saved.serverRevision).toBe(2);
      expect(saved.settings.theme).toBe('dark');
      expect(saved.settings.pinyinMode).toBe('full');
      expect(saved.tags.find((tag: any) => tag.id === 5)?.name).toBe('Fresh');
    });

    // The older es response still enriches its captured language bucket, but
    // must not revert the newer shared settings/tags/revision.
    resolveEs!({
      ...emptySync(),
      revision: 1,
      settings: { theme: 'light', pinyinMode: 'smart' },
      tags: [{ id: 5, name: 'Stale', createdAt: '2026-02-01T00:00:00.000Z' }],
      wordProgress: [word(14, 'known', '2030-01-01T00:00:00.000Z')],
    });

    await waitFor(async () => {
      const saved: any = await kvGet('app-state-v1');
      expect(saved.languages.es.wordProgress['14']?.status).toBe('known');
    });
    const afterStale: any = await kvGet('app-state-v1');
    expect(afterStale.serverRevision).toBe(2);
    expect(afterStale.settings.theme).toBe('dark');
    expect(afterStale.settings.pinyinMode).toBe('full');
    expect(afterStale.tags.find((tag: any) => tag.id === 5)?.name).toBe('Fresh');
    expect(afterStale.wordProgress['14']).toBeUndefined();

    // An equal/newer revision still applies shared settings normally.
    zhResponse = {
      ...emptySync(),
      revision: 3,
      settings: { theme: 'warm', pinyinMode: 'off' },
      tags: [{ id: 5, name: 'Fresh', createdAt: '2026-02-01T00:00:00.000Z' }],
    };
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(async () => {
      const saved: any = await kvGet('app-state-v1');
      expect(saved.serverRevision).toBe(3);
      expect(saved.settings.theme).toBe('warm');
      expect(saved.settings.pinyinMode).toBe('off');
    });
    spy.mockRestore();
  });

  it('does not let an older push response overwrite newer shared settings', async () => {
    const base = defaultApiMock({ signedIn: true });
    let esOutbox = outboxForLanguage(createEmptyMultiOutbox(1), 'es');
    esOutbox = enqueueWordProgress(
      esOutbox,
      1,
      word(14, 'known', '2026-01-02T00:00:00.000Z'),
    );
    const seededOutbox = setOutboxForLanguage(createEmptyMultiOutbox(1), 'es', esOutbox);

    const postCalls: Array<{ language?: string } | undefined> = [];
    let resolvePost: ((value: any) => void) | null = null;
    const postSpy = vi.spyOn(api, 'postSync').mockImplementation((_payload, opts) => {
      postCalls.push(opts);
      return new Promise((resolve) => {
        resolvePost = resolve;
      });
    });

    await renderApp({
      route: '/es/settings',
      signedIn: true,
      language: 'es',
      api: base,
      extraKv: { [OUTBOX_KEY_V2]: seededOutbox },
    });
    await waitFor(() => expect(postCalls).toHaveLength(1));
    expect(postCalls[0]?.language).toBe('es');

    // Switch to zh while the es push response is still pending.
    fireEvent.click(byId('settings-language-zh')!);
    await waitFor(() =>
      expect(byId('settings-language-zh')).toHaveAttribute('aria-pressed', 'true'),
    );

    const pulled: string[] = [];
    const getSpy = vi.spyOn(api, 'getSync').mockImplementation((opts = {}) => {
      const lang = opts.language ?? 'zh';
      pulled.push(lang);
      if (lang === 'zh') {
        return Promise.resolve({
          ...emptySync(),
          revision: 2,
          settings: { theme: 'dark', pinyinMode: 'full' },
          tags: [{ id: 5, name: 'Fresh', createdAt: '2026-02-01T00:00:00.000Z' }],
        });
      }
      return Promise.resolve(emptySync());
    });

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(pulled).toContain('zh'));
    await waitFor(async () => {
      const saved: any = await kvGet('app-state-v1');
      expect(saved.serverRevision).toBe(2);
      expect(saved.settings.theme).toBe('dark');
      expect(saved.settings.pinyinMode).toBe('full');
      expect(saved.tags.find((tag: any) => tag.id === 5)?.name).toBe('Fresh');
    });

    // The older push response still merges its es record and acks the batch,
    // but must not revert the newer shared settings/tags/revision.
    resolvePost!({
      revision: 1,
      applied: 1,
      serverState: {
        ...emptySync(),
        revision: 1,
        settings: { theme: 'light', pinyinMode: 'smart' },
        tags: [{ id: 5, name: 'Stale', createdAt: '2026-02-01T00:00:00.000Z' }],
        wordProgress: [word(99, 'known', '2030-01-01T00:00:00.000Z')],
      },
    });

    await waitFor(async () => {
      const saved: any = await kvGet('app-state-v1');
      expect(saved.languages.es.wordProgress['99']?.status).toBe('known');
    });
    await waitFor(async () => {
      const outbox: any = await kvGet(OUTBOX_KEY_V2);
      expect(outbox.languages.es.wordProgress).toEqual({});
    });
    const saved: any = await kvGet('app-state-v1');
    expect(saved.serverRevision).toBe(2);
    expect(saved.settings.theme).toBe('dark');
    expect(saved.settings.pinyinMode).toBe('full');
    expect(saved.tags.find((tag: any) => tag.id === 5)?.name).toBe('Fresh');
    expect(saved.wordProgress['99']).toBeUndefined();
    postSpy.mockRestore();
    getSpy.mockRestore();
  });

  it('allows a new-language pull while another language pull is in flight', async () => {
    const base = defaultApiMock({ signedIn: true });
    const syncGetQueries: Array<string | null> = [];
    const apiHandler: MockApiHandler = (req) => {
      if (req.path === '/api/v1/sync' && req.method === 'GET') {
        syncGetQueries.push(req.query.get('language'));
      }
      return base(req);
    };
    await renderApp({
      route: '/es/settings',
      signedIn: true,
      language: 'es',
      api: apiHandler,
    });
    await waitFor(() => expect(syncGetQueries.length).toBeGreaterThanOrEqual(1));

    let resolveEs: ((value: any) => void) | null = null;
    const pulled: string[] = [];
    const spy = vi.spyOn(api, 'getSync').mockImplementation((opts = {}) => {
      const lang = opts.language ?? 'zh';
      pulled.push(lang);
      if (lang === 'es' && !resolveEs) {
        return new Promise((resolve) => {
          resolveEs = resolve;
        });
      }
      return Promise.resolve(emptySync());
    });

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(pulled).toContain('es'));

    fireEvent.click(byId('settings-language-zh')!);
    await waitFor(() =>
      expect(byId('settings-language-zh')).toHaveAttribute('aria-pressed', 'true'),
    );
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(pulled).toContain('zh'));

    resolveEs!(emptySync());
    spy.mockRestore();
  });
});

describe('backup import outbox scoping (P3)', () => {
  it('merge-importing a zh-only backup does not enqueue es or ru rows', async () => {
    await renderApp({
      route: '/settings',
      signedIn: true,
      language: 'zh',
      api: blockingPostApi(),
      state: localState(),
    });
    await waitFor(() => expect(byId('backup-import-input')).not.toBeNull());

    await importBackupText(serializeBackup(zhOnlyBackup()));

    await waitFor(async () => {
      const outbox: any = await kvGet(OUTBOX_KEY_V2);
      expect(outbox?.languages?.zh?.wordProgress?.['1']).toBeTruthy();
      expect(outbox?.languages?.es?.wordProgress).toEqual({});
      expect(outbox?.languages?.ru?.wordProgress).toEqual({});
      expect(outbox?.languages?.es?.suppressedWordProgress).toEqual({});
      expect(outbox?.languages?.ru?.suppressedWordProgress).toEqual({});
    });
  });

  it('importing a legacy v1 zh-only backup does not touch es or ru outboxes', async () => {
    const legacy = JSON.stringify({
      app: 'bornfluent',
      version: 1,
      exportedAt: '2026-01-01T00:00:00.000Z',
      data: {
        settings: backupSettings(),
        tags: [],
        retention: {},
        wordProgress: { '1': word(1, 'known', '2026-01-05T00:00:00.000Z') },
        storyProgress: {},
        customDictionaryEntries: [],
        listeningMisses: {},
      },
    });
    await renderApp({
      route: '/settings',
      signedIn: true,
      language: 'zh',
      api: blockingPostApi(),
      state: localState(),
    });
    await waitFor(() => expect(byId('backup-import-input')).not.toBeNull());

    await importBackupText(legacy);

    await waitFor(async () => {
      const outbox: any = await kvGet(OUTBOX_KEY_V2);
      expect(outbox?.languages?.zh?.wordProgress?.['1']).toBeTruthy();
      expect(outbox?.languages?.es?.wordProgress).toEqual({});
      expect(outbox?.languages?.ru?.wordProgress).toEqual({});
      expect(outbox?.languages?.es?.suppressedWordProgress).toEqual({});
      expect(outbox?.languages?.ru?.suppressedWordProgress).toEqual({});
    });
  });

  it('replace-importing a zh-only backup enqueues/deletes zh rows and leaves es/ru alone', async () => {
    const state = localState();
    // Extra local zh row missing from the backup should be tombstoned.
    state.languages.zh.wordProgress['99'] = word(99, 'saved', '2026-01-01T00:00:00.000Z');
    await renderApp({
      route: '/settings',
      signedIn: true,
      language: 'zh',
      api: blockingPostApi(),
      state,
    });
    await waitFor(() => expect(byId('backup-import-input')).not.toBeNull());

    await importBackupText(serializeBackup(zhOnlyBackup()), 'replace');

    await waitFor(async () => {
      const outbox: any = await kvGet(OUTBOX_KEY_V2);
      expect(outbox?.languages?.zh?.wordProgress?.['1']).toBeTruthy();
      expect(outbox?.languages?.zh?.suppressedWordProgress?.['99']?.value).toBe(99);
      expect(outbox?.languages?.es?.wordProgress).toEqual({});
      expect(outbox?.languages?.ru?.wordProgress).toEqual({});
      expect(outbox?.languages?.es?.suppressedWordProgress).toEqual({});
      expect(outbox?.languages?.ru?.suppressedWordProgress).toEqual({});
    });
  });
});
