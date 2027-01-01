import { describe, expect, it } from "vitest";
import {
  buildSegments,
  firstPresentParam,
  fontSizeClass,
  formatPauseSeconds,
  formatSpeed,
  formatTime,
  groupSegments,
  normalizeDefinitions,
  parseBoolean,
  parsePauseSeconds,
  parseSpeed,
  pausePreset,
  percentComplete,
  readingAidLabel,
  readingAidModes,
  sentencePausePoints,
  sentencePauseSegments,
  shadowPausePresets,
  showPinyin,
  showReading,
  speakerBadgeClass,
  tokenPinyin,
  toneClass,
  toneOf,
} from "./readerHelpers";

describe("groupSegments", () => {
  it("keeps closing punctuation attached to the preceding token", () => {
    const token1 = { type: "token" as const, token: { id: 1 }, surface: "你好" };
    const comma = { type: "text" as const, text: "，" };
    const token2 = { type: "token" as const, token: { id: 2 }, surface: "世界" };
    const fullStop = { type: "text" as const, text: "。" };

    expect(
      groupSegments([token1, comma, token2, fullStop]),
    ).toEqual([
      [token1, comma],
      [token2, fullStop],
    ]);
  });

  it("leaves whitespace gaps as their own group", () => {
    const token1 = { type: "token" as const, token: { id: 1 }, surface: "你好" };
    const space = { type: "text" as const, text: " " };
    const token2 = { type: "token" as const, token: { id: 2 }, surface: "世界" };

    expect(groupSegments([token1, space, token2])).toEqual([
      [token1],
      [space],
      [token2],
    ]);
  });

  it("handles a leading punctuation gap without crashing", () => {
    const fullStop = { type: "text" as const, text: "。" };
    const token = { type: "token" as const, token: { id: 1 }, surface: "好" };
    expect(groupSegments([fullStop, token])).toEqual([[fullStop], [token]]);
  });
});

describe("buildSegments", () => {
  it("splits text gaps and token surfaces by grapheme offsets", () => {
    const tokens = [
      { id: 200, position: 1, surface: "好", charStart: 1, charEnd: 2 },
      { id: 100, position: 0, surface: "你", charStart: 0, charEnd: 1 },
    ];
    const segments = buildSegments("你好！", tokens);
    expect(segments).toEqual([
      { type: "token", token: tokens[1], surface: "你" },
      { type: "token", token: tokens[0], surface: "好" },
      { type: "text", text: "！" },
    ]);
  });

  it("preserves gaps and falls back to surface length on missing offsets", () => {
    const tokens = [
      { id: 1, position: 0, surface: "苹果", charStart: 1, charEnd: 3 },
      { id: 2, position: 1, surface: "书" },
    ];
    const segments = buildSegments("我苹果书。", tokens);
    // The offset-less token sorts first, claims one grapheme by surface
    // length, then the explicit token covers indexes 1..3.
    expect(segments).toEqual([
      { type: "token", token: tokens[1], surface: "我" },
      { type: "token", token: tokens[0], surface: "苹果" },
      { type: "text", text: "书。" },
    ]);
    // Fallback to the token surface when the computed slice is empty.
    const atEnd = buildSegments("你好", [
      {
        id: 3,
        position: 0,
        surface: "书",
        charStart: 2,
        charEnd: 2,
      },
    ]);
    const endToken = {
      id: 3,
      position: 0,
      surface: "书",
      charStart: 2,
      charEnd: 2,
    };
    expect(atEnd).toEqual([
      { type: "text", text: "你好" },
      { type: "token", token: endToken, surface: "书" },
    ]);
  });

  it("does not crash on malformed or overlapping offsets", () => {
    const tokens = [
      { id: 1, position: 0, surface: "你", charStart: 2, charEnd: 2 },
      { id: 2, position: 1, surface: "好", charStart: 1, charEnd: 5 },
    ];
    const segments = buildSegments("你好", tokens);
    expect(segments.map((segment) => segment.type)).toEqual(["text", "token", "token"]);
    expect(segments.filter((s) => s.type === "token").map((s) => s.surface)).toEqual([
      "好",
      "你",
    ]);
  });

  it("handles null text and empty tokens", () => {
    expect(buildSegments(null, null)).toEqual([]);
    expect(buildSegments("", [])).toEqual([]);
  });
});

