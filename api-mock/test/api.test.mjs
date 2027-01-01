import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

import { startMockServer } from '../src/app.mjs';
import { ACTIVE_SETTINGS, DEFAULT_SETTINGS } from '../src/store.mjs';

let api;
let baseUrl;
let learnerToken;
let activeToken;
let demoToken;

async function request(pathname, { method = 'GET', token, body, headers = {} } = {}) {
  const finalHeaders = { ...headers };
  if (token) finalHeaders.Authorization = `Bearer ${token}`;
  let finalBody = body;
  if (body !== undefined && !(body instanceof FormData) && typeof body !== 'string' && !Buffer.isBuffer(body)) {
    finalHeaders['Content-Type'] = finalHeaders['Content-Type'] || 'application/json';
    finalBody = JSON.stringify(body);
  }
  const response = await fetch(`${baseUrl}${pathname}`, { method, headers: finalHeaders, body: finalBody });
  const text = await response.text();
  let json = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }
  return { response, status: response.status, headers: response.headers, text, json };
}

async function login(username, password = 'password1234') {
  const result = await request('/api/v1/auth/login', {
    method: 'POST',
    body: { username, password },
  });
  assert.equal(result.status, 200, `login failed for ${username}: ${result.text}`);
  return result.json.token;
}

let freshUserCounter = 0;

async function registerFreshUser(prefix = 'user') {
  freshUserCounter += 1;
  const username = `${prefix}_${Date.now().toString(36)}_${freshUserCounter}`;
  const result = await request('/api/v1/auth/register', {
    method: 'POST',
    body: { username, password: 'password1234' },
  });
  assert.equal(result.status, 201, `register failed for ${username}: ${result.text}`);
  return result.json.token;
}

function makeAssessForm({ kind, targetId, audioBytes, audioType = 'audio/webm', includeAudio = true, audioName = 'sample.webm' } = {}) {
  const form = new FormData();
  if (kind !== undefined) form.append('kind', String(kind));
  if (targetId !== undefined) form.append('target_id', String(targetId));
  if (includeAudio) {
    const bytes = audioBytes ?? new Uint8Array([1, 2, 3, 4]);
    form.append('audio', new Blob([bytes], { type: audioType }), audioName);
  }
  return form;
}

before(async () => {
  api = await startMockServer({ port: 0, host: '127.0.0.1', persist: false });
  baseUrl = api.url;
  learnerToken = await login('learner');
  activeToken = await login('learner_active');
  demoToken = await login('demo');
});

after(async () => {
  if (api) await api.close();
});

test('health, ping, unknown route envelope', async () => {
  const health = await request('/health');
  assert.equal(health.status, 200);
  assert.deepEqual(health.json, { status: 'ok' });

  const ping = await request('/ping');
  assert.equal(ping.status, 200);
  assert.equal(ping.json.status, 'ok');
  assert.equal(typeof ping.json.version, 'string');

  const missing = await request('/api/v1/does-not-exist');
  assert.equal(missing.status, 404);
  assert.equal(typeof missing.json.error.code, 'string');
  assert.equal(typeof missing.json.error.message, 'string');
});

test('CORS headers and preflight', async () => {
  const origin = 'http://localhost:5173';
  const preflight = await request('/api/v1/me', {
    method: 'OPTIONS',
    headers: {
      Origin: origin,
      'Access-Control-Request-Method': 'GET',
      'Access-Control-Request-Headers': 'authorization,content-type',
    },
  });
  assert.equal(preflight.status, 204);
  const allowOrigin = preflight.headers.get('access-control-allow-origin');
  assert.ok(allowOrigin === '*' || allowOrigin === origin);
  const methods = preflight.headers.get('access-control-allow-methods');
  for (const method of ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS']) {
    assert.match(methods, new RegExp(method));
  }
  const allowHeaders = preflight.headers.get('access-control-allow-headers').toLowerCase();
  assert.match(allowHeaders, /authorization/);
  assert.match(allowHeaders, /content-type/);
  const expose = preflight.headers.get('access-control-expose-headers').toLowerCase();
  assert.match(expose, /content-range/);
  assert.match(expose, /etag/);

  const capacitor = await request('/health', { headers: { Origin: 'capacitor://localhost' } });
  assert.equal(capacitor.headers.get('access-control-allow-origin'), 'capacitor://localhost');

  const errorResponse = await request('/api/v1/me', { headers: { Origin: 'https://localhost' } });
  assert.equal(errorResponse.status, 401);
  assert.equal(errorResponse.headers.get('access-control-allow-origin'), 'https://localhost');
});

test('auth register validation, me defaults, login, logout', async () => {
  const shortUsername = await request('/api/v1/auth/register', {
    method: 'POST',
    body: { username: 'ab', password: 'password1234' },
  });
  assert.equal(shortUsername.status, 422);
  assert.ok(shortUsername.json.error.fields.username);

  const badUsername = await request('/api/v1/auth/register', {
    method: 'POST',
    body: { username: 'Bad-Name', password: 'password1234' },
  });
  assert.equal(badUsername.status, 422);
  assert.ok(badUsername.json.error.fields.username);

  const shortPassword = await request('/api/v1/auth/register', {
    method: 'POST',
    body: { username: 'valid_name', password: 'short' },
  });
  assert.equal(shortPassword.status, 422);
  assert.ok(shortPassword.json.error.fields.password);

  const mismatch = await request('/api/v1/auth/register', {
    method: 'POST',
    body: { username: 'valid_name', password: 'password1234', password_confirmation: 'different1234' },
  });
  assert.equal(mismatch.status, 422);
  assert.ok(mismatch.json.error.fields.password_confirmation);

  const duplicate = await request('/api/v1/auth/register', {
    method: 'POST',
    body: { username: 'learner', password: 'password1234' },
  });
  assert.equal(duplicate.status, 422);
  assert.ok(duplicate.json.error.fields.username);

  const username = `new_user_${Date.now()}`;
  const registered = await request('/api/v1/auth/register', {
    method: 'POST',
    body: { username, password: 'password1234', password_confirmation: 'password1234' },
  });
  assert.equal(registered.status, 201);
  assert.equal(typeof registered.json.token, 'string');
  assert.equal(registered.json.user.username, username);
  assert.equal(registered.json.user.credits, 150);
  assert.equal(registered.json.user.termsAcceptedAt, null);
  assert.equal(typeof registered.json.user.createdAt, 'string');
  assert.equal(registered.json.user.terms_accepted_at, undefined);
  assert.equal(registered.json.user.inserted_at, undefined);
  const userId = registered.json.user.id;

  const me = await request('/api/v1/me', { token: registered.json.token });
  assert.equal(me.status, 200);
  assert.deepEqual(me.json.settings, DEFAULT_SETTINGS);
  assert.equal(api.store.data.settings[String(userId)], undefined, 'GET /me must not write default settings');

  const loggedIn = await request('/api/v1/auth/login', {
    method: 'POST',
    body: { username, password: 'password1234' },
  });
  assert.equal(loggedIn.status, 200);
  assert.equal(loggedIn.json.user.id, userId);

  const wrongPassword = await request('/api/v1/auth/login', {
    method: 'POST',
    body: { username, password: 'wrong-password' },
  });
  assert.equal(wrongPassword.status, 401);
  assert.equal(typeof wrongPassword.json.error.code, 'string');

  const logout = await request('/api/v1/auth/session', {
    method: 'DELETE',
    token: loggedIn.json.token,
  });
  assert.equal(logout.status, 204);
  assert.equal(logout.text, '');

  const afterLogout = await request('/api/v1/me', { token: loggedIn.json.token });
  assert.equal(afterLogout.status, 401);

  const noToken = await request('/api/v1/me');
  assert.equal(noToken.status, 401);
  assert.ok(noToken.json.error);

  const badLogin = await request('/api/v1/auth/login', {
    method: 'POST',
    body: { username: 'learner', password: 'nope' },
  });
  assert.equal(badLogin.status, 401);
});

