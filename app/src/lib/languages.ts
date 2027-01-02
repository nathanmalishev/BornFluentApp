/**
 * Study-language registry and configuration.
 *
 * Mirrors `LanguageApp.Languages` from the reference app: Chinese (`zh`) is
 * the default and keeps all existing IDs/copy; Russian (`ru`), Spanish (`es`)
 * and French (`fr`) use CEFR levels (1 = A1 … 6 = C2) and their own
 * content/audio namespaces. Unprefixed routes are Chinese; Russian routes are
 * under `/ru`, Spanish under `/es`, and French under `/fr`.
 */

export type LanguageCode = 'zh' | 'ru' | 'es' | 'fr';
export type ScriptCode = 'zh' | 'ru' | 'es' | 'fr';

export const DEFAULT_LANGUAGE: LanguageCode = 'zh';

export type ReadingAidMode = 'off' | 'smart' | 'full';

export interface LanguageFeatures {
  readingAid: boolean;
  readingAidLabel: string;
  readingAidModes: readonly ReadingAidMode[];
  tones: boolean;
  toneColors: boolean;
  toneGuesser: boolean;
  numberGames: boolean;
  listeningGame: boolean;
  customStories: boolean;
  carMode: boolean;
  assessment: boolean;
}

export interface LanguageSpeechVoice {
  id: string;
  label: string;
}

export interface LanguageSpeech {
  locale: string;
  defaultWordVoice: string;
  femaleVoices: readonly string[];
  maleVoices: readonly string[];
  voices: readonly LanguageSpeechVoice[];
  englishVoice: string;
}

export interface LanguageContentPaths {
  /** Bundled JSON directory (`/content` or `/content/ru`). */
  contentBase: string;
  catalogPath: string;
  dictionaryPath: string;
  /** Normalized form → entry lookup map (Russian/Spanish/French). */
  formsPath: string | null;
  /** Bundled cover directory (`/covers` or `/covers/ru`). */
  coversPath: string;
  /** Media storage prefix (`seed` or `ru/seed`). */
  seedPrefix: string;
}

export interface LanguageCardCopy {
  code: LanguageCode;
  native: string;
  name: string;
  detail: string;
}

export interface LanguageUiStrings {
  greeting: string;
  greetingSeparator: string;
  targetLanguageName: string;
  brandTagline: string;
  footerTagline: string;
  languageCard: LanguageCardCopy;
  readingAidLabel: string;
  readingAidModeLabels: Record<ReadingAidMode, string>;
  readingAidOptionSubtitles: Record<ReadingAidMode, string>;
  /** Copy fixes decided for Russian (reference has leftover Mandarin copy). */
  searchPlaceholder: string;
  searchHint: string;
  carModeTargetLabel: string;
}

export interface LanguageLevelRange {
  min: number;
  max: number;
}

export interface LanguageConfig {
  code: LanguageCode;
  /** English language name (`Chinese`, `Russian`). */
  name: string;
  /** Native language name (`中文`, `Русский`). */
  nativeName: string;
  locale: string;
  levelScheme: 'hsk' | 'cefr';
  levelRange: LanguageLevelRange;
  levelLabel: (level: number) => string;
  parseLevel: (value: unknown) => number | null;
  features: LanguageFeatures;
  speech: LanguageSpeech;
  paths: LanguageContentPaths;
  ui: LanguageUiStrings;
}

const ZH_FEMALE_VOICES = [
  'zh-CN-XiaoxiaoNeural',
  'zh-CN-XiaoyiNeural',
  'zh-CN-XiaochenNeural',
  'zh-CN-XiaohanNeural',
  'zh-CN-XiaomengNeural',
  'zh-CN-XiaomoNeural',
  'zh-CN-XiaoqiuNeural',
  'zh-CN-XiaoruiNeural',
  'zh-CN-XiaozhenNeural',
] as const;

