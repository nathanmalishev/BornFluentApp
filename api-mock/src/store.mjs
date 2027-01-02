import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_VOICE = 'zh-CN-XiaoxiaoNeural';

export const VOICES = [
  { id: 'zh-CN-XiaoxiaoNeural', label: 'Xiaoxiao · warm female' },
  { id: 'zh-CN-XiaoyiNeural', label: 'Xiaoyi · bright female' },
  { id: 'zh-CN-XiaochenNeural', label: 'Xiaochen · calm female' },
  { id: 'zh-CN-XiaohanNeural', label: 'Xiaohan · gentle female' },
  { id: 'zh-CN-XiaomengNeural', label: 'Xiaomeng · clear female' },
  { id: 'zh-CN-XiaomoNeural', label: 'Xiaomo · expressive female' },
  { id: 'zh-CN-XiaoqiuNeural', label: 'Xiaoqiu · soft female' },
  { id: 'zh-CN-XiaoruiNeural', label: 'Xiaorui · mature female' },
  { id: 'zh-CN-XiaozhenNeural', label: 'Xiaozhen · friendly female' },
  { id: 'zh-CN-YunxiNeural', label: 'Yunxi · warm male' },
  { id: 'zh-CN-YunjianNeural', label: 'Yunjian · strong male' },
  { id: 'zh-CN-YunyangNeural', label: 'Yunyang · professional male' },
];

export const VOICE_IDS = new Set(VOICES.map((voice) => voice.id));

export const RU_VOICES = [
  { id: 'ru-RU-SvetlanaNeural', label: 'Svetlana · warm female' },
  { id: 'ru-RU-DariyaNeural', label: 'Dariya · clear female' },
  { id: 'ru-RU-DmitryNeural', label: 'Dmitry · male' },
];

export const RU_VOICE_IDS = new Set(RU_VOICES.map((voice) => voice.id));
export const RU_DEFAULT_VOICE = 'ru-RU-SvetlanaNeural';

export const ES_VOICES = [
  { id: 'es-ES-ElviraNeural', label: 'Elvira · warm female' },
  { id: 'es-ES-XimenaNeural', label: 'Ximena · clear female' },
  { id: 'es-ES-AlvaroNeural', label: 'Álvaro · friendly male' },
];

export const ES_VOICE_IDS = new Set(ES_VOICES.map((voice) => voice.id));
export const ES_DEFAULT_VOICE = 'es-ES-ElviraNeural';

export const FR_VOICES = [
  { id: 'fr-FR-DeniseNeural', label: 'Denise · warm female' },
  { id: 'fr-FR-EloiseNeural', label: 'Eloise · clear female' },
  { id: 'fr-FR-HenriNeural', label: 'Henri · friendly male' },
];

export const FR_VOICE_IDS = new Set(FR_VOICES.map((voice) => voice.id));
export const FR_DEFAULT_VOICE = 'fr-FR-DeniseNeural';

const VOICES_BY_LANGUAGE = {
  zh: VOICES,
  ru: RU_VOICES,
  es: ES_VOICES,
  fr: FR_VOICES,
};

const VOICE_IDS_BY_LANGUAGE = {
  zh: VOICE_IDS,
  ru: RU_VOICE_IDS,
  es: ES_VOICE_IDS,
  fr: FR_VOICE_IDS,
};

const DEFAULT_VOICE_BY_LANGUAGE = {
  zh: DEFAULT_VOICE,
  ru: RU_DEFAULT_VOICE,
  es: ES_DEFAULT_VOICE,
  fr: FR_DEFAULT_VOICE,
};

export function voicesForLanguage(language) {
  return VOICES_BY_LANGUAGE[language] || VOICES;
}

export function voiceIdsForLanguage(language) {
  return VOICE_IDS_BY_LANGUAGE[language] || VOICE_IDS;
}

export function defaultVoiceForLanguage(language) {
  return DEFAULT_VOICE_BY_LANGUAGE[language] || DEFAULT_VOICE;
}

export function voiceLabel(languageOrId, maybeVoiceId) {
  const voiceId = maybeVoiceId === undefined ? languageOrId : maybeVoiceId;
  const pool =
    maybeVoiceId === undefined ? [...VOICES, ...RU_VOICES, ...ES_VOICES, ...FR_VOICES] : voicesForLanguage(languageOrId);
  const match = pool.find((voice) => voice.id === voiceId);
  return match ? match.label : String(voiceId ?? '');
}

