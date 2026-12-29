import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

function sha256Hex(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function normalizeForm(value) {
  return String(value ?? '').trim().toLowerCase().replace(/ё/g, 'е');
}

/**
 * Splits a word-list input. Chinese uses the reference punctuation/whitespace
 * split; Russian preserves hyphens and accepts commas/newlines/spaces.
 */
function parseWordList(input, language = 'zh') {
  if (typeof input === 'string') {
    if (language === 'ru') {
      return [
        ...new Set(
          input
            .split(/[,\n;]+/)
            .flatMap((part) => part.trim().split(/\s+/))
            .map((part) => part.trim())
            .filter(Boolean),
        ),
      ];
    }
    return [
      ...new Set(
        input
          .split(/[\s\p{P}\p{S}]+/u)
          .map((part) => part.trim())
          .filter(Boolean),
      ),
    ];
  }
  if (Array.isArray(input)) {
    return [
      ...new Set(
        input
          .filter((item) => typeof item === 'string')
          .map((item) => item.trim())
          .filter(Boolean),
      ),
    ];
  }
  return [];
}

function isHanOnly(value) {
  return typeof value === 'string' && value.length > 0 && /^\p{Script=Han}+$/u.test(value);
}

function isCyrillicWord(value) {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    /^[\p{Script=Cyrillic}\u0301ёЁ-]+$/u.test(value) &&
    /\p{Script=Cyrillic}/u.test(value)
  );
}

function russianLevelLabel(level) {
  const labels = { 1: 'A1', 2: 'A2', 3: 'B1', 4: 'B2', 5: 'C1', 6: 'C2' };
  return labels[level] ?? `A${level}`;
}