describe("tokenPinyin / tone helpers", () => {
  it("uses token pinyin and falls back to dictionary entry", () => {
    expect(tokenPinyin({ pinyin: "nǐ" })).toBe("nǐ");
    expect(
      tokenPinyin({ pinyin: "", dictionaryEntry: { pinyin: "hǎo" } }),
    ).toBe("hǎo");
    expect(tokenPinyin({})).toBe("");
  });

  it("detects the first tone and maps Tailwind classes", () => {
    expect(toneOf("nǐ hǎo")).toBe(3);
    expect(toneOf("mā")).toBe(1);
    expect(toneOf("má")).toBe(2);
    expect(toneOf("mà")).toBe(4);
    expect(toneOf("ma")).toBeNull();
    expect(toneOf(null)).toBeNull();

    expect(toneClass(1)).toBe("text-sky-600 dark:text-sky-400");
    expect(toneClass(2)).toBe("text-emerald-600 dark:text-emerald-400");
    expect(toneClass(3)).toBe("text-amber-600 dark:text-amber-400");
    expect(toneClass(4)).toBe("text-rose-600 dark:text-rose-400");
    expect(toneClass(null)).toBeNull();
    expect(toneClass(5)).toBeNull();
  });

  it("returns deterministic speaker badge classes in range", () => {
    const classes = new Set<string>();
    for (const speaker of ["思齐", "雪丽", "narrator", "A", "B"]) {
      const cls = speakerBadgeClass(speaker);
      expect(typeof cls).toBe("string");
      expect(cls.length).toBeGreaterThan(0);
      classes.add(cls);
      expect(speakerBadgeClass(speaker)).toBe(cls);
    }
    expect(speakerBadgeClass(null)).toContain("bg-sky");
  });
});

describe("reader preferences", () => {
  it("decides pinyin visibility for off/full/smart modes", () => {
    expect(showPinyin("off", "learning", "nǐ")).toBe(false);
    expect(showPinyin("full", "known", "nǐ")).toBe(true);
    expect(showPinyin("full", "learning", "")).toBe(false);
    expect(showPinyin("smart", "known", "nǐ")).toBe(false);
    expect(showPinyin("smart", "learning", "nǐ")).toBe(true);
    expect(showPinyin("smart", "learning", null)).toBe(false);
    expect(showPinyin("unknown", "learning", "nǐ")).toBe(false);
  });

  it("maps font sizes to Tailwind classes", () => {
    expect(fontSizeClass("small")).toBe("text-xl");
    expect(fontSizeClass("medium")).toBe("text-2xl");
    expect(fontSizeClass("large")).toBe("text-3xl");
    expect(fontSizeClass("xlarge")).toBe("text-4xl");
    expect(fontSizeClass("bogus")).toBe("text-2xl");
  });
});

