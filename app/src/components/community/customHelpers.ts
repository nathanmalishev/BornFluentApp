export type CustomStoryKind = 'prompt' | 'word_list' | 'known_words';
export type CustomStoryFormat = 'story' | 'dialogue';
export type CustomVocabPreference = 'level' | 'my_words';
export type StoryLength = 'short' | 'medium' | 'long' | 'super_long';

export const CUSTOM_KINDS: CustomStoryKind[] = ['prompt', 'word_list', 'known_words'];

export interface StoryLengthOption {
  id: StoryLength;
  label: string;
  paragraphs: string;
  description: string;
  /** Estimated maximum word tokens used for generation and credit cost. */
  tokens: number;
}

export const STORY_LENGTH_OPTIONS: readonly StoryLengthOption[] = [
  {
    id: 'short',
    label: 'Short',
    paragraphs: '1–2 paragraphs',
    description: 'A quick scene or single moment.',
    tokens: 60,
  },
  {
    id: 'medium',
    label: 'Medium',
    paragraphs: '2–3 paragraphs',
    description: 'A classic short story arc.',
    tokens: 120,
  },
  {
    id: 'long',
    label: 'Long',
    paragraphs: '3–4 paragraphs',
    description: 'More room for characters and detail.',
    tokens: 200,
  },
  {
    id: 'super_long',
    label: 'Super Long',
    paragraphs: '4–5 paragraphs',
    description: 'A full, multi-scene narrative.',
    tokens: 300,
  },
] as const;

export const DEFAULT_STORY_LENGTH: StoryLength = 'medium';

export function isStoryLength(value: unknown): value is StoryLength {
  return value === 'short' || value === 'medium' || value === 'long' || value === 'super_long';
}

export function storyLengthOption(id: StoryLength): StoryLengthOption {
  return STORY_LENGTH_OPTIONS.find((option) => option.id === id) ?? STORY_LENGTH_OPTIONS[1];
}

export function clampStoryTokens(
  tokens: number,
  bounds: { min: number; max: number },
): number {
  if (!Number.isFinite(tokens)) return bounds.min;
  return Math.min(bounds.max, Math.max(bounds.min, Math.round(tokens)));
}

export function storyLengthTokens(
  id: StoryLength,
  bounds: { min: number; max: number } = { min: 30, max: 500 },
): number {
  return clampStoryTokens(storyLengthOption(id).tokens, bounds);
}

/** Map a legacy (or server-returned) token budget to the closest length preset. */
export function storyLengthForTokens(tokens: number): StoryLength {
  if (!Number.isFinite(tokens)) return DEFAULT_STORY_LENGTH;
  let best = STORY_LENGTH_OPTIONS[0];
  let bestDistance = Math.abs(tokens - best.tokens);
  for (const option of STORY_LENGTH_OPTIONS.slice(1)) {
    const distance = Math.abs(tokens - option.tokens);
    if (distance < bestDistance) {
      best = option;
      bestDistance = distance;
    }
  }
  return best.id;
}

export function storyLengthLabelForTokens(tokens: number): string {
  return storyLengthOption(storyLengthForTokens(tokens)).label;
}

/** Rounded average level, clamped to the language's supported range. */
export function averageLevel(levels: number[], language: LanguageCode = 'zh'): number | null {
  const valid = levels.filter((level) => typeof level === 'number' && Number.isFinite(level));
  if (valid.length === 0) return null;
  const { levelRange } = languageConfig(language);
  const average = valid.reduce((sum, level) => sum + level, 0) / valid.length;
  return Math.min(levelRange.max, Math.max(levelRange.min, Math.round(average)));
}

export function isCustomKind(value: string | undefined): value is CustomStoryKind {
  return value === 'prompt' || value === 'word_list' || value === 'known_words';
}

export interface NormalizedCustomOptions {
  voices: { id: string; label: string }[];
  maxStoryTokens: { min: number; max: number; default: number };
  creditCostPerToken: number;
}

export const DEFAULT_VOICE = 'zh-CN-XiaoxiaoNeural';
export const RU_DEFAULT_VOICE = 'ru-RU-SvetlanaNeural';
export const ES_DEFAULT_VOICE = 'es-ES-ElviraNeural';
export const FR_DEFAULT_VOICE = 'fr-FR-DeniseNeural';