export const WIRE_SETTINGS_KEYS = Object.freeze([
  'pinyinMode',
  'showEnglish',
  'toneColors',
  'theme',
  'fontSize',
  'playbackSpeed',
  'autoScroll',
  'continuousReading',
  'flashcardMode',
  'shadowReading',
  'shadowPauseSeconds',
  'repeatSentence',
  'repeatPauseSeconds',
]);

export const DEFAULT_SETTINGS = Object.freeze({
  pinyinMode: 'smart',
  showEnglish: false,
  toneColors: true,
  theme: 'light',
  fontSize: 'medium',
  playbackSpeed: 1.0,
  autoScroll: true,
  continuousReading: true,
  flashcardMode: 'read',
  shadowReading: false,
  shadowPauseSeconds: 3.0,
  repeatSentence: false,
  repeatPauseSeconds: 3.0,
});

export const ACTIVE_SETTINGS = Object.freeze({
  pinyinMode: 'full',
  showEnglish: true,
  toneColors: true,
  theme: 'warm',
  fontSize: 'large',
  playbackSpeed: 1.25,
  autoScroll: false,
  continuousReading: true,
  flashcardMode: 'both',
  shadowReading: true,
  shadowPauseSeconds: 5.0,
  repeatSentence: false,
  repeatPauseSeconds: 3.0,
});

const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SEED_PASSWORD = 'password1234';

function emptyStore() {
  return {
    meta: { schema: 1 },
    users: [],
    settings: {},
    tokens: {},
    votes: {},
    customRequests: [],
    listeningMisses: {},
    sync: {},
    reports: [],
    blocks: {},
    deletedCommunityStories: [],
    counters: { nextUserId: 1, nextRequestId: 1, nextReportId: 1 },
  };
}

function normalizeStore(raw) {
  const base = emptyStore();
  if (!raw || typeof raw !== 'object') return base;

  const normalized = {
    meta: { schema: 1 },
    users: Array.isArray(raw.users) ? raw.users : [],
    settings: raw.settings && typeof raw.settings === 'object' && !Array.isArray(raw.settings) ? raw.settings : {},
    tokens: raw.tokens && typeof raw.tokens === 'object' && !Array.isArray(raw.tokens) ? raw.tokens : {},
    votes: raw.votes && typeof raw.votes === 'object' && !Array.isArray(raw.votes) ? raw.votes : {},
    customRequests: Array.isArray(raw.customRequests) ? raw.customRequests : [],
    listeningMisses:
      raw.listeningMisses && typeof raw.listeningMisses === 'object' && !Array.isArray(raw.listeningMisses)
        ? raw.listeningMisses
        : {},
    sync: raw.sync && typeof raw.sync === 'object' && !Array.isArray(raw.sync) ? raw.sync : {},
    reports: Array.isArray(raw.reports) ? raw.reports : [],
    blocks: raw.blocks && typeof raw.blocks === 'object' && !Array.isArray(raw.blocks) ? raw.blocks : {},
    deletedCommunityStories: Array.isArray(raw.deletedCommunityStories)
      ? raw.deletedCommunityStories
          .filter((entry) => entry && Number.isInteger(entry.storyId))
          .map((entry) => ({
            storyId: entry.storyId,
            language: ['zh', 'ru', 'es', 'fr'].includes(entry.language) ? entry.language : 'zh',
            deletedAt: typeof entry.deletedAt === 'string' ? entry.deletedAt : null,
          }))
      : [],
    counters: {
      nextUserId: Number.isInteger(raw.counters?.nextUserId) ? raw.counters.nextUserId : 1,
      nextRequestId: Number.isInteger(raw.counters?.nextRequestId) ? raw.counters.nextRequestId : 1,
      nextReportId: Number.isInteger(raw.counters?.nextReportId) ? raw.counters.nextReportId : 1,
    },
  };

  const maxUserId = normalized.users.reduce((max, user) => Math.max(max, Number(user.id) || 0), 0);
  const maxRequestId = normalized.customRequests.reduce((max, req) => Math.max(max, Number(req.id) || 0), 0);
  const maxReportId = normalized.reports.reduce((max, report) => Math.max(max, Number(report.id) || 0), 0);
  if (normalized.counters.nextUserId <= maxUserId) normalized.counters.nextUserId = maxUserId + 1;
  if (normalized.counters.nextRequestId <= maxRequestId) normalized.counters.nextRequestId = maxRequestId + 1;
  if (normalized.counters.nextReportId <= maxReportId) normalized.counters.nextReportId = maxReportId + 1;

  return normalized;
}

