// @vitest-environment node
/**
 * API contract tests (docs/MOBILE_API_PLAN.md).
 *
 * Runs against a live server implementing the mobile API: the local mock
 * (`api-mock/`, default http://127.0.0.1:8787) or the real Phoenix API
 * (`API_BASE_URL=http://localhost:4010`).
 *
 *   npm run test:contract
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, apiUrl, ApiError, mediaUrl, setApiBaseUrl, setApiLanguage, setAuthToken } from './api';

const BASE = process.env.API_BASE_URL || 'http://127.0.0.1:8787';
const run = process.env.RUN_API_CONTRACT === '1';

describe.runIf(run)('mobile API contract', () => {
  let token = '';
  let secondToken = '';

  beforeAll(async () => {
    setApiBaseUrl(BASE);
    setAuthToken(null);
    const res = await api.login({ username: 'demo', password: 'password1234' });
    token = res.token;
    setAuthToken(token);
  });

  afterAll(() => {
    setAuthToken(null);
  });

  it('health + ping', async () => {
    const health = await fetch(apiUrl('/health'));
    expect(health.ok).toBe(true);
    const ping = await (await fetch(apiUrl('/ping'))).json();
    expect(ping.status).toBe('ok');
  });

  it('auth: login, me, bad credentials, register, logout', async () => {
    const me = await api.me();
    expect(me.user.username).toBe('demo');
    expect(me.user.credits).toBe(150);
    expect(me.settings).toBeTruthy();

    await expect(api.login({ username: 'demo', password: 'wrong-password' })).rejects.toMatchObject({
      status: 401,
    });

    const username = `contract_${Date.now().toString(36)}`;
    const reg = await api.register({ username, password: 'password1234', password_confirmation: 'password1234' });
    expect(reg.token).toBeTruthy();
    expect(reg.user.username).toBe(username);
    secondToken = reg.token;
    setAuthToken(secondToken);
    const regMe = await api.me();
    expect(regMe.user.username).toBe(username);
    await api.logout();
    await expect(api.me()).rejects.toMatchObject({ status: 401 });

    setAuthToken(token);
    const again = await api.me();
    expect(again.user.username).toBe('demo');
  });

  it('auth: validation errors use the error envelope', async () => {
    const res = await fetch(apiUrl('/api/v1/auth/register'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'x', password: 'short' }),
    });
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error).toBeTruthy();
    expect(body.error.code).toBeTruthy();
  });

  it('catalog + dictionary with ETag/304', async () => {
    const res = await fetch(apiUrl('/api/v1/catalog'));
    expect(res.ok).toBe(true);
    const etag = res.headers.get('etag');
    const body = await res.json();
    expect(body.stories.length).toBeGreaterThan(0);
    expect(body.stories[0].chapters).toBeTruthy();
    expect(body.version).toBeTruthy();
    if (etag) {
      const notModified = await fetch(apiUrl('/api/v1/catalog'), { headers: { 'If-None-Match': etag } });
      expect(notModified.status).toBe(304);
    }
    const dict = await (await fetch(apiUrl('/api/v1/dictionary'))).json();
    expect(dict.entries.length).toBeGreaterThan(1000);
    expect(dict.entries[0].audioKey).toMatch(/^seed\/audio\/words\//);
  });

  it('media: full, Range, 416, traversal rejected', async () => {
    const key = 'seed/audio/words/test-missing.mp3';
    // Find a real key from the manifest (or catalog audioKey).
    const manifest = await (await fetch(apiUrl('/api/v1/media-manifest'))).json();
    expect(manifest.keys.length).toBeGreaterThan(0);
    const realKey = manifest.keys.find((k: any) => k.key.endsWith('.mp3'))?.key || key;
    const full = await fetch(mediaUrl(realKey));
    expect(full.ok).toBe(true);
    expect(full.headers.get('accept-ranges')).toBe('bytes');
    const total = Number(full.headers.get('content-length'));
    expect(total).toBeGreaterThan(0);

    const range = await fetch(mediaUrl(realKey), { headers: { Range: 'bytes=0-99' } });
    expect(range.status).toBe(206);
    expect(range.headers.get('content-range')).toMatch(/^bytes 0-99\//);
    expect((await range.arrayBuffer()).byteLength).toBe(100);

    const badRange = await fetch(mediaUrl(realKey), { headers: { Range: `bytes=${total + 10}-` } });
    expect(badRange.status).toBe(416);

    const traversal = await fetch(apiUrl('/api/v1/media/..%2F..%2Fpackage.json'));
    expect([400, 403, 404]).toContain(traversal.status);
  });

  it('sync get/post round-trip with tags + legacy categories', async () => {
    const sync = await api.getSync();
    expect(sync.wordProgress.length).toBeGreaterThan(0);
    expect(Array.isArray(sync.tags)).toBe(true);
    expect(sync.categories).toEqual(sync.tags);
    const firstWord = sync.wordProgress[0];
    expect(Array.isArray(firstWord.tagIds)).toBe(true);
    expect(firstWord.categoryId).toBe(firstWord.tagIds.length > 0 ? firstWord.tagIds[0] : null);
    const storyIds = sync.storyProgress.map((p: any) => p.storyId);
    expect(storyIds).toContain(1);

    const tagName = `Contract Tag ${Date.now().toString(36)}`;
    const wordWithTags = {
      ...firstWord,
      tagIds: [999_001],
      updatedAt: new Date(Date.now() + 1000).toISOString(),
    };
    const posted = await api.postSync({
      baseRevision: sync.revision,
      settings: sync.settings,
      wordProgress: [wordWithTags],
      tags: [{ id: 999_001, name: tagName }],
      categories: [{ id: 999_001, name: tagName }],
      storyProgress: sync.storyProgress,
      listeningMisses: sync.listeningMisses,
    });
    const serverTags = posted.serverState.tags || [];
    expect(serverTags.some((t: any) => t.name === tagName)).toBe(true);
    expect(posted.serverState.categories).toEqual(serverTags);
    const created = serverTags.find((t: any) => t.name === tagName);
    const savedWord = posted.serverState.wordProgress.find(
      (p: any) => p.dictionaryEntryId === firstWord.dictionaryEntryId,
    );
    expect(savedWord.tagIds).toContain(created.id);
    expect(savedWord.categoryId).toBe(savedWord.tagIds[0]);
    expect(posted.serverState.revision).toBeGreaterThanOrEqual(sync.revision);
  });

  it('sync accepts legacy categories payload and categoryId alias', async () => {
    const sync = await api.getSync();
    const legacyTagName = `Legacy Tag ${Date.now().toString(36)}`;
    const firstWord = sync.wordProgress[0];
    const posted = await api.postSync({
      baseRevision: sync.revision,
      tags: undefined,
      wordProgress: [
        {
          ...firstWord,
          tagIds: undefined,
          categoryId: 888_001,
          updatedAt: new Date(Date.now() + 2000).toISOString(),
        },
      ],
      categories: [{ id: 888_001, name: legacyTagName }],
    });
    const serverTags = posted.serverState.tags || [];
    expect(serverTags.some((t: any) => t.name === legacyTagName)).toBe(true);
    const savedWord = posted.serverState.wordProgress.find(
      (p: any) => p.dictionaryEntryId === firstWord.dictionaryEntryId,
    );
    expect(savedWord.categoryId).toBe(savedWord.tagIds[0]);
  });

  it('community: list, levels, upvote toggle', async () => {
    const list = await api.communityStories();
    expect(list.stories.length).toBeGreaterThan(0);
    const story = list.stories[0];
    expect(story.story.id).toBeTruthy();
    expect(story.author_username).toBeTruthy();
    expect(Array.isArray(story.word_list)).toBe(true);
    const before = story.upvotes_count;
    const up = await api.toggleUpvote(story.story.id);
    expect(up.upvoted).toBe(!story.upvoted);
    expect(up.upvotes_count).toBe(before + (up.upvoted ? 1 : -1));
    const down = await api.toggleUpvote(story.story.id);
    expect(down.upvoted).toBe(story.upvoted);
    expect(down.upvotes_count).toBe(before);
    const liked = await api.communityLiked();
    expect(Array.isArray(liked.stories)).toBe(true);
    const levels = await api.communityLevels();
    expect(Array.isArray(levels.levels)).toBe(true);
  });

  it('custom: options, word list validate, requests list, create validation', async () => {
    // Plan wire shape (snake_case) — client normalises to camelCase.
    const rawRes = await fetch(apiUrl('/api/v1/custom/options'), { headers: { Authorization: `Bearer ${token}` } });
    const rawOpts = await rawRes.json();
    expect(rawOpts.voices.length).toBeGreaterThan(0);
    expect(rawOpts.max_story_tokens).toEqual({ min: 30, max: 500, default: 90 });
    expect(rawOpts.credit_cost_per_token).toBe(1);
    const options = await api.customOptions();
    expect(options.voices.length).toBeGreaterThan(0);
    expect(options.maxStoryTokens).toEqual({ min: 30, max: 500, default: 90 });
    expect(options.creditCostPerToken).toBe(1);

    const validation = await api.validateWordList('苹果 香蕉 猫');
    expect(Array.isArray(validation.recognized)).toBe(true);
    expect(validation.recognized.length).toBeGreaterThan(0);

    const list = await api.customRequests();
    expect(typeof list.credits).toBe('number');
    expect(Array.isArray(list.requests)).toBe(true);

    // Invalid create → 422 envelope.
    await expect(
      api.createCustomRequest({ kind: 'word_list', format: 'story', hsk_level: 99, max_story_tokens: 10 }),
    ).rejects.toMatchObject({ status: 422 });
  });

  it('listening: grade + misses', async () => {
    const catalog = await api.catalog();
    const sentence = catalog.stories[0].chapters[0].sentences[0];
    const fail = await api.gradeListening(sentence.id, 'definitely wrong');
    expect(fail.score).toBeLessThan(80);
    expect(fail.passed).toBe(false);
    const pass = await api.gradeListening(sentence.id, sentence.zhText);
    expect(pass.score).toBeGreaterThanOrEqual(80);
    expect(pass.passed).toBe(true);
    const misses = await api.listeningMisses();
    expect(misses.missed_counts).toBeTruthy();
    expect(Array.isArray(misses.focus_sentence_ids)).toBe(true);
  });

  it('practice: config + assess validation / disabled state', async () => {
    const config = await api.practiceConfig();
    expect(typeof config.enabled).toBe('boolean');
    const catalog = await api.catalog();
    const wordTargetId = catalog.stories[0].chapters[0].sentences[0].tokens.find((t: any) => t.dictionaryEntryId)?.dictionaryEntryId;
    expect(wordTargetId).toBeTruthy();

    if (!config.enabled) {
      // Disabled assessment: a syntactically valid multipart request must return 503.
      const form = new FormData();
      form.append('kind', 'word');
      form.append('target_id', String(wordTargetId));
      form.append('audio', new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' }), 'test.webm');
      const res = await fetch(apiUrl('/api/v1/practice/assess'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      expect(res.status).toBe(503);
      const body = await res.json();
      expect(body.error.code).toBe('assessment_unavailable');
    } else {
      // Enabled assessment (e.g. a live provider in dev): never spend provider
      // credits from the contract suite. Verify multipart validation + auth only.
      const noAudio = new FormData();
      noAudio.append('kind', 'word');
      noAudio.append('target_id', String(wordTargetId));
      const missing = await fetch(apiUrl('/api/v1/practice/assess'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: noAudio,
      });
      expect(missing.status).toBe(422);
      const missingBody = await missing.json();
      expect(missingBody.error).toBeTruthy();

      const badKind = new FormData();
      badKind.append('kind', 'bogus');
      badKind.append('target_id', String(wordTargetId));
      badKind.append('audio', new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' }), 't.webm');
      const badRes = await fetch(apiUrl('/api/v1/practice/assess'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: badKind,
      });
      expect(badRes.status).toBe(422);

      const unauth = new FormData();
      unauth.append('kind', 'word');
      unauth.append('target_id', String(wordTargetId));
      unauth.append('audio', new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' }), 't.webm');
      const unauthRes = await fetch(apiUrl('/api/v1/practice/assess'), { method: 'POST', body: unauth });
      expect(unauthRes.status).toBe(401);
    }
  });

  it('Russian language parameter: catalog, dictionary, manifest, listening, practice, sync', async () => {
    setApiLanguage('ru');
    try {
      const catalog = await api.catalog();
      expect(catalog.stories.length).toBe(9);
      expect((catalog.stories[0] as any).language).toBe('ru');
      expect(catalog.stories[0].id).toBe(1);
      expect(catalog.stories[0].hskLevel).toBe(3);

      const dictionary = await api.dictionary();
      expect(dictionary.entries.length).toBe(317);
      expect(dictionary.entries[0].simplified).toBe('я');
      expect(dictionary.entries[0].pinyin).toBe('я́');
      expect(
        dictionary.entries.every((e) => !e.audioKey || e.audioKey.startsWith('ru/seed/')),
      ).toBe(true);

      const manifest = await api.mediaManifest();
      expect(manifest.manifest?.keys.length).toBe(992);
      expect(manifest.manifest?.keys.every((k) => k.key.startsWith('ru/seed/'))).toBe(true);
      // Media file URLs stay key-based without a language query.
      expect(mediaUrl('ru/seed/covers/ru1-4.svg')).toContain('/api/v1/media/ru/seed/');
      expect(mediaUrl('ru/seed/covers/ru1-4.svg')).not.toContain('language=');

      const misses = await api.listeningMisses();
      expect(Object.keys(misses.missed_counts).sort()).toEqual(['1', '2', '3', '4', '5', '6']);

      const config = await api.practiceConfig();
      expect(config.enabled).toBe(false);

      const sync = await api.getSync();
      expect(Array.isArray(sync.wordProgress)).toBe(true);
      expect(Array.isArray(sync.storyProgress)).toBe(true);

      const unknown = await fetch(apiUrl('/api/v1/catalog?language=xx'));
      expect(unknown.status).toBe(422);
      const unknownBody = await unknown.json();
      expect(unknownBody.error.code).toBe('validation_error');
      expect(unknownBody.error.fields.language).toBeTruthy();
    } finally {
      setApiLanguage('zh');
    }
  });

  it('Spanish language parameter: catalog, dictionary, manifest, listening, practice, sync', async () => {
    setApiLanguage('es');
    try {
      const catalog = await api.catalog();
      expect(catalog.stories.length).toBe(37);
      expect((catalog.stories[0] as any).language).toBe('es');
      expect(catalog.stories[0].id).toBe(1);
      expect(catalog.stories[0].hskLevel).toBe(1);
      expect(Array.from(new Set(catalog.stories.map((story) => story.hskLevel))).sort()).toEqual([
        1, 2, 3, 4, 5, 6,
      ]);

      const dictionary = await api.dictionary();
      expect(dictionary.entries.length).toBe(549);
      expect(dictionary.entries[0].simplified).toBe('de');
      expect(dictionary.entries.some((entry) => entry.simplified === 'hola')).toBe(true);
      expect(
        dictionary.entries.every(
          (entry) =>
            typeof entry.audioKey === 'string' &&
            entry.audioKey.startsWith('es/seed/audio/words/'),
        ),
      ).toBe(true);

      const manifest = await api.mediaManifest();
      expect(manifest.manifest?.keys.length).toBe(2212);
      expect(manifest.manifest?.keys.every((key) => key.key.startsWith('es/seed/'))).toBe(
        true,
      );
      // Media file URLs stay key-based without a language query.
      expect(mediaUrl('es/seed/covers/es1-1.svg')).toContain('/api/v1/media/es/seed/');
      expect(mediaUrl('es/seed/covers/es1-1.svg')).not.toContain('language=');

      const misses = await api.listeningMisses();
      expect(Object.keys(misses.missed_counts).sort()).toEqual(['1', '2', '3', '4', '5', '6']);

      const config = await api.practiceConfig();
      expect(config.enabled).toBe(false);

      const sync = await api.getSync();
      expect(Array.isArray(sync.wordProgress)).toBe(true);
      expect(Array.isArray(sync.storyProgress)).toBe(true);

      const unknown = await fetch(apiUrl('/api/v1/catalog?language=xx'));
      expect(unknown.status).toBe(422);
      const unknownBody = await unknown.json();
      expect(unknownBody.error.code).toBe('validation_error');
      expect(unknownBody.error.fields.language).toBeTruthy();
    } finally {
      setApiLanguage('zh');
    }
  });

  it('French language parameter: catalog, dictionary, manifest, listening, practice, sync', async () => {
    setApiLanguage('fr');
    try {
      const catalog = await api.catalog();
      expect(catalog.stories.length).toBe(19);
      expect((catalog.stories[0] as any).language).toBe('fr');
      expect(catalog.stories[0].id).toBe(1);
      expect(catalog.stories[0].slug).toBe('fr1-1');
      expect(catalog.stories[0].hskLevel).toBe(1);
      expect(Array.from(new Set(catalog.stories.map((story) => story.hskLevel))).sort()).toEqual([
        1, 2, 3, 4, 5, 6,
      ]);

      const dictionary = await api.dictionary();
      expect(dictionary.entries.length).toBe(520);
      expect(dictionary.entries[0].simplified).toBe('de');
      expect(dictionary.entries.some((entry) => entry.simplified === 'bonjour')).toBe(true);
      expect(
        dictionary.entries.every(
          (entry) =>
            typeof entry.audioKey === 'string' &&
            entry.audioKey.startsWith('fr/seed/audio/words/'),
        ),
      ).toBe(true);

      const manifest = await api.mediaManifest();
      expect(manifest.manifest?.keys.length).toBe(1535);
      expect(manifest.manifest?.keys.every((key) => key.key.startsWith('fr/seed/'))).toBe(
        true,
      );
      expect(mediaUrl('fr/seed/covers/fr1-1.svg')).toContain('/api/v1/media/fr/seed/');
      expect(mediaUrl('fr/seed/covers/fr1-1.svg')).not.toContain('language=');

      const misses = await api.listeningMisses();
      expect(Object.keys(misses.missed_counts).sort()).toEqual(['1', '2', '3', '4', '5', '6']);

      const config = await api.practiceConfig();
      expect(config.enabled).toBe(false);

      const sync = await api.getSync();
      expect(Array.isArray(sync.wordProgress)).toBe(true);
      expect(Array.isArray(sync.storyProgress)).toBe(true);

      const unknown = await fetch(apiUrl('/api/v1/catalog?language=xx'));
      expect(unknown.status).toBe(422);
      const unknownBody = await unknown.json();
      expect(unknownBody.error.code).toBe('validation_error');
      expect(unknownBody.error.fields.language).toBeTruthy();
    } finally {
      setApiLanguage('zh');
    }
  });

  it('moderation + account deletion: report, block filtering, delete guards, confirm/token invalidation', async () => {
    const username = `contract_${Date.now().toString(36)}_${Math.floor(Math.random() * 10_000)}`;
    const reg = await api.register({
      username,
      password: 'password1234',
      password_confirmation: 'password1234',
    });
    let deleted = false;
    setAuthToken(reg.token);
    try {
      const list = await api.communityStories();
      expect(list.stories.length).toBeGreaterThan(0);
      const target = list.stories[0];
      const expectedRemainingIds = list.stories
        .filter((entry: any) => entry.author_username !== target.author_username)
        .map((entry: any) => entry.story.id);

      const reported = await api.reportStory(target.story.id, 'spam', 'contract test');
      expect(reported.reported).toBe(true);
      await expect(api.reportStory(999_999_999, 'spam')).rejects.toMatchObject({ status: 404 });
      const badReason = await fetch(apiUrl(`/api/v1/community/stories/${target.story.id}/report`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${reg.token}`,
        },
        body: JSON.stringify({ reason: 'bogus' }),
      });
      expect(badReason.status).toBe(422);

      // Upvote so liked-feed filtering is non-vacuous for this viewer.
      const up = await api.toggleUpvote(target.story.id);
      expect(up.upvoted).toBe(true);
      const likedBefore = await api.communityLiked();
      expect(likedBefore.stories.some((entry: any) => entry.story.id === target.story.id)).toBe(true);

      const blocked = await api.blockAuthor(target.author_username);
      expect(blocked).toEqual({ blocked: true, username: target.author_username });
      expect(await api.blockAuthor(target.author_username)).toEqual({
        blocked: true,
        username: target.author_username,
      });

      const filtered = await api.communityStories();
      expect(filtered.stories.map((entry: any) => entry.story.id)).toEqual(expectedRemainingIds);
      expect(filtered.liked.some((entry: any) => entry.story.id === target.story.id)).toBe(false);
      const likedFiltered = await api.communityLiked();
      expect(
        likedFiltered.stories.some((entry: any) => entry.author_username === target.author_username),
      ).toBe(false);

      // Blocking is viewer-scoped: anonymous requests still see the story.
      const anonRes = await fetch(apiUrl('/api/v1/community/stories'));
      expect(anonRes.ok).toBe(true);
      const anonBody = await anonRes.json();
      expect(anonBody.stories.some((entry: any) => entry.story.id === target.story.id)).toBe(true);

      const unblocked = await api.unblockAuthor(target.author_username);
      expect(unblocked).toEqual({ blocked: false, username: target.author_username });
      expect(await api.unblockAuthor(target.author_username)).toEqual({
        blocked: false,
        username: target.author_username,
      });
      const restored = await api.communityStories();
      expect(restored.stories.some((entry: any) => entry.story.id === target.story.id)).toBe(true);
      expect(restored.liked.some((entry: any) => entry.story.id === target.story.id)).toBe(true);
      const likedRestored = await api.communityLiked();
      expect(likedRestored.stories.some((entry: any) => entry.story.id === target.story.id)).toBe(
        true,
      );

      // Delete-own-story guards (positive owner delete path is covered by api-mock/backend tests).
      await expect(api.deleteCommunityStory(target.story.id)).rejects.toMatchObject({ status: 403 });
      await expect(api.deleteCommunityStory(999_999_999)).rejects.toMatchObject({ status: 404 });

      const missingConfirm = await fetch(apiUrl('/api/v1/me'), {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${reg.token}`,
        },
        body: JSON.stringify({}),
      });
      expect(missingConfirm.status).toBe(422);
      const missingBody = await missingConfirm.json();
      expect(missingBody.error.code).toBe('validation_error');
      expect(missingBody.error.fields.confirm).toBeTruthy();
      const wrongConfirm = await fetch(apiUrl('/api/v1/me'), {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${reg.token}`,
        },
        body: JSON.stringify({ confirm: 'nope' }),
      });
      expect(wrongConfirm.status).toBe(422);
      const wrongBody = await wrongConfirm.json();
      expect(wrongBody.error.code).toBe('validation_error');
      expect(wrongBody.error.fields.confirm).toBeTruthy();
      expect((await api.me()).user.username).toBe(username);

      const unauthDelete = await fetch(apiUrl('/api/v1/me'), {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: 'DELETE' }),
      });
      expect(unauthDelete.status).toBe(401);

      await api.deleteAccount();
      deleted = true;
      await expect(api.me()).rejects.toMatchObject({ status: 401 });
      await expect(api.login({ username, password: 'password1234' })).rejects.toMatchObject({
        status: 401,
      });
    } finally {
      if (!deleted) {
        try {
          setAuthToken(reg.token);
          await api.deleteAccount();
        } catch {
          /* best-effort cleanup */
        }
      }
      setAuthToken(token);
    }
  });

  it('unauthenticated requests get 401', async () => {
    setAuthToken(null);
    try {
      await expect(api.getSync()).rejects.toMatchObject({ status: 401 });
      await expect(api.me()).rejects.toMatchObject({ status: 401 });
      await expect(api.deleteAccount()).rejects.toMatchObject({ status: 401 });
      await expect(api.reportStory(1, 'spam')).rejects.toMatchObject({ status: 401 });
      await expect(api.blockAuthor('demo_writer')).rejects.toMatchObject({ status: 401 });
      await expect(api.deleteCommunityStory(1)).rejects.toMatchObject({ status: 401 });
      const err = await api.communityLiked().catch((e) => e);
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(401);
    } finally {
      setAuthToken(token);
    }
  });
});