describe("formatting/parsing helpers", () => {
  it("formats times as m:ss", () => {
    expect(formatTime(0)).toBe("0:00");
    expect(formatTime(-5)).toBe("0:00");
    expect(formatTime(999)).toBe("0:00");
    expect(formatTime(1000)).toBe("0:01");
    expect(formatTime(61_000)).toBe("1:01");
    expect(formatTime(125_999)).toBe("2:05");
  });

  it("formats speeds without trailing zeros", () => {
    expect(formatSpeed(1.0)).toBe("1");
    expect(formatSpeed(0.75)).toBe("0.75");
    expect(formatSpeed(1.25)).toBe("1.25");
    expect(formatSpeed("bad")).toBe("1");
  });

  it("normalizes dictionary definitions", () => {
    expect(normalizeDefinitions(null)).toEqual([]);
    expect(normalizeDefinitions("")).toEqual([]);
    expect(normalizeDefinitions("  book  ")).toEqual(["book"]);
    expect(normalizeDefinitions(["book", " ", "to read"])).toEqual([
      "book",
      "to read",
    ]);
    expect(normalizeDefinitions({ noun: "book", verb: ["read", "study"] })).toEqual([
      "noun: book",
      "verb: read, study",
    ]);
    expect(normalizeDefinitions(42)).toEqual(["42"]);
    expect(normalizeDefinitions(null)).toEqual([]);
  });

  it("parses and validates playback speeds", () => {
    expect(parseSpeed(1.0)).toBe(1.0);
    expect(parseSpeed("1.25")).toBe(1.25);
    expect(parseSpeed("0.25")).toBeNull();
    expect(parseSpeed("3.0")).toBe(3.0);
    expect(parseSpeed("3.01")).toBeNull();
    expect(parseSpeed(" 1.0")).toBeNull();
    expect(parseSpeed("1.0 ")).toBeNull();
    expect(parseSpeed("abc")).toBeNull();
    expect(parseSpeed(null)).toBeNull();
  });

  it("returns the first non-blank param value", () => {
    expect(firstPresentParam({ value: "", entry: 42 }, ["value", "entry"])).toBe(42);
    expect(firstPresentParam({ value: "  ", side: "left" }, ["value", "side"])).toBe(
      "left",
    );
    expect(firstPresentParam({ a: "" }, ["a"])).toBeNull();
  });

  it("handles shadow pause parsing, presets and formatting", () => {
    expect(parsePauseSeconds(3)).toBe(3);
    expect(parsePauseSeconds(" 5.5 ")).toBe(5.5);
    expect(parsePauseSeconds("0.5")).toBeNull();
    expect(parsePauseSeconds("31")).toBeNull();
    expect(parsePauseSeconds("bad")).toBeNull();
    expect(shadowPausePresets()).toEqual([2, 3, 5, 8]);
    expect(pausePreset(3.0)).toBe(true);
    expect(pausePreset(3.001)).toBe(true);
    expect(pausePreset(3.01)).toBe(false);
    expect(pausePreset("5")).toBe(true);
    expect(pausePreset("nope")).toBe(false);
    expect(formatPauseSeconds(3.0)).toBe("3s");
    expect(formatPauseSeconds(5.5)).toBe("5.5s");
    expect(formatPauseSeconds("bad")).toBe("3s");
  });

  it("parses boolean preference values", () => {
    expect(parseBoolean(true)).toBe(true);
    expect(parseBoolean(false)).toBe(false);
    expect(parseBoolean("true")).toBe(true);
    expect(parseBoolean("false")).toBe(false);
    expect(parseBoolean("yes")).toBeNull();
    expect(parseBoolean(1)).toBeNull();
  });

  it("computes percent completion across chapters", () => {
    const chapters = [
      { id: 1, sentences: [{ id: 11 }, { id: 12 }] },
      { id: 2, sentences: [{ id: 21 }, { id: 22 }] },
    ];
    expect(percentComplete(chapters, 1, 11)).toBe(25.0);
    expect(percentComplete(chapters, 1, 12)).toBe(50.0);
    expect(percentComplete(chapters, 2, 21)).toBe(75.0);
    expect(percentComplete(chapters, 2, 22)).toBe(100.0);
    expect(percentComplete([], 1, 1)).toBe(0.0);
    expect(percentComplete([{ id: 1, sentences: [] }], 1, 1)).toBe(0.0);
  });
});