const ZH_MALE_VOICES = [
  'zh-CN-YunxiNeural',
  'zh-CN-YunjianNeural',
  'zh-CN-YunyangNeural',
] as const;

const RU_FEMALE_VOICES = ['ru-RU-SvetlanaNeural', 'ru-RU-DariyaNeural'] as const;
const RU_MALE_VOICES = ['ru-RU-DmitryNeural'] as const;

const ES_FEMALE_VOICES = ['es-ES-ElviraNeural', 'es-ES-XimenaNeural'] as const;
const ES_MALE_VOICES = ['es-ES-AlvaroNeural'] as const;

const FR_FEMALE_VOICES = ['fr-FR-DeniseNeural', 'fr-FR-EloiseNeural'] as const;
const FR_MALE_VOICES = ['fr-FR-HenriNeural'] as const;

function voiceLabel(id: string): string {
  const labels: Record<string, string> = {
    'zh-CN-XiaoxiaoNeural': 'Xiaoxiao · warm female',
    'zh-CN-XiaoyiNeural': 'Xiaoyi · female',
    'zh-CN-XiaochenNeural': 'Xiaochen · female',
    'zh-CN-XiaohanNeural': 'Xiaohan · female',
    'zh-CN-XiaomengNeural': 'Xiaomeng · female',
    'zh-CN-XiaomoNeural': 'Xiaomo · female',
    'zh-CN-XiaoqiuNeural': 'Xiaoqiu · female',
    'zh-CN-XiaoruiNeural': 'Xiaorui · female',
    'zh-CN-XiaozhenNeural': 'Xiaozhen · female',
    'zh-CN-YunxiNeural': 'Yunxi · warm male',
    'zh-CN-YunjianNeural': 'Yunjian · male',
    'zh-CN-YunyangNeural': 'Yunyang · male',
    'ru-RU-SvetlanaNeural': 'Svetlana · warm female',
    'ru-RU-DariyaNeural': 'Dariya · clear female',
    'ru-RU-DmitryNeural': 'Dmitry · male',
    'es-ES-ElviraNeural': 'Elvira · warm female',
    'es-ES-XimenaNeural': 'Ximena · clear female',
    'es-ES-AlvaroNeural': 'Álvaro · friendly male',
    'fr-FR-DeniseNeural': 'Denise · warm female',
    'fr-FR-EloiseNeural': 'Eloise · clear female',
    'fr-FR-HenriNeural': 'Henri · friendly male',
  };
  return labels[id] || id;
}

function voices(list: readonly string[]): LanguageSpeechVoice[] {
  return list.map((id) => ({ id, label: voiceLabel(id) }));
}

const ZH_VOICE_IDS = [...ZH_FEMALE_VOICES, ...ZH_MALE_VOICES];
const RU_VOICE_IDS = [...RU_FEMALE_VOICES, ...RU_MALE_VOICES];
const ES_VOICE_IDS = [...ES_FEMALE_VOICES, ...ES_MALE_VOICES];
const FR_VOICE_IDS = [...FR_FEMALE_VOICES, ...FR_MALE_VOICES];

const CEFR_LABELS: Record<number, string> = {
  1: 'A1',
  2: 'A2',
  3: 'B1',
  4: 'B2',
  5: 'C1',
  6: 'C2',
};

function cefrLevelLabel(level: number): string {
  return CEFR_LABELS[level] ?? `A${level}`;
}

function parseCefrLevel(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value >= 1 && value <= 6 ? value : null;
  }
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().toUpperCase();
  if (/^\d+$/.test(trimmed)) {
    const n = Number.parseInt(trimmed, 10);
    return n >= 1 && n <= 6 ? n : null;
  }
  const labels: Record<string, number> = {
    A1: 1,
    A2: 2,
    B1: 3,
    B2: 4,
    C1: 5,
    C2: 6,
  };
  return labels[trimmed] ?? null;
}

