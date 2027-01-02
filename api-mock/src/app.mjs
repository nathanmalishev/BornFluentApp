import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { loadContent, parseWordList } from './content.mjs';
import { gradeListening, PASSING_SCORE } from './grading.mjs';
import {
  DEFAULT_VOICE,
  VOICES,
  VOICE_IDS,
  createStore,
  voicesForLanguage,
  voiceIdsForLanguage,
  defaultVoiceForLanguage,
} from './store.mjs';

const MOCK_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_REPO_ROOT = path.resolve(MOCK_ROOT, '..');
const DEFAULT_DATA_FILE = path.join(MOCK_ROOT, 'data', 'store.json');
const SERVER_VERSION = '0.1.0';

const JSON_BODY_LIMIT = 1024 * 1024;
const MULTIPART_BODY_LIMIT = 16 * 1024 * 1024;
const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
const MAX_ANSWER_LENGTH = 300;
const MAX_TAG_NAME_LENGTH = 40;

const CONTENT_TYPES = new Map([
  ['.mp3', 'audio/mpeg'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.json', 'application/json; charset=utf-8'],
  ['.wav', 'audio/wav'],
  ['.m4a', 'audio/mp4'],
  ['.ogg', 'audio/ogg'],
  ['.webm', 'audio/webm'],
]);

function sha256Hex(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function nowIso() {
  return new Date().toISOString();
}

function extractBearer(req) {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

function corsOrigin(req) {
  const origin = req.headers.origin;
  if (typeof origin === 'string') {
    if (/^capacitor:\/\/localhost$/i.test(origin)) return origin;
    if (/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(origin)) return origin;
  }
  return '*';
}

function applyCors(req, res) {
  const allowOrigin = corsOrigin(req);
  res.setHeader('Access-Control-Allow-Origin', allowOrigin);
  if (allowOrigin !== '*') res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Range, ETag');
}

function sendJson(req, res, status, payload, extraHeaders = {}) {
  const headers = { ...extraHeaders };
  let body = Buffer.alloc(0);
  if (payload !== undefined && status !== 204 && status !== 304) {
    body = Buffer.from(JSON.stringify(payload));
    headers['Content-Type'] = 'application/json; charset=utf-8';
    headers['Content-Length'] = String(body.length);
  }
  if (status === 304) {
    // 304 responses carry no body; keep validator headers supplied by caller.
    delete headers['Content-Type'];
    delete headers['Content-Length'];
  }
  res.writeHead(status, headers);
  if (req.method === 'HEAD' || status === 204 || status === 304) {
    res.end();
  } else {
    res.end(body);
  }
}

function sendError(req, res, status, code, message, fields, extraHeaders = {}) {
  const error = { code, message };
  if (fields && Object.keys(fields).length > 0) error.fields = fields;
  sendJson(req, res, status, { error }, extraHeaders);
}

function sendValidationError(req, res, fields, message = 'Validation failed.') {
  sendError(req, res, 422, 'validation_error', message, fields);
}

function readRawBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let tooLarge = false;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > limit) {
        tooLarge = true;
        chunks.length = 0;
      } else if (!tooLarge) {
        chunks.push(chunk);
      }
    });
    req.on('end', () => {
      resolve({ buffer: tooLarge ? Buffer.alloc(0) : Buffer.concat(chunks), tooLarge, total });
    });
    req.on('error', reject);
  });
}

function parseIfNoneMatch(header, etag) {
  if (!header || typeof header !== 'string') return false;
  return header
    .split(',')
    .map((part) => part.trim())
    .some((tag) => {
      if (tag === '*') return true;
      const clean = tag.startsWith('W/') ? tag.slice(2) : tag;
      return clean === etag;
    });
}

function parseIntStrict(value) {
  if (typeof value === 'number') return Number.isInteger(value) ? value : NaN;
  if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) return parseInt(value.trim(), 10);
  return NaN;
}

function trimToNull(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

function firstDefined(body, keys) {
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(body, key) && body[key] !== undefined) return body[key];
  }
  return undefined;
}

function firstPresent(body, keys) {
  for (const key of keys) {
    if (
      Object.prototype.hasOwnProperty.call(body, key) &&
      body[key] !== undefined &&
      body[key] !== null
    ) {
      return body[key];
    }
  }
  return undefined;
}

function serializeCustomRequest(request) {
  return {
    id: request.id,
    title: request.title ?? null,
    kind: request.kind,
    format: request.format,
    prompt: request.prompt ?? null,
    hskLevel: request.hskLevel,
    maxStoryTokens: request.maxStoryTokens,
    creditsCharged: request.creditsCharged,
    vocabPreference: request.vocabPreference,
    voice: request.voice,
    wordList: Array.isArray(request.wordList) ? request.wordList : [],
    categoryId: request.categoryId ?? null,
    status: request.status,
    error: request.error ?? null,
    storyId: request.storyId ?? null,
    createdAt: request.createdAt,
    updatedAt: request.updatedAt,
  };
}

function contentTypeFor(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return CONTENT_TYPES.get(ext) || 'application/octet-stream';
}

function parseRangeHeader(header, size) {
  if (!header) return null;
  const value = String(header).trim();
  if (!value.startsWith('bytes=')) return { invalid: true };
  const spec = value.slice('bytes='.length).trim();
  if (!spec || spec.includes(',')) return { invalid: true };
  const match = /^(\d*)-(\d*)$/.exec(spec);
  if (!match) return { invalid: true };
  const [, startStr, endStr] = match;
  if (startStr === '' && endStr === '') return { invalid: true };
  if (size === 0) return { invalid: true };

  if (startStr === '') {
    const suffixLength = parseInt(endStr, 10);
    if (!Number.isInteger(suffixLength) || suffixLength <= 0) return { invalid: true };
    const start = Math.max(0, size - suffixLength);
    const end = size - 1;
    return { start, end };
  }

  const start = parseInt(startStr, 10);
  if (!Number.isInteger(start) || start < 0 || start >= size) return { invalid: true };
  let end;
  if (endStr === '') {
    end = size - 1;
  } else {
    end = parseInt(endStr, 10);
    if (!Number.isInteger(end) || end < start) return { invalid: true };
    end = Math.min(end, size - 1);
  }
  return { start, end };
}

function compareUpdatedAt(incoming, existing) {
  if (!existing) return true;
  const incomingTime = incoming && incoming.updatedAt ? Date.parse(incoming.updatedAt) : NaN;
  const existingTime = existing && existing.updatedAt ? Date.parse(existing.updatedAt) : NaN;
  if (Number.isNaN(incomingTime)) return true;
  if (Number.isNaN(existingTime)) return true;
  return incomingTime >= existingTime;
}

function normalizeLanguage(value) {
  if (typeof value !== 'string') return null;
  switch (value.trim().toLowerCase().normalize('NFC')) {
    case 'zh':
    case 'zh-cn':
    case 'chinese':
    case 'mandarin':
      return 'zh';
    case 'ru':
    case 'ru-ru':
    case 'russian':
      return 'ru';
    case 'es':
    case 'es-es':
    case 'spanish':
    case 'espanol':
    case 'español':
    case 'castellano':
      return 'es';
    case 'fr':
    case 'fr-fr':
    case 'french':
    case 'francais':
    case 'français':
      return 'fr';
    default:
      return null;
  }
}

function normalizeTagName(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed === '') return null;
  if (Array.from(trimmed).length > MAX_TAG_NAME_LENGTH) return null;
  return trimmed;
}

function compareTagRows(a, b) {
  if (a.name < b.name) return -1;
  if (a.name > b.name) return 1;
  return a.id - b.id;
}

function wireTag(tag) {
  return {
    id: tag.id,
    name: tag.name,
    createdAt: tag.createdAt,
    updatedAt: tag.updatedAt,
  };
}

function sortUniqueIds(values) {
  const out = [];
  for (const value of values) {
    if (typeof value !== 'number' || !Number.isInteger(value)) continue;
    if (!out.includes(value)) out.push(value);
  }
  out.sort((a, b) => a - b);
  return out;
}

