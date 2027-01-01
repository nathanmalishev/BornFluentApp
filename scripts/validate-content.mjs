#!/usr/bin/env node
/**
 * Validates the bundled Chinese/Russian content counts and required metadata.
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

const ruStories = readJson('content/ru/stories.json').stories;
const ruWords = readJson('content/ru/words.json');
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

console.log(
  JSON.stringify(
    {
      ok: true,
      sourceStories: 19,
      bundledStories: 9,
      bundledChapters: builtChapters,
      bundledSentences: builtSentences,
      bundledTokens: builtTokens,
      dictionary: 317,
      forms: 2135,
      covers,
      seedFiles,
    },
    null,
    2,
  ),
);