const chineseConfig: LanguageConfig = {
  code: 'zh',
  name: 'Chinese',
  nativeName: '中文',
  locale: 'zh-CN',
  levelScheme: 'hsk',
  levelRange: { min: 1, max: 9 },
  levelLabel: (level: number) => `HSK ${level}`,
  parseLevel: (value: unknown) => {
    if (typeof value === 'number') {
      return Number.isInteger(value) && value >= 1 && value <= 9 ? value : null;
    }
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (/^\d+$/.test(trimmed)) {
      const n = Number.parseInt(trimmed, 10);
      return n >= 1 && n <= 9 ? n : null;
    }
    const match = /^HSK\s*(\d+)$/i.exec(trimmed);
    if (!match) return null;
    const n = Number.parseInt(match[1], 10);
    return n >= 1 && n <= 9 ? n : null;
  },
  features: {
    readingAid: true,
    readingAidLabel: 'Pinyin',
    readingAidModes: ['off', 'smart', 'full'],
    tones: true,
    toneColors: true,
    toneGuesser: true,
    numberGames: true,
    listeningGame: true,
    customStories: true,
    carMode: true,
    assessment: true,
  },
  speech: {
    locale: 'zh-CN',
    defaultWordVoice: 'zh-CN-XiaoxiaoNeural',
    femaleVoices: ZH_FEMALE_VOICES,
    maleVoices: ZH_MALE_VOICES,
    voices: voices(ZH_VOICE_IDS),
    englishVoice: 'en-US-AriaNeural',
  },
  paths: {
    contentBase: '/content',
    catalogPath: '/content/catalog.json',
    dictionaryPath: '/content/dictionary.json',
    formsPath: null,
    coversPath: '/covers',
    seedPrefix: 'seed',
  },
  ui: {
    greeting: '你好',
    greetingSeparator: '，',
    targetLanguageName: 'Chinese',
    brandTagline: 'Mandarin Graded Reader',
    footerTagline: 'Mandarin graded reader',
    languageCard: {
      code: 'zh',
      native: '中文',
      name: 'CHINESE',
      detail: 'HSK 1–9 · Pinyin, tones, tone guesser, numbers',
    },
    readingAidLabel: 'Pinyin',
    readingAidModeLabels: {
      off: 'No pinyin',
      smart: 'Smart',
      full: 'Full pinyin',
    },
    readingAidOptionSubtitles: {
      off: 'No pinyin',
      smart: 'Tap to reveal',
      full: 'Always shown',
    },
    searchPlaceholder: 'Search English, pinyin, or Chinese characters…',
    searchHint:
      'Find stories by meaning, pinyin, or characters — ranked by how often the word appears.',
    carModeTargetLabel: 'Chinese',
  },
};

const russianConfig: LanguageConfig = {
  code: 'ru',
  name: 'Russian',
  nativeName: 'Русский',
  locale: 'ru-RU',
  levelScheme: 'cefr',
  levelRange: { min: 1, max: 6 },
  levelLabel: cefrLevelLabel,
  parseLevel: parseCefrLevel,
  features: {
    readingAid: true,
    readingAidLabel: 'Stress marks',
    readingAidModes: ['off', 'smart', 'full'],
    tones: false,
    toneColors: false,
    toneGuesser: false,
    numberGames: false,
    listeningGame: false,
    customStories: true,
    carMode: true,
    assessment: false,
  },
  speech: {
    locale: 'ru-RU',
    defaultWordVoice: 'ru-RU-SvetlanaNeural',
    femaleVoices: RU_FEMALE_VOICES,
    maleVoices: RU_MALE_VOICES,
    voices: voices(RU_VOICE_IDS),
    englishVoice: 'en-US-AriaNeural',
  },
  paths: {
    contentBase: '/content/ru',
    catalogPath: '/content/ru/catalog.json',
    dictionaryPath: '/content/ru/dictionary.json',
    formsPath: '/content/ru/forms.json',
    coversPath: '/covers/ru',
    seedPrefix: 'ru/seed',
  },
  ui: {
    greeting: 'Привет',
    greetingSeparator: ', ',
    targetLanguageName: 'Russian',
    brandTagline: 'Russian Graded Reader',
    footerTagline: 'Russian graded reader',
    languageCard: {
      code: 'ru',
      native: 'Русский',
      name: 'RUSSIAN',
      detail: 'CEFR A1–C2 · Stress marks, Russian audio',
    },
    readingAidLabel: 'Stress marks',
    readingAidModeLabels: {
      off: 'No stress marks',
      smart: 'Smart',
      full: 'Full stress marks',
    },
    readingAidOptionSubtitles: {
      off: 'No stress marks',
      smart: 'Tap to reveal',
      full: 'Always shown',
    },
    searchPlaceholder: 'Search English, stress marks, or Russian words…',
    searchHint:
      'Find stories by meaning, stress marks, or Russian words — ranked by how often the word appears.',
    carModeTargetLabel: 'Russian',
  },
};

