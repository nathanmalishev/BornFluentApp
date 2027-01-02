#!/usr/bin/env node
/**
 * Builds the mobile app's bundled catalog/dictionary from the reference seed.
 *
 * Inputs (repo root `content/`):
 *   stories.json / hsk_words.json / seed/      – Chinese (default, unchanged)
 *   ru/stories.json / ru/words.json / ru/seed/ – Russian
 *   es/stories.json / es/words.json / es/seed/ – Spanish
 *   fr/stories.json / fr/words.json / fr/seed/ – French
 *
 * Outputs:
 *   app/public/content/catalog.json    – Chinese stories/chapters/sentences/tokens
 *   app/public/content/dictionary.json – Chinese deduped dictionary entries
 *   app/public/covers/*.svg            – Chinese story covers
 *   app/public/content/ru/catalog.json – Russian catalog (language: "ru")
 *   app/public/content/ru/dictionary.json – Russian dictionary entries
 *   app/public/content/ru/forms.json   – normalized form → entry id lookup
 *   app/public/covers/ru/*.svg         – Russian story covers
 *   app/public/content/es/catalog.json – Spanish catalog (language: "es")
 *   app/public/content/es/dictionary.json – Spanish dictionary entries
 *   app/public/content/es/forms.json   – normalized form → entry id lookup
 *   app/public/content/es/ATTRIBUTION.md
 *   app/public/covers/es/*.svg         – Spanish story covers
 *   app/public/content/fr/catalog.json – French catalog (language: "fr")
 *   app/public/content/fr/dictionary.json – French dictionary entries
 *   app/public/content/fr/forms.json   – normalized form → entry id lookup
 *   app/public/content/fr/ATTRIBUTION.md
 *   app/public/covers/fr/*.svg         – French story covers
 *
 * Usage: node scripts/build-content.mjs [--language zh|ru|es|fr|all] (default zh)
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const contentDir = path.join(root, 'content');
const appPublic = path.join(root, 'app', 'public');

/** Deterministic word audio key hash prefix (mirrors Content.WordAudio.key/3). */
function wordAudioHash(simplified, pinyin) {
  return crypto
    .createHash('sha256')
    .update(
      Buffer.concat([
        Buffer.from(simplified, 'utf8'),
        Buffer.from([0]),
        Buffer.from(pinyin || '', 'utf8'),
      ]),
    )
    .digest('hex')
    .slice(0, 24);
}

function normalizeForm(value) {
  return String(value ?? '').trim().toLowerCase().replace(/ё/g, 'е');
}

function parseArgs(argv) {
  let language = 'zh';
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--language' || arg === '-l') {
      language = String(argv[i + 1] || '').toLowerCase();
      i += 1;
    } else if (arg.startsWith('--language=')) {
      language = arg.slice('--language='.length).toLowerCase();
    } else if (arg === '--all') {
      language = 'all';
    }
  }
  if (!['zh', 'ru', 'es', 'fr', 'all'].includes(language)) {
    throw new Error(`Unsupported language "${language}" (expected zh|ru|es|fr|all)`);
  }
  return { language };
}

