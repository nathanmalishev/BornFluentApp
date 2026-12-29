/**
 * Reader/display user settings.
 *
 * Port of `lib/language_app/settings/user_settings.ex` to camelCase fields,
 * with defaults, validation ranges and partial normalisation.
 */

export const PINYIN_MODES = ["off", "smart", "full"] as const;
export type PinyinMode = (typeof PINYIN_MODES)[number];

export const THEMES = ["dark", "light", "warm"] as const;
export type Theme = (typeof THEMES)[number];

export const FONT_SIZES = ["small", "medium", "large", "xlarge"] as const;
export type FontSize = (typeof FONT_SIZES)[number];

export const FLASHCARD_MODES = ["read", "listen", "both"] as const;
export type FlashcardMode = (typeof FLASHCARD_MODES)[number];

export const SCRIPTS = ["simplified", "traditional"] as const;
export type Script = (typeof SCRIPTS)[number];

export interface UserSettings {
  pinyinMode: PinyinMode;
  showEnglish: boolean;
  toneColors: boolean;
  theme: Theme;
  fontSize: FontSize;
  script: Script;
  playbackSpeed: number;
  autoScroll: boolean;
  continuousReading: boolean;
  flashcardMode: FlashcardMode;
  shadowReading: boolean;
  shadowPauseSeconds: number;
  repeatSentence: boolean;
  repeatPauseSeconds: number;
}

export const DEFAULT_SETTINGS: UserSettings = {
  pinyinMode: "smart",
  showEnglish: false,
  toneColors: true,
  theme: "light",
  fontSize: "medium",
  script: "simplified",
  playbackSpeed: 1.0,
  autoScroll: true,
  continuousReading: true,
  flashcardMode: "read",
  shadowReading: false,
  shadowPauseSeconds: 3.0,
  repeatSentence: false,
  repeatPauseSeconds: 3.0,
};

export const SETTINGS_KEYS: readonly (keyof UserSettings)[] = [
  "pinyinMode",
  "showEnglish",
  "toneColors",
  "theme",
  "fontSize",
  "script",
  "playbackSpeed",
  "autoScroll",
  "continuousReading",
  "flashcardMode",
  "shadowReading",
  "shadowPauseSeconds",
  "repeatSentence",
  "repeatPauseSeconds",
];

/** Playback speed bounds: greater than 0.25 and at most 3.0. */
export const PLAYBACK_SPEED_MIN_EXCLUSIVE = 0.25;
export const PLAYBACK_SPEED_MAX = 3.0;
/** Pause bounds (seconds): inclusive 1.0 .. 30.0. */
export const PAUSE_SECONDS_MIN = 1.0;
export const PAUSE_SECONDS_MAX = 30.0;

export type SettingsErrors = Partial<Record<keyof UserSettings, string[]>>;

/** Allowed pinyin display modes. */
export function pinyinModes(): readonly PinyinMode[] {
  return PINYIN_MODES;
}

/** Allowed theme names. */
export function themes(): readonly Theme[] {
  return THEMES;
}

/** Allowed font sizes. */
export function fontSizes(): readonly FontSize[] {
  return FONT_SIZES;
}

/** Allowed flashcard study modes. */
export function flashcardModes(): readonly FlashcardMode[] {
  return FLASHCARD_MODES;
}

/** Allowed Chinese display scripts. */
export function scripts(): readonly Script[] {
  return SCRIPTS;
}

/** Returns a copy of the documented default settings map. */
export function defaults(): UserSettings {
  return { ...DEFAULT_SETTINGS };
}

/**
 * Merges a partial settings object over `DEFAULT_SETTINGS`.
 *
 * Unknown keys are ignored (like Ecto's cast whitelist); `undefined` values do
 * not overwrite defaults. Invalid enum/number values are preserved so that
 * `validateSettings` can report them.
 */
export function normalizeSettings(
  partial?: Partial<UserSettings> | Record<string, unknown> | null,
): UserSettings {
  const result: UserSettings = { ...DEFAULT_SETTINGS };
  if (!partial || typeof partial !== "object") return result;

  const source = partial as Record<string, unknown>;
  for (const key of SETTINGS_KEYS) {
    if (Object.prototype.hasOwnProperty.call(source, key)) {
      const value = source[key];
      if (value !== undefined) {
        (result as unknown as Record<string, unknown>)[key] = value;
      }
    }
  }
  return result;
}

