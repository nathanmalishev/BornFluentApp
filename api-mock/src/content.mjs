import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

function sha256Hex(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function normalizeForm(value) {
  return String(value ?? '').trim().toLowerCase().replace(/ё/g, 'е');
}

// Mirror Tokenizer.Spanish/French.normalize_form: trim, lowercase, NFC while keeping accents.
function normalizeLatinForm(value) {
  return String(value ?? '').trim().toLowerCase().normalize('NFC');
}

/**
 * Splits a word-list input. Chinese uses the reference punctuation/whitespace
 * split; Russian preserves hyphens and accepts commas/newlines/spaces;
 * Spanish/French split on any non-Latin character (hyphens/apostrophes are
 * separators).
 */
function parseWordList(input, language = 'zh') {
  if (typeof input === 'string') {
    if (language === 'es' || language === 'fr') {
      const seen = new Set();
      const out = [];
      for (const part of input.split(/[^\p{Script=Latin}\p{M}]+/u)) {
        const trimmed = part.trim();
        if (!trimmed) continue;
        const key = normalizeLatinForm(trimmed);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        out.push(trimmed);
      }
      return out;
    }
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
    const seen = new Set();
    const out = [];
    for (const item of input) {
      if (typeof item !== 'string') continue;
      const trimmed = item.trim();
      if (!trimmed) continue;
      if (language === 'es' || language === 'fr') {
        const key = normalizeLatinForm(trimmed);
        if (!key || seen.has(key)) continue;
        seen.add(key);
      } else if (out.includes(trimmed)) {
        continue;
      }
      out.push(trimmed);
    }
    return out;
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

function isLatinWord(value) {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    /^[\p{Script=Latin}\p{M}]+$/u.test(value) &&
    /\p{Script=Latin}/u.test(value)
  );
}

function cefrLevelLabel(level) {
  const labels = { 1: 'A1', 2: 'A2', 3: 'B1', 4: 'B2', 5: 'C1', 6: 'C2' };
  return labels[level] ?? `A${level}`;
}

const LATIN_ONLY_RE = /^[\p{Script=Latin}\p{M}]+(?:[ -][\p{Script=Latin}\p{M}]+)*$/u;
const LATIN_SPLIT_RE = /[\s,，、;；!?！？.。:：()（）\[\]【】"'“”‘’¿¡«»…\u2014\u2013]+/u;

function latinNonTargetTokens(input) {
  const sources = [];
  if (typeof input === 'string') sources.push(input);
  else if (Array.isArray(input)) {
    for (const item of input) if (typeof item === 'string') sources.push(item);
  }
  const tokens = [];
  for (const source of sources) {
    for (const part of source.split(LATIN_SPLIT_RE)) {
      const token = part.trim();
      if (!token) continue;
      if (LATIN_ONLY_RE.test(token)) continue;
      if (!tokens.includes(token)) tokens.push(token);
    }
  }
  return tokens;
}

function isBlankWordInput(input) {
  if (typeof input === 'string') return input.trim() === '';
  if (Array.isArray(input)) {
    const strings = input.filter((item) => typeof item === 'string');
    return strings.length === 0 || strings.every((item) => item.trim() === '');
  }
  return true;
}

const CEFR_LABEL_TO_LEVEL = { A1: 1, A2: 2, B1: 3, B2: 4, C1: 5, C2: 6 };

export function loadContent(repoRoot, language = 'zh') {
  const lang = language === 'ru' || language === 'es' || language === 'fr' ? language : 'zh';
  const contentDir = path.join(
    repoRoot,
    'app',
    'public',
    'content',
    ...(lang === 'zh' ? [] : [lang]),
  );
  const seedRoot = path.join(repoRoot, 'content', ...(lang === 'zh' ? ['seed'] : [lang, 'seed']));
  const seedPrefix = lang === 'zh' ? 'seed' : `${lang}/seed`;

  function parseLevel(raw) {
    if (typeof raw === 'number') {
      if (!Number.isInteger(raw)) return null;
      if (lang === 'zh') return raw >= 1 && raw <= 9 ? raw : null;
      return raw >= 1 && raw <= 6 ? raw : null;
    }
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if (/^\d+$/.test(trimmed)) {
        const parsed = parseInt(trimmed, 10);
        if (lang === 'zh') return parsed >= 1 && parsed <= 9 ? parsed : null;
        return parsed >= 1 && parsed <= 6 ? parsed : null;
      }
      if (lang !== 'zh') return CEFR_LABEL_TO_LEVEL[trimmed.toUpperCase()] ?? null;
    }
    return null;
  }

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
    if (lang === 'ru' || lang === 'es' || lang === 'fr') {
      const key = lang === 'ru' ? normalizeForm(entry.simplified) : normalizeLatinForm(entry.simplified);
      const existing = wordLevels.get(key);
      if (existing === undefined) wordLevels.set(key, level);
      else if (lang === 'es' || lang === 'fr') {
        // Exact Latin headwords win and duplicates keep the highest level.
        if (level != null && (existing == null || level > existing)) wordLevels.set(key, level);
      } else if (level != null && (existing == null || level < existing)) wordLevels.set(key, level);
    } else {
      const existing = wordLevels.get(entry.simplified);
      if (existing === undefined) {
        wordLevels.set(entry.simplified, level);
      } else if (level != null && (existing == null || level > existing)) {
        wordLevels.set(entry.simplified, level);
      }
    }
  }
  if (lang === 'ru' || lang === 'es' || lang === 'fr') {
    // Inflected forms: normalized surface → entry id → level.
    const entryById = new Map(entries.map((entry) => [entry.id, entry]));
    try {
      const formsRaw = JSON.parse(fs.readFileSync(path.join(contentDir, 'forms.json'), 'utf8'));
      const forms = formsRaw && typeof formsRaw === 'object' ? formsRaw.forms || formsRaw : {};
      for (const [form, entryId] of Object.entries(forms)) {
        const entry = entryById.get(entryId);
        if (!entry) continue;
        const level = Number.isInteger(entry.hskLevel) ? entry.hskLevel : null;
        const key = lang === 'ru' ? normalizeForm(form) : normalizeLatinForm(form);
        const existing = wordLevels.get(key);
        if (existing === undefined) wordLevels.set(key, level);
        else if (lang !== 'es' && lang !== 'fr' && level != null && (existing == null || level < existing)) {
          wordLevels.set(key, level);
        }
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
    if (lang === 'es' || lang === 'fr') {
      if (!isLatinWord(word)) return null;
      const level = wordLevels.get(normalizeLatinForm(word));
      return Number.isInteger(level) ? level : null;
    }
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
    if (lang === 'es' || lang === 'fr') {
      for (const token of latinNonTargetTokens(input)) {
        if (recognized.includes(token)) continue;
        if (!unrecognized.includes(token)) unrecognized.push(token);
      }
    }
    return { recognized, unrecognized, wordDetails };
  }

  function validateWordList(input, selectedLevel) {
    if ((lang === 'es' || lang === 'fr') && isBlankWordInput(input)) {
      return { recognized: [], unrecognized: [], hsk_level_hint: null };
    }
    const { recognized, unrecognized, wordDetails } = wordListBreakdown(input);
    const levels = wordDetails.map((detail) => detail.level);
    const suggested = levels.length > 0 ? Math.max(...levels) : null;
    const hint = { suggested, words: wordDetails };
    if (Number.isInteger(selectedLevel)) {
      const above = wordDetails.filter((detail) => detail.level > selectedLevel);
      if (lang === 'es' || lang === 'fr') {
        hint.selected_level = selectedLevel;
        hint.suggested_level = suggested;
        hint.above_words = above.map((detail) => detail.word);
        hint.above_count = above.length;
      } else if (above.length > 0 && suggested != null) {
        hint.selected_level = selectedLevel;
        hint.suggested_level = suggested;
        hint.above_words = above.map((detail) => detail.word);
        hint.above_count = above.length;
        if (lang === 'ru') {
          hint.message = `Some words are above ${cefrLevelLabel(selectedLevel)}. Consider ${cefrLevelLabel(suggested)} or higher.`;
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
      : lang === 'es'
        ? [
            { base: stories[0], id: 9201, author: 'demo_writer', createdAt: '2026-01-04T10:00:00Z' },
            { base: stories[1], id: 9202, author: 'learner_active', createdAt: '2026-01-05T10:00:00Z' },
          ]
        : lang === 'fr'
          ? [
              { base: stories[0], id: 9301, author: 'demo_writer', createdAt: '2026-01-04T10:00:00Z' },
              { base: stories[1], id: 9302, author: 'learner_active', createdAt: '2026-01-05T10:00:00Z' },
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

  const levels = lang === 'zh' ? [1, 2, 3, 4, 5, 6, 7, 8, 9] : [1, 2, 3, 4, 5, 6];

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
    parseLevel,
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