// ---------------------------------------------------------------------------
// Chinese build (kept byte-identical to the original implementation).
// ---------------------------------------------------------------------------
function buildChinese() {
  const manifest = JSON.parse(fs.readFileSync(path.join(contentDir, 'stories.json'), 'utf8'));
  const rawDictionary = JSON.parse(fs.readFileSync(path.join(contentDir, 'hsk_words.json'), 'utf8'));

  const audioKeyFor = (simplified, pinyin) =>
    `seed/audio/words/${wordAudioHash(simplified, pinyin)}.mp3`;
  const audioExists = (key) =>
    fs.existsSync(path.join(contentDir, 'seed', key.replace(/^seed\//, '')));

  const seen = new Map();
  const dictionary = [];
  let audioKeyHits = 0;
  for (const entry of rawDictionary) {
    const dedupeKey = `${entry.simplified}\u0000${entry.pinyin ?? ''}`;
    if (seen.has(dedupeKey)) continue;
    const audioKey = audioKeyFor(entry.simplified, entry.pinyin);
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
  const sentenceCount = stories.reduce(
    (n, s) => n + s.chapters.reduce((m, c) => m + c.sentences.length, 0),
    0,
  );
  return {
    language: 'zh',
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
  };
}

// ---------------------------------------------------------------------------
// Russian build.
// ---------------------------------------------------------------------------
function buildRussian() {
  const ruDir = path.join(contentDir, 'ru');
  const manifest = JSON.parse(fs.readFileSync(path.join(ruDir, 'stories.json'), 'utf8'));
  const rawDictionary = JSON.parse(fs.readFileSync(path.join(ruDir, 'words.json'), 'utf8'));
  const ruSeedRoot = path.join(ruDir, 'seed');

  const audioKeyFor = (simplified, pinyin) =>
    `ru/seed/audio/words/${wordAudioHash(simplified, pinyin)}.mp3`;
  const ruAudioExists = (key) =>
    fs.existsSync(path.join(ruSeedRoot, key.replace(/^ru\/seed\//, '')));

  const seen = new Map();
  const dictionary = [];
  let audioKeyHits = 0;
  const missingAudio = [];
  for (const entry of rawDictionary) {
    const dedupeKey = `${entry.simplified}\u0000${entry.pinyin ?? ''}`;
    if (seen.has(dedupeKey)) continue;
    const audioKey = audioKeyFor(entry.simplified, entry.pinyin);
    const hasAudio = ruAudioExists(audioKey);
    if (hasAudio) audioKeyHits += 1;
    else missingAudio.push(entry.simplified);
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

  const entryIdByKey = new Map(
    dictionary.map((e) => [`${e.simplified}\u0000${e.pinyin ?? ''}`, e.id]),
  );
  const entryIdBySimplified = new Map();
  const formsMap = {};
  let formCount = 0;
  for (const entry of rawDictionary) {
    const record = dictionary.find(
      (item) =>
        item.simplified === entry.simplified &&
        item.pinyin === (entry.pinyin ?? ''),
    );
    const id =
      record?.id ??
      entryIdBySimplified.get(entry.simplified) ??
      null;
    if (!entryIdBySimplified.has(entry.simplified)) {
      entryIdBySimplified.set(entry.simplified, record?.id ?? null);
    }
    if (id == null) continue;
    formCount += Array.isArray(entry.forms) ? entry.forms.length : 0;
    for (const form of [entry.simplified, ...(entry.forms || [])]) {
      if (typeof form !== 'string' || form.trim() === '') continue;
      const normalized = normalizeForm(form);
      if (normalized && !Object.prototype.hasOwnProperty.call(formsMap, normalized)) {
        formsMap[normalized] = id;
      }
    }
  }

  const coversOut = path.join(appPublic, 'covers', 'ru');
  fs.rmSync(coversOut, { recursive: true, force: true });
  fs.mkdirSync(coversOut, { recursive: true });

  let tokenCount = 0;
  let missingTokens = 0;
  let mappedTokens = 0;
  let exoticFilesMissing = 0;

  // Exclude stories with no cover/audio from the bundled catalog while
  // preserving the reference manifest story IDs for the rest. The current
  // backend manifest already omits the old text-only starter fixtures.
  const hasRuStoryMedia = (story) => {
    const hasCover =
      typeof story.cover_image_url === 'string' && story.cover_image_url.trim() !== '';
    const chapters = Array.isArray(story.chapters) ? story.chapters : [];
    const hasAudio = chapters.some(
      (chapter) =>
        (typeof chapter.audio_url === 'string' && chapter.audio_url.trim() !== '') ||
        (chapter.sentences || []).some(
          (sentence) =>
            typeof sentence.audio_url === 'string' && sentence.audio_url.trim() !== '',
        ),
    );
    return hasCover && hasAudio;
  };

  const ruVoiceGender = (voice) => {
    const value = String(voice || '');
    if (/DmitryNeural/i.test(value)) return 'male';
    if (/(Svetlana|Dariya)Neural/i.test(value)) return 'female';
    return null;
  };

  // Reject stories whose dialogue cannot be followed:
  // - a speaker has no assigned voice, or two speakers share the same voice;
  // - a speaker's voice gender contradicts their declared gender;
  // - a listed character never speaks;
  // - a narrator sentence contains another character's quoted speech.
  const hasRuStorySpeakerContinuity = (story) => {
    const cast = story.cast || {};
    const voices = cast.voices || {};
    const genders = cast.genders || {};
    const characters = Array.isArray(cast.characters) ? cast.characters : [];
    const speakers = new Set();
    for (const chapter of story.chapters || []) {
      for (const sentence of chapter.sentences || []) {
        const speaker = sentence.speaker || 'narrator';
        speakers.add(speaker);
        if (speaker !== 'narrator' && !characters.includes(speaker)) return false;
        const text = sentence.zh_text || '';
        if (speaker === 'narrator' && /[«»"]/.test(text)) {
          const selfQuote =
            /(^|[\s,(])я\s+[^.!?]*(сказал|сказала|спросил|спросила|ответил|ответила|говорю|подумал|подумала)/iu.test(
              text,
            );
          if (!selfQuote) return false;
        }
      }
    }
    if (!characters.every((character) => speakers.has(character))) return false;
    const assignedVoices = [];
    for (const speaker of speakers) {
      const voice = voices[speaker];
      if (typeof voice !== 'string' || voice.trim() === '') return false;
      assignedVoices.push(voice);
      const expected = genders[speaker];
      const actual = ruVoiceGender(voice);
      if (expected && actual && expected !== actual) return false;
    }
    if (new Set(assignedVoices).size !== assignedVoices.length) return false;
    return true;
  };

  const bundledStoryEntries = manifest.stories
    .map((story, storyIndex) => ({ story, storyIndex }))
    .filter(({ story }) => hasRuStoryMedia(story) && hasRuStorySpeakerContinuity(story));

  const stories = bundledStoryEntries.map(({ story, storyIndex }) => {
    const id = storyIndex + 1;
    const slug = story.slug;
    let coverUrl = null;
    if (story.cover_image_url) {
      const rel = String(story.cover_image_url).replace(/^ru\/seed\//, '');
      const srcCover = path.join(ruSeedRoot, rel);
      if (fs.existsSync(srcCover)) {
        const filename = path.basename(rel);
        fs.copyFileSync(srcCover, path.join(coversOut, filename));
        coverUrl = `/covers/ru/${filename}`;
      }
    }

    const chapters = (story.chapters || []).map((chapter, chapterIndex) => {
      if (chapter.audio_url || chapter.audio_duration_ms != null) {
        const rel = String(chapter.audio_url || '').replace(/^ru\/seed\//, '');
        if (!rel || !fs.existsSync(path.join(ruSeedRoot, rel))) exoticFilesMissing += 1;
      }
      const chapterId = id * 100 + chapterIndex + 1;
      return {
        id: chapterId,
        position: chapter.position ?? chapterIndex,
        titleZh: chapter.title_zh ?? null,
        titleEn: chapter.title_en ?? null,
        audioKey: chapter.audio_url ?? null,
        audioDurationMs: chapter.audio_duration_ms ?? null,
        sentences: (chapter.sentences || []).map((sentence, sentenceIndex) => {
          for (const key of [sentence.audio_url, sentence.english_audio_url]) {
            if (!key) continue;
            const rel = String(key).replace(/^ru\/seed\//, '');
            if (!fs.existsSync(path.join(ruSeedRoot, rel))) exoticFilesMissing += 1;
          }
          return {
            id: chapterId * 1000 + sentenceIndex + 1,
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
              const exactKey = `${token.dictionary_simplified}\u0000${token.dictionary_pinyin ?? ''}`;
              let dictId = entryIdByKey.get(exactKey) ?? null;
              if (!dictId) {
                const fallbackSource =
                  token.dictionary_simplified != null
                    ? token.dictionary_simplified
                    : token.surface;
                const normalized = normalizeForm(fallbackSource);
                if (normalized && Object.prototype.hasOwnProperty.call(formsMap, normalized)) {
                  dictId = formsMap[normalized];
                } else if (token.dictionary_simplified) {
                  dictId = entryIdBySimplified.get(token.dictionary_simplified) ?? null;
                }
              }
              if (dictId) mappedTokens += 1;
              else missingTokens += 1;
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
          };
        }),
      };
    });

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
      language: 'ru',
      chapters,
    };
  });

  const catalogOut = path.join(appPublic, 'content', 'ru');
  fs.mkdirSync(catalogOut, { recursive: true });
  fs.writeFileSync(
    path.join(catalogOut, 'catalog.json'),
    JSON.stringify({
      schemaVersion: 1,
      language: 'ru',
      generatedAt: manifest.generated_at,
      stories,
    }),
  );
  fs.writeFileSync(
    path.join(catalogOut, 'dictionary.json'),
    JSON.stringify({ schemaVersion: 1, language: 'ru', entries: dictionary }),
  );
  fs.writeFileSync(
    path.join(catalogOut, 'forms.json'),
    JSON.stringify({ schemaVersion: 1, language: 'ru', forms: formsMap }),
  );

  const chapterCount = stories.reduce((n, s) => n + s.chapters.length, 0);
  const sentenceCount = stories.reduce(
    (n, s) => n + s.chapters.reduce((m, c) => m + c.sentences.length, 0),
    0,
  );
  const summary = {
    language: 'ru',
    stories: stories.length,
    chapters: chapterCount,
    sentences: sentenceCount,
    tokens: tokenCount,
    mappedTokens,
    tokensWithoutDictionaryEntry: missingTokens,
    dictionaryEntries: dictionary.length,
    dictionaryWithAudio: audioKeyHits,
    dictionaryWithoutAudio: dictionary.length - audioKeyHits,
    forms: formCount,
    formKeys: Object.keys(formsMap).length,
    covers: fs.existsSync(coversOut) ? fs.readdirSync(coversOut).filter((f) => f.endsWith('.svg')).length : 0,
    referencedAssetsMissing: exoticFilesMissing,
    missingAudioWords: missingAudio,
    catalogBytes: fs.statSync(path.join(catalogOut, 'catalog.json')).size,
    dictionaryBytes: fs.statSync(path.join(catalogOut, 'dictionary.json')).size,
    formsBytes: fs.statSync(path.join(catalogOut, 'forms.json')).size,
  };

  if (stories.length !== 9) throw new Error(`Expected 9 bundled Russian stories, got ${stories.length}`);
  if (chapterCount !== 27) throw new Error(`Expected 27 bundled Russian chapters, got ${chapterCount}`);
  if (sentenceCount !== 153) throw new Error(`Expected 153 bundled Russian sentences, got ${sentenceCount}`);
  if (tokenCount !== 2062) throw new Error(`Expected 2062 bundled Russian tokens, got ${tokenCount}`);
  const missingBundleMedia = stories.filter(
    (story) =>
      !story.coverUrl ||
      !story.chapters.some(
        (chapter) =>
          chapter.audioKey || chapter.sentences.some((sentence) => sentence.audioKey),
      ),
  );
  if (missingBundleMedia.length > 0) {
    throw new Error(
      `Bundled Russian stories without cover/audio: ${missingBundleMedia
        .map((story) => story.slug)
        .join(', ')}`,
    );
  }
  if (dictionary.length !== 317) throw new Error(`Expected 317 Russian dictionary entries, got ${dictionary.length}`);
  if (formCount !== 2135) throw new Error(`Expected 2135 Russian forms, got ${formCount}`);
  if (exoticFilesMissing > 0) {
    throw new Error(`Missing ${exoticFilesMissing} referenced Russian media files`);
  }
  return summary;
}


// ---------------------------------------------------------------------------
// Spanish build.
// ---------------------------------------------------------------------------
function buildSpanish() {
  const esDir = path.join(contentDir, 'es');
  const manifest = JSON.parse(fs.readFileSync(path.join(esDir, 'stories.json'), 'utf8'));
  const rawDictionary = JSON.parse(fs.readFileSync(path.join(esDir, 'words.json'), 'utf8'));
  const esSeedRoot = path.join(esDir, 'seed');

  const normalizeEsForm = (value) =>
    String(value ?? '')
      .trim()
      .toLowerCase()
      .normalize('NFC');

  const audioKeyFor = (simplified, pinyin) =>
    `es/seed/audio/words/${wordAudioHash(simplified, pinyin)}.mp3`;
  const esAudioExists = (key) =>
    fs.existsSync(path.join(esSeedRoot, key.replace(/^es\/seed\//, '')));

  const seen = new Map();
  const dictionary = [];
  let audioKeyHits = 0;
  const missingAudio = [];
  for (const entry of rawDictionary) {
    const dedupeKey = `${entry.simplified}\u0000${entry.pinyin ?? ''}`;
    if (seen.has(dedupeKey)) continue;
    const audioKey = audioKeyFor(entry.simplified, entry.pinyin);
    const hasAudio = esAudioExists(audioKey);
    if (hasAudio) audioKeyHits += 1;
    else missingAudio.push(entry.simplified);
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

  const entryIdByKey = new Map(
    dictionary.map((e) => [`${e.simplified}\u0000${e.pinyin ?? ''}`, e.id]),
  );
  const entryIdBySimplified = new Map();
  const formsMap = {};
  let formCount = 0;
  const entryIdForRaw = (entry) => {
    const record = dictionary.find(
      (item) => item.simplified === entry.simplified && item.pinyin === (entry.pinyin ?? ''),
    );
    const id = record?.id ?? entryIdBySimplified.get(entry.simplified) ?? null;
    if (!entryIdBySimplified.has(entry.simplified)) {
      entryIdBySimplified.set(entry.simplified, record?.id ?? null);
    }
    return id;
  };
  // Pass 1: register every dictionary headword so inflected forms cannot
  // shadow a headword that appears later in the source file.
  for (const entry of rawDictionary) {
    const id = entryIdForRaw(entry);
    if (id == null) continue;
    const normalized = normalizeEsForm(entry.simplified);
    if (normalized && !Object.prototype.hasOwnProperty.call(formsMap, normalized)) {
      formsMap[normalized] = id;
    }
  }
  // Pass 2: register inflected surfaces without overwriting headwords.
  for (const entry of rawDictionary) {
    const id = entryIdForRaw(entry);
    if (id == null) continue;
    const forms = Array.isArray(entry.forms) ? entry.forms : [];
    formCount += forms.length;
    for (const form of forms.map((f) => (typeof f === 'string' ? f : f?.surface))) {
      if (typeof form !== 'string' || form.trim() === '') continue;
      const normalized = normalizeEsForm(form);
      if (normalized && !Object.prototype.hasOwnProperty.call(formsMap, normalized)) {
        formsMap[normalized] = id;
      }
    }
  }

  const coversOut = path.join(appPublic, 'covers', 'es');
  fs.rmSync(coversOut, { recursive: true, force: true });
  fs.mkdirSync(coversOut, { recursive: true });

  let tokenCount = 0;
  let missingTokens = 0;
  let mappedTokens = 0;
  let exoticFilesMissing = 0;

  const ES_VOICE_GENDERS = {
    'es-ES-ElviraNeural': 'female',
    'es-ES-XimenaNeural': 'female',
    'es-ES-AlvaroNeural': 'male',
  };
  const esVoiceGender = (voice) => ES_VOICE_GENDERS[String(voice || '')] ?? null;

  const hasEsStorySpeakerContinuity = (story) => {
    const cast = story.cast || {};
    const voices = cast.voices || {};
    const genders = cast.genders || {};
    const characters = Array.isArray(cast.characters) ? cast.characters : [];
    const speakers = new Set();
    for (const chapter of story.chapters || []) {
      for (const sentence of chapter.sentences || []) {
        speakers.add(sentence.speaker || 'narrator');
      }
    }
    if (![...speakers].every((s) => s === 'narrator' || characters.includes(s))) return false;
    if (!characters.every((character) => speakers.has(character))) return false;
    const assigned = [];
    for (const speaker of speakers) {
      const voice = voices[speaker];
      if (typeof voice !== 'string' || voice.trim() === '') return false;
      assigned.push(voice);
      const expected = genders[speaker];
      const actual = esVoiceGender(voice);
      if (actual === null) return false;
      if (expected && expected !== actual) return false;
    }
    return new Set(assigned).size === assigned.length;
  };

  const stories = manifest.stories.map((story, storyIndex) => {
    if (!hasEsStorySpeakerContinuity(story)) {
      throw new Error(`Spanish story ${story.slug}: invalid cast/voice continuity`);
    }
    const id = storyIndex + 1;
    const slug = story.slug;
    let coverUrl = null;
    if (story.cover_image_url) {
      const rel = String(story.cover_image_url).replace(/^es\/seed\//, '');
      const srcCover = path.join(esSeedRoot, rel);
      if (fs.existsSync(srcCover)) {
        const filename = path.basename(rel);
        fs.copyFileSync(srcCover, path.join(coversOut, filename));
        coverUrl = `/covers/es/${filename}`;
      } else {
        exoticFilesMissing += 1;
      }
    }

    const chapters = (story.chapters || []).map((chapter, chapterIndex) => {
      if (chapter.audio_url) {
        const rel = String(chapter.audio_url).replace(/^es\/seed\//, '');
        if (!fs.existsSync(path.join(esSeedRoot, rel))) exoticFilesMissing += 1;
      }
      const chapterId = id * 100 + chapterIndex + 1;
      return {
        id: chapterId,
        position: chapter.position ?? chapterIndex,
        titleZh: chapter.title_zh ?? null,
        titleEn: chapter.title_en ?? null,
        audioKey: chapter.audio_url ?? null,
        audioDurationMs: chapter.audio_duration_ms ?? null,
        sentences: (chapter.sentences || []).map((sentence, sentenceIndex) => {
          for (const key of [sentence.audio_url, sentence.english_audio_url]) {
            if (!key) continue;
            const rel = String(key).replace(/^es\/seed\//, '');
            if (!fs.existsSync(path.join(esSeedRoot, rel))) exoticFilesMissing += 1;
          }
          return {
            id: chapterId * 1000 + sentenceIndex + 1,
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
              const exactKey = `${token.dictionary_simplified}\u0000${token.dictionary_pinyin ?? ''}`;
              let dictId = entryIdByKey.get(exactKey) ?? null;
              if (!dictId) {
                const fallbackSource =
                  token.dictionary_simplified != null
                    ? token.dictionary_simplified
                    : token.surface;
                const normalized = normalizeEsForm(fallbackSource);
                if (normalized && Object.prototype.hasOwnProperty.call(formsMap, normalized)) {
                  dictId = formsMap[normalized];
                } else if (token.dictionary_simplified) {
                  dictId = entryIdBySimplified.get(token.dictionary_simplified) ?? null;
                }
              }
              if (dictId) mappedTokens += 1;
              else missingTokens += 1;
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
          };
        }),
      };
    });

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
      language: 'es',
      chapters,
    };
  });

  const catalogOut = path.join(appPublic, 'content', 'es');
  fs.mkdirSync(catalogOut, { recursive: true });
  fs.writeFileSync(
    path.join(catalogOut, 'catalog.json'),
    JSON.stringify({
      schemaVersion: 1,
      language: 'es',
      generatedAt: manifest.generated_at,
      stories,
    }),
  );
  fs.writeFileSync(
    path.join(catalogOut, 'dictionary.json'),
    JSON.stringify({ schemaVersion: 1, language: 'es', entries: dictionary }),
  );
  fs.writeFileSync(
    path.join(catalogOut, 'forms.json'),
    JSON.stringify({ schemaVersion: 1, language: 'es', forms: formsMap }),
  );
  const attributionSrc = path.join(esDir, 'ATTRIBUTION.md');
  if (fs.existsSync(attributionSrc)) {
    fs.copyFileSync(attributionSrc, path.join(catalogOut, 'ATTRIBUTION.md'));
  }

  const chapterCount = stories.reduce((n, s) => n + s.chapters.length, 0);
  const sentenceCount = stories.reduce(
    (n, s) => n + s.chapters.reduce((m, c) => m + c.sentences.length, 0),
    0,
  );
  const summary = {
    language: 'es',
    stories: stories.length,
    chapters: chapterCount,
    sentences: sentenceCount,
    tokens: tokenCount,
    mappedTokens,
    tokensWithoutDictionaryEntry: missingTokens,
    dictionaryEntries: dictionary.length,
    dictionaryWithAudio: audioKeyHits,
    dictionaryWithoutAudio: dictionary.length - audioKeyHits,
    forms: formCount,
    formKeys: Object.keys(formsMap).length,
    covers: fs.existsSync(coversOut) ? fs.readdirSync(coversOut).filter((f) => f.endsWith('.svg')).length : 0,
    referencedAssetsMissing: exoticFilesMissing,
    missingAudioWords: missingAudio,
    catalogBytes: fs.statSync(path.join(catalogOut, 'catalog.json')).size,
    dictionaryBytes: fs.statSync(path.join(catalogOut, 'dictionary.json')).size,
    formsBytes: fs.statSync(path.join(catalogOut, 'forms.json')).size,
  };

  if (stories.length !== 37) throw new Error(`Expected 37 bundled Spanish stories, got ${stories.length}`);
  if (chapterCount !== 111) throw new Error(`Expected 111 bundled Spanish chapters, got ${chapterCount}`);
  if (sentenceCount !== 573) throw new Error(`Expected 573 bundled Spanish sentences, got ${sentenceCount}`);
  if (tokenCount !== 4967) throw new Error(`Expected 4967 bundled Spanish tokens, got ${tokenCount}`);
  if (missingTokens !== 0) throw new Error(`Expected 0 unresolved Spanish tokens, got ${missingTokens}`);
  if (dictionary.length !== 549) throw new Error(`Expected 549 Spanish dictionary entries, got ${dictionary.length}`);
  if (audioKeyHits !== 549) throw new Error(`Expected 549 Spanish dictionary audio clips, got ${audioKeyHits}`);
  if (formCount !== 3971) throw new Error(`Expected 3971 Spanish forms, got ${formCount}`);
  if (exoticFilesMissing > 0) {
    throw new Error(`Missing ${exoticFilesMissing} referenced Spanish media files`);
  }
  return summary;
}

// ---------------------------------------------------------------------------
// French build.
// ---------------------------------------------------------------------------
function buildFrench() {
  const frDir = path.join(contentDir, 'fr');
  const manifest = JSON.parse(fs.readFileSync(path.join(frDir, 'stories.json'), 'utf8'));
  const rawDictionary = JSON.parse(fs.readFileSync(path.join(frDir, 'words.json'), 'utf8'));
  const frSeedRoot = path.join(frDir, 'seed');

  const normalizeFrForm = (value) =>
    String(value ?? '')
      .trim()
      .toLowerCase()
      .normalize('NFC');

  const audioKeyFor = (simplified, pinyin) =>
    `fr/seed/audio/words/${wordAudioHash(simplified, pinyin)}.mp3`;
  const frAudioExists = (key) =>
    fs.existsSync(path.join(frSeedRoot, key.replace(/^fr\/seed\//, '')));

  const seen = new Map();
  const dictionary = [];
  let audioKeyHits = 0;
  const missingAudio = [];
  for (const entry of rawDictionary) {
    const dedupeKey = `${entry.simplified}\u0000${entry.pinyin ?? ''}`;
    if (seen.has(dedupeKey)) continue;
    const audioKey = audioKeyFor(entry.simplified, entry.pinyin);
    const hasAudio = frAudioExists(audioKey);
    if (hasAudio) audioKeyHits += 1;
    else missingAudio.push(entry.simplified);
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

  const entryIdByKey = new Map(
    dictionary.map((e) => [`${e.simplified}\u0000${e.pinyin ?? ''}`, e.id]),
  );
  const entryIdBySimplified = new Map();
  const formsMap = {};
  let formCount = 0;
  const entryIdForRaw = (entry) => {
    const record = dictionary.find(
      (item) => item.simplified === entry.simplified && item.pinyin === (entry.pinyin ?? ''),
    );
    const id = record?.id ?? entryIdBySimplified.get(entry.simplified) ?? null;
    if (!entryIdBySimplified.has(entry.simplified)) {
      entryIdBySimplified.set(entry.simplified, record?.id ?? null);
    }
    return id;
  };
  // Pass 1: register every dictionary headword so inflected forms cannot
  // shadow a headword that appears later in the source file.
  for (const entry of rawDictionary) {
    const id = entryIdForRaw(entry);
    if (id == null) continue;
    const normalized = normalizeFrForm(entry.simplified);
    if (normalized && !Object.prototype.hasOwnProperty.call(formsMap, normalized)) {
      formsMap[normalized] = id;
    }
  }
  // Pass 2: register inflected surfaces without overwriting headwords.
  for (const entry of rawDictionary) {
    const id = entryIdForRaw(entry);
    if (id == null) continue;
    const forms = Array.isArray(entry.forms) ? entry.forms : [];
    formCount += forms.length;
    for (const form of forms.map((f) => (typeof f === 'string' ? f : f?.surface))) {
      if (typeof form !== 'string' || form.trim() === '') continue;
      const normalized = normalizeFrForm(form);
      if (normalized && !Object.prototype.hasOwnProperty.call(formsMap, normalized)) {
        formsMap[normalized] = id;
      }
    }
  }

  const coversOut = path.join(appPublic, 'covers', 'fr');
  fs.rmSync(coversOut, { recursive: true, force: true });
  fs.mkdirSync(coversOut, { recursive: true });

  let tokenCount = 0;
  let missingTokens = 0;
  let mappedTokens = 0;
  let exoticFilesMissing = 0;

  const FR_VOICE_GENDERS = {
    'fr-FR-DeniseNeural': 'female',
    'fr-FR-EloiseNeural': 'female',
    'fr-FR-HenriNeural': 'male',
  };
  const frVoiceGender = (voice) => FR_VOICE_GENDERS[String(voice || '')] ?? null;

  const hasFrStorySpeakerContinuity = (story) => {
    const cast = story.cast || {};
    const voices = cast.voices || {};
    const genders = cast.genders || {};
    const characters = Array.isArray(cast.characters) ? cast.characters : [];
    const speakers = new Set();
    for (const chapter of story.chapters || []) {
      for (const sentence of chapter.sentences || []) {
        speakers.add(sentence.speaker || 'narrator');
      }
    }
    if (![...speakers].every((s) => s === 'narrator' || characters.includes(s))) return false;
    if (!characters.every((character) => speakers.has(character))) return false;
    const assigned = [];
    for (const speaker of speakers) {
      const voice = voices[speaker];
      if (typeof voice !== 'string' || voice.trim() === '') return false;
      assigned.push(voice);
      const expected = genders[speaker];
      const actual = frVoiceGender(voice);
      if (actual === null) return false;
      if (expected && expected !== actual) return false;
    }
    return new Set(assigned).size === assigned.length;
  };

  const stories = manifest.stories.map((story, storyIndex) => {
    if (!hasFrStorySpeakerContinuity(story)) {
      throw new Error(`French story ${story.slug}: invalid cast/voice continuity`);
    }
    const id = storyIndex + 1;
    const slug = story.slug;
    let coverUrl = null;
    if (story.cover_image_url) {
      const rel = String(story.cover_image_url).replace(/^fr\/seed\//, '');
      const srcCover = path.join(frSeedRoot, rel);
      if (fs.existsSync(srcCover)) {
        const filename = path.basename(rel);
        fs.copyFileSync(srcCover, path.join(coversOut, filename));
        coverUrl = `/covers/fr/${filename}`;
      } else {
        exoticFilesMissing += 1;
      }
    }

    const chapters = (story.chapters || []).map((chapter, chapterIndex) => {
      if (chapter.audio_url) {
        const rel = String(chapter.audio_url).replace(/^fr\/seed\//, '');
        if (!fs.existsSync(path.join(frSeedRoot, rel))) exoticFilesMissing += 1;
      }
      const chapterId = id * 100 + chapterIndex + 1;
      return {
        id: chapterId,
        position: chapter.position ?? chapterIndex,
        titleZh: chapter.title_zh ?? null,
        titleEn: chapter.title_en ?? null,
        audioKey: chapter.audio_url ?? null,
        audioDurationMs: chapter.audio_duration_ms ?? null,
        sentences: (chapter.sentences || []).map((sentence, sentenceIndex) => {
          for (const key of [sentence.audio_url, sentence.english_audio_url]) {
            if (!key) continue;
            const rel = String(key).replace(/^fr\/seed\//, '');
            if (!fs.existsSync(path.join(frSeedRoot, rel))) exoticFilesMissing += 1;
          }
          return {
            id: chapterId * 1000 + sentenceIndex + 1,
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
              const exactKey = `${token.dictionary_simplified}\u0000${token.dictionary_pinyin ?? ''}`;
              let dictId = entryIdByKey.get(exactKey) ?? null;
              if (!dictId) {
                const fallbackSource =
                  token.dictionary_simplified != null
                    ? token.dictionary_simplified
                    : token.surface;
                const normalized = normalizeFrForm(fallbackSource);
                if (normalized && Object.prototype.hasOwnProperty.call(formsMap, normalized)) {
                  dictId = formsMap[normalized];
                } else if (token.dictionary_simplified) {
                  dictId = entryIdBySimplified.get(token.dictionary_simplified) ?? null;
                }
              }
              if (dictId) mappedTokens += 1;
              else missingTokens += 1;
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
          };
        }),
      };
    });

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
      language: 'fr',
      chapters,
    };
  });

  const catalogOut = path.join(appPublic, 'content', 'fr');
  fs.mkdirSync(catalogOut, { recursive: true });
  fs.writeFileSync(
    path.join(catalogOut, 'catalog.json'),
    JSON.stringify({
      schemaVersion: 1,
      language: 'fr',
      generatedAt: manifest.generated_at,
      stories,
    }),
  );
  fs.writeFileSync(
    path.join(catalogOut, 'dictionary.json'),
    JSON.stringify({ schemaVersion: 1, language: 'fr', entries: dictionary }),
  );
  fs.writeFileSync(
    path.join(catalogOut, 'forms.json'),
    JSON.stringify({ schemaVersion: 1, language: 'fr', forms: formsMap }),
  );
  const attributionSrc = path.join(frDir, 'ATTRIBUTION.md');
  if (fs.existsSync(attributionSrc)) {
    fs.copyFileSync(attributionSrc, path.join(catalogOut, 'ATTRIBUTION.md'));
  }

  const chapterCount = stories.reduce((n, s) => n + s.chapters.length, 0);
  const sentenceCount = stories.reduce(
    (n, s) => n + s.chapters.reduce((m, c) => m + c.sentences.length, 0),
    0,
  );
  const summary = {
    language: 'fr',
    stories: stories.length,
    chapters: chapterCount,
    sentences: sentenceCount,
    tokens: tokenCount,
    mappedTokens,
    tokensWithoutDictionaryEntry: missingTokens,
    dictionaryEntries: dictionary.length,
    dictionaryWithAudio: audioKeyHits,
    dictionaryWithoutAudio: dictionary.length - audioKeyHits,
    forms: formCount,
    formKeys: Object.keys(formsMap).length,
    covers: fs.existsSync(coversOut) ? fs.readdirSync(coversOut).filter((f) => f.endsWith('.svg')).length : 0,
    referencedAssetsMissing: exoticFilesMissing,
    missingAudioWords: missingAudio,
    catalogBytes: fs.statSync(path.join(catalogOut, 'catalog.json')).size,
    dictionaryBytes: fs.statSync(path.join(catalogOut, 'dictionary.json')).size,
    formsBytes: fs.statSync(path.join(catalogOut, 'forms.json')).size,
  };

  if (stories.length !== 19) throw new Error(`Expected 19 bundled French stories, got ${stories.length}`);
  if (chapterCount !== 57) throw new Error(`Expected 57 bundled French chapters, got ${chapterCount}`);
  if (sentenceCount !== 285) throw new Error(`Expected 285 bundled French sentences, got ${sentenceCount}`);
  if (tokenCount !== 2975) throw new Error(`Expected 2975 bundled French tokens, got ${tokenCount}`);
  if (missingTokens !== 0) throw new Error(`Expected 0 unresolved French tokens, got ${missingTokens}`);
  if (dictionary.length !== 520) throw new Error(`Expected 520 French dictionary entries, got ${dictionary.length}`);
  if (audioKeyHits !== 520) throw new Error(`Expected 520 French dictionary audio clips, got ${audioKeyHits}`);
  if (formCount !== 4685) throw new Error(`Expected 4685 French forms, got ${formCount}`);
  if (exoticFilesMissing > 0) {
    throw new Error(`Missing ${exoticFilesMissing} referenced French media files`);
  }
  return summary;
}

const { language } = parseArgs(process.argv.slice(2));
if (language === 'zh' || language === 'all') {
  console.log(JSON.stringify(buildChinese(), null, 2));
}
if (language === 'ru' || language === 'all') {
  console.log(JSON.stringify(buildRussian(), null, 2));
}
if (language === 'es' || language === 'all') {
  console.log(JSON.stringify(buildSpanish(), null, 2));
}
if (language === 'fr' || language === 'all') {
  console.log(JSON.stringify(buildFrench(), null, 2));
}
