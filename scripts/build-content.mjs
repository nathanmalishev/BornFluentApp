#!/usr/bin/env node
/**
 * Builds the mobile app's bundled catalog from the reference BornFluent seed.
 *
 * Inputs (repo root `content/`):
 *   stories.json   – seed manifest copied from the reference app
 *   hsk_words.json – HSK 3.0 dictionary dataset copied from the reference app
 *   seed/          – covers + audio (served by the dev mock API as /media/…)
 *
 * Outputs:
 *   app/public/content/catalog.json    – stories/chapters/sentences/tokens
 *   app/public/content/dictionary.json – deduped dictionary entries + word audio keys
 *   app/public/covers/*.svg            – story covers bundled with the app
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const contentDir = path.join(root, 'content');
const appPublic = path.join(root, 'app', 'public');

const manifest = JSON.parse(fs.readFileSync(path.join(contentDir, 'stories.json'), 'utf8'));
const rawDictionary = JSON.parse(fs.readFileSync(path.join(contentDir, 'hsk_words.json'), 'utf8'));

/** Deterministic word audio key — mirrors LanguageApp.Content.WordAudio.key/3. */
function wordAudioKey(simplified, pinyin) {
  const digest = crypto
    .createHash('sha256')
    .update(Buffer.concat([Buffer.from(simplified, 'utf8'), Buffer.from([0]), Buffer.from(pinyin || '', 'utf8')]))
    .digest('hex')
    .slice(0, 24);
  return `seed/audio/words/${digest}.mp3`;
}

const audioExists = (key) => fs.existsSync(path.join(contentDir, 'seed', key.replace(/^seed\//, '')));

// ---------------------------------------------------------------------------
// Dictionary: dedupe by (simplified, pinyin), attach deterministic audio key.
// ---------------------------------------------------------------------------
const seen = new Map();
const dictionary = [];
let audioKeyHits = 0;
for (const entry of rawDictionary) {
  const dedupeKey = `${entry.simplified}\u0000${entry.pinyin ?? ''}`;
  if (seen.has(dedupeKey)) continue;
  const audioKey = wordAudioKey(entry.simplified, entry.pinyin);
  const hasAudio = audioExists(audioKey);
  if (hasAudio) audioKeyHits += 1;
  const record = {
    id: dictionary.length + 1,
    simplified: entry.simplified,
    traditional: entry.traditional ?? null,
    pinyin: entry.pinyin ?? '',
    definitions: entry.definitions ?? [],
    hskLevel: entry.hsk_level ?? null,
    pos: entry.pos ?? null,
    frequencyRank: entry.frequency_rank ?? null,
    audioKey: hasAudio ? audioKey : null,
  };
  seen.set(dedupeKey, record);
  dictionary.push(record);
}

const entryIdByKey = new Map(dictionary.map((e) => [`${e.simplified}\u0000${e.pinyin ?? ''}`, e.id]));
const entryIdBySimplified = new Map();
for (const e of dictionary) {
  if (!entryIdBySimplified.has(e.simplified)) entryIdBySimplified.set(e.simplified, e.id);
}

// ---------------------------------------------------------------------------
// Stories: strip manifest-only generation/verification blobs, preserve the
// full content tree with exact audio keys and timings.
// ---------------------------------------------------------------------------
const coversOut = path.join(appPublic, 'covers');
fs.mkdirSync(coversOut, { recursive: true });

let tokenCount = 0;
let missingTokens = 0;
const stories = manifest.stories.map((story, storyIndex) => {
  const id = storyIndex + 1;
  const slug = story.slug;
  const coverFile = (story.cover_image_url || `seed/covers/${slug}.svg`).replace(/^seed\/covers\//, '');
  const srcCover = path.join(contentDir, 'seed', 'covers', coverFile);
  let coverUrl = `/covers/${slug}.svg`;
  if (fs.existsSync(srcCover)) {
    fs.copyFileSync(srcCover, path.join(coversOut, `${slug}.svg`));
  } else {
    coverUrl = null;
  }

  const chapters = (story.chapters || []).map((chapter, chapterIndex) => ({
    id: id * 100 + chapterIndex + 1,
    position: chapter.position ?? chapterIndex,
    titleZh: chapter.title_zh ?? null,
    titleEn: chapter.title_en ?? null,
    audioKey: chapter.audio_url ?? null,
    audioDurationMs: chapter.audio_duration_ms ?? null,
    sentences: (chapter.sentences || []).map((sentence, sentenceIndex) => ({
      id: (id * 100 + chapterIndex + 1) * 1000 + sentenceIndex + 1,
      position: sentence.position ?? sentenceIndex,
      zhText: sentence.zh_text ?? '',
      pinyin: sentence.pinyin ?? '',
      enText: sentence.en_text ?? '',
      speaker: sentence.speaker ?? 'narrator',
      audioKey: sentence.audio_url ?? null,
      englishAudioKey: sentence.english_audio_url ?? null,
      audioStartMs: sentence.audio_start_ms ?? 0,
      audioEndMs: sentence.audio_end_ms ?? 0,
      tokens: (sentence.tokens || []).map((token, tokenIndex) => {
        tokenCount += 1;
        const dictId =
          entryIdByKey.get(`${token.dictionary_simplified}\u0000${token.dictionary_pinyin ?? ''}`) ??
          entryIdBySimplified.get(token.dictionary_simplified) ??
          null;
        if (!dictId) missingTokens += 1;
        return {
          position: token.position ?? tokenIndex,
          surface: token.surface,
          pinyin: token.pinyin ?? '',
          hskLevel: token.hsk_level ?? null,
          charStart: token.char_start ?? 0,
          charEnd: token.char_end ?? 0,
          startMs: token.start_ms ?? 0,
          endMs: token.end_ms ?? 0,
          dictionaryEntryId: dictId,
        };
      }),
    })),
  }));

  return {
    id,
    slug,
    titleZh: story.title_zh ?? '',
    titleEn: story.title_en ?? '',
    description: story.description ?? '',
    hskLevel: story.hsk_level,
    source: story.source ?? 'seed',
    status: story.status ?? 'published',
    publishedAt: story.published_at ?? null,
    cast: story.cast ?? null,
    coverKey: story.cover_image_url ?? null,
    coverUrl,
    chapters,
  };
});

const catalogOut = path.join(appPublic, 'content');
fs.mkdirSync(catalogOut, { recursive: true });
fs.writeFileSync(
  path.join(catalogOut, 'catalog.json'),
  JSON.stringify({ schemaVersion: 1, generatedAt: manifest.generated_at, stories }),
);
fs.writeFileSync(
  path.join(catalogOut, 'dictionary.json'),
  JSON.stringify({ schemaVersion: 1, entries: dictionary }),
);

const chapterCount = stories.reduce((n, s) => n + s.chapters.length, 0);
const sentenceCount = stories.reduce((n, s) => n + s.chapters.reduce((m, c) => m + c.sentences.length, 0), 0);
console.log(
  JSON.stringify(
    {
      stories: stories.length,
      chapters: chapterCount,
      sentences: sentenceCount,
      tokens: tokenCount,
      tokensWithoutDictionaryEntry: missingTokens,
      dictionaryEntries: dictionary.length,
      dictionaryWithAudio: audioKeyHits,
      dictionaryWithoutAudio: dictionary.length - audioKeyHits,
      catalogBytes: fs.statSync(path.join(catalogOut, 'catalog.json')).size,
      dictionaryBytes: fs.statSync(path.join(catalogOut, 'dictionary.json')).size,
    },
    null,
    2,
  ),
);
