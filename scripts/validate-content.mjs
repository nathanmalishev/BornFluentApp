#!/usr/bin/env node
/**
 * Validates the bundled Chinese/Russian/Spanish/French content counts and metadata.
 * Run after `node scripts/build-content.mjs --language all`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));
const assert = (cond, message) => {
  if (!cond) throw new Error(message);
};

const zhStories = readJson('content/stories.json').stories;
const ruStories = readJson('content/ru/stories.json').stories;
const ruWords = readJson('content/ru/words.json');
const esStories = readJson('content/es/stories.json').stories;
const esWords = readJson('content/es/words.json');
const frStories = readJson('content/fr/stories.json').stories;
const frWords = readJson('content/fr/words.json');
const zhChapters = zhStories.reduce((n, s) => n + (s.chapters || []).length, 0);
const zhSentences = zhStories.reduce(
  (n, s) => n + (s.chapters || []).reduce((m, c) => m + (c.sentences || []).length, 0),
  0,
);
const zhTokens = zhStories.reduce(
  (n, s) =>
    n +
    (s.chapters || []).reduce(
      (m, c) =>
        m + (c.sentences || []).reduce((k, se) => k + (se.tokens || []).length, 0),
      0,
    ),
  0,
);
const chapters = ruStories.reduce((n, s) => n + (s.chapters || []).length, 0);
const sentences = ruStories.reduce(
  (n, s) => n + (s.chapters || []).reduce((m, c) => m + (c.sentences || []).length, 0),
  0,
);
const tokens = ruStories.reduce(
  (n, s) =>
    n +
    (s.chapters || []).reduce(
      (m, c) =>
        m + (c.sentences || []).reduce((k, se) => k + (se.tokens || []).length, 0),
      0,
    ),
  0,
);
const forms = ruWords.reduce((n, w) => n + (w.forms || []).length, 0);
const countFiles = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).reduce((n, entry) => {
    if (entry.isDirectory()) return n + countFiles(path.join(dir, entry.name));
    if (entry.isFile()) return n + 1;
    return n;
  }, 0);
const covers = countFiles(path.join(root, 'content/ru/seed/covers'));
const seedFiles = countFiles(path.join(root, 'content/ru/seed'));
const zhCovers = countFiles(path.join(root, 'content/seed/covers'));
const zhSeedFiles = countFiles(path.join(root, 'content/seed'));


const esChapters = esStories.reduce((n, s) => n + (s.chapters || []).length, 0);
const esSentences = esStories.reduce(
  (n, s) => n + (s.chapters || []).reduce((m, c) => m + (c.sentences || []).length, 0),
  0,
);
const esTokens = esStories.reduce(
  (n, s) =>
    n +
    (s.chapters || []).reduce(
      (m, c) => m + (c.sentences || []).reduce((k, se) => k + (se.tokens || []).length, 0),
      0,
    ),
  0,
);
const esForms = esWords.reduce((n, w) => n + (w.forms || []).length, 0);
const esCovers = countFiles(path.join(root, 'content/es/seed/covers'));
const esSeedFiles = countFiles(path.join(root, 'content/es/seed'));

const frChapters = frStories.reduce((n, s) => n + (s.chapters || []).length, 0);
const frSentences = frStories.reduce(
  (n, s) => n + (s.chapters || []).reduce((m, c) => m + (c.sentences || []).length, 0),
  0,
);
const frTokens = frStories.reduce(
  (n, s) =>
    n +
    (s.chapters || []).reduce(
      (m, c) =>
        m + (c.sentences || []).reduce((k, se) => k + (se.tokens || []).length, 0),
      0,
    ),
  0,
);
const frForms = frWords.reduce((n, w) => n + (w.forms || []).length, 0);
const frCovers = countFiles(path.join(root, 'content/fr/seed/covers'));
const frSeedFiles = countFiles(path.join(root, 'content/fr/seed'));

assert(frStories.length === 19, `Expected 19 FR stories, got ${frStories.length}`);
assert(frChapters === 57, `Expected 57 FR chapters, got ${frChapters}`);
assert(frSentences === 285, `Expected 285 FR sentences, got ${frSentences}`);
assert(frTokens === 2975, `Expected 2975 FR tokens, got ${frTokens}`);
assert(frWords.length === 520, `Expected 520 FR dictionary entries, got ${frWords.length}`);
assert(frForms === 4685, `Expected 4685 FR forms, got ${frForms}`);
assert(frCovers === 19, `Expected 19 FR covers, got ${frCovers}`);
assert(frSeedFiles === 1535, `Expected 1535 FR seed files, got ${frSeedFiles}`);
assert(fs.existsSync(path.join(root, 'content/fr/ATTRIBUTION.md')), 'Missing content/fr/ATTRIBUTION.md');
assert(
  fs.existsSync(path.join(root, 'app/public/content/fr/ATTRIBUTION.md')),
  'Missing app/public/content/fr/ATTRIBUTION.md',
);
assert(
  fs.readFileSync(path.join(root, 'app/public/content/fr/ATTRIBUTION.md'), 'utf8') ===
    fs.readFileSync(path.join(root, 'content/fr/ATTRIBUTION.md'), 'utf8'),
  'Bundled FR ATTRIBUTION.md must match content/fr/ATTRIBUTION.md',
);

assert(esStories.length === 37, `Expected 37 ES stories, got ${esStories.length}`);
assert(esChapters === 111, `Expected 111 ES chapters, got ${esChapters}`);
assert(esSentences === 573, `Expected 573 ES sentences, got ${esSentences}`);
assert(esTokens === 4967, `Expected 4967 ES tokens, got ${esTokens}`);
assert(esWords.length === 549, `Expected 549 ES dictionary entries, got ${esWords.length}`);
assert(esForms === 3971, `Expected 3971 ES forms, got ${esForms}`);
assert(esCovers === 37, `Expected 37 ES covers, got ${esCovers}`);
assert(esSeedFiles === 2212, `Expected 2212 ES seed files, got ${esSeedFiles}`);
assert(fs.existsSync(path.join(root, 'content/es/ATTRIBUTION.md')), 'Missing content/es/ATTRIBUTION.md');
assert(
  fs.existsSync(path.join(root, 'app/public/content/es/ATTRIBUTION.md')),
  'Missing app/public/content/es/ATTRIBUTION.md',
);
assert(
  fs.readFileSync(path.join(root, 'app/public/content/es/ATTRIBUTION.md'), 'utf8') ===
    fs.readFileSync(path.join(root, 'content/es/ATTRIBUTION.md'), 'utf8'),
  'Bundled ES ATTRIBUTION.md must match content/es/ATTRIBUTION.md',
);

assert(zhStories.length === 156, `Expected 156 ZH stories, got ${zhStories.length}`);
assert(zhChapters === 310, `Expected 310 ZH chapters, got ${zhChapters}`);
assert(zhSentences === 2400, `Expected 2400 ZH sentences, got ${zhSentences}`);
assert(zhTokens === 21526, `Expected 21526 ZH tokens, got ${zhTokens}`);
assert(zhCovers === 156, `Expected 156 ZH covers, got ${zhCovers}`);
assert(zhSeedFiles === 16311, `Expected 16311 ZH seed files, got ${zhSeedFiles}`);

assert(ruStories.length === 19, `Expected 19 RU stories, got ${ruStories.length}`);
assert(chapters === 57, `Expected 57 RU chapters, got ${chapters}`);
assert(sentences === 319, `Expected 319 RU sentences, got ${sentences}`);
assert(tokens === 3295, `Expected 3295 RU tokens, got ${tokens}`);
assert(ruWords.length === 317, `Expected 317 RU dictionary entries, got ${ruWords.length}`);
assert(forms === 2135, `Expected 2135 RU forms, got ${forms}`);
assert(covers === 19, `Expected 19 RU covers, got ${covers}`);
assert(seedFiles === 992, `Expected 992 RU seed files, got ${seedFiles}`);
assert(fs.existsSync(path.join(root, 'content/ru/ATTRIBUTION.md')), 'Missing content/ru/ATTRIBUTION.md');
assert(
  fs.existsSync(path.join(root, 'app/public/content/ru/ATTRIBUTION.md')),
  'Missing app/public/content/ru/ATTRIBUTION.md',
);

const zhCatalog = readJson('app/public/content/catalog.json');
const zhDictionary = readJson('app/public/content/dictionary.json');
const zhBuiltChapters = zhCatalog.stories.reduce((n, s) => n + (s.chapters || []).length, 0);
const zhBuiltSentences = zhCatalog.stories.reduce(
  (n, s) => n + (s.chapters || []).reduce((m, c) => m + (c.sentences || []).length, 0),
  0,
);
const zhBuiltTokens = zhCatalog.stories.reduce(
  (n, s) =>
    n +
    (s.chapters || []).reduce(
      (m, c) =>
        m + (c.sentences || []).reduce((k, se) => k + (se.tokens || []).length, 0),
      0,
    ),
  0,
);
assert(zhCatalog.stories.length === 156, 'Built ZH catalog must contain 156 stories');
assert(zhBuiltChapters === 310, `Expected 310 bundled ZH chapters, got ${zhBuiltChapters}`);
assert(zhBuiltSentences === 2400, `Expected 2400 bundled ZH sentences, got ${zhBuiltSentences}`);
assert(zhBuiltTokens === 21526, `Expected 21526 bundled ZH tokens, got ${zhBuiltTokens}`);
assert(
  zhCatalog.stories.every((story, index) => story.id === index + 1),
  'Built ZH catalog story IDs must be sequential from 1',
);
assert(zhDictionary.entries.length === 11008, 'Built ZH dictionary must contain 11008 entries');
assert(
  zhDictionary.entries.every(
    (entry) => typeof entry.audioKey === 'string' && entry.audioKey.startsWith('seed/audio/words/'),
  ),
  'ZH dictionary audio keys must use seed/audio/words/',
);
assert(
  zhCatalog.stories.map((story) => story.slug).join(',') ===
    zhStories.map((story) => story.slug).join(','),
  'Built ZH catalog story order must match the source manifest',
);
for (const story of zhCatalog.stories) {
  assert(
    story.coverUrl && story.coverKey,
    `ZH story ${story.slug}: every bundled story must have a cover`,
  );
  const builtCover = path.join(root, 'app/public', String(story.coverUrl).replace(/^\//, ''));
  assert(fs.existsSync(builtCover), `ZH story ${story.slug}: missing built cover ${story.coverUrl}`);
  const sourceCover = String(story.coverKey).replace(/^seed\//, '');
  assert(
    fs.existsSync(path.join(root, 'content/seed', sourceCover)),
    `ZH story ${story.slug}: missing source cover ${story.coverKey}`,
  );
  const audioKeys = [];
  for (const chapter of story.chapters || []) {
    if (chapter.audioKey) audioKeys.push(chapter.audioKey);
    for (const sentence of chapter.sentences || []) {
      if (sentence.audioKey) audioKeys.push(sentence.audioKey);
      if (sentence.englishAudioKey) audioKeys.push(sentence.englishAudioKey);
    }
  }
  assert(audioKeys.length > 0, `ZH story ${story.slug}: every bundled story must have audio`);
  for (const key of audioKeys) {
    assert(key.startsWith('seed/'), `ZH story ${story.slug}: audio key must use seed/: ${key}`);
    const rel = key.replace(/^seed\//, '');
    assert(
      fs.existsSync(path.join(root, 'content/seed', rel)),
      `ZH story ${story.slug}: missing audio file ${key}`,
    );
  }
}
for (const entry of zhDictionary.entries) {
  const rel = entry.audioKey.replace(/^seed\//, '');
  assert(
    fs.existsSync(path.join(root, 'content/seed', rel)),
    `ZH dictionary entry ${entry.simplified}: missing audio file ${entry.audioKey}`,
  );
}
const zhBuiltCovers = fs
  .readdirSync(path.join(root, 'app/public/covers'), { withFileTypes: true })
  .filter((entry) => entry.isFile()).length;
assert(zhBuiltCovers === 156, `Expected 156 bundled ZH covers, got ${zhBuiltCovers}`);

const catalog = readJson('app/public/content/ru/catalog.json');
const dictionary = readJson('app/public/content/ru/dictionary.json');
const formsFile = readJson('app/public/content/ru/forms.json');
// The source manifest keeps 19 reference stories (9 legacy stories first for
// stable mobile IDs, then 10 appended stories). The bundled catalog excludes
// the 10 stories whose dialogue speakers reuse voices or hide quoted speech in
// narrator lines, leaving the 9 legacy stories with clean speaker continuity.
assert(catalog.stories.length === 9, 'Built RU catalog must contain 9 stories');
const builtChapters = catalog.stories.reduce((n, s) => n + (s.chapters || []).length, 0);
const builtSentences = catalog.stories.reduce(
  (n, s) => n + (s.chapters || []).reduce((m, c) => m + (c.sentences || []).length, 0),
  0,
);
const builtTokens = catalog.stories.reduce(
  (n, s) =>
    n +
    (s.chapters || []).reduce(
      (m, c) =>
        m + (c.sentences || []).reduce((k, se) => k + (se.tokens || []).length, 0),
      0,
    ),
  0,
);
assert(builtChapters === 27, `Expected 27 bundled RU chapters, got ${builtChapters}`);
assert(builtSentences === 153, `Expected 153 bundled RU sentences, got ${builtSentences}`);
assert(builtTokens === 2062, `Expected 2062 bundled RU tokens, got ${builtTokens}`);
assert(
  catalog.stories.every((s) => s.coverUrl && s.coverKey),
  'Every bundled RU story must have a cover',
);
assert(
  catalog.stories.every((s) =>
    (s.chapters || []).some(
      (c) => c.audioKey || (c.sentences || []).some((se) => se.audioKey),
    ),
  ),
  'Every bundled RU story must have playable audio',
);
const ruVoiceGender = (voice) => (/DmitryNeural/i.test(voice)
  ? 'male'
  : /(Svetlana|Dariya)Neural/i.test(voice)
    ? 'female'
    : null);
for (const story of catalog.stories) {
  const cast = story.cast || {};
  const voices = cast.voices || {};
  const genders = cast.genders || {};
  const speakers = new Set();
  for (const chapter of story.chapters || []) {
    for (const sentence of chapter.sentences || []) {
      const speaker = sentence.speaker || 'narrator';
      speakers.add(speaker);
      assert(
        speaker === 'narrator' || (cast.characters || []).includes(speaker),
        `RU story ${story.slug}: invalid speaker ${speaker}`,
      );
      if (speaker === 'narrator' && /[«»"]/.test(sentence.zhText || '')) {
        const selfQuote =
          /(^|[\s,(])я\s+[^.!?]*(сказал|сказала|спросил|спросила|ответил|ответила|говорю|подумал|подумала)/iu.test(
            sentence.zhText,
          );
        assert(selfQuote, `RU story ${story.slug}: quoted speech in narrator sentence`);
      }
    }
  }
  const assigned = [];
  for (const speaker of speakers) {
    const voice = voices[speaker];
    assert(voice, `RU story ${story.slug}: speaker ${speaker} has no voice`);
    assigned.push(voice);
    const expected = genders[speaker];
    const actual = ruVoiceGender(voice);
    assert(
      !expected || !actual || expected === actual,
      `RU story ${story.slug}: voice gender mismatch for ${speaker}`,
    );
  }
  assert(
    new Set(assigned).size === assigned.length,
    `RU story ${story.slug}: speakers share a voice`,
  );
}
assert(dictionary.entries.length === 317, 'Built RU dictionary must contain 317 entries');
assert(Object.keys(formsFile.forms).length === 2114, 'Built RU forms lookup must contain 2114 keys');
const audioKeys = dictionary.entries.filter((e) => e.audioKey).length;
assert(audioKeys === 274, `Expected 274 RU dictionary audio keys, got ${audioKeys}`);
const builtCovers = countFiles(path.join(root, 'app/public/covers/ru'));
assert(builtCovers === 9, `Expected 9 bundled RU covers, got ${builtCovers}`);
// No cross-language media keys.
assert(
  dictionary.entries.every((e) => !e.audioKey || e.audioKey.startsWith('ru/seed/')),
  'RU dictionary audio keys must use ru/seed/',
);


const esCatalog = readJson('app/public/content/es/catalog.json');
const esDictionary = readJson('app/public/content/es/dictionary.json');
const esFormsFile = readJson('app/public/content/es/forms.json');
assert(esCatalog.language === 'es', 'Built ES catalog must be marked language es');
assert(esCatalog.stories.length === 37, 'Built ES catalog must contain 37 stories');
assert(
  esCatalog.stories.every((story, index) => story.id === index + 1),
  'Built ES catalog story IDs must be sequential from 1',
);
assert(
  esCatalog.stories.map((story) => story.slug).join(',') ===
    esStories.map((story) => story.slug).join(','),
  'Built ES catalog story order must match the source manifest',
);
const esBuiltChapters = esCatalog.stories.reduce((n, s) => n + (s.chapters || []).length, 0);
const esBuiltSentences = esCatalog.stories.reduce(
  (n, s) => n + (s.chapters || []).reduce((m, c) => m + (c.sentences || []).length, 0),
  0,
);
const esBuiltTokens = esCatalog.stories.reduce(
  (n, s) =>
    n +
    (s.chapters || []).reduce(
      (m, c) => m + (c.sentences || []).reduce((k, se) => k + (se.tokens || []).length, 0),
      0,
    ),
  0,
);
assert(esBuiltChapters === 111, `Expected 111 bundled ES chapters, got ${esBuiltChapters}`);
assert(esBuiltSentences === 573, `Expected 573 bundled ES sentences, got ${esBuiltSentences}`);
assert(esBuiltTokens === 4967, `Expected 4967 bundled ES tokens, got ${esBuiltTokens}`);
const ES_VOICE_GENDERS = {
  'es-ES-ElviraNeural': 'female',
  'es-ES-XimenaNeural': 'female',
  'es-ES-AlvaroNeural': 'male',
};
const esVoiceGender = (voice) => ES_VOICE_GENDERS[String(voice || '')] ?? null;
for (const story of esCatalog.stories) {
  assert(
    story.language === 'es' && story.coverUrl && story.coverKey,
    `ES story ${story.slug}: every bundled story must have a cover`,
  );
  const builtCover = path.join(root, 'app/public', String(story.coverUrl).replace(/^\//, ''));
  assert(fs.existsSync(builtCover), `ES story ${story.slug}: missing built cover ${story.coverUrl}`);
  assert(String(story.coverKey).startsWith('es/seed/'), `ES story ${story.slug}: coverKey must use es/seed/`);
  const sourceCover = String(story.coverKey).replace(/^es\/seed\//, '');
  assert(
    fs.existsSync(path.join(root, 'content/es/seed', sourceCover)),
    `ES story ${story.slug}: missing source cover ${story.coverKey}`,
  );
  const audioKeys = [];
  for (const chapter of story.chapters || []) {
    assert(
      typeof chapter.audioKey === 'string' && chapter.audioKey.startsWith('es/seed/'),
      `ES story ${story.slug}: every chapter must have an es/seed audioKey`,
    );
    audioKeys.push(chapter.audioKey);
    for (const sentence of chapter.sentences || []) {
      assert(
        typeof sentence.audioKey === 'string' && sentence.audioKey.startsWith('es/seed/'),
        `ES story ${story.slug}: every sentence must have an es/seed audioKey`,
      );
      assert(
        typeof sentence.englishAudioKey === 'string' &&
          sentence.englishAudioKey.startsWith('es/seed/'),
        `ES story ${story.slug}: every sentence must have an es/seed englishAudioKey`,
      );
      audioKeys.push(sentence.audioKey, sentence.englishAudioKey);
      assert(
        sentence.tokens.every((token) => typeof token.dictionaryEntryId === 'number'),
        `ES story ${story.slug}: every token must map to a dictionary entry`,
      );
      assert(sentence.pinyin && sentence.enText, `ES story ${story.slug}: sentence needs reading + English`);
    }
  }
  assert(audioKeys.length > 0, `ES story ${story.slug}: every bundled story must have audio`);
  for (const key of audioKeys) {
    assert(key.startsWith('es/seed/'), `ES story ${story.slug}: audio key must use es/seed/: ${key}`);
    const rel = key.replace(/^es\/seed\//, '');
    assert(
      fs.existsSync(path.join(root, 'content/es/seed', rel)),
      `ES story ${story.slug}: missing audio file ${key}`,
    );
  }
  const cast = story.cast || {};
  const voices = cast.voices || {};
  const genders = cast.genders || {};
  const speakers = new Set();
  for (const chapter of story.chapters || []) {
    for (const sentence of chapter.sentences || []) {
      speakers.add(sentence.speaker || 'narrator');
    }
  }
  for (const speaker of speakers) {
    assert(
      speaker === 'narrator' || (cast.characters || []).includes(speaker),
      `ES story ${story.slug}: invalid speaker ${speaker}`,
    );
    const voice = voices[speaker];
    assert(voice, `ES story ${story.slug}: speaker ${speaker} has no voice`);
    const expected = genders[speaker];
    const actual = esVoiceGender(voice);
    assert(
      actual !== null,
      `ES story ${story.slug}: voice ${voice} is not an allowed Spanish voice`,
    );
    assert(
      !expected || expected === actual,
      `ES story ${story.slug}: voice gender mismatch for ${speaker}`,
    );
  }
  assert(
    new Set([...speakers].map((speaker) => voices[speaker])).size === speakers.size,
    `ES story ${story.slug}: speakers share a voice`,
  );
}
assert(esDictionary.language === 'es', 'Built ES dictionary must be marked language es');
assert(esDictionary.entries.length === 549, 'Built ES dictionary must contain 549 entries');
assert(
  esDictionary.entries.every(
    (entry) => typeof entry.audioKey === 'string' && entry.audioKey.startsWith('es/seed/audio/words/'),
  ),
  'ES dictionary audio keys must use es/seed/audio/words/',
);
for (const entry of esDictionary.entries) {
  const rel = entry.audioKey.replace(/^es\/seed\//, '');
  assert(
    fs.existsSync(path.join(root, 'content/es/seed', rel)),
    `ES dictionary entry ${entry.simplified}: missing audio file ${entry.audioKey}`,
  );
  assert(entry.hskLevel >= 1 && entry.hskLevel <= 6, `ES dictionary entry ${entry.simplified}: CEFR level must be 1..6`);
}
assert(Object.keys(esFormsFile.forms).length === 3939, 'Built ES forms lookup must contain 3939 keys');
const normalizeEsForm = (value) =>
  String(value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFC');
for (const entry of esDictionary.entries) {
  assert(
    esFormsFile.forms[normalizeEsForm(entry.simplified)] === entry.id,
    `ES forms lookup must resolve headword ${entry.simplified} to ${entry.id}`,
  );
}
const esEntryIds = new Set(esDictionary.entries.map((entry) => entry.id));
for (const [form, entryId] of Object.entries(esFormsFile.forms)) {
  assert(
    Number.isInteger(entryId) && esEntryIds.has(entryId),
    `ES forms lookup ${form} must map to a valid dictionary entry id`,
  );
}
const esBuiltCovers = countFiles(path.join(root, 'app/public/covers/es'));
assert(esBuiltCovers === 37, `Expected 37 bundled ES covers, got ${esBuiltCovers}`);

const frCatalog = readJson('app/public/content/fr/catalog.json');
const frDictionary = readJson('app/public/content/fr/dictionary.json');
const frFormsFile = readJson('app/public/content/fr/forms.json');
assert(frCatalog.language === 'fr', 'Built FR catalog must be marked language fr');
assert(frCatalog.stories.length === 19, 'Built FR catalog must contain 19 stories');
assert(
  frCatalog.stories.every((story, index) => story.id === index + 1),
  'Built FR catalog story IDs must be sequential from 1',
);
assert(
  frCatalog.stories.map((story) => story.slug).join(',') ===
    frStories.map((story) => story.slug).join(','),
  'Built FR catalog story order must match the source manifest',
);
const frBuiltChapters = frCatalog.stories.reduce((n, s) => n + (s.chapters || []).length, 0);
const frBuiltSentences = frCatalog.stories.reduce(
  (n, s) => n + (s.chapters || []).reduce((m, c) => m + (c.sentences || []).length, 0),
  0,
);
const frBuiltTokens = frCatalog.stories.reduce(
  (n, s) =>
    n +
    (s.chapters || []).reduce(
      (m, c) =>
        m + (c.sentences || []).reduce((k, se) => k + (se.tokens || []).length, 0),
      0,
    ),
  0,
);
assert(frBuiltChapters === 57, `Expected 57 bundled FR chapters, got ${frBuiltChapters}`);
assert(frBuiltSentences === 285, `Expected 285 bundled FR sentences, got ${frBuiltSentences}`);
assert(frBuiltTokens === 2975, `Expected 2975 bundled FR tokens, got ${frBuiltTokens}`);
const FR_VOICE_GENDERS = {
  'fr-FR-DeniseNeural': 'female',
  'fr-FR-EloiseNeural': 'female',
  'fr-FR-HenriNeural': 'male',
};
const frVoiceGender = (voice) => FR_VOICE_GENDERS[String(voice || '')] ?? null;
for (const story of frCatalog.stories) {
  assert(
    story.language === 'fr' && story.coverUrl && story.coverKey,
    `FR story ${story.slug}: every bundled story must have a cover`,
  );
  const builtCover = path.join(root, 'app/public', String(story.coverUrl).replace(/^\//, ''));
  assert(fs.existsSync(builtCover), `FR story ${story.slug}: missing built cover ${story.coverUrl}`);
  assert(String(story.coverKey).startsWith('fr/seed/'), `FR story ${story.slug}: coverKey must use fr/seed/`);
  const sourceCover = String(story.coverKey).replace(/^fr\/seed\//, '');
  assert(
    fs.existsSync(path.join(root, 'content/fr/seed', sourceCover)),
    `FR story ${story.slug}: missing source cover ${story.coverKey}`,
  );
  const audioKeys = [];
  for (const chapter of story.chapters || []) {
    assert(
      typeof chapter.audioKey === 'string' && chapter.audioKey.startsWith('fr/seed/'),
      `FR story ${story.slug}: every chapter must have an fr/seed audioKey`,
    );
    audioKeys.push(chapter.audioKey);
    for (const sentence of chapter.sentences || []) {
      assert(
        typeof sentence.audioKey === 'string' && sentence.audioKey.startsWith('fr/seed/'),
        `FR story ${story.slug}: every sentence must have an fr/seed audioKey`,
      );
      assert(
        typeof sentence.englishAudioKey === 'string' &&
          sentence.englishAudioKey.startsWith('fr/seed/'),
        `FR story ${story.slug}: every sentence must have an fr/seed englishAudioKey`,
      );
      audioKeys.push(sentence.audioKey, sentence.englishAudioKey);
      assert(
        sentence.tokens.every((token) => typeof token.dictionaryEntryId === 'number'),
        `FR story ${story.slug}: every token must map to a dictionary entry`,
      );
      assert(sentence.pinyin && sentence.enText, `FR story ${story.slug}: sentence needs reading + English`);
    }
  }
  assert(audioKeys.length > 0, `FR story ${story.slug}: every bundled story must have audio`);
  for (const key of audioKeys) {
    assert(key.startsWith('fr/seed/'), `FR story ${story.slug}: audio key must use fr/seed/: ${key}`);
    const rel = key.replace(/^fr\/seed\//, '');
    assert(
      fs.existsSync(path.join(root, 'content/fr/seed', rel)),
      `FR story ${story.slug}: missing audio file ${key}`,
    );
  }
  const cast = story.cast || {};
  const voices = cast.voices || {};
  const genders = cast.genders || {};
  const speakers = new Set();
  for (const chapter of story.chapters || []) {
    for (const sentence of chapter.sentences || []) {
      speakers.add(sentence.speaker || 'narrator');
    }
  }
  for (const speaker of speakers) {
    assert(
      speaker === 'narrator' || (cast.characters || []).includes(speaker),
      `FR story ${story.slug}: invalid speaker ${speaker}`,
    );
    const voice = voices[speaker];
    assert(voice, `FR story ${story.slug}: speaker ${speaker} has no voice`);
    const expected = genders[speaker];
    const actual = frVoiceGender(voice);
    assert(
      actual !== null,
      `FR story ${story.slug}: voice ${voice} is not an allowed French voice`,
    );
    assert(
      !expected || expected === actual,
      `FR story ${story.slug}: voice gender mismatch for ${speaker}`,
    );
  }
  assert(
    new Set([...speakers].map((speaker) => voices[speaker])).size === speakers.size,
    `FR story ${story.slug}: speakers share a voice`,
  );
}
assert(frDictionary.language === 'fr', 'Built FR dictionary must be marked language fr');
assert(frDictionary.entries.length === 520, 'Built FR dictionary must contain 520 entries');
assert(
  frDictionary.entries.every(
    (entry) => typeof entry.audioKey === 'string' && entry.audioKey.startsWith('fr/seed/audio/words/'),
  ),
  'FR dictionary audio keys must use fr/seed/audio/words/',
);
for (const entry of frDictionary.entries) {
  const rel = entry.audioKey.replace(/^fr\/seed\//, '');
  assert(
    fs.existsSync(path.join(root, 'content/fr/seed', rel)),
    `FR dictionary entry ${entry.simplified}: missing audio file ${entry.audioKey}`,
  );
  assert(entry.hskLevel >= 1 && entry.hskLevel <= 6, `FR dictionary entry ${entry.simplified}: CEFR level must be 1..6`);
}
assert(Object.keys(frFormsFile.forms).length === 4676, 'Built FR forms lookup must contain 4676 keys');
const normalizeFrForm = (value) =>
  String(value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFC');
for (const entry of frDictionary.entries) {
  assert(
    frFormsFile.forms[normalizeFrForm(entry.simplified)] === entry.id,
    `FR forms lookup must resolve headword ${entry.simplified} to ${entry.id}`,
  );
}
const frEntryIds = new Set(frDictionary.entries.map((entry) => entry.id));
for (const [form, entryId] of Object.entries(frFormsFile.forms)) {
  assert(
    Number.isInteger(entryId) && frEntryIds.has(entryId),
    `FR forms lookup ${form} must map to a valid dictionary entry id`,
  );
}
for (const story of frCatalog.stories) {
  for (const chapter of story.chapters || []) {
    for (const sentence of chapter.sentences || []) {
      for (const token of sentence.tokens || []) {
        assert(
          frEntryIds.has(token.dictionaryEntryId),
          `FR story ${story.slug}: token ${token.surface} references unknown dictionary entry ${token.dictionaryEntryId}`,
        );
      }
    }
  }
}
for (const word of frWords) {
  const normalizedHeadword = normalizeFrForm(word.simplified);
  assert(
    frFormsFile.forms[normalizedHeadword] != null,
    `FR source headword ${word.simplified} missing from built forms lookup`,
  );
  for (const form of word.forms || []) {
    const surface = typeof form === 'string' ? form : form?.surface;
    if (typeof surface !== 'string' || surface.trim() === '') continue;
    const normalizedForm = normalizeFrForm(surface);
    assert(
      frFormsFile.forms[normalizedForm] != null,
      `FR source form ${surface} missing from built forms lookup`,
    );
  }
}
const frBuiltCovers = countFiles(path.join(root, 'app/public/covers/fr'));
assert(frBuiltCovers === 19, `Expected 19 bundled FR covers, got ${frBuiltCovers}`);

console.log(
  JSON.stringify(
    {
      ok: true,
      zhStories: zhStories.length,
      zhChapters,
      zhSentences,
      zhTokens,
      sourceStories: ruStories.length,
      bundledStories: catalog.stories.length,
      bundledChapters: builtChapters,
      bundledSentences: builtSentences,
      bundledTokens: builtTokens,
      dictionary: 317,
      forms: 2135,
      covers,
      seedFiles,
      esStories: esStories.length,
      esChapters: esBuiltChapters,
      esSentences: esBuiltSentences,
      esTokens: esBuiltTokens,
      esDictionary: esDictionary.entries.length,
      esForms: 3939,
      esCovers,
      esSeedFiles,
      frStories: frStories.length,
      frChapters: frBuiltChapters,
      frSentences: frBuiltSentences,
      frTokens: frBuiltTokens,
      frDictionary: frDictionary.entries.length,
      frForms: 4676,
      frCovers: frBuiltCovers,
      frSeedFiles,
    },
    null,
    2,
  ),
);