const spanishConfig: LanguageConfig = {
  code: 'es',
  name: 'Spanish',
  nativeName: 'Español',
  locale: 'es-ES',
  levelScheme: 'cefr',
  levelRange: { min: 1, max: 6 },
  levelLabel: cefrLevelLabel,
  parseLevel: parseCefrLevel,
  features: {
    readingAid: true,
    readingAidLabel: 'Stress marks',
    readingAidModes: ['off', 'smart', 'full'],
    tones: false,
    toneColors: false,
    toneGuesser: false,
    numberGames: true,
    listeningGame: true,
    customStories: true,
    carMode: true,
    assessment: false,
  },
  speech: {
    locale: 'es-ES',
    defaultWordVoice: 'es-ES-ElviraNeural',
    femaleVoices: ES_FEMALE_VOICES,
    maleVoices: ES_MALE_VOICES,
    voices: voices(ES_VOICE_IDS),
    englishVoice: 'en-US-AriaNeural',
  },
  paths: {
    contentBase: '/content/es',
    catalogPath: '/content/es/catalog.json',
    dictionaryPath: '/content/es/dictionary.json',
    formsPath: '/content/es/forms.json',
    coversPath: '/covers/es',
    seedPrefix: 'es/seed',
  },
  ui: {
    greeting: 'Hola',
    greetingSeparator: ', ',
    targetLanguageName: 'Spanish',
    brandTagline: 'Spanish Graded Reader',
    footerTagline: 'Spanish graded reader',
    languageCard: {
      code: 'es',
      native: 'Español',
      name: 'SPANISH',
      detail: 'CEFR A1–C2 · Listening games, Spanish audio',
    },
    readingAidLabel: 'Stress marks',
    readingAidModeLabels: {
      off: 'No stress marks',
      smart: 'Smart',
      full: 'Full stress marks',
    },
    readingAidOptionSubtitles: {
      off: 'No stress marks',
      smart: 'Tap to reveal',
      full: 'Always shown',
    },
    searchPlaceholder: 'Search English, stress marks, or Spanish words…',
    searchHint:
      'Find stories by meaning, stress marks, or Spanish words — ranked by how often the word appears.',
    carModeTargetLabel: 'Spanish',
  },
};