export function createMockApi(options = {}) {
  const repoRoot = options.repoRoot || process.env.REPO_ROOT || DEFAULT_REPO_ROOT;
  const persist = options.persist ?? process.env.PERSIST !== '0';
  const dataFile = options.dataFile || process.env.DATA_FILE || DEFAULT_DATA_FILE;

  const contentByLanguage = {
    zh: loadContent(repoRoot, 'zh'),
    ru: loadContent(repoRoot, 'ru'),
    es: loadContent(repoRoot, 'es'),
    fr: loadContent(repoRoot, 'fr'),
  };
  const content = contentByLanguage.zh;
  let store = createStore({ persist, dataFile });
  migrateStoredSyncRecords();
  const manifestCacheByLanguage = { zh: null, ru: null, es: null, fr: null };

  // Resolve dictionary entries by simplified form (first matching entry wins,
  // matching the reference dev seed) and seed sync state for demo accounts.
  const entryBySimplified = new Map();
  for (const entry of content.entries) {
    if (!entry || typeof entry.simplified !== 'string') continue;
    if (!entryBySimplified.has(entry.simplified)) entryBySimplified.set(entry.simplified, entry);
  }

  function seedProgressForUser(user) {
    if (!user) return false;
    const key = String(user.id);
    if (store.data.sync[key]) return false;

    const nowMs = Date.now();
    const duePastIso = new Date(nowMs - 60 * 60 * 1000).toISOString();
    const futureReviewIso = new Date(nowMs + 24 * 60 * 60 * 1000).toISOString();
    const lastReviewedIso = new Date(nowMs).toISOString();
    const completedIso = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
    const inProgressLastReadIso = new Date(nowMs - 2 * 60 * 60 * 1000).toISOString();

    function wordProgressFor(simplified, status, overrides = {}) {
      const entry = entryBySimplified.get(simplified);
      if (!entry) return null;
      return {
        dictionaryEntryId: entry.id,
        status,
        dueAt: null,
        intervalDays: 0.0,
        easeFactor: 2.5,
        reps: 0,
        lapses: 0,
        knownStreak: 0,
        lastReviewedAt: null,
        tagIds: [],
        categoryId: null,
        referenceSentenceId: null,
        ...overrides,
      };
    }

    const wordProgress = [
      wordProgressFor('谢谢', 'known'),
      wordProgressFor('我们', 'learning', { dueAt: duePastIso }),
      wordProgressFor('今天', 'needs_practice', { dueAt: duePastIso }),
      wordProgressFor('学校', 'known'),
      wordProgressFor('朋友', 'learning', {
        dueAt: futureReviewIso,
        intervalDays: 1.0,
        easeFactor: 2.5,
        reps: 1,
        lapses: 0,
        knownStreak: 1,
        lastReviewedAt: lastReviewedIso,
      }),
      wordProgressFor('老师', 'saved'),
    ].filter(Boolean);

    function storyProgressFor(storyId, { percentComplete, completed }) {
      const story = content.stories.find((item) => item.id === storyId);
      if (!story) return null;
      const chapters = Array.isArray(story.chapters) ? story.chapters : [];
      if (chapters.length === 0) return null;
      let chapter;
      let sentence;
      if (completed) {
        chapter = chapters[chapters.length - 1];
        const sentences = Array.isArray(chapter.sentences) ? chapter.sentences : [];
        sentence = sentences[sentences.length - 1];
      } else {
        chapter = chapters[Math.min(1, chapters.length - 1)];
        const sentences = Array.isArray(chapter.sentences) ? chapter.sentences : [];
        sentence = sentences[0];
      }
      return {
        storyId,
        chapterId: chapter?.id ?? null,
        sentenceId: sentence?.id ?? null,
        percentComplete,
        completedAt: completed ? completedIso : null,
        lastReadAt: completed ? completedIso : inProgressLastReadIso,
      };
    }

    const storyProgress = [
      storyProgressFor(1, { percentComplete: 35, completed: false }),
      storyProgressFor(2, { percentComplete: 100, completed: true }),
    ].filter(Boolean);

    store.data.sync[key] = {
      revision: 0,
      settings: { ...store.getUserSettings(user.id) },
      wordProgress,
      tags: [],
      tagAliases: {},
      nextTagId: 1,
      storyProgress,
      listeningMisses: [],
      votes: [],
    };
    return true;
  }

  function seedSyncForDemoAccounts() {
    let seededSync = false;
    for (const username of ['learner_active', 'demo']) {
      if (seedProgressForUser(store.findUserByUsername(username))) seededSync = true;
    }
    if (seededSync) store.save();
  }
  seedSyncForDemoAccounts();

  // Test-only reset endpoint (enabled with ENABLE_TEST_RESET=1) used by the
  // mobile app's Playwright e2e suite to restore deterministic seeded state.
  function resetStore() {
    store = createStore({ persist, dataFile });
    migrateStoredSyncRecords();
    seedSyncForDemoAccounts();
  }

  function getManifest(language = 'zh') {
    const lang = Object.prototype.hasOwnProperty.call(contentByLanguage, language) ? language : 'zh';
    if (manifestCacheByLanguage[lang]) return manifestCacheByLanguage[lang];
    const manifestContent = contentByLanguage[lang];
    const files = [];
    function walk(dir, rel) {
      let entries;
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        const childRel = rel ? path.join(rel, entry.name) : entry.name;
        const childAbs = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(childAbs, childRel);
        } else if (entry.isFile()) {
          files.push(childRel);
        }
      }
    }
    walk(manifestContent.seedRoot, '');
    files.sort();
    const keys = [];
    for (const rel of files) {
      const abs = path.join(manifestContent.seedRoot, rel);
      let stat;
      try {
        stat = fs.statSync(abs);
      } catch {
        continue;
      }
      if (!stat.isFile()) continue;
      let buffer;
      try {
        buffer = fs.readFileSync(abs);
      } catch {
        continue;
      }
      keys.push({
        key: `${manifestContent.seedPrefix}/${rel.split(path.sep).join('/')}`,
        bytes: stat.size,
        sha256: sha256Hex(buffer),
      });
    }
    keys.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    const version = sha256Hex(keys.map((k) => `${k.key}:${k.bytes}:${k.sha256}`).join('\n')).slice(0, 16);
    manifestCacheByLanguage[lang] = { version, keys };
    return manifestCacheByLanguage[lang];
  }

  function getOptionalAuth(req) {
    const token = extractBearer(req);
    if (!token) return null;
    const user = store.getUserByToken(token);
    if (!user) return null;
    return { user, token };
  }

  function requireAuth(req, res) {
    const token = extractBearer(req);
    if (!token) {
      sendError(req, res, 401, 'unauthenticated', 'Please sign in to continue.');
      return null;
    }
    const user = store.getUserByToken(token);
    if (!user) {
      sendError(req, res, 401, 'unauthenticated', 'Please sign in to continue.');
      return null;
    }
    return { user, token };
  }

  async function readJson(req, res) {
    const raw = await readRawBody(req, JSON_BODY_LIMIT);
    if (raw.tooLarge) {
      sendError(req, res, 413, 'payload_too_large', 'Request body exceeds the 1 MB JSON limit.');
      return null;
    }
    if (raw.buffer.length === 0) return {};
    const text = raw.buffer.toString('utf8');
    if (!text.trim()) return {};
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      sendError(req, res, 400, 'invalid_json', 'Request body must be valid JSON.');
      return null;
    }
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      sendError(req, res, 400, 'invalid_json', 'Request body must be a JSON object.');
      return null;
    }
    return parsed;
  }

  function isCommunityStoryDeleted(id, language = 'zh') {
    const deleted = Array.isArray(store.data.deletedCommunityStories)
      ? store.data.deletedCommunityStories
      : [];
    return deleted.some(
      (entry) => entry && entry.storyId === id && (entry.language || 'zh') === language,
    );
  }

  function rawCommunityEntryForId(id, language = 'zh') {
    const source = contentByLanguage[language] || content;
    return source.communityEntries.find((entry) => entry.storyId === id) || null;
  }

  function communityEntryForId(id, language = 'zh') {
    if (isCommunityStoryDeleted(id, language)) return null;
    return rawCommunityEntryForId(id, language);
  }

  function serializeCommunityEntry(entry, viewerId) {
    const voters = store.data.votes[String(entry.storyId)] || {};
    const upvotesCount = Object.keys(voters).length;
    const upvoted = viewerId != null && Object.prototype.hasOwnProperty.call(voters, String(viewerId));
    return {
      story: entry.story,
      author_username: entry.author_username,
      word_list: [...entry.word_list],
      upvotes_count: upvotesCount,
      upvoted,
      created_at: entry.created_at,
    };
  }

  function filterByLevel(entries, level) {
    if (level === null) return entries;
    if (!Number.isInteger(level)) return [];
    return entries.filter((entry) => entry.story.hskLevel === level);
  }

  function parseLevelQuery(raw) {
    if (raw == null || raw === '') return null;
    return parseIntStrict(raw);
  }

  function blockedAuthorsFor(viewerId) {
    if (viewerId == null) return new Set();
    const list = store.data.blocks[String(viewerId)];
    return new Set(Array.isArray(list) ? list : []);
  }

  function visibleCommunityEntries(viewerId, language = 'zh') {
    const source = contentByLanguage[language] || content;
    const blocked = blockedAuthorsFor(viewerId);
    return source.communityEntries.filter(
      (entry) =>
        !isCommunityStoryDeleted(entry.storyId, language) &&
        !blocked.has(entry.author_username),
    );
  }

  function listCommunityStories(level, viewerId, language = 'zh') {
    return filterByLevel(visibleCommunityEntries(viewerId, language), level).map((entry) =>
      serializeCommunityEntry(entry, viewerId),
    );
  }

  function listLikedCommunityStories(viewerId, level, language = 'zh') {
    const liked = visibleCommunityEntries(viewerId, language).filter((entry) => {
      const voters = store.data.votes[String(entry.storyId)] || {};
      return Object.prototype.hasOwnProperty.call(voters, String(viewerId));
    });
    return filterByLevel(liked, level)
      .sort((a, b) => {
        const av = store.data.votes[String(a.storyId)]?.[String(viewerId)] || '';
        const bv = store.data.votes[String(b.storyId)]?.[String(viewerId)] || '';
        if (av === bv) return b.storyId - a.storyId;
        return av < bv ? 1 : -1;
      })
      .map((entry) => serializeCommunityEntry(entry, viewerId));
  }

  function normalizeTagsForRecord(rawTags, startNextId) {
    const tags = [];
    const idMap = new Map();
    const byName = new Map();
    const usedIds = new Set();
    let nextId = Number.isInteger(startNextId) && startNextId > 0 ? startNextId : 1;
    let changed = false;

    for (const raw of Array.isArray(rawTags) ? rawTags : []) {
      if (!raw || typeof raw !== 'object') {
        changed = true;
        continue;
      }
      const name = normalizeTagName(raw.name);
      if (!name) {
        changed = true;
        continue;
      }
      const duplicate = byName.get(name);
      if (duplicate) {
        if (raw.id !== undefined && raw.id !== null) idMap.set(String(raw.id), duplicate.id);
        changed = true;
        continue;
      }
      let id = null;
      if (
        typeof raw.id === 'number' &&
        Number.isInteger(raw.id) &&
        raw.id > 0 &&
        !usedIds.has(raw.id)
      ) {
        id = raw.id;
      }
      if (id === null) {
        id = nextId;
        changed = true;
      }
      usedIds.add(id);
      if (id >= nextId) nextId = id + 1;
      const rawCreated =
        typeof raw.createdAt === 'string' && raw.createdAt.trim() !== '' ? raw.createdAt : null;
      const rawUpdated =
        typeof raw.updatedAt === 'string' && raw.updatedAt.trim() !== '' ? raw.updatedAt : null;
      const createdAt = rawCreated || rawUpdated || nowIso();
      const updatedAt = rawUpdated || createdAt;
      if (createdAt !== raw.createdAt || updatedAt !== raw.updatedAt || raw.id !== id) {
        changed = true;
      }
      if (Object.keys(raw).some((key) => !['id', 'name', 'createdAt', 'updatedAt'].includes(key))) {
        changed = true;
      }
      const tag = { id, name, createdAt, updatedAt };
      tags.push(tag);
      byName.set(name, tag);
      if (raw.id !== undefined && raw.id !== null) idMap.set(String(raw.id), id);
    }

    tags.sort(compareTagRows);
    return { tags, idMap, nextId, changed };
  }

  function rowTagIds(tags, row) {
    if (!row || typeof row !== 'object') return [];
    const valid = new Set(tags.map((tag) => tag.id));
    let candidates = [];
    if (Array.isArray(row.tagIds)) {
      candidates = row.tagIds;
    } else if (typeof row.categoryId === 'number' && Number.isInteger(row.categoryId)) {
      candidates = [row.categoryId];
    }
    const ids = [];
    for (const id of candidates) {
      if (typeof id === 'number' && Number.isInteger(id) && valid.has(id) && !ids.includes(id)) {
        ids.push(id);
      }
    }
    ids.sort((a, b) => a - b);
    return ids;
  }

  function normalizeStoredRowTags(row, idMap, validTagIds) {
    let candidates = [];
    if (Array.isArray(row.tagIds)) {
      candidates = row.tagIds;
    } else if (
      Object.prototype.hasOwnProperty.call(row, 'categoryId') &&
      row.categoryId !== null &&
      row.categoryId !== undefined
    ) {
      candidates = [row.categoryId];
    }
    const ids = [];
    for (const candidate of candidates) {
      if (candidate === null || candidate === undefined) continue;
      const key = String(candidate);
      let mapped = null;
      if (idMap.has(key)) mapped = idMap.get(key);
      else if (typeof candidate === 'number' && Number.isInteger(candidate)) mapped = candidate;
      if (mapped !== null && validTagIds.has(mapped) && !ids.includes(mapped)) ids.push(mapped);
    }
    ids.sort((a, b) => a - b);
    return ids;
  }

  function normalizeSyncRecord(record) {
    if (!record || typeof record !== 'object') return false;
    let changed = false;
    const hadCategories = Object.prototype.hasOwnProperty.call(record, 'categories');
    const legacyCategories = Array.isArray(record.categories) ? record.categories : [];
    const rawTags =
      Array.isArray(record.tags) && (record.tags.length > 0 || legacyCategories.length === 0)
        ? record.tags
        : legacyCategories;
    if (!Array.isArray(record.tags)) changed = true;
    if (hadCategories) {
      delete record.categories;
      changed = true;
    }

    const startNextId = Number.isInteger(record.nextTagId) && record.nextTagId > 0 ? record.nextTagId : 1;
    const normalizedTags = normalizeTagsForRecord(rawTags, startNextId);
    if (normalizedTags.changed) changed = true;
    record.tags = normalizedTags.tags;
    if (record.nextTagId !== normalizedTags.nextId) {
      record.nextTagId = normalizedTags.nextId;
      changed = true;
    }

    if (
      !record.tagAliases ||
      typeof record.tagAliases !== 'object' ||
      Array.isArray(record.tagAliases)
    ) {
      record.tagAliases = {};
      changed = true;
    } else {
      const validIds = new Set(record.tags.map((tag) => tag.id));
      for (const [key, value] of Object.entries(record.tagAliases)) {
        if (!validIds.has(value)) {
          delete record.tagAliases[key];
          changed = true;
        }
      }
    }

    if (!Number.isInteger(record.revision)) {
      record.revision = 0;
      changed = true;
    }

    const validTagIds = new Set(record.tags.map((tag) => tag.id));
    const normalizeRows = (rows) => {
      if (!Array.isArray(rows)) return false;
      let rowsChanged = false;
      for (const row of rows) {
        if (!row || typeof row !== 'object') continue;
        const ids = normalizeStoredRowTags(row, normalizedTags.idMap, validTagIds);
        const categoryId = ids.length > 0 ? ids[0] : null;
        const currentTagIds = row.tagIds;
        if (!Array.isArray(currentTagIds)) {
          row.tagIds = ids;
          rowsChanged = true;
        } else if (
          currentTagIds.length !== ids.length ||
          currentTagIds.some((value, index) => value !== ids[index])
        ) {
          row.tagIds = ids;
          rowsChanged = true;
        }
        if (row.categoryId !== categoryId) {
          row.categoryId = categoryId;
          rowsChanged = true;
        }
      }
      return rowsChanged;
    };

    if (normalizeRows(record.wordProgress)) changed = true;
    if (record.languages && typeof record.languages === 'object') {
      for (const bucket of Object.values(record.languages)) {
        if (!bucket || typeof bucket !== 'object') continue;
        if (normalizeRows(bucket.wordProgress)) changed = true;
      }
    }

    return changed;
  }

  function migrateStoredSyncRecords() {
    let changed = false;
    if (!store.data.sync || typeof store.data.sync !== 'object') {
      store.data.sync = {};
      changed = true;
    }
    for (const record of Object.values(store.data.sync)) {
      if (normalizeSyncRecord(record)) changed = true;
    }
    if (changed) store.save();
  }

  function ensureSyncRecord(userId) {
    const key = String(userId);
    const existing = store.data.sync[key];
    if (!existing || typeof existing !== 'object') {
      const created = {
        revision: 0,
        settings: { ...store.getUserSettings(userId) },
        wordProgress: [],
        tags: [],
        tagAliases: {},
        nextTagId: 1,
        storyProgress: [],
        listeningMisses: [],
        votes: [],
      };
      store.data.sync[key] = created;
      return created;
    }
    normalizeSyncRecord(existing);
    if (!Array.isArray(existing.wordProgress)) existing.wordProgress = [];
    if (!Array.isArray(existing.storyProgress)) existing.storyProgress = [];
    if (!Array.isArray(existing.listeningMisses)) existing.listeningMisses = [];
    return existing;
  }

  function syncLanguageArrays(existing, language) {
    if (language !== 'zh') {
      if (!existing.languages || typeof existing.languages !== 'object') existing.languages = {};
      if (!existing.languages[language] || typeof existing.languages[language] !== 'object') {
        existing.languages[language] = { wordProgress: [], storyProgress: [], listeningMisses: [] };
      }
      const bucket = existing.languages[language];
      return {
        get wordProgress() {
          if (!Array.isArray(bucket.wordProgress)) bucket.wordProgress = [];
          return bucket.wordProgress;
        },
        set wordProgress(value) {
          bucket.wordProgress = value;
        },
        get storyProgress() {
          if (!Array.isArray(bucket.storyProgress)) bucket.storyProgress = [];
          return bucket.storyProgress;
        },
        set storyProgress(value) {
          bucket.storyProgress = value;
        },
        get listeningMisses() {
          if (!Array.isArray(bucket.listeningMisses)) bucket.listeningMisses = [];
          return bucket.listeningMisses;
        },
        set listeningMisses(value) {
          bucket.listeningMisses = value;
        },
      };
    }
    return {
      get wordProgress() {
        if (!Array.isArray(existing.wordProgress)) existing.wordProgress = [];
        return existing.wordProgress;
      },
      set wordProgress(value) {
        existing.wordProgress = value;
      },
      get storyProgress() {
        if (!Array.isArray(existing.storyProgress)) existing.storyProgress = [];
        return existing.storyProgress;
      },
      set storyProgress(value) {
        existing.storyProgress = value;
      },
      get listeningMisses() {
        if (!Array.isArray(existing.listeningMisses)) existing.listeningMisses = [];
        return existing.listeningMisses;
      },
      set listeningMisses(value) {
        existing.listeningMisses = value;
      },
    };
  }

  function getSyncState(userId, language = 'zh') {
    const existing = store.data.sync[String(userId)];
    if (!existing || typeof existing !== 'object') {
      return { revision: 0, wordProgress: [], tags: [], storyProgress: [], listeningMisses: [] };
    }
    normalizeSyncRecord(existing);
    const arrays = syncLanguageArrays(existing, language);
    return {
      revision: Number.isInteger(existing.revision) ? existing.revision : 0,
      wordProgress: arrays.wordProgress,
      tags: Array.isArray(existing.tags) ? existing.tags : [],
      storyProgress: arrays.storyProgress,
      listeningMisses: arrays.listeningMisses,
    };
  }

  function languageMissMap(userId, language = 'zh') {
    const key = String(userId);
    let root = store.data.listeningMisses[key];
    if (!root || typeof root !== 'object' || Array.isArray(root)) root = {};
    const keys = Object.keys(root);
    const values = Object.values(root);
    const supportedLanguageKeys = new Set(['zh', 'ru', 'es', 'fr']);
    const looksNested =
      keys.length > 0 &&
      keys.every((k) => supportedLanguageKeys.has(k)) &&
      values.every((value) => value && typeof value === 'object' && !('sentenceId' in value));
    if (!looksNested && keys.length > 0) {
      root = { zh: root };
    }
    if (!root[language] || typeof root[language] !== 'object' || Array.isArray(root[language])) {
      root[language] = {};
    }
    store.data.listeningMisses[key] = root;
    return root[language];
  }

  function getUserListeningMisses(userId, language = 'zh') {
    const result = [];
    const misses = languageMissMap(userId, language);
    for (const [sentenceKey, record] of Object.entries(misses)) {
      if (!record || typeof record !== 'object') continue;
      const sentenceId = Number(record.sentenceId ?? sentenceKey);
      if (!Number.isInteger(sentenceId)) continue;
      result.push({
        sentenceId,
        missCount: record.missCount || 0,
        lastScore: record.lastScore ?? 0,
        lastMissedAt: record.lastMissedAt || null,
      });
    }
    result.sort((a, b) => {
      const at = a.lastMissedAt ? Date.parse(a.lastMissedAt) : 0;
      const bt = b.lastMissedAt ? Date.parse(b.lastMissedAt) : 0;
      if (at === bt) return a.sentenceId - b.sentenceId;
      return at - bt;
    });
    return result;
  }

  function getUserVoteStoryIds(userId) {
    const votes = [];
    for (const [storyId, voters] of Object.entries(store.data.votes)) {
      if (voters && typeof voters === 'object' && Object.prototype.hasOwnProperty.call(voters, String(userId))) {
        votes.push(Number(storyId));
      }
    }
    votes.sort((a, b) => a - b);
    return votes;
  }

  function getSyncServerState(user, language = 'zh') {
    const state = getSyncState(user.id, language);
    const tags = state.tags.slice().sort(compareTagRows).map(wireTag);
    return {
      revision: state.revision,
      settings: store.getUserSettings(user.id),
      wordProgress: state.wordProgress.map((row) => {
        const tagIds = rowTagIds(state.tags, row);
        return {
          ...row,
          tagIds,
          categoryId: tagIds.length > 0 ? tagIds[0] : null,
        };
      }),
      tags,
      categories: tags,
      storyProgress: state.storyProgress,
      listeningMisses: getUserListeningMisses(user.id, language),
      votes: getUserVoteStoryIds(user.id),
    };
  }

  function upsertSyncList(existingList, incomingList, keyName) {
    const list = existingList.slice();
    let applied = 0;
    for (const incoming of incomingList) {
      if (!incoming || typeof incoming !== 'object') continue;
      const keyValue = incoming[keyName];
      const index = list.findIndex((item) => item && String(item[keyName]) === String(keyValue));
      if (index === -1) {
        list.push(incoming);
        applied += 1;
      } else if (compareUpdatedAt(incoming, list[index])) {
        list[index] = incoming;
        applied += 1;
      }
    }
    return { list, applied };
  }

  function takeNextTagId(record) {
    let next = Number.isInteger(record.nextTagId) && record.nextTagId > 0 ? record.nextTagId : 1;
    const maxId = record.tags.reduce(
      (max, tag) => Math.max(max, Number.isInteger(tag.id) ? tag.id : 0),
      0,
    );
    if (next <= maxId) next = maxId + 1;
    record.nextTagId = next + 1;
    return next;
  }

  function upsertTags(record, incomingList) {
    const clientMap = new Map();
    let applied = 0;
    for (const raw of incomingList) {
      if (!raw || typeof raw !== 'object') continue;
      const name = normalizeTagName(raw.name);
      if (!name) continue;
      let tag = record.tags.find((item) => item.name === name);
      if (!tag) {
        const rawCreated =
          typeof raw.createdAt === 'string' && raw.createdAt.trim() !== '' ? raw.createdAt : null;
        const rawUpdated =
          typeof raw.updatedAt === 'string' && raw.updatedAt.trim() !== '' ? raw.updatedAt : null;
        const createdAt = rawCreated || rawUpdated || nowIso();
        const updatedAt = rawUpdated || createdAt;
        tag = { id: takeNextTagId(record), name, createdAt, updatedAt };
        record.tags.push(tag);
      }
      if (
        raw.id !== undefined &&
        raw.id !== null &&
        (typeof raw.id === 'number' || typeof raw.id === 'string')
      ) {
        const key = String(raw.id);
        clientMap.set(key, tag.id);
        record.tagAliases[key] = tag.id;
      }
      applied += 1;
    }
    if (applied > 0) record.tags.sort(compareTagRows);
    return { applied, clientMap };
  }

  function resolveTagRef(record, clientMap, rawId) {
    if (typeof rawId === 'string') {
      return clientMap.has(rawId) ? clientMap.get(rawId) : null;
    }
    if (typeof rawId === 'number' && Number.isInteger(rawId)) {
      const key = String(rawId);
      if (clientMap.has(key)) return clientMap.get(key);
      return record.tags.some((tag) => tag.id === rawId) ? rawId : null;
    }
    return null;
  }

  function planWordTagUpdate(record, clientMap, incoming, existing) {
    const existingTagIds = rowTagIds(record.tags, existing);
    if (Object.prototype.hasOwnProperty.call(incoming, 'tagIds')) {
      const raw = incoming.tagIds;
      if (raw === null) return { kind: 'keep' };
      if (!Array.isArray(raw)) return { kind: 'skip' };
      const ids = [];
      for (const value of raw) {
        const resolved = resolveTagRef(record, clientMap, value);
        if (resolved !== null && !ids.includes(resolved)) ids.push(resolved);
      }
      ids.sort((a, b) => a - b);
      return { kind: 'set', ids };
    }
    if (Object.prototype.hasOwnProperty.call(incoming, 'categoryId')) {
      const raw = incoming.categoryId;
      if (raw === null) return { kind: 'set', ids: [] };
      if (typeof raw !== 'number' || !Number.isInteger(raw)) return { kind: 'skip' };
      const resolved = resolveTagRef(record, clientMap, raw);
      if (resolved === null) return { kind: 'keep' };
      const current = existingTagIds.slice();
      if (current.includes(resolved)) return { kind: 'keep' };
      if (current.length === 0) return { kind: 'set', ids: [resolved] };
      const remaining = current.slice(1);
      const next = [resolved, ...remaining];
      next.sort((a, b) => a - b);
      return { kind: 'set', ids: next };
    }
    return { kind: 'keep' };
  }

  function upsertWordProgressRows(record, language, incomingList, clientMap) {
    const arrays = syncLanguageArrays(record, language);
    const list = arrays.wordProgress.slice();
    let applied = 0;
    for (const incoming of incomingList) {
      if (!incoming || typeof incoming !== 'object') continue;
      if (incoming.dictionaryEntryId === undefined || incoming.dictionaryEntryId === null) continue;
      const index = list.findIndex(
        (item) => item && String(item.dictionaryEntryId) === String(incoming.dictionaryEntryId),
      );
      const existing = index === -1 ? null : list[index];
      if (existing && !compareUpdatedAt(incoming, existing)) continue;
      const plan = planWordTagUpdate(record, clientMap, incoming, existing);
      if (plan.kind === 'skip') continue;
      const tagIds = plan.kind === 'set' ? sortUniqueIds(plan.ids) : rowTagIds(record.tags, existing);
      const row = {
        ...incoming,
        tagIds,
        categoryId: tagIds.length > 0 ? tagIds[0] : null,
      };
      if (index === -1) list.push(row);
      else list[index] = row;
      applied += 1;
    }
    arrays.wordProgress = list;
    return applied;
  }

  async function handleMedia(req, res, rawPath) {
    let rawKey;
    try {
      rawKey = decodeURIComponent(rawPath.slice('/api/v1/media/'.length));
    } catch {
      sendError(req, res, 404, 'media_not_found', 'Media not found.');
      return;
    }
    if (!rawKey || rawKey.includes('\0') || rawKey.includes('\\')) {
      sendError(req, res, 404, 'media_not_found', 'Media not found.');
      return;
    }
    let mediaLanguage = 'zh';
    let relative = null;
    if (rawKey.startsWith('seed/')) {
      relative = rawKey.slice('seed/'.length);
    } else {
      const slash = rawKey.indexOf('/');
      if (slash > 0) {
        const prefix = rawKey.slice(0, slash);
        const rest = rawKey.slice(slash + 1);
        if (
          Object.prototype.hasOwnProperty.call(contentByLanguage, prefix) &&
          rest.startsWith('seed/')
        ) {
          mediaLanguage = prefix;
          relative = rest.slice('seed/'.length);
        }
      }
    }
    if (relative === null) {
      sendError(req, res, 404, 'media_not_found', 'Media not found.');
      return;
    }
    const segments = rawKey.split('/');
    if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
      sendError(req, res, 404, 'media_not_found', 'Media not found.');
      return;
    }
    const mediaContent = contentByLanguage[mediaLanguage];
    const resolved = path.resolve(mediaContent.seedRoot, relative);
    let seedRootReal;
    try {
      seedRootReal = fs.realpathSync(mediaContent.seedRoot);
    } catch {
      sendError(req, res, 404, 'media_not_found', 'Media not found.');
      return;
    }
    if (!resolved.startsWith(`${mediaContent.seedRoot}${path.sep}`) && resolved !== mediaContent.seedRoot) {
      sendError(req, res, 404, 'media_not_found', 'Media not found.');
      return;
    }
    let stat;
    try {
      stat = fs.statSync(resolved);
    } catch {
      sendError(req, res, 404, 'media_not_found', 'Media not found.');
      return;
    }
    if (!stat.isFile()) {
      sendError(req, res, 404, 'media_not_found', 'Media not found.');
      return;
    }
    let realPath;
    try {
      realPath = fs.realpathSync(resolved);
    } catch {
      sendError(req, res, 404, 'media_not_found', 'Media not found.');
      return;
    }
    if (!realPath.startsWith(`${seedRootReal}${path.sep}`)) {
      sendError(req, res, 404, 'media_not_found', 'Media not found.');
      return;
    }

    const size = stat.size;
    const rangeHeader = req.headers.range;
    const range = parseRangeHeader(rangeHeader, size);
    if (range && range.invalid) {
      sendError(req, res, 416, 'range_not_satisfiable', 'Requested range not satisfiable.', undefined, {
        'Content-Range': `bytes */${size}`,
        'Accept-Ranges': 'bytes',
      });
      return;
    }

    const baseHeaders = {
      'Content-Type': contentTypeFor(realPath),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=31536000, immutable',
    };

    if (range) {
      const { start, end } = range;
      const length = end - start + 1;
      res.writeHead(206, {
        ...baseHeaders,
        'Content-Range': `bytes ${start}-${end}/${size}`,
        'Content-Length': String(length),
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      const stream = fs.createReadStream(realPath, { start, end });
      stream.on('error', () => res.destroy());
      stream.pipe(res);
      return;
    }

    res.writeHead(200, {
      ...baseHeaders,
      'Content-Length': String(size),
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = fs.createReadStream(realPath);
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  }

  function handleCatalog(req, res, body, etag) {
    if (parseIfNoneMatch(req.headers['if-none-match'], etag)) {
      sendJson(req, res, 304, undefined, { ETag: etag, 'Cache-Control': 'public, max-age=300' });
      return;
    }
    const headers = {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': String(body.length),
      ETag: etag,
      'Cache-Control': 'public, max-age=300',
    };
    res.writeHead(200, headers);
    if (req.method === 'HEAD') res.end();
    else res.end(body);
  }

  async function route(req, res) {
    applyCors(req, res);
    const method = req.method || 'GET';

    if (method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Max-Age': '86400',
      });
      res.end();
      return;
    }

    const rawPath = req.url.split('?')[0];
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch {
      sendError(req, res, 400, 'invalid_request', 'Invalid request URL.');
      return;
    }
    const pathname = url.pathname;

    // Test-only reset endpoint (ENABLE_TEST_RESET=1) — restores deterministic seeded state.
    if (method === 'POST' && pathname === '/__test__/reset') {
      if (process.env.ENABLE_TEST_RESET !== '1') {
        sendError(req, res, 404, 'not_found', 'Not found.');
        return;
      }
      resetStore();
      sendJson(req, res, 200, { ok: true });
      return;
    }

    if (method === 'GET' && pathname === '/health') {
      sendJson(req, res, 200, { status: 'ok' });
      return;
    }
    if (method === 'GET' && pathname === '/ping') {
      sendJson(req, res, 200, { status: 'ok', version: SERVER_VERSION });
      return;
    }

    if ((method === 'GET' || method === 'HEAD') && rawPath.startsWith('/api/v1/media/')) {
      await handleMedia(req, res, rawPath);
      return;
    }

    // Study-language query parameter (reference MobileLanguage plug): applies
    // to every /api/v1 route after the media namespace.
    let language = 'zh';
    let content = contentByLanguage.zh;
    if (pathname.startsWith('/api/v1/')) {
      const rawValues = url.searchParams.getAll('language');
      if (rawValues.length > 1) {
        sendValidationError(req, res, { language: ['is invalid'] });
        return;
      }
      const rawLanguage = rawValues.length === 1 ? rawValues[0] : null;
      if (rawLanguage !== null && rawLanguage !== '') {
        const normalized = normalizeLanguage(rawLanguage);
        if (!normalized) {
          sendValidationError(req, res, { language: ['is not a supported language'] });
          return;
        }
        language = normalized;
      }
      content = contentByLanguage[language];
    }

    // --- Auth ---
    if (method === 'POST' && pathname === '/api/v1/auth/register') {
      const body = await readJson(req, res);
      if (!body) return;
      const fields = {};
      const rawUsername = body.username;
      const username = typeof rawUsername === 'string' ? rawUsername.trim() : '';
      if (typeof rawUsername !== 'string' || username === '') {
        fields.username = ["can't be blank"];
      } else if (username.length < 3) {
        fields.username = ['should be at least 3 character(s)'];
      } else if (username.length > 30) {
        fields.username = ['should be at most 30 character(s)'];
      } else if (!/^[a-z0-9_]+$/.test(username)) {
        fields.username = ['may only contain lowercase letters, numbers, and underscores'];
      } else if (store.findUserByUsername(username)) {
        fields.username = ['has already been taken'];
      }

      const password = body.password;
      if (typeof password !== 'string' || password === '') {
        fields.password = ["can't be blank"];
      } else if (password.length < 8) {
        fields.password = ['should be at least 8 character(s)'];
      } else if (password.length > 128) {
        fields.password = ['should be at most 128 character(s)'];
      }

      if (
        Object.prototype.hasOwnProperty.call(body, 'password_confirmation') &&
        body.password_confirmation !== undefined &&
        body.password_confirmation !== null &&
        body.password_confirmation !== password
      ) {
        fields.password_confirmation = ['does not match password'];
      }

      if (Object.keys(fields).length > 0) {
        sendValidationError(req, res, fields);
        return;
      }

      const user = store.createUser({ username, password });
      const token = store.createToken(user.id);
      store.save();
      sendJson(req, res, 201, { token, user: store.serializeUser(user) });
      return;
    }

    if (method === 'POST' && pathname === '/api/v1/auth/login') {
      const body = await readJson(req, res);
      if (!body) return;
      const username = typeof body.username === 'string' ? body.username.trim() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      if (!username || !password) {
        sendError(req, res, 401, 'invalid_credentials', 'Invalid username or password.');
        return;
      }
      const user = store.authenticate(username, password);
      if (!user) {
        sendError(req, res, 401, 'invalid_credentials', 'Invalid username or password.');
        return;
      }
      const token = store.createToken(user.id);
      sendJson(req, res, 200, { token, user: store.serializeUser(user) });
      return;
    }

    if (method === 'DELETE' && pathname === '/api/v1/auth/session') {
      const auth = requireAuth(req, res);
      if (!auth) return;
      store.deleteToken(auth.token);
      res.writeHead(204);
      res.end();
      return;
    }

    if (method === 'GET' && pathname === '/api/v1/me') {
      const auth = requireAuth(req, res);
      if (!auth) return;
      sendJson(req, res, 200, {
        user: store.serializeUser(auth.user),
        settings: store.getUserSettings(auth.user.id),
      });
      return;
    }

    if (method === 'DELETE' && pathname === '/api/v1/me') {
      const auth = requireAuth(req, res);
      if (!auth) return;
      const body = await readJson(req, res);
      if (!body) return;
      if (body.confirm !== 'DELETE') {
        sendValidationError(req, res, {
          confirm: ['type DELETE to confirm account deletion'],
        });
        return;
      }
      store.deleteUser(auth.user.id);
      res.writeHead(204);
      res.end();
      return;
    }

    // --- Catalog & media manifest ---
    if ((method === 'GET' || method === 'HEAD') && pathname === '/api/v1/catalog') {
      handleCatalog(req, res, content.catalogBody, content.catalogEtag);
      return;
    }
    if ((method === 'GET' || method === 'HEAD') && pathname === '/api/v1/dictionary') {
      handleCatalog(req, res, content.dictionaryBody, content.dictionaryEtag);
      return;
    }
    if ((method === 'GET' || method === 'HEAD') && pathname === '/api/v1/media-manifest') {
      const manifest = getManifest(language);
      const headers = {};
      if (method === 'HEAD') {
        const body = Buffer.from(JSON.stringify(manifest));
        headers['Content-Type'] = 'application/json; charset=utf-8';
        headers['Content-Length'] = String(body.length);
        res.writeHead(200, headers);
        res.end();
      } else {
        sendJson(req, res, 200, manifest);
      }
      return;
    }

    // --- Sync ---
    if (pathname === '/api/v1/sync' && (method === 'GET' || method === 'POST')) {
      const auth = requireAuth(req, res);
      if (!auth) return;
      if (method === 'GET') {
        sendJson(req, res, 200, getSyncServerState(auth.user, language));
        return;
      }
      const body = await readJson(req, res);
      if (!body) return;
      const fields = {};
      for (const key of [
        'wordProgress',
        'tags',
        'categories',
        'deleteTags',
        'deleteCategories',
        'storyProgress',
        'listeningMisses',
        'deleteListeningMisses',
      ]) {
        if (body[key] !== undefined && body[key] !== null && !Array.isArray(body[key])) {
          fields[key] = ['must be a list'];
        }
      }
      if (
        body.settings !== undefined &&
        (body.settings === null || typeof body.settings !== 'object' || Array.isArray(body.settings))
      ) {
        fields.settings = ['must be an object'];
      }
      if (Object.keys(fields).length > 0) {
        sendValidationError(req, res, fields);
        return;
      }

      const record = ensureSyncRecord(auth.user.id);
      let applied = 0;

      if (body.settings !== undefined) {
        store.setUserSettings(auth.user.id, body.settings);
        applied += 1;
      }
      let clientTagMap = new Map();
      const incomingTags = Array.isArray(body.tags)
        ? body.tags
        : Array.isArray(body.categories)
          ? body.categories
          : null;
      if (incomingTags) {
        const result = upsertTags(record, incomingTags);
        applied += result.applied;
        clientTagMap = result.clientMap;
      }
      if (Array.isArray(body.wordProgress)) {
        applied += upsertWordProgressRows(record, language, body.wordProgress, clientTagMap);
      }
      // Backend contract: deleteTags/deleteCategories are accepted but ignored.
      const arrays = syncLanguageArrays(record, language);
      if (Array.isArray(body.storyProgress)) {
        const result = upsertSyncList(arrays.storyProgress, body.storyProgress, 'storyId');
        arrays.storyProgress = result.list;
        applied += result.applied;
      }
      if (Array.isArray(body.listeningMisses)) {
        const result = upsertSyncList(arrays.listeningMisses, body.listeningMisses, 'sentenceId');
        arrays.listeningMisses = result.list;
        applied += result.applied;
        const target = languageMissMap(auth.user.id, language);
        for (const incoming of body.listeningMisses) {
          if (!incoming || typeof incoming !== 'object' || !Number.isInteger(Number(incoming.sentenceId))) continue;
          const sentenceKey = String(incoming.sentenceId);
          const existing = target[sentenceKey];
          if (compareUpdatedAt(incoming, existing)) {
            target[sentenceKey] = {
              sentenceId: Number(incoming.sentenceId),
              missCount: incoming.missCount ?? 1,
              lastScore: incoming.lastScore ?? 0,
              lastMissedAt: incoming.lastMissedAt || incoming.updatedAt || nowIso(),
            };
          }
        }
      }
      if (Array.isArray(body.deleteListeningMisses)) {
        const target = languageMissMap(auth.user.id, language);
        for (const deleteValue of body.deleteListeningMisses) {
          const sentenceId = Number(deleteValue);
          if (!Number.isInteger(sentenceId)) continue;
          const sentenceKey = String(sentenceId);
          const before = arrays.listeningMisses.length;
          arrays.listeningMisses = arrays.listeningMisses.filter(
            (item) => !item || Number(item.sentenceId) !== sentenceId,
          );
          if (arrays.listeningMisses.length !== before) applied += 1;
          if (Object.prototype.hasOwnProperty.call(target, sentenceKey)) {
            delete target[sentenceKey];
            applied += 1;
          }
        }
      }

      const revision = (Number.isInteger(record.revision) ? record.revision : 0) + 1;
      record.revision = revision;
      record.settings = store.getUserSettings(auth.user.id);
      record.votes = getUserVoteStoryIds(auth.user.id);
      store.save();
      sendJson(req, res, 200, {
        revision,
        applied,
        serverState: getSyncServerState(auth.user, language),
      });
      return;
    }

    // --- Community ---
    if (method === 'GET' && pathname === '/api/v1/community/stories') {
      const auth = getOptionalAuth(req);
      const viewerId = auth ? auth.user.id : null;
      const level = parseLevelQuery(url.searchParams.get('level'));
      sendJson(req, res, 200, {
        stories: listCommunityStories(level, viewerId, language),
        liked: viewerId != null ? listLikedCommunityStories(viewerId, level, language) : [],
      });
      return;
    }
    if (method === 'GET' && pathname === '/api/v1/community/liked') {
      const auth = requireAuth(req, res);
      if (!auth) return;
      const level = parseLevelQuery(url.searchParams.get('level'));
      sendJson(req, res, 200, { stories: listLikedCommunityStories(auth.user.id, level, language) });
      return;
    }
    if (method === 'GET' && pathname === '/api/v1/community/levels') {
      const counts = new Map();
      for (const entry of visibleCommunityEntries(null, language)) {
        counts.set(entry.story.hskLevel, (counts.get(entry.story.hskLevel) || 0) + 1);
      }
      const levels = (content.levels || [1,2,3,4,5,6,7,8,9]).map((level) => ({
        level,
        count: counts.get(level) || 0,
      }));
      sendJson(req, res, 200, { levels });
      return;
    }
    const deleteMatch = /^\/api\/v1\/community\/stories\/(\d+)$/.exec(pathname);
    if (method === 'DELETE' && deleteMatch) {
      const auth = requireAuth(req, res);
      if (!auth) return;
      const storyId = parseInt(deleteMatch[1], 10);
      if (isCommunityStoryDeleted(storyId, language)) {
        sendError(req, res, 404, 'story_not_found', 'Community story not found.');
        return;
      }
      const entry = rawCommunityEntryForId(storyId, language);
      if (!entry) {
        sendError(req, res, 404, 'story_not_found', 'Community story not found.');
        return;
      }
      if (entry.author_username !== auth.user.username) {
        sendError(
          req,
          res,
          403,
          'forbidden',
          'You can only delete your own community stories.',
        );
        return;
      }
      store.data.deletedCommunityStories.push({
        storyId,
        language,
        deletedAt: nowIso(),
      });
      delete store.data.votes[String(storyId)];
      store.save();
      sendJson(req, res, 200, { deleted: true, story_id: storyId });
      return;
    }

    const reportMatch = /^\/api\/v1\/community\/stories\/(\d+)\/report$/.exec(pathname);
    if (method === 'POST' && reportMatch) {
      const auth = requireAuth(req, res);
      if (!auth) return;
      const storyId = parseInt(reportMatch[1], 10);
      const entry = communityEntryForId(storyId, language);
      if (!entry) {
        sendError(req, res, 404, 'story_not_found', 'Community story not found.');
        return;
      }
      const body = await readJson(req, res);
      if (!body) return;
      const fields = {};
      const reason = trimToNull(body.reason);
      const allowedReasons = ['spam', 'offensive', 'inaccurate', 'harmful', 'other'];
      if (!reason || !allowedReasons.includes(reason)) {
        fields.reason = ['is invalid'];
      }
      const details = trimToNull(body.details);
      if (details != null && details.length > 1000) {
        fields.details = ['should be at most 1000 character(s)'];
      }
      if (Object.keys(fields).length > 0) {
        sendValidationError(req, res, fields);
        return;
      }
      const report = {
        id: store.nextReportId(),
        storyId,
        reporterId: auth.user.id,
        reason,
        details,
        createdAt: nowIso(),
      };
      store.data.reports.push(report);
      store.save();
      sendJson(req, res, 201, { reported: true });
      return;
    }

    const blockMatch = /^\/api\/v1\/community\/users\/([^/]+)\/block$/.exec(pathname);
    if ((method === 'POST' || method === 'DELETE') && blockMatch) {
      const auth = requireAuth(req, res);
      if (!auth) return;
      let username;
      try {
        username = decodeURIComponent(blockMatch[1]).trim();
      } catch {
        username = '';
      }
      if (!username || username.length > 30) {
        sendValidationError(req, res, { username: ['is invalid'] });
        return;
      }
      const key = String(auth.user.id);
      const current = Array.isArray(store.data.blocks[key]) ? store.data.blocks[key] : [];
      if (method === 'POST') {
        if (!current.includes(username)) current.push(username);
        store.data.blocks[key] = current;
        store.save();
        sendJson(req, res, 200, { blocked: true, username });
        return;
      }
      store.data.blocks[key] = current.filter((name) => name !== username);
      if (store.data.blocks[key].length === 0) delete store.data.blocks[key];
      store.save();
      sendJson(req, res, 200, { blocked: false, username });
      return;
    }

    const upvoteMatch = /^\/api\/v1\/community\/stories\/(\d+)\/upvote$/.exec(pathname);
    if (method === 'POST' && upvoteMatch) {
      const auth = requireAuth(req, res);
      if (!auth) return;
      const storyId = parseInt(upvoteMatch[1], 10);
      const entry = communityEntryForId(storyId, language);
      if (!entry) {
        sendError(req, res, 404, 'story_not_found', 'Community story not found.');
        return;
      }
      const storyKey = String(storyId);
      if (!store.data.votes[storyKey] || typeof store.data.votes[storyKey] !== 'object') {
        store.data.votes[storyKey] = {};
      }
      const voterKey = String(auth.user.id);
      let upvoted;
      if (Object.prototype.hasOwnProperty.call(store.data.votes[storyKey], voterKey)) {
        delete store.data.votes[storyKey][voterKey];
        upvoted = false;
      } else {
        store.data.votes[storyKey][voterKey] = nowIso();
        upvoted = true;
      }
      store.save();
      const upvotesCount = Object.keys(store.data.votes[storyKey]).length;
      sendJson(req, res, 200, { upvotes_count: upvotesCount, upvoted });
      return;
    }

    // --- Custom stories ---
    if (method === 'GET' && pathname === '/api/v1/custom/options') {
      const auth = requireAuth(req, res);
      if (!auth) return;
      sendJson(req, res, 200, {
        voices: voicesForLanguage(language),
        max_story_tokens: { min: 30, max: 500, default: 90 },
        credit_cost_per_token: 1,
      });
      return;
    }
    if (method === 'POST' && pathname === '/api/v1/custom/word-list/validate') {
      const auth = requireAuth(req, res);
      if (!auth) return;
      const body = await readJson(req, res);
      if (!body) return;
      const text = firstDefined(body, ['text', 'word_list_text', 'word_list', 'wordList']);
      const selectedRaw = firstPresent(body, [
        'selected_level',
        'selectedLevel',
        'hsk_level',
        'hskLevel',
        'level',
      ]);
      const selected =
        selectedRaw === undefined || selectedRaw === null
          ? undefined
          : content.parseLevel
            ? content.parseLevel(selectedRaw)
            : parseIntStrict(selectedRaw);
      const result = content.validateWordList(text ?? '', Number.isInteger(selected) ? selected : undefined);
      sendJson(req, res, 200, result);
      return;
    }
    if (method === 'POST' && pathname === '/api/v1/custom/requests') {
      const auth = requireAuth(req, res);
      if (!auth) return;
      const body = await readJson(req, res);
      if (!body) return;
      const fields = {};

      const kindRaw = firstDefined(body, ['kind']);
      const kind = trimToNull(kindRaw) || 'word_list';
      if (!['prompt', 'word_list', 'known_words'].includes(kind)) {
        fields.kind = ['is invalid'];
      }
      const formatRaw = firstDefined(body, ['format']);
      const format = trimToNull(formatRaw) || 'story';
      if (!['story', 'dialogue'].includes(format)) {
        fields.format = ['is invalid'];
      }
      const title = trimToNull(firstDefined(body, ['title']));
      if (title != null && title.length > 200) {
        fields.title = ['should be at most 200 character(s)'];
      }
      const prompt = trimToNull(firstDefined(body, ['prompt']));
      if (prompt != null && prompt.length > 2000) {
        fields.prompt = ['should be at most 2000 character(s)'];
      }
      if (kind === 'prompt' && !prompt) {
        fields.prompt = ['describe the story you want'];
      }

      const maxLevel = Array.isArray(content.levels) && content.levels.length > 0
        ? Math.max(...content.levels)
        : language === 'zh'
          ? 9
          : 6;
      const hskRaw = firstDefined(body, ['hsk_level', 'hskLevel']);
      const hskLevel = content.parseLevel ? content.parseLevel(hskRaw) : parseIntStrict(hskRaw);
      if (!Number.isInteger(hskLevel) || hskLevel < 1 || hskLevel > maxLevel) {
        fields.hsk_level = [
          language === 'es' || language === 'fr' ? 'is invalid' : `must be between 1 and ${maxLevel}`,
        ];
      }

      const maxRaw = firstDefined(body, ['max_story_tokens', 'maxStoryTokens']);
      const maxStoryTokens = maxRaw === undefined || maxRaw === null || maxRaw === '' ? 90 : parseIntStrict(maxRaw);
      if (!Number.isInteger(maxStoryTokens) || maxStoryTokens < 30 || maxStoryTokens > 500) {
        fields.max_story_tokens = ['must be between 30 and 500 tokens'];
      }

      const vocabPrefRaw = firstDefined(body, ['vocab_preference', 'vocabPreference']);
      const vocabPreference = trimToNull(vocabPrefRaw) || 'level';
      if (!['level', 'my_words'].includes(vocabPreference)) {
        fields.vocab_preference = ['is invalid'];
      }

      const voiceRaw = firstDefined(body, ['voice']);
      const voice = trimToNull(voiceRaw) || defaultVoiceForLanguage(language);
      if (!voiceIdsForLanguage(language).has(voice)) {
        fields.voice = ['is not an available voice'];
      }

      const wordListInputRaw = firstDefined(body, ['word_list_text', 'word_list', 'wordList']);
      let wordList = [];
      if (kind === 'word_list') {
        const breakdown = content.wordListBreakdown(wordListInputRaw ?? '');
        wordList = breakdown.recognized;
        if (wordList.length === 0) {
          fields.word_list = [
            language === 'ru'
              ? 'add at least one Russian word'
              : language === 'es'
                ? 'add at least one Spanish word'
                : language === 'fr'
                  ? 'add at least one French word'
                  : 'add at least one Chinese word',
          ];
        }
      } else if (wordListInputRaw !== undefined && wordListInputRaw !== null) {
        if (kind === 'known_words') {
          wordList = content.wordListBreakdown(wordListInputRaw).recognized;
        } else {
          wordList = parseWordList(wordListInputRaw, language);
        }
      }

      const categoryRaw = firstDefined(body, ['category_id', 'categoryId']);
      let categoryId = null;
      if (categoryRaw !== undefined && categoryRaw !== null && categoryRaw !== '') {
        const parsedCategoryId = parseIntStrict(categoryRaw);
        if (!Number.isInteger(parsedCategoryId) || parsedCategoryId <= 0) {
          fields.category_id = ['is invalid'];
        } else {
          categoryId = parsedCategoryId;
        }
      }

      if (Object.keys(fields).length > 0) {
        sendValidationError(req, res, fields);
        return;
      }
      if (!auth.user.terms_accepted_at) {
        sendValidationError(req, res, {
          terms_accepted: ['must accept the Terms of Service before generating a custom story'],
        });
        return;
      }
      const cost = maxStoryTokens;
      if (auth.user.credits < cost) {
        sendValidationError(req, res, {
          credits: [
            `not enough credits — a ${cost}-token story costs ${cost} credits (1 credit per token); choose a shorter story length or add credits`,
          ],
        });
        return;
      }

      auth.user.credits -= cost;
      const now = nowIso();
      const request = {
        id: store.nextRequestId(),
        userId: auth.user.id,
        language,
        title,
        kind,
        format,
        prompt,
        hskLevel,
        maxStoryTokens,
        creditsCharged: cost,
        vocabPreference,
        voice,
        wordList,
        categoryId,
        status: 'processing',
        error: null,
        storyId: null,
        createdAt: now,
        updatedAt: now,
      };
      store.data.customRequests.push(request);
      store.save();
      sendJson(req, res, 201, { request: serializeCustomRequest(request) });
      return;
    }
    if (method === 'GET' && pathname === '/api/v1/custom/requests') {
      const auth = requireAuth(req, res);
      if (!auth) return;
      const limitRaw = url.searchParams.get('limit');
      let limit = 10;
      if (limitRaw != null && limitRaw !== '') {
        const parsed = parseIntStrict(limitRaw);
        if (Number.isInteger(parsed) && parsed > 0) limit = Math.min(parsed, 100);
      }
      const requests = store.data.customRequests
        .filter(
          (request) =>
            request.userId === auth.user.id && (request.language || 'zh') === language,
        )
        .slice()
        .sort((a, b) => {
          if (a.createdAt === b.createdAt) return b.id - a.id;
          return a.createdAt < b.createdAt ? 1 : -1;
        })
        .slice(0, limit)
        .map(serializeCustomRequest);
      sendJson(req, res, 200, { requests, credits: auth.user.credits });
      return;
    }
    const customRequestMatch = /^\/api\/v1\/custom\/requests\/(\d+)$/.exec(pathname);
    if (method === 'GET' && customRequestMatch) {
      const auth = requireAuth(req, res);
      if (!auth) return;
      const id = parseInt(customRequestMatch[1], 10);
      const request = store.data.customRequests.find(
        (item) => item.id === id && item.userId === auth.user.id,
      );
      if (!request) {
        sendError(req, res, 404, 'request_not_found', 'Custom story request not found.');
        return;
      }
      sendJson(req, res, 200, { request: serializeCustomRequest(request) });
      return;
    }

    // --- Listening game ---
    if (method === 'POST' && pathname === '/api/v1/listening/grade') {
      const auth = requireAuth(req, res);
      if (!auth) return;
      const body = await readJson(req, res);
      if (!body) return;
      const sentenceIdRaw = firstDefined(body, ['sentence_id', 'sentenceId']);
      const sentenceId = parseIntStrict(sentenceIdRaw);
      if (sentenceIdRaw === undefined || sentenceIdRaw === null || sentenceIdRaw === '' || !Number.isInteger(sentenceId)) {
        sendValidationError(req, res, { sentence_id: ["can't be blank"] });
        return;
      }
      const indexed = content.sentenceIndex.get(sentenceId);
      if (!indexed) {
        sendError(req, res, 404, 'sentence_not_found', 'Sentence not found.');
        return;
      }
      const rawAnswer = body.answer;
      if (typeof rawAnswer !== 'string' || rawAnswer.trim() === '') {
        sendValidationError(req, res, { answer: ["can't be blank"] });
        return;
      }
      const normalized = rawAnswer.replace(/[\p{Cc}]+/gu, ' ').trim();
      if (Array.from(normalized).length > MAX_ANSWER_LENGTH) {
        sendValidationError(req, res, {
          answer: [`must be ${MAX_ANSWER_LENGTH} characters or fewer`],
        });
        return;
      }
      const result = gradeListening(indexed.sentence, normalized, language);
      const passed = result.score >= PASSING_SCORE;
      const misses = languageMissMap(auth.user.id, language);
      const sentenceKey = String(sentenceId);
      if (passed) {
        delete misses[sentenceKey];
      } else {
        const previous = misses[sentenceKey];
        misses[sentenceKey] = {
          sentenceId,
          missCount: (previous?.missCount || 0) + 1,
          lastScore: result.score,
          lastMissedAt: nowIso(),
        };
      }
      store.save();
      sendJson(req, res, 200, { score: result.score, passed });
      return;
    }
    if (method === 'GET' && pathname === '/api/v1/listening/misses') {
      const auth = requireAuth(req, res);
      if (!auth) return;
      const missedCounts = {};
      for (const level of content.levels || [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
        missedCounts[String(level)] = 0;
      }
      const focusIds = [];
      const userMisses = getUserListeningMisses(auth.user.id, language);
      for (const record of userMisses) {
        const indexed = content.sentenceIndex.get(record.sentenceId);
        if (!indexed) continue;
        const level = indexed.storyLevel;
        if (level == null) continue;
        const levelKey = String(level);
        if (!Object.prototype.hasOwnProperty.call(missedCounts, levelKey)) missedCounts[levelKey] = 0;
        missedCounts[levelKey] += 1;
        focusIds.push(record.sentenceId);
      }
      sendJson(req, res, 200, { missed_counts: missedCounts, focus_sentence_ids: focusIds });
      return;
    }

    // --- Speaking / pitch practice ---
    if (method === 'GET' && pathname === '/api/v1/practice/config') {
      sendJson(req, res, 200, { enabled: false });
      return;
    }
    if (method === 'POST' && pathname === '/api/v1/practice/assess') {
      const auth = requireAuth(req, res);
      if (!auth) return;
      const contentType = String(req.headers['content-type'] || '');
      if (!contentType.toLowerCase().startsWith('multipart/form-data')) {
        sendValidationError(req, res, { body: ['must be multipart/form-data'] });
        return;
      }
      const raw = await readRawBody(req, MULTIPART_BODY_LIMIT);
      if (raw.tooLarge) {
        sendError(req, res, 413, 'payload_too_large', 'Multipart body is too large.');
        return;
      }
      let form;
      try {
        const request = new Request('http://localhost/api/v1/practice/assess', {
          method: 'POST',
          headers: { 'content-type': contentType },
          body: raw.buffer,
        });
        form = await request.formData();
      } catch {
        sendError(req, res, 400, 'invalid_multipart', 'Could not parse multipart form data.');
        return;
      }
      const kindValue = form.get('kind');
      const kind = typeof kindValue === 'string' ? kindValue.trim() : '';
      if (!['word', 'sentence'].includes(kind)) {
        sendValidationError(req, res, { kind: ['must be word or sentence'] });
        return;
      }
      const targetRaw = form.get('target_id');
      const targetId = parseIntStrict(typeof targetRaw === 'string' ? targetRaw : '');
      if (typeof targetRaw !== 'string' || !Number.isInteger(targetId) || targetId <= 0) {
        sendValidationError(req, res, { target_id: ['must be a valid target id'] });
        return;
      }
      const targetExists =
        kind === 'word'
          ? content.dictionaryEntryIds.has(targetId)
          : content.sentenceIndex.has(targetId);
      if (!targetExists) {
        sendValidationError(req, res, { target_id: ['does not exist'] });
        return;
      }
      const audio = form.get('audio');
      const isFileLike =
        audio !== null &&
        typeof audio === 'object' &&
        typeof audio.size === 'number' &&
        typeof audio.arrayBuffer === 'function';
      if (!isFileLike) {
        sendValidationError(req, res, { audio: ['is required'] });
        return;
      }
      if (audio.size > MAX_AUDIO_BYTES) {
        sendValidationError(req, res, { audio: ['must be 8 MB or smaller'] });
        return;
      }
      sendError(req, res, 503, 'assessment_unavailable', 'Speaking assessment is not configured.');
      return;
    }
    const attemptMatch = /^\/api\/v1\/practice\/attempts\/[^/]+$/.exec(pathname);
    if (method === 'GET' && attemptMatch) {
      const auth = requireAuth(req, res);
      if (!auth) return;
      sendError(req, res, 404, 'attempt_not_found', 'Practice attempt not found.');
      return;
    }

    // Unknown API (or any) route.
    sendError(req, res, 404, 'not_found', 'Not found.');
  }

  const handler = (req, res) => {
    route(req, res).catch((error) => {
      console.error('[api-mock] request error', error);
      if (!res.headersSent) {
        applyCors(req, res);
        sendError(req, res, 500, 'internal_server_error', 'Something went wrong.');
      } else {
        res.destroy();
      }
    });
  };

  return { handler, content, store, getManifest };
}

export function startMockServer(options = {}) {
  const host = options.host ?? process.env.HOST ?? '0.0.0.0';
  const port = options.port ?? (process.env.PORT !== undefined ? Number(process.env.PORT) : 8787);
  const api = createMockApi(options);
  const server = http.createServer(api.handler);

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      const address = server.address();
      const actualPort = typeof address === 'object' && address ? address.port : port;
      resolve({
        ...api,
        server,
        host,
        port: actualPort,
        url: `http://localhost:${actualPort}`,
        close: () =>
          new Promise((closeResolve, closeReject) => {
            server.close((error) => (error ? closeReject(error) : closeResolve()));
          }),
      });
    });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startMockServer()
    .then((instance) => {
      console.log(`BornFluent API mock listening on http://${instance.host}:${instance.port}`);
      console.log(`  health:   http://localhost:${instance.port}/health`);
      console.log(`  api base: http://localhost:${instance.port}/api/v1`);
    })
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}