function hashPassword(password, saltHex) {
  const salt = saltHex ? Buffer.from(saltHex, 'hex') : crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return { salt: salt.toString('hex'), hash: hash.toString('hex') };
}

function verifyPassword(password, user) {
  try {
    const salt = Buffer.from(user.password_salt, 'hex');
    const expected = Buffer.from(user.password_hash, 'hex');
    const actual = crypto.scryptSync(password, salt, expected.length);
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function nowIso() {
  return new Date().toISOString();
}

export function createStore({ persist = true, dataFile } = {}) {
  const file = dataFile || null;
  let data = emptyStore();
  let dirtyFromLoad = false;

  if (persist && file && fs.existsSync(file)) {
    try {
      data = normalizeStore(JSON.parse(fs.readFileSync(file, 'utf8')));
    } catch (error) {
      console.warn(`[api-mock] could not read ${file}: ${error.message}; starting with a fresh store`);
      data = emptyStore();
      dirtyFromLoad = true;
    }
  }

  function save() {
    if (!persist || !file) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`);
    fs.renameSync(tmp, file);
  }

  function findUserByUsername(username) {
    return data.users.find((user) => user.username === username) || null;
  }

  function getUserById(id) {
    return data.users.find((user) => user.id === id) || null;
  }

  function serializeUser(user) {
    if (!user) return null;
    return {
      id: user.id,
      username: user.username,
      credits: user.credits,
      termsAcceptedAt: user.terms_accepted_at || null,
      createdAt: user.inserted_at,
    };
  }

  function pickWireSettings(settings) {
    const out = {};
    for (const key of WIRE_SETTINGS_KEYS) out[key] = settings?.[key] ?? DEFAULT_SETTINGS[key];
    return out;
  }

  function getUserSettings(userId) {
    const stored = data.settings[String(userId)];
    return { ...DEFAULT_SETTINGS, ...(stored && typeof stored === 'object' ? pickWireSettings(stored) : {}) };
  }

  function setUserSettings(userId, patch) {
    const current = getUserSettings(userId);
    const next = pickWireSettings({ ...current, ...(patch && typeof patch === 'object' ? patch : {}) });
    data.settings[String(userId)] = next;
    save();
    return next;
  }

  function nextUserId() {
    const id = data.counters.nextUserId;
    data.counters.nextUserId += 1;
    return id;
  }

  function nextRequestId() {
    const id = data.counters.nextRequestId;
    data.counters.nextRequestId += 1;
    return id;
  }

  function nextReportId() {
    const id = data.counters.nextReportId;
    data.counters.nextReportId += 1;
    return id;
  }

  function createUser({ username, password }) {
    const { salt, hash } = hashPassword(password);
    const user = {
      id: nextUserId(),
      username,
      password_hash: hash,
      password_salt: salt,
      credits: 150,
      terms_accepted_at: null,
      inserted_at: nowIso(),
    };
    data.users.push(user);
    return user;
  }

  function authenticate(username, password) {
    const user = findUserByUsername(username);
    if (!user) return null;
    return verifyPassword(password, user) ? user : null;
  }

  function createToken(userId) {
    const token = crypto.randomBytes(32).toString('base64url');
    const hash = sha256Hex(token);
    const now = Date.now();
    data.tokens[hash] = {
      userId,
      insertedAt: new Date(now).toISOString(),
      expiresAt: new Date(now + TOKEN_TTL_MS).toISOString(),
    };
    save();
    return token;
  }

  function getUserByToken(token) {
    if (!token) return null;
    const hash = sha256Hex(token);
    const record = data.tokens[hash];
    if (!record) return null;
    if (Date.parse(record.expiresAt) <= Date.now()) {
      delete data.tokens[hash];
      save();
      return null;
    }
    const user = getUserById(record.userId);
    if (!user) {
      delete data.tokens[hash];
      save();
      return null;
    }
    return user;
  }

  function deleteToken(token) {
    if (!token) return false;
    const hash = sha256Hex(token);
    if (!data.tokens[hash]) return false;
    delete data.tokens[hash];
    save();
    return true;
  }

  function deleteUser(userId) {
    const user = getUserById(userId);
    if (!user) return false;
    data.users = data.users.filter((item) => item.id !== userId);
    for (const [hash, record] of Object.entries(data.tokens)) {
      if (record && record.userId === userId) delete data.tokens[hash];
    }
    delete data.settings[String(userId)];
    delete data.sync[String(userId)];
    delete data.listeningMisses[String(userId)];
    delete data.blocks[String(userId)];
    data.reports = data.reports.filter((report) => report && report.reporterId !== userId);
    for (const storyKey of Object.keys(data.votes)) {
      const voters = data.votes[storyKey];
      if (!voters || typeof voters !== 'object') continue;
      delete voters[String(userId)];
      if (Object.keys(voters).length === 0) delete data.votes[storyKey];
    }
    data.customRequests = data.customRequests.filter((request) => request.userId !== userId);
    save();
    return true;
  }

  function seed() {
    let changed = dirtyFromLoad;
    const beforeUsers = data.users.length;

    function ensureSeedUser(username, { active = false, insertedAt }) {
      const existing = findUserByUsername(username);
      if (existing) return existing;
      const { salt, hash } = hashPassword(SEED_PASSWORD);
      const id = nextUserId();
      const user = {
        id,
        username,
        password_hash: hash,
        password_salt: salt,
        credits: 150,
        terms_accepted_at: active ? '2026-01-01T00:00:00Z' : null,
        inserted_at: insertedAt,
      };
      data.users.push(user);
      return user;
    }

    const learner = ensureSeedUser('learner', { active: false, insertedAt: '2026-01-01T00:00:01Z' });
    const active = ensureSeedUser('learner_active', { active: true, insertedAt: '2026-01-01T00:00:02Z' });
    const demo = ensureSeedUser('demo', { active: true, insertedAt: '2026-01-01T00:00:03Z' });
    if (data.users.length !== beforeUsers) changed = true;

    if (!data.settings[String(active.id)]) {
      data.settings[String(active.id)] = { ...ACTIVE_SETTINGS };
      changed = true;
    }
    if (!data.settings[String(demo.id)]) {
      data.settings[String(demo.id)] = { ...DEFAULT_SETTINGS };
      changed = true;
    }

    if (!data.customRequests.some((request) => request._seed === 'active_weekend')) {
      const createdAt = '2026-01-05T09:00:00Z';
      data.customRequests.push({
        id: nextRequestId(),
        userId: active.id,
        title: '我的周末',
        kind: 'word_list',
        format: 'story',
        prompt: null,
        hskLevel: 2,
        maxStoryTokens: 90,
        creditsCharged: 90,
        vocabPreference: 'level',
        voice: DEFAULT_VOICE,
        wordList: ['周末', '我', '朋友', '公园', '学习'],
        status: 'published',
        error: null,
        storyId: 9001,
        createdAt,
        updatedAt: createdAt,
        _seed: 'active_weekend',
      });
      changed = true;
    }

    // Baseline community upvotes from synthetic voters so counts are non-zero
    // without attributing them to either seeded account.
    if (!data.votes['9001']) {
      data.votes['9001'] = {
        seed_voter_1: '2026-01-04T10:05:00Z',
        seed_voter_2: '2026-01-04T10:10:00Z',
      };
      changed = true;
    }
    if (!data.votes['9002']) {
      data.votes['9002'] = {
        seed_voter_1: '2026-01-05T10:05:00Z',
      };
      changed = true;
    }

    if (changed) save();
    return { learner, active, demo };
  }

  seed();

  return {
    data,
    save,
    seed,
    file,
    persist,
    findUserByUsername,
    getUserById,
    serializeUser,
    getUserSettings,
    setUserSettings,
    nextRequestId,
    nextReportId,
    createUser,
    authenticate,
    createToken,
    getUserByToken,
    deleteToken,
    deleteUser,
  };
}
