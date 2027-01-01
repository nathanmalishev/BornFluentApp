import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { startMockServer } from '../src/app.mjs';

let api;
let baseUrl;
let demoToken;

async function request(pathname, { method = 'GET', token, body, headers = {} } = {}) {
  const finalHeaders = { ...headers };
  if (token) finalHeaders.Authorization = `Bearer ${token}`;
  let finalBody = body;
  if (
    body !== undefined &&
    !(body instanceof FormData) &&
    typeof body !== 'string' &&
    !Buffer.isBuffer(body)
  ) {
    finalHeaders['Content-Type'] = finalHeaders['Content-Type'] || 'application/json';
    finalBody = JSON.stringify(body);
  }
  const response = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers: finalHeaders,
    body: finalBody,
  });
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

before(async () => {
  api = await startMockServer({ port: 0, host: '127.0.0.1', persist: false });
  baseUrl = api.url;
  const login = await request('/api/v1/auth/login', {
    method: 'POST',
    body: { username: 'demo', password: 'password1234' },
  });
  assert.equal(login.status, 200);
  demoToken = login.json.token;
});

after(async () => {
  if (api) await api.close();
});

test('language parameter: default zh, ru aliases, unknown 422 on all API routes', async () => {
  const zh = await request('/api/v1/catalog');
  assert.equal(zh.status, 200);
  assert.ok(zh.json.stories.length > 9, 'default must remain Chinese catalog');

  for (const alias of ['ru', 'ru-RU', 'Russian']) {
    const res = await request(`/api/v1/catalog?language=${encodeURIComponent(alias)}`);
    assert.equal(res.status, 200);
    assert.equal(res.json.stories.length, 9);
    assert.equal(res.json.stories[0].language, 'ru');
  }

  for (const pathname of [
    '/api/v1/catalog?language=xx',
    '/api/v1/dictionary?language=xx',
    '/api/v1/me?language=xx',
    '/api/v1/sync?language=xx',
    '/api/v1/community/stories?language=xx',
    '/api/v1/practice/config?language=xx',
    '/api/v1/auth/login?language=xx',
  ]) {
    const res = await request(pathname, {
      method: pathname.includes('/auth/login') ? 'POST' : 'GET',
      token: demoToken,
      body: pathname.includes('/auth/login') ? { username: 'demo', password: 'password1234' } : undefined,
    });
    assert.equal(res.status, 422, `${pathname} should reject unknown language`);
    assert.equal(res.json.error.code, 'validation_error');
    assert.deepEqual(res.json.error.fields.language, ['is not a supported language']);
  }

  const dup = await request('/api/v1/catalog?language=ru&language=zh');
  assert.equal(dup.status, 422);
  assert.deepEqual(dup.json.error.fields.language, ['is invalid']);
});

test('Russian catalog, dictionary, forms and metadata', async () => {
  const catalog = await request('/api/v1/catalog?language=ru');
  assert.equal(catalog.status, 200);
  assert.equal(catalog.json.stories.length, 9);
  const story = catalog.json.stories[0];
  assert.equal(story.id, 12);
  assert.equal(story.slug, 'ru3-1');
  assert.equal(story.titleZh, 'Ключ от новой жизни');
  assert.equal(story.titleEn, 'The Key to a New Life');
  assert.equal(story.coverKey, 'ru/seed/covers/ru3-1.svg');
  assert.equal(story.coverUrl, '/covers/ru/ru3-1.svg');
  assert.equal(story.chapters[0].id, 1201);
  assert.equal(story.chapters[0].sentences[0].id, 1201001);
  assert.equal(
    story.chapters[0].sentences[0].zhText,
    'Вчера вечером я шла домой по тихой улице и думала о своей жизни.',
  );
  assert.equal(
    story.chapters[0].sentences[0].pinyin,
    'Вчера́ ве́чером я шла домо́й по ти́хой у́лице и ду́мала о свое́й жи́зни.',
  );
  // Every bundled story must have a cover, playable audio and unique voices.
  assert.ok(catalog.json.stories.every((s) => s.coverUrl && s.coverKey));
  assert.ok(
    catalog.json.stories.every((s) =>
      (s.chapters || []).some(
        (c) => c.audioKey || (c.sentences || []).some((se) => se.audioKey),
      ),
    ),
  );
  for (const s of catalog.json.stories) {
    const cast = s.cast || {};
    const voices = cast.voices || {};
    const speakers = new Set(
      (s.chapters || []).flatMap((c) =>
        (c.sentences || []).map((se) => se.speaker || 'narrator'),
      ),
    );
    const assigned = [...speakers].map((speaker) => voices[speaker]);
    assert.ok(assigned.every(Boolean), `${s.slug} speaker missing voice`);
    assert.equal(new Set(assigned).size, assigned.length, `${s.slug} shares a voice`);
  }
  const levels = new Set(catalog.json.stories.map((s) => s.hskLevel));
  assert.deepEqual([...levels].sort(), [3, 4, 5, 6]);

  const dictionary = await request('/api/v1/dictionary?language=ru');
  assert.equal(dictionary.status, 200);
  assert.equal(dictionary.json.entries.length, 317);
  assert.equal(dictionary.json.entries[0].id, 1);
  assert.equal(dictionary.json.entries[0].simplified, 'я');
  assert.equal(dictionary.json.entries[0].pinyin, 'я́');
  const withAudio = dictionary.json.entries.filter((e) => e.audioKey);
  assert.equal(withAudio.length, 274);
  assert.ok(withAudio.every((e) => e.audioKey.startsWith('ru/seed/audio/words/')));

  const zhDictionary = await request('/api/v1/dictionary');
  assert.equal(zhDictionary.json.entries[0].simplified, '爱');
});