function addError(
  errors: SettingsErrors,
  field: keyof UserSettings,
  message: string,
): void {
  const messages = errors[field] ?? [];
  messages.push(message);
  errors[field] = messages;
}

function isBlank(value: unknown): boolean {
  return value === undefined || value === null || value === "";
}

function validateBooleanField(
  errors: SettingsErrors,
  field: keyof UserSettings,
  value: unknown,
): void {
  if (isBlank(value)) {
    addError(errors, field, "can't be blank");
    return;
  }
  if (typeof value !== "boolean") {
    addError(errors, field, "is invalid");
  }
}

function validateEnumField<T extends string>(
  errors: SettingsErrors,
  field: keyof UserSettings,
  value: unknown,
  allowed: readonly T[],
): void {
  if (isBlank(value)) {
    addError(errors, field, "can't be blank");
    return;
  }
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    addError(errors, field, "is invalid");
  }
}

function validateSpeedField(
  errors: SettingsErrors,
  field: keyof UserSettings,
  value: unknown,
): void {
  if (isBlank(value)) {
    addError(errors, field, "can't be blank");
    return;
  }
  if (typeof value !== "number" || !Number.isFinite(value)) {
    addError(errors, field, "is invalid");
    return;
  }
  if (value <= PLAYBACK_SPEED_MIN_EXCLUSIVE) {
    addError(errors, field, `must be greater than ${PLAYBACK_SPEED_MIN_EXCLUSIVE}`);
  }
  if (value > PLAYBACK_SPEED_MAX) {
    addError(errors, field, `must be less than or equal to ${PLAYBACK_SPEED_MAX}`);
  }
}

function validatePauseField(
  errors: SettingsErrors,
  field: keyof UserSettings,
  value: unknown,
): void {
  if (isBlank(value)) {
    addError(errors, field, "can't be blank");
    return;
  }
  if (typeof value !== "number" || !Number.isFinite(value)) {
    addError(errors, field, "is invalid");
    return;
  }
  if (value < PAUSE_SECONDS_MIN) {
    addError(
      errors,
      field,
      `must be greater than or equal to ${PAUSE_SECONDS_MIN.toFixed(1)}`,
    );
  }
  if (value > PAUSE_SECONDS_MAX) {
    addError(
      errors,
      field,
      `must be less than or equal to ${PAUSE_SECONDS_MAX.toFixed(1)}`,
    );
  }
}

/**
 * Validates settings, merging partial input over defaults first.
 *
 * Returns a map keyed by camelCase field name with Ecto-style error messages.
 * An empty object means valid.
 */
export function validateSettings(
  input?: Partial<UserSettings> | Record<string, unknown> | null,
): SettingsErrors {
  const settings = normalizeSettings(input) as unknown as Record<string, unknown>;
  const errors: SettingsErrors = {};

  validateEnumField(errors, "pinyinMode", settings.pinyinMode, PINYIN_MODES);
  validateBooleanField(errors, "showEnglish", settings.showEnglish);
  validateBooleanField(errors, "toneColors", settings.toneColors);
  validateEnumField(errors, "theme", settings.theme, THEMES);
  validateEnumField(errors, "fontSize", settings.fontSize, FONT_SIZES);
  validateEnumField(errors, "script", settings.script, SCRIPTS);
  validateSpeedField(errors, "playbackSpeed", settings.playbackSpeed);
  validateBooleanField(errors, "autoScroll", settings.autoScroll);
  validateBooleanField(
    errors,
    "continuousReading",
    settings.continuousReading,
  );
  validateEnumField(
    errors,
    "flashcardMode",
    settings.flashcardMode,
    FLASHCARD_MODES,
  );
  validateBooleanField(errors, "shadowReading", settings.shadowReading);
  validatePauseField(
    errors,
    "shadowPauseSeconds",
    settings.shadowPauseSeconds,
  );
  validateBooleanField(errors, "repeatSentence", settings.repeatSentence);
  validatePauseField(
    errors,
    "repeatPauseSeconds",
    settings.repeatPauseSeconds,
  );

  return errors;
}

/** True when `validateSettings` finds no errors. */
export function isValidSettings(
  input?: Partial<UserSettings> | Record<string, unknown> | null,
): boolean {
  return Object.keys(validateSettings(input)).length === 0;
}
