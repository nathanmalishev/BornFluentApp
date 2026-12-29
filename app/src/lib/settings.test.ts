import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  FLASHCARD_MODES,
  FONT_SIZES,
  PINYIN_MODES,
  SCRIPTS,
  THEMES,
  defaults,
  flashcardModes,
  fontSizes,
  isValidSettings,
  normalizeSettings,
  pinyinModes,
  scripts,
  themes,
  validateSettings,
} from "./settings";

describe("defaults", () => {
  it("matches the documented default settings map", () => {
    expect(DEFAULT_SETTINGS).toEqual({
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
    });
    expect(defaults()).toEqual(DEFAULT_SETTINGS);
    expect(defaults()).not.toBe(DEFAULT_SETTINGS);
  });

  it("exposes allowed enums", () => {
    expect(pinyinModes()).toEqual(["off", "smart", "full"]);
    expect(themes()).toEqual(["dark", "light", "warm"]);
    expect(fontSizes()).toEqual(["small", "medium", "large", "xlarge"]);
    expect(flashcardModes()).toEqual(["read", "listen", "both"]);
    expect(scripts()).toEqual(["simplified", "traditional"]);
    expect(SCRIPTS).toEqual(["simplified", "traditional"]);
    expect(PINYIN_MODES).toEqual(["off", "smart", "full"]);
    expect(THEMES).toEqual(["dark", "light", "warm"]);
    expect(FONT_SIZES).toEqual(["small", "medium", "large", "xlarge"]);
    expect(FLASHCARD_MODES).toEqual(["read", "listen", "both"]);
  });
});

describe("normalizeSettings", () => {
  it("merges partial overrides over defaults and ignores unknown keys", () => {
    const settings = normalizeSettings({
      theme: "warm",
      fontSize: "large",
      unknownKey: "ignored",
    });
    expect(settings).toEqual({
      ...DEFAULT_SETTINGS,
      theme: "warm",
      fontSize: "large",
    });
    expect("unknownKey" in settings).toBe(false);
  });

  it("ignores undefined values and tolerates null", () => {
    expect(normalizeSettings({ theme: undefined }).theme).toBe("light");
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it("preserves explicit false values", () => {
    const settings = normalizeSettings({
      continuousReading: false,
      toneColors: false,
    });
    expect(settings.continuousReading).toBe(false);
    expect(settings.toneColors).toBe(false);
  });
});

describe("validateSettings", () => {
  it("accepts defaults and full valid overrides", () => {
    expect(validateSettings({})).toEqual({});
    expect(isValidSettings(DEFAULT_SETTINGS)).toBe(true);
    const full = {
      pinyinMode: "full",
      showEnglish: true,
      toneColors: false,
      theme: "light",
      fontSize: "xlarge",
      script: "traditional",
      playbackSpeed: 1.25,
      autoScroll: false,
      continuousReading: true,
      flashcardMode: "both",
      shadowReading: true,
      shadowPauseSeconds: 5.5,
      repeatSentence: true,
      repeatPauseSeconds: 6.5,
    } as const;
    expect(validateSettings(full)).toEqual({});
  });

  it("validates enum fields", () => {
    expect(validateSettings({ theme: "neon" }).theme).toEqual(["is invalid"]);
    expect(validateSettings({ pinyinMode: "sometimes" }).pinyinMode).toEqual([
      "is invalid",
    ]);
    expect(validateSettings({ fontSize: "giant" }).fontSize).toEqual([
      "is invalid",
    ]);
    expect(validateSettings({ flashcardMode: "silent" }).flashcardMode).toEqual([
      "is invalid",
    ]);
    expect(validateSettings({ script: "cantonese" }).script).toEqual([
      "is invalid",
    ]);
  });

  it("validates playback speed bounds (0.25 < speed <= 3.0)", () => {
    expect(validateSettings({ playbackSpeed: 0.1 }).playbackSpeed).toBeDefined();
    expect(validateSettings({ playbackSpeed: 0.25 }).playbackSpeed).toEqual([
      "must be greater than 0.25",
    ]);
    expect(validateSettings({ playbackSpeed: 3.5 }).playbackSpeed).toEqual([
      "must be less than or equal to 3",
    ]);
    expect(validateSettings({ playbackSpeed: 2.0 })).toEqual({});
    expect(validateSettings({ playbackSpeed: 3.0 })).toEqual({});
    expect(validateSettings({ playbackSpeed: 0.26 })).toEqual({});
  });

  it("validates shadow pause bounds (1.0..30.0)", () => {
    expect(
      validateSettings({ shadowPauseSeconds: 0.5 }).shadowPauseSeconds,
    ).toEqual(["must be greater than or equal to 1.0"]);
    expect(
      validateSettings({ shadowPauseSeconds: 31.0 }).shadowPauseSeconds,
    ).toEqual(["must be less than or equal to 30.0"]);
    expect(validateSettings({ shadowPauseSeconds: 7.5 })).toEqual({});
    expect(validateSettings({ shadowPauseSeconds: 1.0 })).toEqual({});
    expect(validateSettings({ shadowPauseSeconds: 30.0 })).toEqual({});
  });

  it("validates repeat pause bounds (1.0..30.0)", () => {
    expect(
      validateSettings({ repeatPauseSeconds: 0.5 }).repeatPauseSeconds,
    ).toEqual(["must be greater than or equal to 1.0"]);
    expect(
      validateSettings({ repeatPauseSeconds: 31.0 }).repeatPauseSeconds,
    ).toEqual(["must be less than or equal to 30.0"]);
    expect(validateSettings({ repeatPauseSeconds: 7.5 })).toEqual({});
  });

  it("reports multiple field errors at once and required blanks", () => {
    const errors = validateSettings({
      theme: "neon",
      playbackSpeed: 5,
      shadowPauseSeconds: 0,
      showEnglish: null,
    });
    expect(errors.theme).toEqual(["is invalid"]);
    expect(errors.playbackSpeed).toEqual(["must be less than or equal to 3"]);
    expect(errors.shadowPauseSeconds).toEqual([
      "must be greater than or equal to 1.0",
    ]);
    expect(errors.showEnglish).toEqual(["can't be blank"]);
  });
});
