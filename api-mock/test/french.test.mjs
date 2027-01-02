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

test('language parameter: French aliases, default zh, unknown and duplicate 422', async () => {
  const zh = await request('/api/v1/catalog');
  assert.equal(zh.status, 200);
  assert.ok(zh.json.stories.length > 19, 'default must remain Chinese catalog');

  for (const alias of ['fr', 'fr-FR', 'French', 'francais', 'français']) {
    const res = await request(`/api/v1/catalog?language=${encodeURIComponent(alias)}`);
    assert.equal(res.status, 200, `${alias} should be accepted`);
    assert.equal(res.json.stories.length, 19);
    assert.ok(res.json.stories.every((story) => story.language === 'fr'));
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

  const dup = await request('/api/v1/catalog?language=fr&language=zh');
  assert.equal(dup.status, 422);
  assert.deepEqual(dup.json.error.fields.language, ['is invalid']);
});

test('French catalog, dictionary and CEFR metadata', async () => {
  const catalog = await request('/api/v1/catalog?language=fr');
  assert.equal(catalog.status, 200);
  assert.equal(catalog.json.stories.length, 19);
  assert.deepEqual(
    catalog.json.stories.map((story) => story.id),
    Array.from({ length: 19 }, (_, index) => index + 1),
  );
  const story = catalog.json.stories[0];
  assert.equal(story.id, 1);
  assert.equal(story.slug, 'fr1-1');
  assert.equal(story.language, 'fr');
  assert.equal(story.hskLevel, 1);
  assert.equal(story.titleZh, 'Ma famille');
  assert.equal(story.titleEn, 'My Family');
  assert.equal(story.coverKey, 'fr/seed/covers/fr1-1.svg');
  assert.equal(story.coverUrl, '/covers/fr/fr1-1.svg');
  assert.equal(story.chapters[0].id, 101);
  assert.equal(story.chapters[0].sentences[0].id, 101001);
  assert.equal(
    story.chapters[0].sentences[0].zhText,
    "J'habite dans une petite maison avec ma famille.",
  );
  assert.equal(
    story.chapters[0].sentences[0].pinyin,
    "J'habite dans une petite maison avec ma famille.",
  );
  assert.equal(
    story.chapters[0].sentences[0].enText,
    'I live in a small house with my family.',
  );

  const levels = [...new Set(catalog.json.stories.map((item) => item.hskLevel))].sort();
  assert.deepEqual(levels, [1, 2, 3, 4, 5, 6]);
  assert.ok(
    catalog.json.stories.every((item) => item.coverUrl && item.coverKey?.startsWith('fr/seed/')),
  );
  assert.ok(
    catalog.json.stories.every((item) =>
      (item.chapters || []).some(
        (chapter) => chapter.audioKey || (chapter.sentences || []).some((sentence) => sentence.audioKey),
      ),
    ),
  );

  const dictionary = await request('/api/v1/dictionary?language=fr');
  assert.equal(dictionary.status, 200);
  assert.equal(dictionary.json.entries.length, 520);
  assert.equal(dictionary.json.entries[0].id, 1);
  assert.equal(dictionary.json.entries[0].simplified, 'de');
  assert.equal(dictionary.json.entries[0].hskLevel, 1);
  const bonjour = dictionary.json.entries.find((entry) => entry.simplified === 'bonjour');
  assert.ok(bonjour);
  assert.equal(bonjour.pinyin, 'bonjour');
  assert.match(bonjour.audioKey, /^fr\/seed\/audio\/words\//);
  assert.ok(dictionary.json.entries.every((entry) => entry.audioKey?.startsWith('fr/seed/audio/words/')));
  assert.ok(dictionary.json.entries.every((entry) => entry.hskLevel >= 1 && entry.hskLevel <= 6));
  assert.ok(!dictionary.json.entries.some((entry) => entry.simplified === '你'));

  const zhDictionary = await request('/api/v1/dictionary');
  assert.equal(zhDictionary.json.entries[0].simplified, '爱');
});

test('French media manifest and media namespace', async () => {
  const frManifest = await request('/api/v1/media-manifest?language=fr');
  assert.equal(frManifest.status, 200);
  assert.equal(frManifest.json.keys.length, 1535);
  assert.ok(frManifest.json.keys.every((item) => item.key.startsWith('fr/seed/')));
  assert.match(frManifest.json.version, /^[0-9a-f]{16}$/);
  const coverKey = frManifest.json.keys.find((item) => item.key === 'fr/seed/covers/fr1-1.svg');
  assert.ok(coverKey);
  const wordKey = frManifest.json.keys.find(
    (item) => item.key === 'fr/seed/audio/words/51b36511aec612d7ea650aee.mp3',
  );
  assert.ok(wordKey);

  const zhManifest = await request('/api/v1/media-manifest');
  assert.ok(zhManifest.json.keys.every((item) => item.key.startsWith('seed/')));

  const cover = await request('/api/v1/media/fr/seed/covers/fr1-1.svg');
  assert.equal(cover.status, 200);
  assert.match(cover.headers.get('content-type'), /image\/svg/);
  assert.ok(cover.text.includes('<svg'));

  const wordClip = await fetch(`${baseUrl}/api/v1/media/fr/seed/audio/words/51b36511aec612d7ea650aee.mp3`);
  assert.equal(wordClip.status, 200);
  assert.equal(wordClip.headers.get('content-type'), 'audio/mpeg');
  const clipBytes = Buffer.from(await wordClip.arrayBuffer());
  const diskBytes = fs.readFileSync(
    path.join(repoRoot, 'content/fr/seed/audio/words/51b36511aec612d7ea650aee.mp3'),
  );
  assert.equal(clipBytes.length, diskBytes.length);
  assert.ok(clipBytes.equals(diskBytes));

  const missingPrefix = await request('/api/v1/media/fr/seed/covers/fr99-99.svg');
  assert.equal(missingPrefix.status, 404);
});

test('French community levels and language filtering', async () => {
  const frLevels = await request('/api/v1/community/levels?language=fr');
  assert.equal(frLevels.status, 200);
  assert.equal(frLevels.json.levels.length, 6);
  assert.deepEqual(
    frLevels.json.levels.map((item) => item.level),
    [1, 2, 3, 4, 5, 6],
  );
  assert.equal(frLevels.json.levels.reduce((sum, item) => sum + item.count, 0), 2);
  assert.equal(frLevels.json.levels.find((item) => item.level === 1).count, 2);

  const frStories = await request('/api/v1/community/stories?language=fr');
  assert.equal(frStories.status, 200);
  assert.equal(frStories.json.stories.length, 2);
  assert.ok(frStories.json.stories.every((entry) => entry.story.language === 'fr'));
  assert.deepEqual(
    frStories.json.stories.map((entry) => entry.story.id),
    [9301, 9302],
  );

  const frLevelOne = await request('/api/v1/community/stories?language=fr&level=1');
  assert.equal(frLevelOne.json.stories.length, 2);
  const frLevelTwo = await request('/api/v1/community/stories?language=fr&level=2');
  assert.equal(frLevelTwo.json.stories.length, 0);

  const upvote = await request('/api/v1/community/stories/9301/upvote?language=fr', {
    method: 'POST',
    token: demoToken,
  });
  assert.equal(upvote.status, 200);
  assert.equal(upvote.json.upvoted, true);
  const likedFr = await request('/api/v1/community/liked?language=fr', { token: demoToken });
  assert.ok(likedFr.json.stories.some((entry) => entry.story.id === 9301));
  const likedZh = await request('/api/v1/community/liked', { token: demoToken });
  assert.ok(!likedZh.json.stories.some((entry) => entry.story.id === 9301));
  await request('/api/v1/community/stories/9301/upvote?language=fr', {
    method: 'POST',
    token: demoToken,
  });

  const report = await request('/api/v1/community/stories/9301/report?language=fr', {
    method: 'POST',
    token: demoToken,
    body: { reason: 'spam' },
  });
  assert.equal(report.status, 201);

  const block = await request('/api/v1/community/users/demo_writer/block?language=fr', {
    method: 'POST',
    token: demoToken,
  });
  assert.equal(block.status, 200);
  const blocked = await request('/api/v1/community/stories?language=fr', { token: demoToken });
  assert.ok(!blocked.json.stories.some((entry) => entry.story.id === 9301));
  const unblock = await request('/api/v1/community/users/demo_writer/block?language=fr', {
    method: 'DELETE',
    token: demoToken,
  });
  assert.equal(unblock.status, 200);
  const restored = await request('/api/v1/community/stories?language=fr', { token: demoToken });
  assert.equal(restored.json.stories.length, 2);
});

test('French custom options, word-list validation and requests', async () => {
  const options = await request('/api/v1/custom/options?language=fr', { token: demoToken });
  assert.equal(options.status, 200);
  assert.deepEqual(options.json.voices, [
    { id: 'fr-FR-DeniseNeural', label: 'Denise · warm female' },
    { id: 'fr-FR-EloiseNeural', label: 'Eloise · clear female' },
    { id: 'fr-FR-HenriNeural', label: 'Henri · friendly male' },
  ]);

  const validate = await request('/api/v1/custom/word-list/validate?language=fr', {
    method: 'POST',
    token: demoToken,
    body: {
      text: '«bonjour», école, passer, 你好 привет',
      hsk_level: 'A1',
    },
  });
  assert.equal(validate.status, 200);
  assert.deepEqual(validate.json.recognized, ['bonjour', 'école', 'passer']);
  assert.deepEqual(validate.json.unrecognized, ['你好', 'привет']);
  assert.equal(validate.json.hsk_level_hint.suggested, 2);
  assert.deepEqual(validate.json.hsk_level_hint.words, [
    { word: 'bonjour', level: 1 },
    { word: 'école', level: 1 },
    { word: 'passer', level: 2 },
  ]);
  assert.equal(validate.json.hsk_level_hint.selected_level, 1);
  assert.equal(validate.json.hsk_level_hint.suggested_level, 2);
  assert.deepEqual(validate.json.hsk_level_hint.above_words, ['passer']);
  assert.equal(validate.json.hsk_level_hint.above_count, 1);
  assert.ok(!('message' in validate.json.hsk_level_hint));

  const forms = await request('/api/v1/custom/word-list/validate?language=fr', {
    method: 'POST',
    token: demoToken,
    body: { text: 'Habite, ÉCOLE, passer', hsk_level: 'A1' },
  });
  assert.equal(forms.status, 200);
  assert.deepEqual(forms.json.recognized, ['Habite', 'ÉCOLE', 'passer']);
  assert.deepEqual(forms.json.hsk_level_hint.above_words, ['passer']);

  const camelAlias = await request('/api/v1/custom/word-list/validate?language=fr', {
    method: 'POST',
    token: demoToken,
    body: { text: 'bonjour passer', selectedLevel: 'A1' },
  });
  assert.equal(camelAlias.status, 200);
  assert.equal(camelAlias.json.hsk_level_hint.selected_level, 1);
  assert.equal(camelAlias.json.hsk_level_hint.suggested, 2);
  assert.deepEqual(camelAlias.json.hsk_level_hint.above_words, ['passer']);

  const blank = await request('/api/v1/custom/word-list/validate?language=fr', {
    method: 'POST',
    token: demoToken,
    body: { text: '   ' },
  });
  assert.deepEqual(blank.json, {
    recognized: [],
    unrecognized: [],
    hsk_level_hint: null,
  });

  const emptyWords = await request('/api/v1/custom/requests?language=fr', {
    method: 'POST',
    token: demoToken,
    body: {
      kind: 'word_list',
      format: 'story',
      word_list_text: 'xyz 你好',
      hsk_level: 'A1',
      max_story_tokens: 30,
    },
  });
  assert.equal(emptyWords.status, 422);
  assert.deepEqual(emptyWords.json.error.fields.word_list, ['add at least one French word']);

  const badLevel = await request('/api/v1/custom/requests?language=fr', {
    method: 'POST',
    token: demoToken,
    body: {
      kind: 'prompt',
      prompt: 'Une histoire',
      hsk_level: 7,
      max_story_tokens: 30,
    },
  });
  assert.equal(badLevel.status, 422);
  assert.deepEqual(badLevel.json.error.fields.hsk_level, ['is invalid']);

  const badVoice = await request('/api/v1/custom/requests?language=fr', {
    method: 'POST',
    token: demoToken,
    body: {
      kind: 'prompt',
      prompt: 'Une histoire',
      hsk_level: 'A1',
      voice: 'zh-CN-XiaoxiaoNeural',
      max_story_tokens: 30,
    },
  });
  assert.equal(badVoice.status, 422);
  assert.ok(badVoice.json.error.fields.voice);

  const created = await request('/api/v1/custom/requests?language=fr', {
    method: 'POST',
    token: demoToken,
    body: {
      kind: 'word_list',
      format: 'story',
      title: "Bonjour l'école",
      word_list_text: 'bonjour école',
      hsk_level: 'A1',
      max_story_tokens: 30,
    },
  });
  assert.equal(created.status, 201);
  assert.equal(created.json.request.voice, 'fr-FR-DeniseNeural');
  assert.equal(created.json.request.hskLevel, 1);
  assert.deepEqual(created.json.request.wordList, ['bonjour', 'école']);
  assert.equal(created.json.request.creditsCharged, 30);
  assert.equal(created.json.request.language, undefined);

  const missingLevel = await request('/api/v1/custom/requests?language=fr', {
    method: 'POST',
    token: demoToken,
    body: {
      kind: 'prompt',
      format: 'story',
      prompt: 'Une histoire à Paris',
      max_story_tokens: 30,
    },
  });
  assert.equal(missingLevel.status, 422);
  assert.equal(missingLevel.json.error.fields.hsk_level.length, 1);

  const frList = await request('/api/v1/custom/requests?language=fr', { token: demoToken });
  assert.ok(frList.json.requests.some((item) => item.id === created.json.request.id));
  assert.ok(frList.json.requests.every((item) => item.id !== 1));
  const esList = await request('/api/v1/custom/requests?language=es', { token: demoToken });
  assert.ok(!esList.json.requests.some((item) => item.id === created.json.request.id));
});

test('French listening grade/misses and practice gating', async () => {
  const sentenceId = 101001;

  const wrong = await request('/api/v1/listening/grade?language=fr', {
    method: 'POST',
    token: demoToken,
    body: { sentence_id: sentenceId, answer: 'Le chat dort.' },
  });
  assert.equal(wrong.status, 200);
  assert.equal(wrong.json.passed, false);
  assert.ok(wrong.json.score < 80);

  const misses = await request('/api/v1/listening/misses?language=fr', { token: demoToken });
  assert.equal(misses.status, 200);
  assert.deepEqual(Object.keys(misses.json.missed_counts), ['1', '2', '3', '4', '5', '6']);
  assert.ok(misses.json.focus_sentence_ids.includes(sentenceId));

  const exact = await request('/api/v1/listening/grade?language=fr', {
    method: 'POST',
    token: demoToken,
    body: {
      sentence_id: sentenceId,
      answer: "J'habite dans une petite maison avec ma famille.",
    },
  });
  assert.equal(exact.status, 200);
  assert.equal(exact.json.score, 100);
  assert.equal(exact.json.passed, true);

  const exactCasePunct = await request('/api/v1/listening/grade?language=fr', {
    method: 'POST',
    token: demoToken,
    body: {
      sentence_id: sentenceId,
      answer: "  J'HABITE DANS UNE PETITE MAISON AVEC MA FAMILLE! ",
    },
  });
  assert.equal(exactCasePunct.json.score, 100);
  assert.equal(exactCasePunct.json.passed, true);

  const missesAfterPass = await request('/api/v1/listening/misses?language=fr', { token: demoToken });
  assert.equal(missesAfterPass.json.missed_counts['1'], 0);
  assert.ok(!missesAfterPass.json.focus_sentence_ids.includes(sentenceId));

  const englishExact = await request('/api/v1/listening/grade?language=fr', {
    method: 'POST',
    token: demoToken,
    body: {
      sentence_id: sentenceId,
      answer: 'I live in a small house with my family.',
    },
  });
  assert.equal(englishExact.json.score, 90);
  assert.notEqual(englishExact.json.score, 100);
  assert.equal(englishExact.json.passed, true);

  const englishKeywords = await request('/api/v1/listening/grade?language=fr', {
    method: 'POST',
    token: demoToken,
    body: {
      sentence_id: sentenceId,
      answer: 'live small house family',
    },
  });
  assert.equal(englishKeywords.json.score, 90);
  assert.equal(englishKeywords.json.passed, true);

  const partialFrench = await request('/api/v1/listening/grade?language=fr', {
    method: 'POST',
    token: demoToken,
    body: {
      sentence_id: sentenceId,
      answer: "J'habite dans une petite maison",
    },
  });
  assert.ok(partialFrench.json.score <= 90);
  assert.ok(partialFrench.json.score > 0);

  const config = await request('/api/v1/practice/config?language=fr');
  assert.deepEqual(config.json, { enabled: false });

  const form = new FormData();
  form.append('kind', 'word');
  form.append('target_id', '55');
  form.append('audio', new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' }), 'a.webm');
  const assess = await request('/api/v1/practice/assess?language=fr', {
    method: 'POST',
    token: demoToken,
    body: form,
  });
  assert.equal(assess.status, 503);
  assert.equal(assess.json.error.code, 'assessment_unavailable');
});

test('French sync state is language-scoped while revision/settings/tags stay shared', async () => {
  const frBefore = await request('/api/v1/sync?language=fr', { token: demoToken });
  assert.equal(frBefore.status, 200);
  assert.equal(frBefore.json.wordProgress.length, 0);
  assert.equal(frBefore.json.storyProgress.length, 0);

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
  const postFr = await request('/api/v1/sync?language=fr', {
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
    },
  });
  assert.equal(postFr.status, 200);
  assert.equal(postFr.json.serverState.wordProgress.length, 1);
  assert.equal(postFr.json.serverState.wordProgress[0].dictionaryEntryId, 777);

  const esAfter = await request('/api/v1/sync?language=es', { token: demoToken });
  assert.equal(esAfter.json.wordProgress.length, 0);
  assert.ok(!esAfter.json.wordProgress.some((item) => item.dictionaryEntryId === 777));
  const zhAfter = await request('/api/v1/sync', { token: demoToken });
  assert.ok(!zhAfter.json.wordProgress.some((item) => item.dictionaryEntryId === 777));
});
