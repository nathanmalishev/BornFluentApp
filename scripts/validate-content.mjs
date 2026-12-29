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

assert(ruStories.length === 23, `Expected 23 RU stories, got ${ruStories.length}`);
assert(chapters === 69, `Expected 69 RU chapters, got ${chapters}`);
assert(sentences === 367, `Expected 367 RU sentences, got ${sentences}`);
assert(tokens === 3495, `Expected 3495 RU tokens, got ${tokens}`);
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
assert(catalog.stories.length === 23, 'Built RU catalog must contain 23 stories');
assert(dictionary.entries.length === 317, 'Built RU dictionary must contain 317 entries');
assert(Object.keys(formsFile.forms).length === 2114, 'Built RU forms lookup must contain 2114 keys');
const audioKeys = dictionary.entries.filter((e) => e.audioKey).length;
assert(audioKeys === 274, `Expected 274 RU dictionary audio keys, got ${audioKeys}`);
const builtCovers = countFiles(path.join(root, 'app/public/covers/ru'));
assert(builtCovers === 19, `Expected 19 bundled RU covers, got ${builtCovers}`);
// No cross-language media keys.
assert(
  dictionary.entries.every((e) => !e.audioKey || e.audioKey.startsWith('ru/seed/')),
  'RU dictionary audio keys must use ru/seed/',
);

console.log(
  JSON.stringify(
    { ok: true, stories: 23, chapters, sentences, tokens, dictionary: 317, forms: 2135, covers, seedFiles },
    null,
    2,
  ),
);