test('Russian media manifest and media namespace', async () => {
  const ruManifest = await request('/api/v1/media-manifest?language=ru');
  assert.equal(ruManifest.status, 200);
  assert.equal(ruManifest.json.keys.length, 992);
  assert.ok(ruManifest.json.keys.every((k) => k.key.startsWith('ru/seed/')));
  const coverKey = ruManifest.json.keys.find((k) => k.key === 'ru/seed/covers/ru1-4.svg');
  assert.ok(coverKey);
  assert.match(ruManifest.json.version, /^[0-9a-f]{16}$/);

  const zhManifest = await request('/api/v1/media-manifest');
  assert.ok(zhManifest.json.keys.every((k) => k.key.startsWith('seed/')));

  const ruCover = await request('/api/v1/media/ru/seed/covers/ru1-4.svg');
  assert.equal(ruCover.status, 200);
  assert.match(ruCover.headers.get('content-type'), /image\/svg/);

  const ruAudio = await request('/api/v1/media/ru/seed/audio/words/62653ddfeb4d3a53320e2709.mp3');
  assert.equal(ruAudio.status, 200);
});

test('Russian community levels and language filtering', async () => {
  const ruLevels = await request('/api/v1/community/levels?language=ru');
  assert.equal(ruLevels.status, 200);
  assert.equal(ruLevels.json.levels.length, 6);
  assert.deepEqual(
    ruLevels.json.levels.map((l) => l.level),
    [1, 2, 3, 4, 5, 6],
  );

  const zhLevels = await request('/api/v1/community/levels');
  assert.equal(zhLevels.json.levels.length, 9);

  const ruStories = await request('/api/v1/community/stories?language=ru');
  assert.ok(ruStories.json.stories.length > 0);
  assert.ok(ruStories.json.stories.every((entry) => entry.story.language === 'ru'));

  const zhStories = await request('/api/v1/community/stories');
  assert.ok(zhStories.json.stories.every((entry) => entry.story.language !== 'ru'));
});

test('Russian custom options, word-list validation, requests and level bounds', async () => {
  const options = await request('/api/v1/custom/options?language=ru', { token: demoToken });
  assert.equal(options.status, 200);
  assert.deepEqual(
    options.json.voices.map((v) => v.id),
    ['ru-RU-SvetlanaNeural', 'ru-RU-DariyaNeural', 'ru-RU-DmitryNeural'],
  );

  const validate = await request('/api/v1/custom/word-list/validate?language=ru', {
    method: 'POST',
    token: demoToken,
    body: { text: 'мама, по-русски, незнакомое' },
  });
  assert.equal(validate.status, 200);
  assert.ok(validate.json.recognized.includes('мама'));
  assert.ok(validate.json.recognized.includes('по-русски'));
  assert.ok(validate.json.unrecognized.includes('незнакомое'));
  assert.ok(validate.json.hsk_level_hint.words.every((w) => w.level <= 6));

  const badLevel = await request('/api/v1/custom/requests?language=ru', {
    method: 'POST',
    token: demoToken,
    body: { kind: 'prompt', prompt: 'A story', hsk_level: 7, max_story_tokens: 30 },
  });
  assert.equal(badLevel.status, 422);
  assert.ok(badLevel.json.error.fields.hsk_level);

  const created = await request('/api/v1/custom/requests?language=ru', {
    method: 'POST',
    token: demoToken,
    body: {
      kind: 'prompt',
      prompt: 'A story in Moscow',
      hsk_level: 1,
      max_story_tokens: 30,
    },
  });
  assert.equal(created.status, 201);
  assert.equal(created.json.request.voice, 'ru-RU-SvetlanaNeural');
  assert.equal(created.json.request.hskLevel, 1);
  assert.equal(created.json.request.language, undefined);

  const ruList = await request('/api/v1/custom/requests?language=ru', { token: demoToken });
  assert.ok(ruList.json.requests.some((r) => r.id === created.json.request.id));
  const zhList = await request('/api/v1/custom/requests', { token: demoToken });
  assert.ok(!zhList.json.requests.some((r) => r.id === created.json.request.id));
});