export const FALLBACK_CUSTOM_OPTIONS: NormalizedCustomOptions = {
  voices: [{ id: DEFAULT_VOICE, label: 'Xiaoxiao · warm female' }],
  maxStoryTokens: { min: 30, max: 500, default: 90 },
  creditCostPerToken: 1,
};

export function defaultVoiceForLanguage(language: LanguageCode = 'zh'): string {
  return languageConfig(language).speech.defaultWordVoice;
}

export function fallbackCustomOptions(
  language: LanguageCode = 'zh',
): NormalizedCustomOptions {
  if (language === 'zh') return FALLBACK_CUSTOM_OPTIONS;
  const speech = languageConfig(language).speech;
  const voices = speech.voices.map((voice) => ({ id: voice.id, label: voice.label }));
  const defaultVoice = speech.defaultWordVoice;
  // Keep the configured default voice first so the selector defaults to it.
  const ordered = voices.sort((a, b) => {
    if (a.id === defaultVoice) return -1;
    if (b.id === defaultVoice) return 1;
    return 0;
  });
  return {
    voices: ordered.length > 0 ? ordered : [{ id: defaultVoice, label: defaultVoice }],
    maxStoryTokens: { min: 30, max: 500, default: 90 },
    creditCostPerToken: 1,
  };
}

/** `CEFR` for Russian/Spanish/French, `HSK` for Chinese. */
export function levelSchemeName(language: LanguageCode = 'zh'): 'HSK' | 'CEFR' {
  return languageConfig(language).levelScheme === 'cefr' ? 'CEFR' : 'HSK';
}

/** Target-language name for custom-story copy (`Chinese`, `Russian`, `Spanish`, `French`). */
export function targetLanguageName(language: LanguageCode = 'zh'): string {
  return languageConfig(language).name;
}

/** The API payload uses snake_case in places while the TS types say camelCase. */
export function normalizeCustomOptions(
  raw: any,
  language: LanguageCode = 'zh',
): NormalizedCustomOptions {
  if (!raw || typeof raw !== 'object') return fallbackCustomOptions(language);
  const voicesRaw = Array.isArray(raw.voices) ? raw.voices : [];
  const voices = voicesRaw
    .map((v: any) => {
      if (typeof v === 'string') return { id: v, label: v };
      if (Array.isArray(v)) return { id: String(v[1] ?? v[0]), label: String(v[0]) };
      if (v && typeof v === 'object') {
        const id = String(v.id ?? v.value ?? '');
        const label = String(v.label ?? v.name ?? id);
        return id ? { id, label } : null;
      }
      return null;
    })
    .filter(Boolean) as { id: string; label: string }[];
  const tokens = raw.maxStoryTokens || raw.max_story_tokens || {};
  const min = Number.isFinite(Number(tokens.min)) ? Number(tokens.min) : 30;
  const max = Number.isFinite(Number(tokens.max)) ? Number(tokens.max) : 500;
  const def = Number.isFinite(Number(tokens.default)) ? Number(tokens.default) : 90;
  const perTokenRaw = raw.creditCostPerToken ?? raw.credit_cost_per_token;
  const perToken = Number.isFinite(Number(perTokenRaw)) ? Number(perTokenRaw) : 1;
  return {
    voices: voices.length ? voices : fallbackCustomOptions(language).voices,
    maxStoryTokens: { min, max, default: def },
    creditCostPerToken: perToken,
  };
}

export function parseFormInt(value: string | number | null | undefined): number | null {
  if (typeof value === 'number') return Number.isInteger(value) ? value : null;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^-?\d+$/.test(trimmed)) return null;
  const parsed = parseInt(trimmed, 10);
  return Number.isInteger(parsed) ? parsed : null;
}

import { languageConfig, levelLabel, type LanguageCode } from '../../lib/languages';

export function parseLevel(value: unknown, language: LanguageCode = 'zh'): number | null {
  return languageConfig(language).parseLevel(value);
}

export function kindLabel(kind: string): string {
  switch (kind) {
    case 'prompt':
      return 'Story prompt';
    case 'word_list':
      return 'Custom word list';
    case 'known_words':
      return 'My word list only';
    default:
      return 'Custom story';
  }
}