test('seeded accounts and settings', async () => {
  const learner = await request('/api/v1/me', { token: learnerToken });
  assert.equal(learner.status, 200);
  assert.equal(learner.json.user.username, 'learner');
  assert.equal(learner.json.user.credits, 150);
  assert.equal(learner.json.user.termsAcceptedAt, null);
  assert.equal(typeof learner.json.user.createdAt, 'string');
  assert.deepEqual(learner.json.settings, DEFAULT_SETTINGS);

  const active = await request('/api/v1/me', { token: activeToken });
  assert.equal(active.status, 200);
  assert.equal(active.json.user.username, 'learner_active');
  assert.equal(active.json.user.credits, 150);
  assert.equal(typeof active.json.user.termsAcceptedAt, 'string');
  assert.equal(typeof active.json.user.createdAt, 'string');
  assert.deepEqual(active.json.settings, ACTIVE_SETTINGS);

  const demo = await request('/api/v1/me', { token: demoToken });
  assert.equal(demo.status, 200);
  assert.equal(demo.json.user.username, 'demo');
  assert.equal(demo.json.user.credits, 150);
  assert.equal(typeof demo.json.user.termsAcceptedAt, 'string');
  assert.equal(typeof demo.json.user.createdAt, 'string');
  assert.deepEqual(demo.json.settings, DEFAULT_SETTINGS);
});

test('demo and learner_active sync hydration state', async () => {
  const noAuth = await request('/api/v1/sync');
  assert.equal(noAuth.status, 401);

  const entryBySimplified = new Map();
  for (const entry of api.content.entries) {
    if (!entryBySimplified.has(entry.simplified)) entryBySimplified.set(entry.simplified, entry);
  }

  for (const [token, expectedSettings] of [
    [activeToken, ACTIVE_SETTINGS],
    [demoToken, DEFAULT_SETTINGS],
  ]) {
    const sync = await request('/api/v1/sync', { token });
    assert.equal(sync.status, 200);
    assert.equal(typeof sync.json.revision, 'number');
    assert.deepEqual(sync.json.settings, expectedSettings);
    for (const key of ['wordProgress', 'tags', 'categories', 'storyProgress', 'listeningMisses', 'votes']) {
      assert.ok(Array.isArray(sync.json[key]), `${key} should be an array`);
    }
    assert.deepEqual(sync.json.tags, []);
    assert.deepEqual(sync.json.categories, sync.json.tags);
    assert.deepEqual(sync.json.listeningMisses, []);
    assert.deepEqual(sync.json.votes, []);

    const byWord = new Map(sync.json.wordProgress.map((item) => [item.dictionaryEntryId, item]));
    const expectations = {
      谢谢: 'known',
      我们: 'learning',
      今天: 'needs_practice',
      学校: 'known',
      朋友: 'learning',
      老师: 'saved',
    };
    assert.equal(sync.json.wordProgress.length, 6);
    for (const [word, status] of Object.entries(expectations)) {
      const entry = entryBySimplified.get(word);
      assert.ok(entry, `dictionary should contain ${word}`);
      const progress = byWord.get(entry.id);
      assert.ok(progress, `word progress should include ${word}`);
      assert.equal(progress.status, status);
      for (const field of [
        'dictionaryEntryId',
        'status',
        'dueAt',
        'intervalDays',
        'easeFactor',
        'reps',
        'lapses',
        'knownStreak',
        'lastReviewedAt',
        'tagIds',
        'categoryId',
        'referenceSentenceId',
      ]) {
        assert.ok(Object.prototype.hasOwnProperty.call(progress, field), `word progress missing ${field}`);
      }
      assert.deepEqual(progress.tagIds, []);
      assert.equal(progress.categoryId, null);
    }

    const now = Date.now();
    const dueNow = byWord.get(entryBySimplified.get('我们').id);
    const duePractice = byWord.get(entryBySimplified.get('今天').id);
    assert.ok(Date.parse(dueNow.dueAt) <= now);
    assert.ok(Date.parse(duePractice.dueAt) <= now);
    const friend = byWord.get(entryBySimplified.get('朋友').id);
    assert.equal(friend.reps, 1);
    assert.equal(friend.intervalDays, 1);
    assert.ok(Date.parse(friend.dueAt) > now);
    assert.equal(typeof friend.lastReviewedAt, 'string');
    const dueCount = sync.json.wordProgress.filter(
      (item) =>
        ['learning', 'needs_practice'].includes(item.status) &&
        item.dueAt &&
        Date.parse(item.dueAt) <= now,
    ).length;
    assert.equal(dueCount, 2);

    const story1 = sync.json.storyProgress.find((item) => item.storyId === 1);
    const story2 = sync.json.storyProgress.find((item) => item.storyId === 2);
    assert.ok(story1);
    assert.ok(story2);
    assert.equal(story1.percentComplete, 35);
    assert.equal(story1.chapterId, 101);
    assert.equal(story1.sentenceId, 101001);
    assert.equal(story1.completedAt, null);
    assert.equal(typeof story1.lastReadAt, 'string');
    assert.equal(story2.percentComplete, 100);
    assert.equal(story2.chapterId, 201);
    assert.equal(story2.sentenceId, 201011);
    assert.equal(typeof story2.completedAt, 'string');
    assert.equal(typeof story2.lastReadAt, 'string');
  }
});

test('catalog and dictionary ETag / 304', async () => {
  const catalog = await request('/api/v1/catalog');
  assert.equal(catalog.status, 200);
  assert.equal(typeof catalog.json.version, 'string');
  assert.equal(catalog.json.stories.length, 123);
  const catalogEtag = catalog.headers.get('etag');
  assert.ok(catalogEtag);

  const catalogNotModified = await request('/api/v1/catalog', {
    headers: { 'If-None-Match': catalogEtag },
  });
  assert.equal(catalogNotModified.status, 304);
  assert.equal(catalogNotModified.text, '');

  const dictionary = await request('/api/v1/dictionary');
  assert.equal(dictionary.status, 200);
  assert.equal(typeof dictionary.json.version, 'string');
  assert.equal(dictionary.json.entries.length, 11008);
  const dictionaryEtag = dictionary.headers.get('etag');
  assert.ok(dictionaryEtag);

  const dictionaryNotModified = await request('/api/v1/dictionary', {
    headers: { 'If-None-Match': dictionaryEtag },
  });
  assert.equal(dictionaryNotModified.status, 304);
  assert.equal(dictionaryNotModified.text, '');
});

