import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';

import { startMockServer } from '../src/app.mjs';

let api;
let baseUrl;
let demoToken;
const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');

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

test('language parameter: Spanish aliases, default zh, unknown and duplicate 422', async () => {
  const zh = await request('/api/v1/catalog');
  assert.equal(zh.status, 200);
  assert.ok(zh.json.stories.length > 37, 'default must remain Chinese catalog');

  for (const alias of ['es', 'es-ES', 'Spanish', 'espanol', 'español', 'castellano']) {
    const res = await request(`/api/v1/catalog?language=${encodeURIComponent(alias)}`);
    assert.equal(res.status, 200, `${alias} should be accepted`);
    assert.equal(res.json.stories.length, 37);
    assert.ok(res.json.stories.every((story) => story.language === 'es'));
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

  const dup = await request('/api/v1/catalog?language=es&language=zh');
  assert.equal(dup.status, 422);
  assert.deepEqual(dup.json.error.fields.language, ['is invalid']);
});

test('Spanish catalog, dictionary and CEFR metadata', async () => {
  const catalog = await request('/api/v1/catalog?language=es');
  assert.equal(catalog.status, 200);
  assert.equal(catalog.json.stories.length, 37);
  assert.deepEqual(
    catalog.json.stories.map((story) => story.id),
    Array.from({ length: 37 }, (_, index) => index + 1),
  );
  const story = catalog.json.stories[0];
  assert.equal(story.id, 1);
  assert.equal(story.slug, 'es1-1');
  assert.equal(story.language, 'es');
  assert.equal(story.hskLevel, 1);
  assert.equal(story.titleZh, 'Mi familia');
  assert.equal(story.titleEn, 'My Family');
  assert.equal(story.coverKey, 'es/seed/covers/es1-1.svg');
  assert.equal(story.coverUrl, '/covers/es/es1-1.svg');
  assert.equal(story.chapters[0].id, 101);
  assert.equal(story.chapters[0].sentences[0].id, 101001);
  assert.equal(story.chapters[0].sentences[0].zhText, 'Soy una mujer y vivo en una casa pequeña.');
  assert.equal(
    story.chapters[0].sentences[0].pinyin,
    'Soy úna mujér y vívo en úna cása pequéña.',
  );
  assert.equal(story.chapters[0].sentences[0].enText, 'I am a woman and I live in a small house.');

  const levels = [...new Set(catalog.json.stories.map((item) => item.hskLevel))].sort();
  assert.deepEqual(levels, [1, 2, 3, 4, 5, 6]);
  assert.ok(
    catalog.json.stories.every((item) => item.coverUrl && item.coverKey?.startsWith('es/seed/')),
  );
  assert.ok(
    catalog.json.stories.every((item) =>
      (item.chapters || []).some(
        (chapter) => chapter.audioKey || (chapter.sentences || []).some((sentence) => sentence.audioKey),
      ),
    ),
  );

  const dictionary = await request('/api/v1/dictionary?language=es');
  assert.equal(dictionary.status, 200);
  assert.equal(dictionary.json.entries.length, 549);
  assert.equal(dictionary.json.entries[0].id, 1);
  assert.equal(dictionary.json.entries[0].simplified, 'de');
  assert.equal(dictionary.json.entries[0].hskLevel, 1);
  const hola = dictionary.json.entries.find((entry) => entry.simplified === 'hola');
  assert.ok(hola);
  assert.equal(hola.pinyin, 'hóla');
  assert.match(hola.audioKey, /^es\/seed\/audio\/words\//);
  assert.ok(dictionary.json.entries.every((entry) => entry.audioKey?.startsWith('es/seed/audio/words/')));
  assert.ok(dictionary.json.entries.every((entry) => entry.hskLevel >= 1 && entry.hskLevel <= 6));
  assert.ok(!dictionary.json.entries.some((entry) => entry.simplified === '你'));

  const zhDictionary = await request('/api/v1/dictionary');
  assert.equal(zhDictionary.json.entries[0].simplified, '爱');
});

test('Spanish media manifest and media namespace', async () => {
  const esManifest = await request('/api/v1/media-manifest?language=es');
  assert.equal(esManifest.status, 200);
  assert.equal(esManifest.json.keys.length, 2212);
  assert.ok(esManifest.json.keys.every((item) => item.key.startsWith('es/seed/')));
  assert.match(esManifest.json.version, /^[0-9a-f]{16}$/);
  const coverKey = esManifest.json.keys.find((item) => item.key === 'es/seed/covers/es1-1.svg');
  assert.ok(coverKey);
  const wordKey = esManifest.json.keys.find(
    (item) => item.key === 'es/seed/audio/words/6cc3b626b89103cfd9047f73.mp3',
  );
  assert.ok(wordKey);

  const zhManifest = await request('/api/v1/media-manifest');
  assert.ok(zhManifest.json.keys.every((item) => item.key.startsWith('seed/')));

  const cover = await request('/api/v1/media/es/seed/covers/es1-1.svg');
  assert.equal(cover.status, 200);
  assert.match(cover.headers.get('content-type'), /image\/svg/);
  assert.ok(cover.text.includes('<svg'));

  const wordClip = await fetch(`${baseUrl}/api/v1/media/es/seed/audio/words/6cc3b626b89103cfd9047f73.mp3`);
  assert.equal(wordClip.status, 200);
  assert.equal(wordClip.headers.get('content-type'), 'audio/mpeg');
  const clipBytes = Buffer.from(await wordClip.arrayBuffer());
  const diskBytes = fs.readFileSync(
    path.join(repoRoot, 'content/es/seed/audio/words/6cc3b626b89103cfd9047f73.mp3'),
  );
  assert.equal(clipBytes.length, diskBytes.length);
  assert.ok(clipBytes.equals(diskBytes));

  const missingPrefix = await request('/api/v1/media/fr/seed/covers/es1-1.svg');
  assert.equal(missingPrefix.status, 404);
});

test('Spanish community levels and language filtering', async () => {
  const esLevels = await request('/api/v1/community/levels?language=es');
  assert.equal(esLevels.status, 200);
  assert.equal(esLevels.json.levels.length, 6);
  assert.deepEqual(
    esLevels.json.levels.map((item) => item.level),
    [1, 2, 3, 4, 5, 6],
  );
  assert.equal(esLevels.json.levels.reduce((sum, item) => sum + item.count, 0), 2);
  assert.equal(esLevels.json.levels.find((item) => item.level === 1).count, 2);

  const zhLevels = await request('/api/v1/community/levels');
  assert.equal(zhLevels.json.levels.length, 9);

  const esStories = await request('/api/v1/community/stories?language=es');
  assert.equal(esStories.status, 200);
  assert.equal(esStories.json.stories.length, 2);
  assert.ok(esStories.json.stories.every((entry) => entry.story.language === 'es'));
  assert.deepEqual(
    esStories.json.stories.map((entry) => entry.story.id),
    [9201, 9202],
  );

  const esLevelOne = await request('/api/v1/community/stories?language=es&level=1');
  assert.equal(esLevelOne.json.stories.length, 2);
  const esLevelTwo = await request('/api/v1/community/stories?language=es&level=2');
  assert.equal(esLevelTwo.json.stories.length, 0);

  const zhStories = await request('/api/v1/community/stories');
  assert.ok(zhStories.json.stories.every((entry) => entry.story.language !== 'es'));

  const upvote = await request('/api/v1/community/stories/9201/upvote?language=es', {
    method: 'POST',
    token: demoToken,
  });
  assert.equal(upvote.status, 200);
  assert.equal(upvote.json.upvoted, true);
  const likedEs = await request('/api/v1/community/liked?language=es', { token: demoToken });
  assert.ok(likedEs.json.stories.some((entry) => entry.story.id === 9201));
  const likedZh = await request('/api/v1/community/liked', { token: demoToken });
  assert.ok(!likedZh.json.stories.some((entry) => entry.story.id === 9201));
  await request('/api/v1/community/stories/9201/upvote?language=es', {
    method: 'POST',
    token: demoToken,
  });

  const report = await request('/api/v1/community/stories/9201/report?language=es', {
    method: 'POST',
    token: demoToken,
    body: { reason: 'spam' },
  });
  assert.equal(report.status, 201);

  const block = await request('/api/v1/community/users/demo_writer/block?language=es', {
    method: 'POST',
    token: demoToken,
  });
  assert.equal(block.status, 200);
  const blocked = await request('/api/v1/community/stories?language=es', { token: demoToken });
  assert.ok(!blocked.json.stories.some((entry) => entry.story.id === 9201));
  const unblock = await request('/api/v1/community/users/demo_writer/block?language=es', {
    method: 'DELETE',
    token: demoToken,
  });
  assert.equal(unblock.status, 200);
  const restored = await request('/api/v1/community/stories?language=es', { token: demoToken });
  assert.equal(restored.json.stories.length, 2);
});

test('Spanish custom options, word-list validation and requests', async () => {
  const options = await request('/api/v1/custom/options?language=es', { token: demoToken });
  assert.equal(options.status, 200);
  assert.deepEqual(
    options.json.voices,
    [
      { id: 'es-ES-ElviraNeural', label: 'Elvira · warm female' },
      { id: 'es-ES-XimenaNeural', label: 'Ximena · clear female' },
      { id: 'es-ES-AlvaroNeural', label: 'Álvaro · friendly male' },
    ],
  );

  const validate = await request('/api/v1/custom/word-list/validate?language=es', {
    method: 'POST',
    token: demoToken,
    body: {
      text: '¿hola?, «casas», "corazón", niños, xyz, 你好, привет',
      hsk_level: 'A1',
    },
  });
  assert.equal(validate.status, 200);
  assert.deepEqual(validate.json.recognized, ['hola', 'casas', 'corazón', 'niños']);
  assert.deepEqual(validate.json.unrecognized, ['xyz', '你好', 'привет']);
  assert.equal(validate.json.hsk_level_hint.suggested, 2);
  assert.deepEqual(validate.json.hsk_level_hint.words, [
    { word: 'hola', level: 1 },
    { word: 'casas', level: 1 },
    { word: 'corazón', level: 2 },
    { word: 'niños', level: 1 },
  ]);
  assert.equal(validate.json.hsk_level_hint.selected_level, 1);
  assert.equal(validate.json.hsk_level_hint.suggested_level, 2);
  assert.deepEqual(validate.json.hsk_level_hint.above_words, ['corazón']);
  assert.equal(validate.json.hsk_level_hint.above_count, 1);
  assert.deepEqual(Object.keys(validate.json.hsk_level_hint).sort(), [
    'above_count',
    'above_words',
    'selected_level',
    'suggested',
    'suggested_level',
    'words',
  ]);
  assert.ok(!('message' in validate.json.hsk_level_hint));
  assert.ok(validate.json.hsk_level_hint.words.every((word) => word.level <= 6));

  const camelAlias = await request('/api/v1/custom/word-list/validate?language=es', {
    method: 'POST',
    token: demoToken,
    body: { text: 'hola corazón', selectedLevel: 'A1' },
  });
  assert.equal(camelAlias.status, 200);
  assert.equal(camelAlias.json.hsk_level_hint.selected_level, 1);
  assert.equal(camelAlias.json.hsk_level_hint.suggested, 2);
  assert.deepEqual(camelAlias.json.hsk_level_hint.above_words, ['corazón']);

  const nullFallback = await request('/api/v1/custom/word-list/validate?language=es', {
    method: 'POST',
    token: demoToken,
    body: { text: 'hola', hsk_level: null, selected_level: 1 },
  });
  assert.equal(nullFallback.status, 200);
  assert.equal(nullFallback.json.hsk_level_hint.selected_level, 1);
  assert.equal(nullFallback.json.hsk_level_hint.above_count, 0);

  const headwords = await request('/api/v1/custom/word-list/validate?language=es', {
    method: 'POST',
    token: demoToken,
    body: { text: 'pasado camino encuentro cambio', hsk_level: 'A1' },
  });
  assert.equal(headwords.status, 200);
  assert.deepEqual(headwords.json.hsk_level_hint.words, [
    { word: 'pasado', level: 3 },
    { word: 'camino', level: 2 },
    { word: 'encuentro', level: 3 },
    { word: 'cambio', level: 3 },
  ]);
  assert.equal(headwords.json.hsk_level_hint.suggested, 3);
  assert.equal(headwords.json.hsk_level_hint.suggested_level, 3);
  assert.equal(headwords.json.hsk_level_hint.above_count, 4);

  const hyphenated = await request('/api/v1/custom/word-list/validate?language=es', {
    method: 'POST',
    token: demoToken,
    body: { text: "hola, casa-que, niño's" },
  });
  assert.equal(hyphenated.status, 200);
  assert.deepEqual(hyphenated.json.recognized, ['hola', 'casa', 'que', 'niño']);
  assert.deepEqual(hyphenated.json.unrecognized, ['s']);

  const blank = await request('/api/v1/custom/word-list/validate?language=es', {
    method: 'POST',
    token: demoToken,
    body: { text: '   ' },
  });
  assert.deepEqual(blank.json, {
    recognized: [],
    unrecognized: [],
    hsk_level_hint: null,
  });

  const nonLatin = await request('/api/v1/custom/word-list/validate?language=es', {
    method: 'POST',
    token: demoToken,
    body: { text: '你好 привет' },
  });
  assert.deepEqual(nonLatin.json.recognized, []);
  assert.deepEqual(nonLatin.json.unrecognized, ['你好', 'привет']);
  assert.deepEqual(nonLatin.json.hsk_level_hint, { suggested: null, words: [] });

  const badLevel = await request('/api/v1/custom/requests?language=es', {
    method: 'POST',
    token: demoToken,
    body: {
      kind: 'prompt',
      prompt: 'Una historia',
      hsk_level: 7,
      max_story_tokens: 30,
    },
  });
  assert.equal(badLevel.status, 422);
  assert.deepEqual(badLevel.json.error.fields.hsk_level, ['is invalid']);

  const badLevelString = await request('/api/v1/custom/requests?language=es', {
    method: 'POST',
    token: demoToken,
    body: {
      kind: 'prompt',
      prompt: 'Una historia',
      hsk_level: '7',
      max_story_tokens: 30,
    },
  });
  assert.equal(badLevelString.status, 422);
  assert.deepEqual(badLevelString.json.error.fields.hsk_level, ['is invalid']);

  const badVoice = await request('/api/v1/custom/requests?language=es', {
    method: 'POST',
    token: demoToken,
    body: {
      kind: 'prompt',
      prompt: 'Una historia',
      hsk_level: 'A1',
      voice: 'zh-CN-XiaoxiaoNeural',
      max_story_tokens: 30,
    },
  });
  assert.equal(badVoice.status, 422);
  assert.ok(badVoice.json.error.fields.voice);

  const created = await request('/api/v1/custom/requests?language=es', {
    method: 'POST',
    token: demoToken,
    body: {
      kind: 'word_list',
      format: 'story',
      title: 'Mi casa',
      word_list_text: 'hola casas',
      hsk_level: 'A1',
      max_story_tokens: 30,
    },
  });
  assert.equal(created.status, 201);
  assert.equal(created.json.request.voice, 'es-ES-ElviraNeural');
  assert.equal(created.json.request.hskLevel, 1);
  assert.deepEqual(created.json.request.wordList, ['hola', 'casas']);
  assert.equal(created.json.request.creditsCharged, 30);
  assert.equal(created.json.request.language, undefined);

  const missingLevel = await request('/api/v1/custom/requests?language=es', {
    method: 'POST',
    token: demoToken,
    body: {
      kind: 'prompt',
      format: 'story',
      prompt: 'Una historia en Madrid',
      max_story_tokens: 30,
    },
  });
  assert.equal(missingLevel.status, 422);
  assert.ok(Array.isArray(missingLevel.json.error.fields.hsk_level));
  assert.equal(missingLevel.json.error.fields.hsk_level.length, 1);

  const explicitNumeric = await request('/api/v1/custom/requests?language=es', {
    method: 'POST',
    token: demoToken,
    body: {
      kind: 'prompt',
      format: 'story',
      prompt: 'Una historia en Madrid',
      hsk_level: 1,
      max_story_tokens: 30,
    },
  });
  assert.equal(explicitNumeric.status, 201);
  assert.equal(explicitNumeric.json.request.hskLevel, 1);
  assert.equal(explicitNumeric.json.request.voice, 'es-ES-ElviraNeural');

  const esList = await request('/api/v1/custom/requests?language=es', { token: demoToken });
  assert.ok(esList.json.requests.some((item) => item.id === created.json.request.id));
  assert.ok(esList.json.requests.some((item) => item.id === explicitNumeric.json.request.id));
  assert.ok(esList.json.requests.every((item) => item.id !== 1));
  const zhList = await request('/api/v1/custom/requests', { token: demoToken });
  assert.ok(!zhList.json.requests.some((item) => item.id === created.json.request.id));
  const ruList = await request('/api/v1/custom/requests?language=ru', { token: demoToken });
  assert.ok(!ruList.json.requests.some((item) => item.id === created.json.request.id));
});

test('Spanish listening grade/misses and practice gating', async () => {
  const sentenceId = 101001;

  const wrong = await request('/api/v1/listening/grade?language=es', {
    method: 'POST',
    token: demoToken,
    body: { sentence_id: sentenceId, answer: 'Mañana llueve mucho.' },
  });
  assert.equal(wrong.status, 200);
  assert.equal(wrong.json.passed, false);
  assert.ok(wrong.json.score < 80);

  const misses = await request('/api/v1/listening/misses?language=es', { token: demoToken });
  assert.equal(misses.status, 200);
  assert.deepEqual(Object.keys(misses.json.missed_counts), ['1', '2', '3', '4', '5', '6']);
  assert.ok(misses.json.focus_sentence_ids.includes(sentenceId));

  const zhMisses = await request('/api/v1/listening/misses', { token: demoToken });
  assert.equal(Object.keys(zhMisses.json.missed_counts).length, 9);
  assert.ok(!zhMisses.json.focus_sentence_ids.includes(sentenceId));

  const exactAccentless = await request('/api/v1/listening/grade?language=es', {
    method: 'POST',
    token: demoToken,
    body: {
      sentence_id: sentenceId,
      answer: 'soy una mujer y vivo en una casa pequena',
    },
  });
  assert.equal(exactAccentless.status, 200);
  assert.equal(exactAccentless.json.score, 100);
  assert.equal(exactAccentless.json.passed, true);

  const exactTarget = await request('/api/v1/listening/grade?language=es', {
    method: 'POST',
    token: demoToken,
    body: {
      sentence_id: sentenceId,
      answer: 'Soy una mujer y vivo en una casa pequeña.',
    },
  });
  assert.equal(exactTarget.json.score, 100);
  assert.equal(exactTarget.json.passed, true);

  const englishExact = await request('/api/v1/listening/grade?language=es', {
    method: 'POST',
    token: demoToken,
    body: {
      sentence_id: sentenceId,
      answer: 'I am a woman and I live in a small house.',
    },
  });
  assert.equal(englishExact.json.score, 90);
  assert.notEqual(englishExact.json.score, 100);
  assert.equal(englishExact.json.passed, true);

  const englishKeywords = await request('/api/v1/listening/grade?language=es', {
    method: 'POST',
    token: demoToken,
    body: {
      sentence_id: sentenceId,
      answer: 'woman live small house',
    },
  });
  assert.equal(englishKeywords.json.score, 90);
  assert.equal(englishKeywords.json.passed, true);

  const partialSpanish = await request('/api/v1/listening/grade?language=es', {
    method: 'POST',
    token: demoToken,
    body: {
      sentence_id: sentenceId,
      answer: 'soy una mujer y vivo en una casa',
    },
  });
  assert.equal(partialSpanish.json.score, 80);
  assert.equal(partialSpanish.json.passed, true);

  const missesAfterPass = await request('/api/v1/listening/misses?language=es', { token: demoToken });
  assert.equal(missesAfterPass.json.missed_counts['1'], 0);
  assert.ok(!missesAfterPass.json.focus_sentence_ids.includes(sentenceId));

  const config = await request('/api/v1/practice/config?language=es');
  assert.deepEqual(config.json, { enabled: false });

  const badTargetForm = new FormData();
  badTargetForm.append('kind', 'word');
  badTargetForm.append('target_id', '999999');
  badTargetForm.append('audio', new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' }), 'a.webm');
  const badTarget = await request('/api/v1/practice/assess?language=es', {
    method: 'POST',
    token: demoToken,
    body: badTargetForm,
  });
  assert.equal(badTarget.status, 422);
  assert.deepEqual(badTarget.json.error.fields.target_id, ['does not exist']);

  const form = new FormData();
  form.append('kind', 'word');
  form.append('target_id', '55');
  form.append('audio', new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' }), 'a.webm');
  const assess = await request('/api/v1/practice/assess?language=es', {
    method: 'POST',
    token: demoToken,
    body: form,
  });
  assert.equal(assess.status, 503);
  assert.equal(assess.json.error.code, 'assessment_unavailable');
  assert.equal(assess.json.error.message, 'Speaking assessment is not configured.');
});

test('Spanish sync state is language-scoped while revision/settings/tags stay shared', async () => {
  const esBefore = await request('/api/v1/sync?language=es', { token: demoToken });
  assert.equal(esBefore.status, 200);
  assert.equal(esBefore.json.wordProgress.length, 0);
  assert.equal(esBefore.json.storyProgress.length, 0);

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
  const postEs = await request('/api/v1/sync?language=es', {
    method: 'POST',
    token: demoToken,
    body: {
      wordProgress: [row],
      storyProgress: [
        {
          storyId: 1,
          chapterId: 101,
          sentenceId: 101001,
          percentComplete: 50,
          completedAt: null,
          lastReadAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      categories: [{ id: 1, name: 'Shared', createdAt: '2026-01-01T00:00:00.000Z' }],
    },
  });
  assert.equal(postEs.status, 200);
  assert.equal(postEs.json.serverState.wordProgress.length, 1);
  assert.equal(postEs.json.serverState.wordProgress[0].dictionaryEntryId, 777);
  assert.deepEqual(postEs.json.serverState.wordProgress[0].tagIds, []);
  assert.equal(postEs.json.serverState.wordProgress[0].categoryId, null);
  assert.equal(postEs.json.serverState.tags.length, 1);
  assert.equal(postEs.json.serverState.tags[0].name, 'Shared');
  assert.deepEqual(postEs.json.serverState.categories, postEs.json.serverState.tags);

  const zhAfter = await request('/api/v1/sync', { token: demoToken });
  assert.equal(zhAfter.json.revision, postEs.json.revision);
  assert.equal(zhAfter.json.wordProgress.length, 6);
  assert.ok(!zhAfter.json.wordProgress.some((item) => item.dictionaryEntryId === 777));
  assert.equal(zhAfter.json.tags.length, 1, 'tags are shared');
  assert.deepEqual(zhAfter.json.categories, zhAfter.json.tags);

  const ruAfter = await request('/api/v1/sync?language=ru', { token: demoToken });
  assert.equal(ruAfter.json.wordProgress.length, 0);
  assert.ok(!ruAfter.json.wordProgress.some((item) => item.dictionaryEntryId === 777));
  assert.equal(ruAfter.json.tags.length, 1, 'tags are shared across languages');

  const zhPost = await request('/api/v1/sync', {
    method: 'POST',
    token: demoToken,
    body: { wordProgress: [{ ...row, dictionaryEntryId: 888 }] },
  });
  assert.equal(zhPost.status, 200);
  const esAfter = await request('/api/v1/sync?language=es', { token: demoToken });
  assert.ok(esAfter.json.wordProgress.some((item) => item.dictionaryEntryId === 777));
  assert.ok(!esAfter.json.wordProgress.some((item) => item.dictionaryEntryId === 888));
  const ruAfterZhPost = await request('/api/v1/sync?language=ru', { token: demoToken });
  assert.ok(!ruAfterZhPost.json.wordProgress.some((item) => item.dictionaryEntryId === 888));
});