test('Russian listening grade/misses and practice gating', async () => {
  const ruWrong = await request('/api/v1/listening/grade?language=ru', {
    method: 'POST',
    token: demoToken,
    body: { sentence_id: 1201001, answer: 'wrong answer' },
  });
  assert.equal(ruWrong.status, 200);
  assert.equal(ruWrong.json.passed, false);

  const ruMisses = await request('/api/v1/listening/misses?language=ru', { token: demoToken });
  assert.deepEqual(Object.keys(ruMisses.json.missed_counts), ['1', '2', '3', '4', '5', '6']);
  assert.ok(ruMisses.json.focus_sentence_ids.includes(1201001));

  const zhMisses = await request('/api/v1/listening/misses', { token: demoToken });
  assert.equal(Object.keys(zhMisses.json.missed_counts).length, 9);
  assert.ok(!zhMisses.json.focus_sentence_ids.includes(1201001));

  const ruExact = await request('/api/v1/listening/grade?language=ru', {
    method: 'POST',
    token: demoToken,
    body: {
      sentence_id: 1201001,
      answer: 'Вчера вечером я шла домой по тихой улице и думала о своей жизни.',
    },
  });
  assert.equal(ruExact.json.score, 100);
  assert.equal(ruExact.json.passed, true);

  const config = await request('/api/v1/practice/config?language=ru');
  assert.deepEqual(config.json, { enabled: false });

  const form = new FormData();
  form.append('kind', 'word');
  form.append('target_id', '1');
  form.append('audio', new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' }), 'a.webm');
  const assess = await request('/api/v1/practice/assess?language=ru', {
    method: 'POST',
    token: demoToken,
    body: form,
  });
  assert.equal(assess.status, 503);
  assert.equal(assess.json.error.code, 'assessment_unavailable');
});

test('Russian sync state is language-scoped while revision/settings/tags stay shared', async () => {
  const ruBefore = await request('/api/v1/sync?language=ru', { token: demoToken });
  assert.equal(ruBefore.status, 200);
  assert.equal(ruBefore.json.wordProgress.length, 0);
  assert.equal(ruBefore.json.storyProgress.length, 0);

  const zhBefore = await request('/api/v1/sync', { token: demoToken });
  assert.equal(zhBefore.json.wordProgress.length, 6);

  const row = {
    dictionaryEntryId: 777,
    status: 'known',
    dueAt: null,
    intervalDays: 1,
    easeFactor: 2.5,
    reps: 1,
    lapses: 0,
    knownStreak: 1,
    lastReviewedAt: null,
    categoryId: null,
    referenceSentenceId: null,
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
  const postRu = await request('/api/v1/sync?language=ru', {
    method: 'POST',
    token: demoToken,
    body: {
      wordProgress: [row],
      storyProgress: [
        {
          storyId: 12,
          chapterId: 1201,
          sentenceId: 1201001,
          percentComplete: 50,
          completedAt: null,
          lastReadAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      categories: [{ id: 1, name: 'Shared', createdAt: '2026-01-01T00:00:00.000Z' }],
    },
  });
  assert.equal(postRu.status, 200);
  assert.equal(postRu.json.serverState.wordProgress.length, 1);
  assert.equal(postRu.json.serverState.wordProgress[0].dictionaryEntryId, 777);
  assert.deepEqual(postRu.json.serverState.wordProgress[0].tagIds, []);
  assert.equal(postRu.json.serverState.wordProgress[0].categoryId, null);
  assert.equal(postRu.json.serverState.tags.length, 1);
  assert.equal(postRu.json.serverState.tags[0].name, 'Shared');
  assert.deepEqual(postRu.json.serverState.categories, postRu.json.serverState.tags);

  const zhAfter = await request('/api/v1/sync', { token: demoToken });
  assert.equal(zhAfter.json.revision, postRu.json.revision);
  assert.ok(!zhAfter.json.wordProgress.some((r) => r.dictionaryEntryId === 777));
  assert.ok(zhAfter.json.wordProgress.length === 6);
  assert.equal(zhAfter.json.tags.length, 1, 'tags are shared');
  assert.deepEqual(zhAfter.json.categories, zhAfter.json.tags);

  const zhPost = await request('/api/v1/sync', {
    method: 'POST',
    token: demoToken,
    body: { wordProgress: [{ ...row, dictionaryEntryId: 888 }] },
  });
  assert.equal(zhPost.status, 200);
  const ruAfter = await request('/api/v1/sync?language=ru', { token: demoToken });
  assert.ok(ruAfter.json.wordProgress.some((r) => r.dictionaryEntryId === 777));
  assert.ok(!ruAfter.json.wordProgress.some((r) => r.dictionaryEntryId === 888));
});