test('media streaming, range, 416, HEAD, traversal rejection, manifest', async () => {
  const story = api.content.stories[0];
  const audioKey = story.chapters[0].audioKey;
  const coverKey = story.coverKey;
  const audioAbs = path.join(api.content.seedRoot, audioKey.replace(/^seed\//, ''));
  const audioBytes = fs.readFileSync(audioAbs);
  const audioSize = audioBytes.length;

  const full = await fetch(`${baseUrl}/api/v1/media/${audioKey}`);
  assert.equal(full.status, 200);
  assert.equal(full.headers.get('content-type'), 'audio/mpeg');
  assert.equal(full.headers.get('accept-ranges'), 'bytes');
  assert.match(full.headers.get('cache-control'), /max-age=31536000/);
  assert.match(full.headers.get('cache-control'), /immutable/);
  assert.equal(full.headers.get('content-length'), String(audioSize));
  const fullBody = Buffer.from(await full.arrayBuffer());
  assert.equal(fullBody.length, audioSize);
  assert.ok(fullBody.equals(audioBytes));

  const range = await fetch(`${baseUrl}/api/v1/media/${audioKey}`, {
    headers: { Range: 'bytes=0-99' },
  });
  assert.equal(range.status, 206);
  assert.equal(range.headers.get('content-range'), `bytes 0-99/${audioSize}`);
  assert.equal(range.headers.get('content-length'), '100');
  const rangeBody = Buffer.from(await range.arrayBuffer());
  assert.equal(rangeBody.length, 100);
  assert.ok(rangeBody.equals(audioBytes.subarray(0, 100)));

  const suffix = await fetch(`${baseUrl}/api/v1/media/${audioKey}`, {
    headers: { Range: `bytes=${audioSize - 10}-` },
  });
  assert.equal(suffix.status, 206);
  assert.equal(suffix.headers.get('content-range'), `bytes ${audioSize - 10}-${audioSize - 1}/${audioSize}`);
  const suffixBody = Buffer.from(await suffix.arrayBuffer());
  assert.ok(suffixBody.equals(audioBytes.subarray(audioSize - 10)));

  const satisfaction = await fetch(`${baseUrl}/api/v1/media/${audioKey}`, {
    headers: { Range: 'bytes=999999999-' },
  });
  assert.equal(satisfaction.status, 416);
  assert.equal(satisfaction.headers.get('content-range'), `bytes */${audioSize}`);
  const satisfactionJson = await satisfaction.json();
  assert.equal(typeof satisfactionJson.error.code, 'string');

  const head = await fetch(`${baseUrl}/api/v1/media/${audioKey}`, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('content-length'), String(audioSize));
  assert.equal((await head.arrayBuffer()).byteLength, 0);

  const cover = await fetch(`${baseUrl}/api/v1/media/${coverKey}`);
  assert.equal(cover.status, 200);
  assert.equal(cover.headers.get('content-type'), 'image/svg+xml');

  const missing = await request('/api/v1/media/seed/audio/does-not-exist.mp3');
  assert.equal(missing.status, 404);
  assert.ok(missing.json.error);

  const traversalAbsolute = await request('/api/v1/media/seed/%2e%2e/%2e%2e/package.json');
  assert.equal(traversalAbsolute.status, 404);
  assert.ok(traversalAbsolute.json.error);

  const traversalDirect = await request('/api/v1/media/seed/../../app/public/content/catalog.json');
  assert.equal(traversalDirect.status, 404);
  assert.ok(traversalDirect.json.error);

  const noSeedPrefix = await request('/api/v1/media/audio/words/nope.mp3');
  assert.equal(noSeedPrefix.status, 404);
  assert.ok(noSeedPrefix.json.error);

  const manifest = await request('/api/v1/media-manifest');
  assert.equal(manifest.status, 200);
  assert.equal(typeof manifest.json.version, 'string');
  assert.ok(Array.isArray(manifest.json.keys));
  assert.ok(manifest.json.keys.length > 14000);
  const entry = manifest.json.keys.find((item) => item.key === audioKey);
  assert.ok(entry, 'manifest should contain the catalog audio key');
  assert.equal(entry.bytes, audioSize);
  assert.equal(
    entry.sha256,
    crypto.createHash('sha256').update(audioBytes).digest('hex'),
  );
  const manifestCover = manifest.json.keys.find((item) => item.key === coverKey);
  assert.ok(manifestCover);
});

test('community stories, levels, liked, upvote toggle', async () => {
  const anon = await request('/api/v1/community/stories');
  assert.equal(anon.status, 200);
  assert.equal(anon.json.stories.length, 2);
  assert.deepEqual(anon.json.liked, []);
  const byId = new Map(anon.json.stories.map((entry) => [entry.story.id, entry]));
  const first = byId.get(9001);
  const second = byId.get(9002);
  assert.ok(first);
  assert.ok(second);
  assert.equal(first.story.source, 'custom');
  assert.equal(second.story.source, 'custom');
  assert.equal(first.author_username, 'demo_writer');
  assert.equal(second.author_username, 'learner_active');
  assert.ok(Array.isArray(first.word_list) && first.word_list.length > 0);
  assert.ok(Array.isArray(second.word_list) && second.word_list.length > 0);
  assert.equal(first.upvoted, false);
  assert.equal(typeof first.upvotes_count, 'number');
  assert.ok(first.upvotes_count >= 1);
  assert.equal(first.story.chapters[0].audioKey, api.content.stories[0].chapters[0].audioKey);
  assert.equal(second.story.chapters[0].audioKey, api.content.stories[1].chapters[0].audioKey);
  assert.equal(typeof first.created_at, 'string');

  const filtered = await request('/api/v1/community/stories?level=1');
  assert.equal(filtered.status, 200);
  assert.equal(filtered.json.stories.length, 2);
  const filteredEmpty = await request('/api/v1/community/stories?level=2');
  assert.equal(filteredEmpty.status, 200);
  assert.equal(filteredEmpty.json.stories.length, 0);

  const levels = await request('/api/v1/community/levels');
  assert.equal(levels.status, 200);
  assert.equal(levels.json.levels.length, 9);
  const level1 = levels.json.levels.find((item) => item.level === 1);
  assert.equal(level1.count, 2);
  assert.equal(levels.json.levels.reduce((sum, item) => sum + item.count, 0), 2);

  const noAuthUpvote = await request('/api/v1/community/stories/9001/upvote', { method: 'POST' });
  assert.equal(noAuthUpvote.status, 401);

  const beforeCount = first.upvotes_count;
  const upvote = await request('/api/v1/community/stories/9001/upvote', {
    method: 'POST',
    token: learnerToken,
  });
  assert.equal(upvote.status, 200);
  assert.equal(upvote.json.upvoted, true);
  assert.equal(upvote.json.upvotes_count, beforeCount + 1);

  const liked = await request('/api/v1/community/liked', { token: learnerToken });
  assert.equal(liked.status, 200);
  assert.equal(liked.json.stories.length, 1);
  assert.equal(liked.json.stories[0].story.id, 9001);
  assert.equal(liked.json.stories[0].upvoted, true);

  const withAuth = await request('/api/v1/community/stories', { token: learnerToken });
  assert.equal(withAuth.status, 200);
  assert.equal(withAuth.json.liked.length, 1);
  assert.equal(withAuth.json.liked[0].story.id, 9001);
  const listed = withAuth.json.stories.find((entry) => entry.story.id === 9001);
  assert.equal(listed.upvoted, true);

  const unvote = await request('/api/v1/community/stories/9001/upvote', {
    method: 'POST',
    token: learnerToken,
  });
  assert.equal(unvote.status, 200);
  assert.equal(unvote.json.upvoted, false);
  assert.equal(unvote.json.upvotes_count, beforeCount);

  const likedAfter = await request('/api/v1/community/liked', { token: learnerToken });
  assert.equal(likedAfter.status, 200);
  assert.equal(likedAfter.json.stories.length, 0);

  const likedNoAuth = await request('/api/v1/community/liked');
  assert.equal(likedNoAuth.status, 401);

  const missingStory = await request('/api/v1/community/stories/9999/upvote', {
    method: 'POST',
    token: learnerToken,
  });
  assert.equal(missingStory.status, 404);
  assert.ok(missingStory.json.error);
});

test('custom options, word-list validation, request creation, credits', async () => {
  const optionsNoAuth = await request('/api/v1/custom/options');
  assert.equal(optionsNoAuth.status, 401);

  const options = await request('/api/v1/custom/options', { token: learnerToken });
  assert.equal(options.status, 200);
  assert.ok(Array.isArray(options.json.voices));
  assert.ok(options.json.voices.length > 0);
  assert.ok(options.json.voices.every((voice) => typeof voice.id === 'string' && typeof voice.label === 'string'));
  assert.deepEqual(options.json.max_story_tokens, { min: 30, max: 500, default: 90 });
  assert.equal(options.json.credit_cost_per_token, 1);

  const validateNoAuth = await request('/api/v1/custom/word-list/validate', {
    method: 'POST',
    body: { text: '你好' },
  });
  assert.equal(validateNoAuth.status, 401);

  const validate = await request('/api/v1/custom/word-list/validate', {
    method: 'POST',
    token: learnerToken,
    body: { text: '学习 苹果 朋友 zzz', hsk_level: 1 },
  });
  assert.equal(validate.status, 200);
  assert.deepEqual(validate.json.recognized, ['学习', '苹果', '朋友']);
  assert.deepEqual(validate.json.unrecognized, ['zzz']);
  assert.equal(validate.json.hsk_level_hint.suggested, 3);
  assert.equal(validate.json.hsk_level_hint.selected_level, 1);
  assert.equal(validate.json.hsk_level_hint.suggested_level, 3);
  assert.deepEqual(validate.json.hsk_level_hint.above_words, ['苹果']);
  const wordLevels = new Map(validate.json.hsk_level_hint.words.map((item) => [item.word, item.level]));
  assert.equal(wordLevels.get('苹果'), 3);

  const createBody = {
    kind: 'word_list',
    format: 'story',
    title: '测试故事',
    word_list_text: '你好 学习',
    hsk_level: 1,
    vocab_preference: 'level',
    voice: 'zh-CN-XiaoxiaoNeural',
    max_story_tokens: 60,
  };

  const noTerms = await request('/api/v1/custom/requests', {
    method: 'POST',
    token: learnerToken,
    body: createBody,
  });
  assert.equal(noTerms.status, 422);
  assert.ok(noTerms.json.error.fields.terms_accepted);

  const invalidFields = await request('/api/v1/custom/requests', {
    method: 'POST',
    token: activeToken,
    body: {
      ...createBody,
      kind: 'bogus',
      format: 'bogus',
      hsk_level: 12,
      vocab_preference: 'bogus',
      max_story_tokens: 10,
    },
  });
  assert.equal(invalidFields.status, 422);
  assert.ok(invalidFields.json.error.fields.kind);
  assert.ok(invalidFields.json.error.fields.format);
  assert.ok(invalidFields.json.error.fields.hsk_level);
  assert.ok(invalidFields.json.error.fields.vocab_preference);
  assert.ok(invalidFields.json.error.fields.max_story_tokens);

  const missingPrompt = await request('/api/v1/custom/requests', {
    method: 'POST',
    token: activeToken,
    body: { ...createBody, kind: 'prompt', prompt: '   ' },
  });
  assert.equal(missingPrompt.status, 422);
  assert.ok(missingPrompt.json.error.fields.prompt);

  const missingWords = await request('/api/v1/custom/requests', {
    method: 'POST',
    token: activeToken,
    body: { ...createBody, kind: 'word_list', word_list_text: 'zzz' },
  });
  assert.equal(missingWords.status, 422);
  assert.ok(missingWords.json.error.fields.word_list);

  const created = await request('/api/v1/custom/requests', {
    method: 'POST',
    token: activeToken,
    body: createBody,
  });
  assert.equal(created.status, 201);
  const createdRequest = created.json.request;
  assert.equal(createdRequest.status, 'processing');
  assert.equal(createdRequest.title, '测试故事');
  assert.equal(createdRequest.kind, 'word_list');
  assert.equal(createdRequest.format, 'story');
  assert.equal(createdRequest.hskLevel, 1);
  assert.equal(createdRequest.maxStoryTokens, 60);
  assert.equal(createdRequest.creditsCharged, 60);
  assert.deepEqual(createdRequest.wordList, ['你好', '学习']);
  assert.equal(createdRequest.storyId, null);
  assert.equal(createdRequest.error, null);

  const list = await request('/api/v1/custom/requests', { token: activeToken });
  assert.equal(list.status, 200);
  assert.equal(list.json.credits, 90);
  assert.ok(list.json.requests.some((item) => item.id === createdRequest.id));
  const seeded = list.json.requests.find((item) => item.storyId === 9001);
  assert.ok(seeded, 'seeded published request should be listed');
  assert.equal(seeded.title, '我的周末');
  assert.equal(seeded.status, 'published');
  assert.equal(seeded.kind, 'word_list');
  assert.equal(seeded.hskLevel, 2);

  const byId = await request(`/api/v1/custom/requests/${createdRequest.id}`, { token: activeToken });
  assert.equal(byId.status, 200);
  assert.equal(byId.json.request.id, createdRequest.id);
  assert.equal(byId.json.request.title, '测试故事');

  const otherUserLookup = await request(`/api/v1/custom/requests/${createdRequest.id}`, {
    token: learnerToken,
  });
  assert.equal(otherUserLookup.status, 404);

  const insufficient = await request('/api/v1/custom/requests', {
    method: 'POST',
    token: activeToken,
    body: { ...createBody, max_story_tokens: 500 },
  });
  assert.equal(insufficient.status, 422);
  assert.ok(insufficient.json.error.fields.credits);

  const afterInsufficient = await request('/api/v1/custom/requests', { token: activeToken });
  assert.equal(afterInsufficient.json.credits, 90);

  const knownWords = await request('/api/v1/custom/requests', {
    method: 'POST',
    token: activeToken,
    body: {
      kind: 'known_words',
      format: 'story',
      prompt: 'A walk through the old town',
      word_list_text: '你好 学习',
      hsk_level: 1,
      vocab_preference: 'level',
      voice: 'zh-CN-XiaoxiaoNeural',
      max_story_tokens: 30,
      category_id: 4,
    },
  });
  assert.equal(knownWords.status, 201);
  assert.equal(knownWords.json.request.kind, 'known_words');
  assert.equal(knownWords.json.request.prompt, 'A walk through the old town');
  assert.equal(knownWords.json.request.categoryId, 4);
  assert.deepEqual(knownWords.json.request.wordList, ['你好', '学习']);
  assert.equal(knownWords.json.request.creditsCharged, 30);

  const afterKnownWords = await request('/api/v1/custom/requests', { token: activeToken });
  assert.equal(afterKnownWords.json.credits, 60);
});

test('listening grading, misses, clearing', async () => {
  const sentenceId = 101001; // 你好！ / Nǐ hǎo! / Hello!

  const noAuth = await request('/api/v1/listening/grade', {
    method: 'POST',
    body: { sentence_id: sentenceId, answer: '你好' },
  });
  assert.equal(noAuth.status, 401);

  const empty = await request('/api/v1/listening/grade', {
    method: 'POST',
    token: learnerToken,
    body: { sentence_id: sentenceId, answer: '   ' },
  });
  assert.equal(empty.status, 422);

  const missingSentence = await request('/api/v1/listening/grade', {
    method: 'POST',
    token: learnerToken,
    body: { sentence_id: 99999999, answer: '你好' },
  });
  assert.equal(missingSentence.status, 404);

  const exactChinese = await request('/api/v1/listening/grade', {
    method: 'POST',
    token: learnerToken,
    body: { sentence_id: sentenceId, answer: '你好' },
  });
  assert.equal(exactChinese.status, 200);
  assert.equal(exactChinese.json.score, 100);
  assert.equal(exactChinese.json.passed, true);

  const tonelessPinyin = await request('/api/v1/listening/grade', {
    method: 'POST',
    token: learnerToken,
    body: { sentence_id: sentenceId, answer: 'ni hao' },
  });
  assert.equal(tonelessPinyin.status, 200);
  assert.equal(tonelessPinyin.json.score, 85);
  assert.equal(tonelessPinyin.json.passed, true);

  const tonedPinyin = await request('/api/v1/listening/grade', {
    method: 'POST',
    token: learnerToken,
    body: { sentence_id: sentenceId, answer: 'Nǐ hǎo!' },
  });
  assert.equal(tonedPinyin.json.score, 85);
  assert.equal(tonedPinyin.json.passed, true);

  const numberedPinyin = await request('/api/v1/listening/grade', {
    method: 'POST',
    token: learnerToken,
    body: { sentence_id: sentenceId, answer: 'ni3 hao3' },
  });
  assert.equal(numberedPinyin.json.score, 85);
  assert.equal(numberedPinyin.json.passed, true);

  const exactEnglish = await request('/api/v1/listening/grade', {
    method: 'POST',
    token: learnerToken,
    body: { sentence_id: sentenceId, answer: 'Hello!' },
  });
  assert.equal(exactEnglish.json.score, 82);
  assert.equal(exactEnglish.json.passed, true);

  const partialEnglish = await request('/api/v1/listening/grade', {
    method: 'POST',
    token: learnerToken,
    body: { sentence_id: sentenceId, answer: 'hello there' },
  });
  assert.equal(partialEnglish.json.score, 82);
  assert.equal(partialEnglish.json.passed, true);

  const wrong = await request('/api/v1/listening/grade', {
    method: 'POST',
    token: learnerToken,
    body: { sentence_id: sentenceId, answer: '我饿了' },
  });
  assert.equal(wrong.status, 200);
  assert.ok(wrong.json.score >= 0 && wrong.json.score <= 79);
  assert.equal(wrong.json.passed, false);

  const missesAfterFail = await request('/api/v1/listening/misses', { token: learnerToken });
  assert.equal(missesAfterFail.status, 200);
  assert.ok(missesAfterFail.json.missed_counts['1'] >= 1);
  assert.ok(missesAfterFail.json.focus_sentence_ids.includes(sentenceId));

  const partialChinese = await request('/api/v1/listening/grade', {
    method: 'POST',
    token: learnerToken,
    body: { sentence_id: sentenceId, answer: '你' },
  });
  assert.ok(partialChinese.json.score >= 0 && partialChinese.json.score <= 79);
  assert.equal(partialChinese.json.passed, false);

  const syncBeforeClear = await request('/api/v1/sync', { token: learnerToken });
  assert.equal(syncBeforeClear.status, 200);
  const missRecord = syncBeforeClear.json.listeningMisses.find((item) => item.sentenceId === sentenceId);
  assert.ok(missRecord);
  assert.equal(missRecord.missCount, 2);

  const pass = await request('/api/v1/listening/grade', {
    method: 'POST',
    token: learnerToken,
    body: { sentence_id: sentenceId, answer: '你好！' },
  });
  assert.equal(pass.json.passed, true);

  const missesAfterPass = await request('/api/v1/listening/misses', { token: learnerToken });
  assert.equal(missesAfterPass.status, 200);
  assert.equal(missesAfterPass.json.missed_counts['1'], 0);
  assert.ok(!missesAfterPass.json.focus_sentence_ids.includes(sentenceId));

  const missesNoAuth = await request('/api/v1/listening/misses');
  assert.equal(missesNoAuth.status, 401);
});

test('practice config, multipart validation, assessment disabled', async () => {
  const config = await request('/api/v1/practice/config');
  assert.equal(config.status, 200);
  assert.deepEqual(config.json, { enabled: false });

  const noAuthForm = makeAssessForm({ kind: 'word', targetId: 1 });
  const noAuth = await request('/api/v1/practice/assess', {
    method: 'POST',
    body: noAuthForm,
  });
  assert.equal(noAuth.status, 401);

  const badKind = await request('/api/v1/practice/assess', {
    method: 'POST',
    token: learnerToken,
    body: makeAssessForm({ kind: 'phrase', targetId: 1 }),
  });
  assert.equal(badKind.status, 422);
  assert.ok(badKind.json.error.fields.kind);

  const badTarget = await request('/api/v1/practice/assess', {
    method: 'POST',
    token: learnerToken,
    body: makeAssessForm({ kind: 'word', targetId: 99999999 }),
  });
  assert.equal(badTarget.status, 422);
  assert.ok(badTarget.json.error.fields.target_id);

  const missingAudio = await request('/api/v1/practice/assess', {
    method: 'POST',
    token: learnerToken,
    body: makeAssessForm({ kind: 'word', targetId: 1, includeAudio: false }),
  });
  assert.equal(missingAudio.status, 422);
  assert.ok(missingAudio.json.error.fields.audio);

  const bigBytes = Buffer.alloc(8 * 1024 * 1024 + 1, 1);
  const oversize = await request('/api/v1/practice/assess', {
    method: 'POST',
    token: learnerToken,
    body: makeAssessForm({ kind: 'word', targetId: 1, audioBytes: bigBytes }),
  });
  assert.equal(oversize.status, 422);
  assert.ok(oversize.json.error.fields.audio);

  const validWord = await request('/api/v1/practice/assess', {
    method: 'POST',
    token: learnerToken,
    body: makeAssessForm({ kind: 'word', targetId: 1 }),
  });
  assert.equal(validWord.status, 503);
  assert.equal(validWord.json.error.code, 'assessment_unavailable');

  const validSentence = await request('/api/v1/practice/assess', {
    method: 'POST',
    token: learnerToken,
    body: makeAssessForm({ kind: 'sentence', targetId: 101001 }),
  });
  assert.equal(validSentence.status, 503);
  assert.equal(validSentence.json.error.code, 'assessment_unavailable');

  const attemptNoAuth = await request('/api/v1/practice/attempts/123');
  assert.equal(attemptNoAuth.status, 401);

  const attempt = await request('/api/v1/practice/attempts/123', { token: learnerToken });
  assert.equal(attempt.status, 404);
  assert.ok(attempt.json.error);
});

test('sync GET/POST last-write-wins and revision', async () => {
  const initial = await request('/api/v1/sync', { token: learnerToken });
  assert.equal(initial.status, 200);
  assert.equal(typeof initial.json.revision, 'number');
  assert.deepEqual(initial.json.settings, DEFAULT_SETTINGS);
  for (const key of ['wordProgress', 'tags', 'categories', 'storyProgress', 'listeningMisses', 'votes']) {
    assert.ok(Array.isArray(initial.json[key]), `${key} should be an array`);
  }
  assert.deepEqual(initial.json.tags, []);
  assert.deepEqual(initial.json.categories, initial.json.tags);
  const startRevision = initial.json.revision;

  const firstPost = await request('/api/v1/sync', {
    method: 'POST',
    token: learnerToken,
    body: {
      baseRevision: startRevision,
      settings: { pinyinMode: 'off', playbackSpeed: 1.5 },
      wordProgress: [
        {
          dictionaryEntryId: 42,
          status: 'known',
          dueAt: '2027-01-01T00:00:00Z',
          intervalDays: 3,
          easeFactor: 2.5,
          reps: 1,
          lapses: 0,
          knownStreak: 1,
          lastReviewedAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ],
      categories: [{ id: 'cat-1', name: 'Food', updatedAt: '2026-01-01T00:00:00Z' }],
      storyProgress: [
        { storyId: 1, chapterId: 101, sentenceId: 101001, percentComplete: 10, updatedAt: '2026-01-01T00:00:00Z' },
      ],
      listeningMisses: [
        { sentenceId: 101002, missCount: 1, lastScore: 12, lastMissedAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' },
      ],
    },
  });
  assert.equal(firstPost.status, 200);
  assert.equal(firstPost.json.revision, startRevision + 1);
  assert.equal(firstPost.json.applied, 5);
  assert.equal(firstPost.json.serverState.wordProgress.length, 1);
  assert.equal(firstPost.json.serverState.tags.length, 1);
  assert.deepEqual(firstPost.json.serverState.categories, firstPost.json.serverState.tags);
  assert.equal(firstPost.json.serverState.tags[0].name, 'Food');
  assert.equal(firstPost.json.serverState.wordProgress[0].categoryId, null);
  assert.deepEqual(firstPost.json.serverState.wordProgress[0].tagIds, []);
  assert.equal(firstPost.json.serverState.storyProgress.length, 1);
  assert.equal(firstPost.json.serverState.settings.pinyinMode, 'off');

  const secondPost = await request('/api/v1/sync', {
    method: 'POST',
    token: learnerToken,
    body: {
      baseRevision: firstPost.json.revision,
      wordProgress: [
        {
          dictionaryEntryId: 42,
          status: 'learning',
          updatedAt: '2025-12-01T00:00:00Z',
        },
      ],
      deleteCategories: ['cat-1'],
    },
  });
  assert.equal(secondPost.status, 200);
  assert.equal(secondPost.json.applied, 0); // deleteCategories ignored, stale word progress ignored
  assert.equal(secondPost.json.serverState.wordProgress[0].status, 'known');
  assert.equal(secondPost.json.serverState.tags.length, 1);
  assert.equal(secondPost.json.serverState.tags[0].name, 'Food');
  assert.deepEqual(secondPost.json.serverState.categories, secondPost.json.serverState.tags);

  const fetched = await request('/api/v1/sync', { token: learnerToken });
  assert.equal(fetched.status, 200);
  assert.equal(fetched.json.revision, secondPost.json.revision);
  assert.equal(fetched.json.settings.pinyinMode, 'off');
  assert.equal(fetched.json.listeningMisses.length, 1);

  const thirdPost = await request('/api/v1/sync', {
    method: 'POST',
    token: learnerToken,
    body: { baseRevision: fetched.json.revision, deleteListeningMisses: [101002] },
  });
  assert.equal(thirdPost.status, 200);
  assert.equal(thirdPost.json.serverState.listeningMisses.length, 0);
});

test('sync tags upsert, client id mapping, multi-tag assignment, and GET aliases', async () => {
  const token = await registerFreshUser('tagsync');

  const initial = await request('/api/v1/sync', { token });
  assert.equal(initial.status, 200);
  assert.deepEqual(initial.json.tags, []);
  assert.deepEqual(initial.json.categories, []);

  const post = await request('/api/v1/sync', {
    method: 'POST',
    token,
    body: {
      tags: [
        { id: 101, name: '  Food  ', createdAt: '2026-02-01T00:00:00Z', updatedAt: '2026-02-01T00:00:00Z' },
        { id: 102, name: 'Lesson 1' },
        { id: 103, name: 'Food' },
        { id: 104, name: '   ' },
        { id: 105, name: 'x'.repeat(41) },
        { id: 106, name: 42 },
        null,
      ],
      wordProgress: [
        {
          dictionaryEntryId: 501,
          status: 'learning',
          tagIds: [102, 101, 999, 102],
          updatedAt: '2026-02-01T00:00:00Z',
        },
      ],
    },
  });
  assert.equal(post.status, 200);
  assert.equal(post.json.applied, 4); // 3 valid tag rows (duplicate name maps to same tag) + 1 word
  const state = post.json.serverState;
  assert.deepEqual(state.categories, state.tags);
  assert.deepEqual(state.tags.map((tag) => tag.name).sort(), ['Food', 'Lesson 1']);
  for (const tag of state.tags) {
    assert.equal(typeof tag.id, 'number');
    assert.equal(typeof tag.createdAt, 'string');
    assert.equal(typeof tag.updatedAt, 'string');
    assert.deepEqual(Object.keys(tag).sort(), ['createdAt', 'id', 'name', 'updatedAt']);
  }
  const food = state.tags.find((tag) => tag.name === 'Food');
  const lesson = state.tags.find((tag) => tag.name === 'Lesson 1');
  const expectedTagIds = [food.id, lesson.id].sort((a, b) => a - b);
  assert.equal(state.wordProgress.length, 1);
  assert.deepEqual(state.wordProgress[0].tagIds, expectedTagIds);
  assert.equal(state.wordProgress[0].categoryId, expectedTagIds[0]);

  const fetched = await request('/api/v1/sync', { token });
  assert.equal(fetched.status, 200);
  assert.deepEqual(fetched.json.categories, fetched.json.tags);
  assert.deepEqual(fetched.json.tags, state.tags);
  const row = fetched.json.wordProgress.find((item) => item.dictionaryEntryId === 501);
  assert.ok(row);
  assert.deepEqual(row.tagIds, expectedTagIds);
  assert.equal(row.categoryId, expectedTagIds[0]);
});

test('sync wordProgress tagIds and legacy categoryId semantics', async () => {
  const token = await registerFreshUser('tagword');
  const sorted = (values) => values.slice().sort((a, b) => a - b);

  const setup = await request('/api/v1/sync', {
    method: 'POST',
    token,
    body: {
      tags: [
        { id: 11, name: 'A' },
        { id: 12, name: 'B' },
        { id: 13, name: 'C' },
      ],
      wordProgress: [
        {
          dictionaryEntryId: 600,
          status: 'learning',
          tagIds: [11, 12],
          updatedAt: '2026-03-01T00:00:00Z',
        },
      ],
    },
  });
  assert.equal(setup.status, 200);
  const byName = new Map(setup.json.serverState.tags.map((tag) => [tag.name, tag.id]));
  const a = byName.get('A');
  const b = byName.get('B');
  const c = byName.get('C');
  assert.ok(Number.isInteger(a) && Number.isInteger(b) && Number.isInteger(c));

  const postRow = async (row) => {
    const res = await request('/api/v1/sync', {
      method: 'POST',
      token,
      body: { wordProgress: [row] },
    });
    assert.equal(res.status, 200, res.text);
    return res;
  };
  const rowAfter = (res) => {
    const row = res.json.serverState.wordProgress.find((item) => item.dictionaryEntryId === 600);
    assert.ok(row, 'word progress row should exist');
    return row;
  };

  assert.deepEqual(rowAfter(setup).tagIds, sorted([a, b]));

  // tagIds: [] clears tags
  let res = await postRow({
    dictionaryEntryId: 600,
    status: 'learning',
    tagIds: [],
    updatedAt: '2026-03-02T00:00:00Z',
  });
  assert.deepEqual(rowAfter(res).tagIds, []);
  assert.equal(rowAfter(res).categoryId, null);

  // reassign using canonical server ids not present in a tags payload
  res = await postRow({
    dictionaryEntryId: 600,
    status: 'learning',
    tagIds: [b, a],
    updatedAt: '2026-03-03T00:00:00Z',
  });
  assert.deepEqual(rowAfter(res).tagIds, sorted([a, b]));
  assert.equal(rowAfter(res).categoryId, sorted([a, b])[0]);

  // tagIds: null leaves tags unchanged (even when legacy categoryId is also null)
  res = await postRow({
    dictionaryEntryId: 600,
    status: 'learning',
    tagIds: null,
    categoryId: null,
    updatedAt: '2026-03-04T00:00:00Z',
  });
  assert.deepEqual(rowAfter(res).tagIds, sorted([a, b]));

  // malformed tagIds skips the whole row
  res = await postRow({
    dictionaryEntryId: 600,
    status: 'known',
    tagIds: 'not-a-list',
    updatedAt: '2026-03-05T00:00:00Z',
  });
  assert.equal(rowAfter(res).status, 'learning');
  assert.deepEqual(rowAfter(res).tagIds, sorted([a, b]));

  // legacy categoryId: null clears tags
  res = await postRow({
    dictionaryEntryId: 600,
    status: 'learning',
    categoryId: null,
    updatedAt: '2026-03-06T00:00:00Z',
  });
  assert.deepEqual(rowAfter(res).tagIds, []);
  assert.equal(rowAfter(res).categoryId, null);

  // untagged word gets [tag] via legacy categoryId
  res = await postRow({
    dictionaryEntryId: 600,
    status: 'learning',
    categoryId: a,
    updatedAt: '2026-03-07T00:00:00Z',
  });
  assert.deepEqual(rowAfter(res).tagIds, [a]);

  // legacy categoryId replaces the lowest-id primary tag while keeping others
  res = await postRow({
    dictionaryEntryId: 600,
    status: 'learning',
    tagIds: [a, b],
    updatedAt: '2026-03-08T00:00:00Z',
  });
  assert.deepEqual(rowAfter(res).tagIds, sorted([a, b]));
  res = await postRow({
    dictionaryEntryId: 600,
    status: 'learning',
    categoryId: c,
    updatedAt: '2026-03-09T00:00:00Z',
  });
  assert.deepEqual(rowAfter(res).tagIds, sorted([b, c]));

  // echoing an already-attached legacy categoryId is idempotent
  res = await postRow({
    dictionaryEntryId: 600,
    status: 'learning',
    categoryId: c,
    updatedAt: '2026-03-10T00:00:00Z',
  });
  assert.deepEqual(rowAfter(res).tagIds, sorted([b, c]));
  res = await postRow({
    dictionaryEntryId: 600,
    status: 'learning',
    categoryId: b,
    updatedAt: '2026-03-11T00:00:00Z',
  });
  assert.deepEqual(rowAfter(res).tagIds, sorted([b, c]));

  // unknown legacy categoryId leaves surviving tags unchanged
  res = await postRow({
    dictionaryEntryId: 600,
    status: 'learning',
    categoryId: 9999,
    updatedAt: '2026-03-12T00:00:00Z',
  });
  assert.deepEqual(rowAfter(res).tagIds, sorted([b, c]));

  // non-integer legacy categoryId skips the whole row
  res = await postRow({
    dictionaryEntryId: 600,
    status: 'known',
    categoryId: String(a),
    updatedAt: '2026-03-13T00:00:00Z',
  });
  assert.equal(rowAfter(res).status, 'learning');
  assert.deepEqual(rowAfter(res).tagIds, sorted([b, c]));

  // both tag keys absent leaves tags unchanged
  res = await postRow({
    dictionaryEntryId: 600,
    status: 'known',
    updatedAt: '2026-03-14T00:00:00Z',
  });
  assert.equal(rowAfter(res).status, 'known');
  assert.deepEqual(rowAfter(res).tagIds, sorted([b, c]));

  // legacy categories payload maps client id -> canonical id in the same request
  const legacy = await request('/api/v1/sync', {
    method: 'POST',
    token,
    body: {
      categories: [{ id: 21, name: '  D  ' }],
      wordProgress: [
        {
          dictionaryEntryId: 600,
          status: 'known',
          categoryId: 21,
          updatedAt: '2026-03-15T00:00:00Z',
        },
      ],
    },
  });
  assert.equal(legacy.status, 200);
  assert.deepEqual(legacy.json.serverState.categories, legacy.json.serverState.tags);
  const d = legacy.json.serverState.tags.find((tag) => tag.name === 'D');
  assert.ok(d);
  assert.deepEqual(rowAfter(legacy).tagIds, sorted([c, d.id]));
});

test('sync prefers tags, ignores delete payloads like the backend, and validates list fields', async () => {
  const token = await registerFreshUser('tagdel');

  const both = await request('/api/v1/sync', {
    method: 'POST',
    token,
    body: {
      tags: [{ id: 1, name: ' Preferred ' }],
      categories: [{ id: 2, name: 'LegacyIgnored' }],
      wordProgress: [
        {
          dictionaryEntryId: 700,
          status: 'saved',
          tagIds: [1],
          updatedAt: '2026-04-01T00:00:00Z',
        },
      ],
    },
  });
  assert.equal(both.status, 200);
  assert.deepEqual(both.json.serverState.tags.map((tag) => tag.name), ['Preferred']);
  assert.deepEqual(both.json.serverState.categories, both.json.serverState.tags);
  const preferredId = both.json.serverState.tags[0].id;
  let word = both.json.serverState.wordProgress.find((row) => row.dictionaryEntryId === 700);
  assert.deepEqual(word.tagIds, [preferredId]);
  assert.equal(word.categoryId, preferredId);

  // tags: [] is preferred over a non-empty legacy categories payload
  const emptyPreferred = await request('/api/v1/sync', {
    method: 'POST',
    token,
    body: { tags: [], categories: [{ id: 3, name: 'StillIgnored' }] },
  });
  assert.equal(emptyPreferred.status, 200);
  assert.deepEqual(emptyPreferred.json.serverState.tags.map((tag) => tag.name), ['Preferred']);

  // deleteTags is accepted but ignored (backend contract); tag + word links stay.
  const revisionBefore = emptyPreferred.json.revision;
  const deleted = await request('/api/v1/sync', {
    method: 'POST',
    token,
    body: { deleteTags: [preferredId] },
  });
  assert.equal(deleted.status, 200);
  assert.equal(deleted.json.revision, revisionBefore + 1);
  assert.deepEqual(deleted.json.serverState.tags.map((tag) => tag.name), ['Preferred']);
  assert.deepEqual(deleted.json.serverState.categories, deleted.json.serverState.tags);
  word = deleted.json.serverState.wordProgress.find((row) => row.dictionaryEntryId === 700);
  assert.deepEqual(word.tagIds, [preferredId]);
  assert.equal(word.categoryId, preferredId);

  // legacy deleteCategories is also accepted but ignored.
  const created = await request('/api/v1/sync', {
    method: 'POST',
    token,
    body: { categories: [{ name: 'Temp' }] },
  });
  assert.equal(created.status, 200);
  assert.deepEqual(created.json.serverState.tags.map((tag) => tag.name), ['Preferred', 'Temp']);
  const legacyDeleted = await request('/api/v1/sync', {
    method: 'POST',
    token,
    body: { deleteCategories: ['Temp'] },
  });
  assert.equal(legacyDeleted.status, 200);
  assert.deepEqual(legacyDeleted.json.serverState.tags.map((tag) => tag.name), ['Preferred', 'Temp']);

  // list field validation mirrors the backend contract
  const badTags = await request('/api/v1/sync', {
    method: 'POST',
    token,
    body: { tags: 'nope' },
  });
  assert.equal(badTags.status, 422);
  assert.deepEqual(badTags.json.error.fields.tags, ['must be a list']);
  const badDeletes = await request('/api/v1/sync', {
    method: 'POST',
    token,
    body: { deleteTags: 'nope' },
  });
  assert.equal(badDeletes.status, 422);
  assert.deepEqual(badDeletes.json.error.fields.deleteTags, ['must be a list']);
});

test('persistent store with DATA_FILE and idempotent seed', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bornfluent-api-mock-'));
  const dataFile = path.join(tempDir, 'store.json');
  let serverOne;
  let serverTwo;
  try {
    serverOne = await startMockServer({ port: 0, host: '127.0.0.1', persist: true, dataFile });
    const username = `persist_${Date.now()}`;
    const register = await fetch(`${serverOne.url}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password: 'password1234' }),
    });
    assert.equal(register.status, 201);
    const registered = await register.json();
    const token = registered.token;

    const upvote = await fetch(`${serverOne.url}/api/v1/community/stories/9001/upvote`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(upvote.status, 200);
    const upvoteJson = await upvote.json();
    assert.equal(upvoteJson.upvoted, true);

    const saved = fs.readFileSync(dataFile, 'utf8');
    assert.ok(!saved.includes(token), 'raw bearer tokens must not be persisted');
    assert.ok(saved.includes(crypto.createHash('sha256').update(token).digest('hex')));

    const seedUsersBefore = (await serverOne.store.data.users).length;
    const seedRequestsBefore = (await serverOne.store.data.customRequests).length;
    await serverOne.close();
    serverOne = null;

    serverTwo = await startMockServer({ port: 0, host: '127.0.0.1', persist: true, dataFile });
    assert.equal(serverTwo.store.data.users.length, seedUsersBefore);
    assert.equal(serverTwo.store.data.customRequests.length, seedRequestsBefore);

    const me = await fetch(`${serverTwo.url}/api/v1/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(me.status, 200);
    const meJson = await me.json();
    assert.equal(meJson.user.username, username);

    const stories = await fetch(`${serverTwo.url}/api/v1/community/stories`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const storiesJson = await stories.json();
    const likedStory = storiesJson.stories.find((entry) => entry.story.id === 9001);
    assert.equal(likedStory.upvoted, true);
  } finally {
    if (serverOne) await serverOne.close();
    if (serverTwo) await serverTwo.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('persisted legacy categories and categoryId migrate to tags on load', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bornfluent-api-mock-tags-'));
  const dataFile = path.join(tempDir, 'store.json');
  let serverOne;
  let serverTwo;
  try {
    serverOne = await startMockServer({ port: 0, host: '127.0.0.1', persist: true, dataFile });
    const username = `legacy_${Date.now().toString(36)}`;
    const register = await fetch(`${serverOne.url}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password: 'password1234' }),
    });
    assert.equal(register.status, 201);
    const registered = await register.json();
    const token = registered.token;
    const userId = String(registered.user.id);

    // Simulate a legacy persisted sync record using old `categories`/`categoryId`.
    serverOne.store.data.sync[userId] = {
      revision: 7,
      settings: {},
      wordProgress: [
        {
          dictionaryEntryId: 901,
          status: 'known',
          dueAt: null,
          intervalDays: 1,
          easeFactor: 2.5,
          reps: 1,
          lapses: 0,
          knownStreak: 1,
          lastReviewedAt: null,
          categoryId: 7,
          referenceSentenceId: null,
          updatedAt: '2026-01-01T00:00:00Z',
        },
        {
          dictionaryEntryId: 902,
          status: 'saved',
          categoryId: null,
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ],
      categories: [
        {
          id: 7,
          name: '  Legacy Tag  ',
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-02T00:00:00Z',
        },
      ],
      storyProgress: [],
      listeningMisses: [],
      votes: [],
    };
    serverOne.store.save();
    await serverOne.close();
    serverOne = null;

    serverTwo = await startMockServer({ port: 0, host: '127.0.0.1', persist: true, dataFile });
    const syncResponse = await fetch(`${serverTwo.url}/api/v1/sync`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(syncResponse.status, 200);
    const sync = await syncResponse.json();
    assert.equal(sync.revision, 7);
    assert.deepEqual(sync.categories, sync.tags);
    assert.equal(sync.tags.length, 1);
    assert.equal(sync.tags[0].name, 'Legacy Tag');
    assert.equal(sync.tags[0].id, 7);
    assert.equal(sync.tags[0].createdAt, '2026-01-01T00:00:00Z');
    assert.equal(sync.tags[0].updatedAt, '2026-01-02T00:00:00Z');
    const row901 = sync.wordProgress.find((row) => row.dictionaryEntryId === 901);
    const row902 = sync.wordProgress.find((row) => row.dictionaryEntryId === 902);
    assert.deepEqual(row901.tagIds, [7]);
    assert.equal(row901.categoryId, 7);
    assert.deepEqual(row902.tagIds, []);
    assert.equal(row902.categoryId, null);

    // Migration is persisted canonically under `tags` without legacy `categories`.
    const persisted = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
    const stored = persisted.sync[userId];
    assert.ok(Array.isArray(stored.tags));
    assert.equal(Object.prototype.hasOwnProperty.call(stored, 'categories'), false);
    assert.deepEqual(stored.tags.map((tag) => tag.name), ['Legacy Tag']);
    assert.deepEqual(
      stored.wordProgress.find((row) => row.dictionaryEntryId === 901).tagIds,
      [7],
    );
  } finally {
    if (serverOne) await serverOne.close();
    if (serverTwo) await serverTwo.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('UGC moderation: report story, block/unblock author, filter blocked content', async () => {
  const reportNoAuth = await request('/api/v1/community/stories/9001/report', {
    method: 'POST',
    body: { reason: 'offensive' },
  });
  assert.equal(reportNoAuth.status, 401);

  const reportMissing = await request('/api/v1/community/stories/9001/report', {
    method: 'POST',
    token: learnerToken,
    body: { reason: 'other' },
  });
  assert.equal(reportMissing.status, 201);
  assert.equal(reportMissing.json.reported, true);

  const reportInvalidReason = await request('/api/v1/community/stories/9001/report', {
    method: 'POST',
    token: learnerToken,
    body: { reason: 'not-a-reason' },
  });
  assert.equal(reportInvalidReason.status, 422);
  assert.ok(reportInvalidReason.json.error.fields.reason);

  const reportMissingStory = await request('/api/v1/community/stories/99999/report', {
    method: 'POST',
    token: learnerToken,
    body: { reason: 'spam' },
  });
  assert.equal(reportMissingStory.status, 404);

  const longDetails = await request('/api/v1/community/stories/9001/report', {
    method: 'POST',
    token: learnerToken,
    body: { reason: 'other', details: 'x'.repeat(1001) },
  });
  assert.equal(longDetails.status, 422);
  assert.ok(longDetails.json.error.fields.details);

  const blockNoAuth = await request('/api/v1/community/users/demo_writer/block', {
    method: 'POST',
  });
  assert.equal(blockNoAuth.status, 401);

  const block = await request('/api/v1/community/users/demo_writer/block', {
    method: 'POST',
    token: learnerToken,
  });
  assert.equal(block.status, 200);
  assert.equal(block.json.blocked, true);

  const filtered = await request('/api/v1/community/stories', { token: learnerToken });
  assert.equal(filtered.status, 200);
  assert.equal(filtered.json.stories.some((entry) => entry.author_username === 'demo_writer'), false);
  assert.equal(filtered.json.stories.length, 1);

  const anonStillSees = await request('/api/v1/community/stories');
  assert.equal(anonStillSees.json.stories.length, 2);

  const unblock = await request('/api/v1/community/users/demo_writer/block', {
    method: 'DELETE',
    token: learnerToken,
  });
  assert.equal(unblock.status, 200);
  assert.equal(unblock.json.blocked, false);

  const restored = await request('/api/v1/community/stories', { token: learnerToken });
  assert.equal(restored.json.stories.length, 2);
});

test('account deletion: confirms, removes user/auth/progress/votes/requests, and invalidates tokens', async () => {
  const username = `delete_${Date.now().toString(36)}`;
  const registered = await request('/api/v1/auth/register', {
    method: 'POST',
    body: { username, password: 'password1234' },
  });
  assert.equal(registered.status, 201);
  const token = registered.json.token;

  const vote = await request('/api/v1/community/stories/9001/upvote', {
    method: 'POST',
    token,
  });
  assert.equal(vote.status, 200);
  const sync = await request('/api/v1/sync', {
    method: 'POST',
    token,
    body: { baseRevision: 0, settings: { theme: 'dark' } },
  });
  assert.equal(sync.status, 200);

  const badConfirm = await request('/api/v1/me', {
    method: 'DELETE',
    token,
    body: { confirm: 'yes' },
  });
  assert.equal(badConfirm.status, 422);
  assert.ok(badConfirm.json.error.fields.confirm);

  const deleted = await request('/api/v1/me', {
    method: 'DELETE',
    token,
    body: { confirm: 'DELETE' },
  });
  assert.equal(deleted.status, 204);

  const meAfter = await request('/api/v1/me', { token });
  assert.equal(meAfter.status, 401);
  const loginAfter = await request('/api/v1/auth/login', {
    method: 'POST',
    body: { username, password: 'password1234' },
  });
  assert.equal(loginAfter.status, 401);
  const stories = await request('/api/v1/community/stories');
  const story9001 = stories.json.stories.find((entry) => entry.story.id === 9001);
  assert.ok(story9001);
  assert.equal(story9001.upvotes_count, 2);
});


test('owners can delete their own community stories', async () => {
  const noAuth = await request('/api/v1/community/stories/9002', { method: 'DELETE' });
  assert.equal(noAuth.status, 401);

  const demoDelete = await request('/api/v1/community/stories/9002', {
    method: 'DELETE',
    token: demoToken,
  });
  assert.equal(demoDelete.status, 403);
  assert.equal(demoDelete.json.error.code, 'forbidden');

  const missing = await request('/api/v1/community/stories/99999', {
    method: 'DELETE',
    token: learnerToken,
  });
  assert.equal(missing.status, 404);

  const ownDelete = await request('/api/v1/community/stories/9002', {
    method: 'DELETE',
    token: activeToken,
  });
  assert.equal(ownDelete.status, 200);
  assert.equal(ownDelete.json.deleted, true);
  assert.equal(ownDelete.json.story_id, 9002);

  const list = await request('/api/v1/community/stories');
  assert.equal(list.json.stories.some((entry) => entry.story.id === 9002), false);
  assert.equal(list.json.stories.some((entry) => entry.story.id === 9001), true);

  const again = await request('/api/v1/community/stories/9002', {
    method: 'DELETE',
    token: activeToken,
  });
  assert.equal(again.status, 404);

  const upvoteGone = await request('/api/v1/community/stories/9002/upvote', {
    method: 'POST',
    token: activeToken,
  });
  assert.equal(upvoteGone.status, 404);
});