const frenchConfig: LanguageConfig = {
  code: 'fr',
  name: 'French',
  nativeName: 'Français',
  locale: 'fr-FR',
  levelScheme: 'cefr',
  levelRange: { min: 1, max: 6 },
  levelLabel: cefrLevelLabel,
  parseLevel: parseCefrLevel,
  features: {
    readingAid: false,
    readingAidLabel: 'Reading aid',
    readingAidModes: ['off', 'smart', 'full'],
    tones: false,
    toneColors: false,
    toneGuesser: false,
    numberGames: true,
    listeningGame: true,
    customStories: true,
    carMode: true,
    assessment: false,
  },
  speech: {
    locale: 'fr-FR',
    defaultWordVoice: 'fr-FR-DeniseNeural',
    femaleVoices: FR_FEMALE_VOICES,
    maleVoices: FR_MALE_VOICES,
    voices: voices(FR_VOICE_IDS),
    englishVoice: 'en-US-AriaNeural',
  },
  paths: {
    contentBase: '/content/fr',
    catalogPath: '/content/fr/catalog.json',
    dictionaryPath: '/content/fr/dictionary.json',
    formsPath: '/content/fr/forms.json',
    coversPath: '/covers/fr',
    seedPrefix: 'fr/seed',
  },
  ui: {
    greeting: 'Bonjour',
    greetingSeparator: ', ',
    targetLanguageName: 'French',
    brandTagline: 'French Graded Reader',
    footerTagline: 'French graded reader',
    languageCard: {
      code: 'fr',
      native: 'Français',
      name: 'FRENCH',
      detail: 'CEFR A1–C2 · Listening games, French audio',
    },
    readingAidLabel: 'Reading aid',
    readingAidModeLabels: {
      off: 'No reading aid',
      smart: 'Smart',
      full: 'Full reading aid',
    },
    readingAidOptionSubtitles: {
      off: 'No reading aid',
      smart: 'Tap to reveal',
      full: 'Always shown',
    },
    searchPlaceholder: 'Search English, French, or accents…',
    searchHint:
      'Find stories by meaning or words — ranked by how often the word appears.',
    carModeTargetLabel: 'French',
  },
};

const CONFIGS: Record<LanguageCode, LanguageConfig> = {
  zh: chineseConfig,
  ru: russianConfig,
  es: spanishConfig,
  fr: frenchConfig,
};

const ALIASES: Record<string, LanguageCode> = {
  zh: 'zh',
  'zh-cn': 'zh',
  chinese: 'zh',
  mandarin: 'zh',
  ru: 'ru',
  'ru-ru': 'ru',
  russian: 'ru',
  es: 'es',
  'es-es': 'es',
  spanish: 'es',
  espanol: 'es',
  español: 'es',
  castellano: 'es',
  fr: 'fr',
  'fr-fr': 'fr',
  french: 'fr',
  francais: 'fr',
  français: 'fr',
};

/** Normalizes a language code/alias, returning `null` for unsupported values. */
export function normalizeLanguage(value: unknown): LanguageCode | null {
  if (typeof value !== 'string') return null;
  return ALIASES[value.trim().toLowerCase()] ?? null;
}

export function supportedLanguages(): LanguageConfig[] {
  return [CONFIGS.zh, CONFIGS.ru, CONFIGS.es, CONFIGS.fr];
}

/** All supported language codes in registry order (`zh` first/default). */
export function supportedLanguageCodes(): LanguageCode[] {
  return supportedLanguages().map((config) => config.code);
}

export function isSupportedLanguage(value: unknown): boolean {
  return normalizeLanguage(value) !== null;
}

/** Language config for a code/alias, or `null` when unsupported. */
export function getLanguage(code: unknown): LanguageConfig | null {
  const normalized = normalizeLanguage(code);
  return normalized ? CONFIGS[normalized] : null;
}

/** Language config for a code/alias, falling back to Chinese. */
export function languageConfig(code: unknown): LanguageConfig {
  return getLanguage(code) ?? CONFIGS.zh;
}

/** All level integers for a language, e.g. `[1..9]` or `[1..6]`. */
export function languageLevels(code: unknown): number[] {
  const cfg = languageConfig(code);
  const out: number[] = [];
  for (let level = cfg.levelRange.min; level <= cfg.levelRange.max; level += 1) {
    out.push(level);
  }
  return out;
}

export function levelLabel(code: unknown, level: number): string {
  return languageConfig(code).levelLabel(level);
}

export function parseLevel(code: unknown, value: unknown): number | null {
  return languageConfig(code).parseLevel(value);
}

export function maxLevel(code: unknown): number {
  return languageConfig(code).levelRange.max;
}