export function formatLabel(format: string): string {
  return format === 'dialogue' ? 'Dialogue' : 'Story';
}

export function detailsHeading(kind: CustomStoryKind): string {
  switch (kind) {
    case 'prompt':
      return 'Describe your story';
    case 'word_list':
      return 'Add your words';
    case 'known_words':
      return 'Use your word list';
  }
}

export function detailsSubheading(kind: CustomStoryKind, language: LanguageCode = 'zh'): string {
  const target = targetLanguageName(language);
  switch (kind) {
    case 'prompt':
      return `Shape the scenario, then pick a format, voice, and length for your ${target} story.`;
    case 'word_list':
      return `Add a pool of ${target} words to weave into the story.`;
    case 'known_words':
      return `Choose which saved words to use, add an optional prompt, and we'll set the level from your words.`;
  }
}

export function vocabLabel(pref: string, language: LanguageCode = 'zh'): string {
  if (pref === 'my_words' || pref === 'known' || pref === 'learning') {
    return 'Prefers my word list';
  }
  return language === 'zh' ? 'HSK level vocabulary' : 'Level vocabulary';
}

export function levelPreferenceLabel(language: LanguageCode = 'zh'): string {
  return language === 'zh' ? 'HSK level preference' : 'CEFR level';
}

export function levelOptionLabel(level: number, language: LanguageCode = 'zh'): string {
  return levelLabel(language, level);
}

export function statusLabel(status: string): string {
  switch (status) {
    case 'queued':
      return 'Queued';
    case 'processing':
      return 'Generating';
    case 'published':
      return 'Published';
    case 'failed':
      return 'Failed';
    default:
      return 'Queued';
  }
}

export function statusBadgeClass(status: string): string {
  switch (status) {
    case 'processing':
      return 'border border-primary/30 bg-primary/10 px-2 py-0.5 text-primary';
    case 'published':
      return 'border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-emerald-700 dark:text-emerald-300';
    case 'failed':
      return 'border border-error/30 bg-error/10 px-2 py-0.5 text-error';
    case 'queued':
    default:
      return 'border border-base-300/70 bg-base-200 px-2 py-0.5 text-base-content/65';
  }
}

export interface WordListValidationResult {
  recognized: string[];
  unrecognized: string[];
  hskLevelHint: any;
}

/** Normalize both the documented camelCase and mock API snake_case shapes. */
export function normalizeWordListValidation(raw: any): WordListValidationResult {
  if (!raw || typeof raw !== 'object') {
    return { recognized: [], unrecognized: [], hskLevelHint: null };
  }
  const recognized = Array.isArray(raw.recognized)
    ? raw.recognized.filter((w: unknown): w is string => typeof w === 'string')
    : [];
  const unrecognized = Array.isArray(raw.unrecognized)
    ? raw.unrecognized.filter((w: unknown): w is string => typeof w === 'string')
    : [];
  const hskLevelHint = raw.hskLevelHint ?? raw.hsk_level_hint ?? null;
  return { recognized, unrecognized, hskLevelHint };
}

export interface HskHint {
  selectedLevel: number;
  suggestedLevel: number;
  aboveWords: string[];
}

export function computeHskHint(
  validation: WordListValidationResult | null,
  selectedLevel: number,
): HskHint | null {
  if (!validation || !validation.hskLevelHint) return null;
  const hint = validation.hskLevelHint;
  const words: { word: string; level: number }[] = Array.isArray(hint.words)
    ? hint.words.filter(
        (w: any) =>
          w && typeof w.word === 'string' && typeof w.level === 'number' && Number.isFinite(w.level),
      )
    : [];
  const aboveWords: string[] = Array.isArray(hint.above_words)
    ? hint.above_words.filter((w: unknown): w is string => typeof w === 'string')
    : words.filter((w) => w.level > selectedLevel).map((w) => w.word);
  const suggestedRaw = hint.suggested_level ?? hint.suggested;
  const suggested = typeof suggestedRaw === 'number' ? suggestedRaw : null;
  if (suggested == null || suggested <= selectedLevel || aboveWords.length === 0) return null;
  return { selectedLevel, suggestedLevel: suggested, aboveWords };
}