describe("sentence_pause_points/4", () => {
  it("pauses once at the end of a UI sentence block, not at punctuation inside it", () => {
    const zhText = "第一句。第二句！";
    const tokens = [
      { charStart: 0, charEnd: 3, startMs: 0, endMs: 400, position: 0 },
      { charStart: 4, charEnd: 7, startMs: 1000, endMs: 1400, position: 1 },
    ];
    expect(sentencePausePoints(zhText, tokens, 1000, 3000)).toEqual([2520]);
  });

  it("returns one replay segment covering the whole sentence block", () => {
    const zhText = "第一句。第二句！";
    const tokens = [
      { charStart: 0, charEnd: 3, startMs: 0, endMs: 400, position: 0 },
      { charStart: 4, charEnd: 7, startMs: 1000, endMs: 1400, position: 1 },
    ];
    expect(sentencePauseSegments(zhText, tokens, 1000, 3000)).toEqual([
      { start_ms: 1000, end_ms: 2520 },
    ]);
  });

  it("ignores internal punctuation such as ellipses and closing quotes", () => {
    const zhText = "好……”走。";
    const tokens = [
      { charStart: 0, charEnd: 1, startMs: 0, endMs: 300, position: 0 },
      { charStart: 4, charEnd: 5, startMs: 700, endMs: 900, position: 1 },
    ];
    expect(sentencePausePoints(zhText, tokens, 0, 2000)).toEqual([1020]);
  });

  it("falls back to the sentence end when there is no token timing", () => {
    const tokens = [
      { charStart: 0, charEnd: 2, startMs: 0, endMs: 500, position: 0 },
    ];
    expect(sentencePausePoints("没有标点", tokens, 0, 2000)).toEqual([620]);
    expect(sentencePausePoints("没有标点", [], 0, 2000)).toEqual([2000]);
  });

  it("handles non-string text and invalid ranges without crashing", () => {
    expect(sentencePauseSegments(null, [], 5, 10)).toEqual([
      { start_ms: 5, end_ms: 10 },
    ]);
    expect(sentencePauseSegments(null, [], 10, 10)).toEqual([]);
  });
});

describe("Spanish reader helpers", () => {
  it("segments Spanish accents, opening marks and closing punctuation", () => {
    const text = "Hola, estudiantes. ¿Cómo están?";
    const tokens = [
      { id: 1, position: 0, surface: "Hola", charStart: 0, charEnd: 4 },
      { id: 2, position: 1, surface: "estudiantes", charStart: 6, charEnd: 17 },
      { id: 3, position: 2, surface: "Cómo", charStart: 20, charEnd: 24 },
      { id: 4, position: 3, surface: "están", charStart: 25, charEnd: 30 },
    ];
    const segments = buildSegments(text, tokens);
    expect(segments.map((s) => (s.type === "token" ? s.surface : s.text)).join("")).toBe(
      text,
    );
    expect(segments.filter((s) => s.type === "token").map((s) => s.surface)).toEqual([
      "Hola",
      "estudiantes",
      "Cómo",
      "están",
    ]);
    expect(segments[segments.length - 1]).toEqual({ type: "text", text: "?" });

    const token = { type: "token" as const, token: { id: 3 }, surface: "están" };
    const question = { type: "text" as const, text: "?" };
    const guillemet = { type: "text" as const, text: "»" };
    expect(groupSegments([token, question])).toEqual([[token, question]]);
    expect(groupSegments([token, guillemet])).toEqual([[token, guillemet]]);
    const opening = { type: "text" as const, text: "¿" };
    expect(groupSegments([opening, token])).toEqual([[opening], [token]]);
  });

  it("disables tone detection/coloring for Spanish and uses stress-mark reading aids", () => {
    expect(toneOf("Cómo", "es")).toBeNull();
    expect(toneOf("mújer", "es")).toBeNull();
    expect(toneClass(2, "es")).toBeNull();
    expect(toneClass(2, "ru")).toBeNull();
    expect(toneOf("nǐ", "zh")).toBe(3);
    expect(showReading("full", "new", "úna", "es")).toBe(true);
    expect(showReading("smart", "known", "úna", "es")).toBe(false);
    expect(readingAidLabel("es")).toBe("Stress marks");
    expect(readingAidModes("es")).toEqual(["off", "smart", "full"]);
  });
});