export function minLevel(code: unknown): number {
  return languageConfig(code).levelRange.min;
}

/** Prefix segment: `''` for Chinese, `'/ru'`/`'/es'`/`'/fr'` otherwise. */
export function languagePrefix(code: unknown): string {
  const cfg = languageConfig(code);
  return cfg.code === 'zh' ? '' : `/${cfg.code}`;
}

/** Removes a leading language prefix (`/ru`, `/zh`, `/es`, `/fr`) from a path. */
export function stripLanguagePrefix(path: string): string {
  if (!path) return '/';
  for (const code of supportedLanguageCodes()) {
    const prefix = `/${code}`;
    if (path === prefix || path === `${prefix}/`) return '/';
    if (path.startsWith(`${prefix}/`)) return path.slice(prefix.length) || '/';
    if (path.startsWith(`${prefix}?`) || path.startsWith(`${prefix}#`)) {
      return `/${path.slice(prefix.length)}`;
    }
  }
  return path;
}

/**
 * Prefixes `path` for a language. Chinese stays unprefixed; Russian gets
 * `/ru`, Spanish `/es`, and French `/fr`. A path that already carries a
 * language prefix is normalized first so links never double-prefix.
 */
export function languagePath(code: unknown, path: string): string {
  const cfg = languageConfig(code);
  const raw = path || '/';
  const stripped = stripLanguagePrefix(raw);
  const normalized = stripped.startsWith('/') ? stripped : `/${stripped}`;
  if (cfg.code === 'zh') return normalized;
  if (normalized === '/') return `/${cfg.code}`;
  return `/${cfg.code}${normalized}`;
}

export function languageHomePath(code: unknown): string {
  return languagePath(code, '/');
}

/** Switches a path to `target` while preserving the rest of the route. */
export function languageSwitchPath(target: unknown, currentPath = '/'): string {
  return languagePath(target, stripLanguagePrefix(currentPath || '/'));
}

/**
 * Language implied by a route pathname: `/ru` or `/ru/...` → Russian; `/es`
 * or `/es/...` → Spanish; `/fr` or `/fr/...` → French; `/zh`, unprefixed
 * routes, and unknown paths fall back to Chinese.
 */
export function languageFromPath(pathname: string): LanguageCode {
  const clean = (pathname || '/').split(/[?#]/)[0] || '/';
  for (const code of supportedLanguageCodes()) {
    if (code === 'zh') continue;
    if (clean === `/${code}` || clean.startsWith(`/${code}/`)) return code;
  }
  return 'zh';
}

/** True for literal `/ru` or `/ru/...` paths. */
export function isRussianPath(pathname: string): boolean {
  const clean = (pathname || '/').split(/[?#]/)[0] || '/';
  return clean === '/ru' || clean.startsWith('/ru/');
}

/** Returns the leading single-segment candidate if it is unknown, else null. */
export function invalidLanguageSegment(pathname: string): string | null {
  const clean = (pathname || '/').split(/[?#]/)[0] || '/';
  const match = /^\/([A-Za-z]{2})(?:\/|$)/.exec(clean);
  if (!match) return null;
  const segment = match[1].toLowerCase();
  if (supportedLanguageCodes().includes(segment as LanguageCode)) return null;
  return segment;
}

/** Content paths for a language. */
export function languagePaths(code: unknown): LanguageContentPaths {
  return languageConfig(code).paths;
}

/** Builds a bundled cover path for a language/slug. */
export function coverPath(code: unknown, slug: string): string {
  const prefix = languageConfig(code).paths.coversPath;
  return `${prefix}/${slug}.svg`;
}

/** Media storage key builder (`seed/...` or `<lang>/seed/...`). */
export function seedKey(code: unknown, relative: string): string {
  const prefix = languageConfig(code).paths.seedPrefix;
  const clean = relative.replace(/^\/+/, '');
  return `${prefix}/${clean}`;
}
