import { describe, expect, it } from 'vitest';
import type { BackupSnapshot } from './backup';
import {
  applyBackup,
  createBackupEnvelope,
  findCustomEntryIdCollisions,
  parseBackupJson,
  serializeBackup,
  validateBackupEnvelope,
} from './backup';

function word(entryId: number, status: string, updatedAt: string, extras: Record<string, unknown> = {}) {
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
    ...extras,
  } as any;
}

function snapshot(): BackupSnapshot {
  return {
    settings: {
      pinyinMode: 'full',
      showEnglish: true,
      toneColors: false,
      theme: 'warm',
      fontSize: 'large',
      script: 'traditional',
      playbackSpeed: 1.25,
      autoScroll: false,
      continuousReading: false,
      flashcardMode: 'both',
      shadowReading: true,
      shadowPauseSeconds: 4,
      repeatSentence: true,
      repeatPauseSeconds: 5,
    },
    wordProgress: {
      '1': word(1, 'known', '2026-01-02T00:00:00.000Z'),
      '2': word(2, 'learning', '2026-01-01T00:00:00.000Z', { tagIds: [1] }),
    },
    storyProgress: {
      '10': {
        storyId: 10,
        chapterId: 101,
        sentenceId: 101002,
        percentComplete: 50,
        completedAt: null,
        lastReadAt: '2026-01-02T00:00:00.000Z',
        updatedAt: '2026-01-02T00:00:00.000Z',
      },
    },
    tags: [{ id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00.000Z' }],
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
      reminderEnabled: true,
      reminderTime: '07:30',
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
      graceDays: 2,
      analyticsEnabled: false,
    },
  };
}

describe('backup envelope round-trip + privacy', () => {
  it('serializes and parses a versioned envelope with preview counts', () => {
    const now = new Date('2026-03-14T12:00:00.000Z');
    const envelope = createBackupEnvelope(snapshot(), { now });
    expect(envelope).toMatchObject({
      version: 2,
      exportedAt: now.toISOString(),
      app: 'bornfluent',
    });
    const parsed = parseBackupJson(serializeBackup(snapshot(), { now }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.envelope).toEqual(envelope);
    expect(parsed.preview).toEqual({
      exportedAt: now.toISOString(),
      wordProgress: 2,
      storyProgress: 1,
      tags: 1,
      customDictionaryEntries: 1,
      listeningMisses: 1,
      languages: {
        zh: {
          wordProgress: 2,
          storyProgress: 1,
          customDictionaryEntries: 1,
          listeningMisses: 1,
        },
      },
    });
    expect(parsed.envelope.data.settings.script).toBe('traditional');
    expect(parsed.envelope.data.retention.graceDays).toBe(2);
  });

  it('writes legacy categories/categoryId aliases alongside tags/tagIds in v2', () => {
    const envelope = createBackupEnvelope(snapshot(), {
      now: new Date('2026-03-14T12:00:00.000Z'),
    });
    expect(envelope.data.categories).toEqual(envelope.data.tags);
    const rows = envelope.data.languages.zh?.wordProgress ?? {};
    expect((rows['1'] as any).categoryId).toBeNull();
    expect((rows['2'] as any).categoryId).toBe(1);
    expect(rows['2'].tagIds).toEqual([1]);

    // Simulate an older reader that only knows categories/categoryId.
    const legacyShape = JSON.parse(serializeBackup(snapshot()));
    delete legacyShape.data.tags;
    for (const bucket of Object.values(legacyShape.data.languages)) {
      for (const row of Object.values((bucket as any).wordProgress)) {
        delete (row as any).tagIds;
      }
    }
    const restored = validateBackupEnvelope(legacyShape);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.envelope.data.tags.map((t) => t.name)).toEqual(['Food']);
    expect(restored.envelope.data.languages.zh?.wordProgress['2'].tagIds).toEqual([1]);
  });

  it('excludes session token, credentials, media blobs, and server revision', () => {
    const dirty = {
      ...snapshot(),
      sessionToken: 'secret-token',
      user: { id: 1, username: 'demo', password: 'nope' },
      serverRevision: 42,
      media: ['blob'],
      outbox: { pending: true },
    } as any;
    const json = serializeBackup(dirty, { now: new Date('2026-03-14T12:00:00.000Z') });
    expect(json).not.toContain('sessionToken');
    expect(json).not.toContain('secret-token');
    expect(json).not.toContain('password');
    expect(json).not.toContain('serverRevision');
    expect(json).not.toContain('outbox');
    expect(json).not.toContain('media');

    // Extra keys in an imported payload are ignored, not preserved.
    const payload = JSON.parse(json);
    payload.data.sessionToken = 'evil';
    payload.data.user = { id: 99 };
    payload.data.serverRevision = 99;
    const parsed = validateBackupEnvelope(payload);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect('sessionToken' in parsed.envelope.data).toBe(false);
    expect('user' in parsed.envelope.data).toBe(false);
    expect('serverRevision' in parsed.envelope.data).toBe(false);
  });

  it('returns useful error codes for invalid payloads', () => {
    expect(parseBackupJson('{nope')).toMatchObject({ ok: false, code: 'invalid_json' });
    expect(validateBackupEnvelope('nope')).toMatchObject({ ok: false, code: 'invalid_payload' });
    expect(validateBackupEnvelope({ version: 1, exportedAt: 'x', app: 'other', data: {} })).toMatchObject({
      ok: false,
      code: 'wrong_app',
    });
    expect(validateBackupEnvelope({ version: 3, exportedAt: 'x', app: 'bornfluent', data: {} })).toMatchObject({
      ok: false,
      code: 'unsupported_version',
    });
    expect(validateBackupEnvelope({ version: 1, exportedAt: 'x', app: 'bornfluent' })).toMatchObject({
      ok: false,
      code: 'missing_data',
    });
    expect(validateBackupEnvelope({ version: 1, exportedAt: 'x', app: 'bornfluent', data: 'x' })).toMatchObject({
      ok: false,
      code: 'invalid_payload',
    });
    expect(
      validateBackupEnvelope({
        version: 1,
        exportedAt: 'x',
        app: 'bornfluent',
        data: { settings: { script: 'bogus' } },
      }),
    ).toMatchObject({ ok: false, code: 'invalid_settings' });
  });
});

describe('applyBackup merge/replace policies', () => {
  it('merges by updatedAt, keeps newer local records, and does not mutate inputs', () => {
    const local = snapshot();
    const incoming = snapshot();
    incoming.wordProgress = {
      // older than local entry 1 -> keep local
      '1': word(1, 'needs_practice', '2026-01-01T00:00:00.000Z'),
      // newer than local entry 2 -> incoming wins
      '2': word(2, 'known', '2026-01-03T00:00:00.000Z'),
      // new entry -> added
      '3': word(3, 'learning', '2026-01-03T00:00:00.000Z'),
    };
    incoming.storyProgress = {
      '10': { ...local.storyProgress['10'], percentComplete: 90, updatedAt: '2026-01-03T00:00:00.000Z' },
      '11': {
        storyId: 11,
        chapterId: null,
        sentenceId: null,
        percentComplete: 10,
        completedAt: null,
        lastReadAt: '2026-01-03T00:00:00.000Z',
        updatedAt: '2026-01-03T00:00:00.000Z',
      },
    };
    incoming.listeningMisses = {
      '5': { sentenceId: 5, missCount: 1, lastScore: 90, lastMissedAt: '2026-01-01T00:00:00.000Z' },
      '6': { sentenceId: 6, missCount: 3, lastScore: 20, lastMissedAt: '2026-01-03T00:00:00.000Z' },
    };
    incoming.tags = [
      { id: 1, name: 'Meals', createdAt: '2026-01-01T00:00:00.000Z' },
      { id: 2, name: 'Travel', createdAt: '2026-01-01T00:00:00.000Z' },
    ];
    incoming.customDictionaryEntries = [
      {
        ...local.customDictionaryEntries[0],
        definitions: ['updated test'],
      },
    ];
    const localBefore = JSON.stringify(local);
    const incomingBefore = JSON.stringify(incoming);

    const result = applyBackup(local, incoming, 'merge');
    expect(JSON.stringify(local)).toBe(localBefore);
    expect(JSON.stringify(incoming)).toBe(incomingBefore);

    expect(result.snapshot.wordProgress['1'].status).toBe('known');
    expect(result.snapshot.wordProgress['2'].status).toBe('known');
    expect(result.snapshot.wordProgress['3'].status).toBe('learning');
    expect(result.summary.wordProgress).toEqual({ added: 1, updated: 1, skipped: 1, removed: 0 });
    expect(result.changed.wordProgress.sort()).toEqual(['2', '3']);

    expect(result.snapshot.storyProgress['10'].percentComplete).toBe(90);
    expect(result.snapshot.storyProgress['11']).toBeDefined();
    expect(result.summary.storyProgress).toEqual({ added: 1, updated: 1, skipped: 0, removed: 0 });

    expect(result.snapshot.listeningMisses['5'].lastScore).toBe(40);
    expect(result.snapshot.listeningMisses['6'].missCount).toBe(3);
    expect(result.summary.listeningMisses).toEqual({ added: 1, updated: 0, skipped: 1, removed: 0 });

    // Incoming wins same-id tags/custom entries; local-only kept.
    expect(result.snapshot.tags.find((c) => c.id === 1)?.name).toBe('Meals');
    expect(result.snapshot.tags.find((c) => c.id === 2)?.name).toBe('Travel');
    expect(result.snapshot.customDictionaryEntries[0].definitions).toEqual(['updated test']);
    expect(result.summary.tags).toEqual({ added: 1, updated: 1, skipped: 0, removed: 0 });
    expect(result.summary.customDictionaryEntries).toEqual({
      added: 0,
      updated: 1,
      skipped: 0,
      removed: 0,
    });
  });

  it('replaces local data entirely in replace mode and reports removals', () => {
    const local = snapshot();
    local.wordProgress['99'] = word(99, 'saved', '2026-01-05T00:00:00.000Z');
    local.tags.push({ id: 99, name: 'Local only', createdAt: '2026-01-01T00:00:00.000Z' });
    const incoming = snapshot();
    incoming.wordProgress = { '7': word(7, 'learning', '2026-01-06T00:00:00.000Z') };
    incoming.tags = [];
    incoming.customDictionaryEntries = [];

    const result = applyBackup(local, incoming, 'replace');
    expect(Object.keys(result.snapshot.wordProgress)).toEqual(['7']);
    expect(result.summary.wordProgress.added).toBe(1);
    expect(result.summary.wordProgress.removed).toBe(3);
    expect(result.snapshot.tags).toEqual([]);
    expect(result.summary.tags.removed).toBe(2);
    expect(result.snapshot.customDictionaryEntries).toEqual([]);
    expect(result.summary.customDictionaryEntries.removed).toBe(1);
  });

  it('returns removed keys for replace without mutating inputs and reports none for merge', () => {
    const local = snapshot();
    local.wordProgress['99'] = word(99, 'saved', '2026-01-05T00:00:00.000Z');
    local.storyProgress['11'] = {
      storyId: 11,
      chapterId: null,
      sentenceId: null,
      percentComplete: 10,
      completedAt: null,
      lastReadAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    local.listeningMisses['6'] = {
      sentenceId: 6,
      missCount: 1,
      lastScore: 30,
      lastMissedAt: '2026-01-01T00:00:00.000Z',
    };
    local.tags.push({ id: 99, name: 'Local only', createdAt: '2026-01-01T00:00:00.000Z' });
    const incoming = snapshot();
    incoming.wordProgress = { '7': word(7, 'learning', '2026-01-06T00:00:00.000Z') };
    incoming.storyProgress = {};
    incoming.listeningMisses = {};
    incoming.tags = [{ id: 1, name: 'Food', createdAt: '2026-01-01T00:00:00.000Z' }];
    const localBefore = JSON.stringify(local);
    const incomingBefore = JSON.stringify(incoming);

    const result = applyBackup(local, incoming, 'replace');
    expect(result.removed.wordProgress.sort()).toEqual(['1', '2', '99']);
    expect(result.removed.storyProgress.sort()).toEqual(['10', '11']);
    expect(result.removed.listeningMisses.sort()).toEqual(['5', '6']);
    expect(result.removed.tags).toEqual([99]);
    expect(JSON.stringify(local)).toBe(localBefore);
    expect(JSON.stringify(incoming)).toBe(incomingBefore);

    const merged = applyBackup(local, incoming, 'merge');
    expect(merged.removed).toMatchObject({
      wordProgress: [],
      storyProgress: [],
      listeningMisses: [],
      tags: [],
    });
  });
});

describe('custom dictionary entry collision detection', () => {
  it('finds imported custom entries whose ids collide with bundled entries', () => {
    const imported = snapshot().customDictionaryEntries;
    const colliding = { ...imported[0], id: 1, simplified: '伪' };
    expect(findCustomEntryIdCollisions([...imported, colliding], [1, 2, 3])).toEqual([
      colliding,
    ]);
    expect(findCustomEntryIdCollisions(imported, [1, 2, 3])).toEqual([]);
  });
});


describe('legacy categories backup compatibility', () => {
  it('imports v2 backups containing categories and word categoryId into tags/tagIds', () => {
    const legacy = {
      app: 'bornfluent',
      version: 2,
      exportedAt: '2026-01-01T00:00:00.000Z',
      data: {
        settings: snapshot().settings,
        categories: [
          { id: 3, name: 'Travel', createdAt: '2026-01-01T00:00:00.000Z' },
          { id: 4, name: 'Food', createdAt: '2026-01-01T00:00:00.000Z' },
        ],
        retention: snapshot().retention,
        languages: {
          zh: {
            wordProgress: {
              '7': word(7, 'learning', '2026-01-02T00:00:00.000Z', { tagIds: undefined, categoryId: 4 }),
            },
            storyProgress: {},
            customDictionaryEntries: [],
            listeningMisses: {},
          },
        },
      },
    };
    const parsed = validateBackupEnvelope(legacy);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.envelope.data.tags.map((t) => t.name)).toEqual(['Travel', 'Food']);
    expect(parsed.preview.tags).toBe(2);
    const wp = parsed.envelope.data.languages.zh?.wordProgress['7'];
    expect(wp?.tagIds).toEqual([4]);
  });
});