export function loadContent(repoRoot, language = 'zh') {
  const lang = language === 'ru' ? 'ru' : 'zh';
  const contentDir = path.join(
    repoRoot,
    'app',
    'public',
    'content',
    ...(lang === 'ru' ? ['ru'] : []),
  );
  const seedRoot = path.join(repoRoot, 'content', ...(lang === 'ru' ? ['ru', 'seed'] : ['seed']));
  const seedPrefix = lang === 'ru' ? 'ru/seed' : 'seed';

  const catalogRaw = JSON.parse(fs.readFileSync(path.join(contentDir, 'catalog.json'), 'utf8'));
  const dictionaryRaw = JSON.parse(fs.readFileSync(path.join(contentDir, 'dictionary.json'), 'utf8'));

  const stories = Array.isArray(catalogRaw.stories) ? catalogRaw.stories : [];
  const entries = Array.isArray(dictionaryRaw.entries) ? dictionaryRaw.entries : [];

  const catalogVersion = sha256Hex(Buffer.from(JSON.stringify(stories))).slice(0, 16);
  const catalogBody = Buffer.from(JSON.stringify({ version: catalogVersion, stories }));
  const catalogEtag = `"${sha256Hex(catalogBody).slice(0, 32)}"`;

  const dictionaryVersion = sha256Hex(Buffer.from(JSON.stringify(entries))).slice(0, 16);
  const dictionaryBody = Buffer.from(JSON.stringify({ version: dictionaryVersion, entries }));
  const dictionaryEtag = `"${sha256Hex(dictionaryBody).slice(0, 32)}"`;

  // Dictionary index for greedy longest-match recognition.
  const wordLevels = new Map();
  const dictionaryEntryIds = new Set();
  for (const entry of entries) {
    if (entry && entry.id != null) dictionaryEntryIds.add(entry.id);
    if (!entry || typeof entry.simplified !== 'string' || !entry.simplified) continue;
    const level = Number.isInteger(entry.hskLevel) ? entry.hskLevel : null;
    if (lang === 'ru') {
      const key = normalizeForm(entry.simplified);
      const existing = wordLevels.get(key);
      if (existing === undefined) wordLevels.set(key, level);
      else if (level != null && (existing == null || level < existing)) wordLevels.set(key, level);
    } else {
      const existing = wordLevels.get(entry.simplified);
      if (existing === undefined) {
        wordLevels.set(entry.simplified, level);
      } else if (level != null && (existing == null || level > existing)) {
        wordLevels.set(entry.simplified, level);
      }
    }
  }
  if (lang === 'ru') {
    // Russian inflected forms: normalized surface → entry id → level.
    const entryById = new Map(entries.map((entry) => [entry.id, entry]));
    try {
      const formsRaw = JSON.parse(fs.readFileSync(path.join(contentDir, 'forms.json'), 'utf8'));
      const forms = formsRaw && typeof formsRaw === 'object' ? formsRaw.forms || formsRaw : {};
      for (const [form, entryId] of Object.entries(forms)) {
        const entry = entryById.get(entryId);
        if (!entry) continue;
        const level = Number.isInteger(entry.hskLevel) ? entry.hskLevel : null;
        const key = normalizeForm(form);
        const existing = wordLevels.get(key);
        if (existing === undefined) wordLevels.set(key, level);
        else if (level != null && (existing == null || level < existing)) wordLevels.set(key, level);
      }
    } catch {
      /* forms lookup is optional */
    }
  }

  let maxWordLength = 1;
  for (const word of wordLevels.keys()) {
    const length = Array.from(word).length;
    if (length > maxWordLength) maxWordLength = length;
  }

  function greedyTokenize(chunk) {
    if (!isHanOnly(chunk)) return null;
    const chars = Array.from(chunk);
    const tokens = [];
    let index = 0;
    while (index < chars.length) {
      let matched = null;
      const maxTry = Math.min(maxWordLength, chars.length - index);
      for (let length = maxTry; length >= 1; length -= 1) {
        const candidate = chars.slice(index, index + length).join('');
        if (wordLevels.has(candidate)) {
          matched = { word: candidate, level: wordLevels.get(candidate), length };
          break;
        }
      }
      if (!matched) return null;
      tokens.push(matched);
      index += matched.length;
    }
    return tokens;
  }

  function levelForWord(word) {
    if (lang === 'ru') {
      if (!isCyrillicWord(word)) return null;
      const normalized = normalizeForm(word);
      if (wordLevels.has(normalized) && Number.isInteger(wordLevels.get(normalized))) {
        return wordLevels.get(normalized);
      }
      if (word.includes('-')) {
        const parts = word.split('-').filter(Boolean);
        const levels = parts.map((part) => wordLevels.get(normalizeForm(part)));
        if (parts.length > 0 && levels.every((level) => Number.isInteger(level))) {
          return Math.max(...levels);
        }
      }
      return null;
    }
    if (!isHanOnly(word)) return null;
    if (wordLevels.has(word) && Number.isInteger(wordLevels.get(word))) {
      return wordLevels.get(word);
    }
    const tokens = greedyTokenize(word);
    if (!tokens || tokens.length === 0) return null;
    if (tokens.some((token) => !Number.isInteger(token.level))) return null;
    return tokens.reduce((max, token) => Math.max(max, token.level), 0);
  }

  function wordListBreakdown(input) {
    const words = parseWordList(input, lang);
    const recognized = [];
    const unrecognized = [];
    const wordDetails = [];
    for (const word of words) {
      const level = levelForWord(word);
      if (Number.isInteger(level)) {
        recognized.push(word);
        wordDetails.push({ word, level });
      } else {
        unrecognized.push(word);
      }
    }
    return { recognized, unrecognized, wordDetails };
  }

  function validateWordList(input, selectedLevel) {
    const { recognized, unrecognized, wordDetails } = wordListBreakdown(input);
    const levels = wordDetails.map((detail) => detail.level);
    const suggested = levels.length > 0 ? Math.max(...levels) : null;
    const hint = { suggested, words: wordDetails };
    if (Number.isInteger(selectedLevel)) {
      const above = wordDetails.filter((detail) => detail.level > selectedLevel);
      if (above.length > 0 && suggested != null) {
        hint.selected_level = selectedLevel;
        hint.suggested_level = suggested;
        hint.above_words = above.map((detail) => detail.word);
        hint.above_count = above.length;
        if (lang === 'ru') {
          hint.message = `Some words are above ${russianLevelLabel(selectedLevel)}. Consider ${russianLevelLabel(suggested)} or higher.`;
        } else {
          hint.message = `Some words are above HSK ${selectedLevel}. Consider HSK ${suggested} or higher.`;
        }
      }
    }
    return { recognized, unrecognized, hsk_level_hint: hint };
  }

  // Sentence index for listening grading and practice target validation.
  const sentenceIndex = new Map();
  for (const story of stories) {
    for (const chapter of story.chapters || []) {
      for (const sentence of chapter.sentences || []) {
        sentenceIndex.set(sentence.id, {
          sentence,
          storyId: story.id,
          storyLevel: story.hskLevel,
          storyTitle: story.titleZh,
        });
      }
    }
  }

  // Demo community stories derived from the first two catalog stories.
  const communityEntries = [];
  const communityBase =
    lang === 'ru'
      ? [
          { base: stories[0], id: 9101, author: 'demo_writer', createdAt: '2026-01-04T10:00:00Z' },
          { base: stories[1], id: 9102, author: 'learner_active', createdAt: '2026-01-05T10:00:00Z' },
        ]
      : [
          { base: stories[0], id: 9001, author: 'demo_writer', createdAt: '2026-01-04T10:00:00Z' },
          { base: stories[1], id: 9002, author: 'learner_active', createdAt: '2026-01-05T10:00:00Z' },
        ];
  for (const { base, id, author, createdAt } of communityBase) {
    if (!base) continue;
    const story = JSON.parse(JSON.stringify(base));
    story.id = id;
    story.source = 'custom';
    story.status = 'published';
    const wordList = [];
    for (const chapter of story.chapters || []) {
      for (const sentence of chapter.sentences || []) {
        for (const token of sentence.tokens || []) {
          if (token && token.dictionaryEntryId != null && typeof token.surface === 'string') {
            if (!wordList.includes(token.surface)) wordList.push(token.surface);
            if (wordList.length >= 6) break;
          }
        }
        if (wordList.length >= 6) break;
      }
      if (wordList.length >= 6) break;
    }
    communityEntries.push({
      story,
      author_username: author,
      word_list: wordList,
      storyId: id,
      created_at: createdAt,
    });
  }

  const levels = lang === 'ru' ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 7, 8, 9];

  return {
    language: lang,
    repoRoot,
    contentDir,
    seedRoot,
    seedPrefix,
    stories,
    entries,
    catalogVersion,
    catalogBody,
    catalogEtag,
    dictionaryVersion,
    dictionaryBody,
    dictionaryEtag,
    dictionaryEntryIds,
    wordLevels,
    levels,
    parseWordList,
    levelForWord,
    greedyTokenize,
    wordListBreakdown,
    validateWordList,
    sentenceIndex,
    communityEntries,
  };
}

export { parseWordList };
