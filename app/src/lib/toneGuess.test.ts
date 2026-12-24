import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type {
  Catalog,
  Chapter,
  DictionaryEntry,
  DictionaryFile,
  Sentence,
  Story,
  Token,
} from "./types";
import {
  basePinyin,
  blankPrompt,
  buildSentenceRounds,
  buildSentenceSegments,
  buildWordRounds,
  correctSide,
  emptyDescription,
  emptyTitle,
  encodeAnswers,
  encodeEntryIds,
  evaluateSentenceSession,
  evaluateWordSession,
  filterTonePoolEntries,
  lastRound,
  legacyDifficulty,
  listSentenceRounds,
  listTonePairRounds,
  normalizeTonePoolLevel,
  parseAnswers,
  parseEntryIds,
  parseLevel,
  parsePicked,
  parseSet,
  progressPercent,
  questionNumber,
  selectionLabel,
  splitPinyinSyllables,
  syllablesFromTextAndPinyin,
  tonePoolKeys,
  tonePoolLevels,
  tonePoolMeta,
  tonePoolWordCount,
  tonePoolWords,
  toneSignature,
  validTonePoolLevel,
  validateAnswers,
  type TonePoolLevel,
} from "./toneGuess";

let nextId = 1;
function id(): number {
  return nextId++;
}

function makeEntry(
  simplified: string,
  pinyin: string,
  extra: Partial<DictionaryEntry> = {},
): DictionaryEntry {
  return {
    id: id(),
    simplified,
    pinyin,
    definitions: [`meaning of ${simplified}`],
    hskLevel: 1,
    frequencyRank: null,
    ...extra,
  };
}

function makeToken(
  entry: DictionaryEntry | null,
  surface: string,
  position: number,
  charStart: number,
  charEnd: number,
): Token {
  return {
    position,
    surface,
    pinyin: entry?.pinyin ?? "",
    hskLevel: entry?.hskLevel ?? 1,
    charStart,
    charEnd,
    dictionaryEntryId: entry?.id ?? null,
  };
}

function makeSentence(
  sentenceId: number,
  zhText: string,
  pinyin: string,
  tokens: Token[],
  extra: Partial<Sentence> = {},
): Sentence {
  return {
    id: sentenceId,
    position: 0,
    zhText,
    pinyin,
    enText: "Fixture sentence.",
    tokens,
    ...extra,
  };
}

let nextStoryId = 1;
function makeStory(
  sentences: Sentence[],
  opts: { hskLevel?: number; status?: string; source?: string } = {},
): Story {
  const storyId = nextStoryId++;
  const chapter: Chapter = {
    id: storyId * 100 + 1,
    position: 0,
    sentences,
  };
  return {
    id: storyId,
    hskLevel: opts.hskLevel ?? 1,
    status: opts.status ?? "published",
    source: opts.source ?? "seed",
    chapters: [chapter],
  };
}

function syllableStructure(pinyin: string): number {
  const base = basePinyin(pinyin);
  const separators = (pinyin.trim().toLowerCase().match(/[\s'’\-·]+/g) ?? []).length;
  const vowelRuns = (base.match(/[aeiouü]+/g) ?? []).length;
  return Math.max(separators + 1, vowelRuns);
}

function findPoolPair(level: TonePoolLevel): {
  left: ReturnType<typeof tonePoolWords>[number];
  right: ReturnType<typeof tonePoolWords>[number];
} {
  const words = tonePoolWords(level);
  const groups = new Map<string, typeof words>();
  for (const word of words) {
    const base = basePinyin(word.pinyin);
    const group = groups.get(base) ?? [];
    group.push(word);
    groups.set(base, group);
  }
  for (const [base, group] of groups) {
    if (base === "") continue;
    for (const left of group) {
      for (const right of group) {
        if (
          left.simplified !== right.simplified &&
          toneSignature(left.pinyin) !== toneSignature(right.pinyin)
        ) {
          return { left, right };
        }
      }
    }
  }
  throw new Error(`no pair for ${level}`);
}

describe("TonePools", () => {
  it("expert pairs never mix different syllable structures", () => {
    const words = tonePoolWords("expert");
    const groups = new Map<string, typeof words>();
    for (const word of words) {
      const base = basePinyin(word.pinyin);
      const group = groups.get(base) ?? [];
      group.push(word);
      groups.set(base, group);
    }
    for (const group of groups.values()) {
      const structures = new Set(group.map((word) => syllableStructure(word.pinyin)));
      expect(structures.size).toBe(1);
    }
  });

  it("exposes four ordered difficulty levels with 100 curated words each", () => {
    expect(tonePoolLevels()).toEqual(["easy", "medium", "hard", "expert"]);
    for (const level of tonePoolLevels()) {
      const meta = tonePoolMeta(level);
      const words = tonePoolWords(level);
      expect(meta).not.toBeNull();
      expect(meta!.key).toBe(level);
      expect(typeof meta!.label).toBe("string");
      expect(meta!.label.length).toBeGreaterThan(0);
      expect(typeof meta!.description).toBe("string");
      expect(meta!.description.length).toBeGreaterThan(0);
      expect(meta!.wordCount).toBe(100);
      expect(tonePoolWordCount(level)).toBe(100);
      expect(words).toHaveLength(100);
      expect(
        new Set(words.map((word) => `${word.simplified}\u0000${word.pinyin}`)).size,
      ).toBe(100);
      expect(
        words.every(
          (word) => typeof word.simplified === "string" && typeof word.pinyin === "string",
        ),
      ).toBe(true);
    }
  });

  it("each level has enough tone-pair groups for replayable sessions", () => {
    for (const level of tonePoolLevels()) {
      const words = tonePoolWords(level);
      const groups = new Map<string, typeof words>();
      for (const word of words) {
        const base = basePinyin(word.pinyin);
        const group = groups.get(base) ?? [];
        group.push(word);
        groups.set(base, group);
      }
      let pairGroups = 0;
      for (const [base, group] of groups) {
        if (
          base !== "" &&
          group.some((left) =>
            group.some(
              (right) =>
                left.simplified !== right.simplified &&
                toneSignature(left.pinyin) !== toneSignature(right.pinyin),
            ),
          )
        ) {
          pairGroups += 1;
        }
      }
      expect(pairGroups).toBeGreaterThanOrEqual(45);
    }
  });

  it("pools are disjoint and normalize/filter entries by level", () => {
    const allKeys = tonePoolLevels().flatMap((level) =>
      tonePoolWords(level).map((word) => `${word.simplified}\u0000${word.pinyin}`),
    );
    expect(allKeys).toHaveLength(400);
    expect(new Set(allKeys).size).toBe(400);

    const [word] = tonePoolWords("easy");
    const entries = [
      { simplified: word.simplified, pinyin: word.pinyin },
      { simplified: "无", pinyin: "wú" },
    ];
    expect(filterTonePoolEntries(entries, "easy")).toEqual([entries[0]]);
    expect(filterTonePoolEntries(entries, "expert")).toEqual([]);
    expect(normalizeTonePoolLevel("medium")).toBe("medium");
    expect(normalizeTonePoolLevel("easy")).toBe("easy");
    expect(normalizeTonePoolLevel("impossible")).toBeNull();
    expect(validTonePoolLevel("easy")).toBe(true);
    expect(validTonePoolLevel("impossible")).toBe(false);
    expect(tonePoolKeys("easy").size).toBe(100);
    expect(tonePoolMeta("impossible")).toBeNull();
  });

  it("easy uses T1/T3/T4 anchors while hard includes T2/T3 and expert includes neutral tone", () => {
    const easy = tonePoolMeta("easy")!.toneContrasts;
    const hard = tonePoolMeta("hard")!.toneContrasts;
    const expert = tonePoolMeta("expert")!.toneContrasts;
    expect(Object.prototype.hasOwnProperty.call(easy, "T1-T4")).toBe(true);
    expect(Object.keys(easy).some((key) => key.includes("T2-T3"))).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(hard, "T2-T3")).toBe(true);
    expect(Object.prototype.hasOwnProperty.call(expert, "neutral/other")).toBe(true);
  });
});

describe("basePinyin/1 and toneSignature/1", () => {
  it("strips tone marks, case, spaces, and apostrophes", () => {
    expect(basePinyin("Běijīng")).toBe("beijing");
    expect(basePinyin("bàn nián")).toBe("bannian");
    expect(basePinyin("xī'ān")).toBe("xian");
    expect(basePinyin("nǚ'ér")).toBe("nüer");
    expect(basePinyin(null)).toBe("");
  });

  it("keeps ü distinct from u so lǜ does not collide with lù", () => {
    expect(basePinyin("lǜ")).toBe("lü");
    expect(basePinyin("lù")).toBe("lu");
    expect(basePinyin("lǜ")).not.toBe(basePinyin("lù"));
  });

  it("tone signatures ignore formatting but preserve tone marks", () => {
    expect(toneSignature("Běi jīng")).toBe(toneSignature("běijīng"));
    expect(toneSignature("mā")).not.toBe(toneSignature("mǎ"));
  });
});

describe("listTonePairRounds", () => {
  it("pairs words with the same base pinyin and different tones", () => {
    const ma = makeEntry("妈", "mā");
    const horse = makeEntry("马", "mǎ");
    const [round] = listTonePairRounds([ma, horse], { seed: 1 });
    expect(round.base).toBe("ma");
    expect(new Set([round.left.id, round.right.id])).toEqual(
      new Set([ma.id, horse.id]),
    );
    expect(["left", "right"]).toContain(round.targetSide);
    expect(basePinyin(round.left.pinyin)).toBe(basePinyin(round.right.pinyin));
    expect(round.left.pinyin).not.toBe(round.right.pinyin);
  });

  it("ignores same-tone homophones and polyphonic entries with the same written word", () => {
    const entries = [
      makeEntry("八", "bā"),
      makeEntry("疤", "bā"),
      makeEntry("背", "bēi"),
      makeEntry("背", "bèi"),
      makeEntry("猫", "māo"),
    ];
    expect(listTonePairRounds(entries, { seed: 1 })).toEqual([]);
  });

  it("ignores different pronunciations and respects the limit", () => {
    const entries = [
      makeEntry("妈", "mā"),
      makeEntry("马", "mǎ"),
      makeEntry("书", "shū"),
      makeEntry("树", "shù"),
      makeEntry("猫", "māo"),
      makeEntry("毛", "máo"),
    ];
    const rounds = listTonePairRounds(entries, { limit: 2, seed: 1 });
    expect(rounds).toHaveLength(2);
    expect(rounds.every((round) => ["ma", "shu", "mao"].includes(round.base))).toBe(
      true,
    );
    expect(new Set(rounds.map((round) => round.base)).size).toBe(2);
  });

  it("filters by HSK level", () => {
    const entries = [
      makeEntry("妈", "mā", { hskLevel: 1 }),
      makeEntry("马", "mǎ", { hskLevel: 1 }),
      makeEntry("书", "shū", { hskLevel: 2 }),
      makeEntry("树", "shù", { hskLevel: 2 }),
    ];
    expect(listTonePairRounds(entries, { hskLevel: 1 })[0].base).toBe("ma");
    expect(listTonePairRounds(entries, { hskLevel: 2 })[0].base).toBe("shu");
    expect(listTonePairRounds(entries, { hskLevel: 3 })).toEqual([]);
  });

  it("returns the same rounds and target sides for the same seed", () => {
    const entries = [
      makeEntry("妈", "mā"),
      makeEntry("马", "mǎ"),
      makeEntry("书", "shū"),
      makeEntry("树", "shù"),
      makeEntry("猫", "māo"),
      makeEntry("毛", "máo"),
    ];
    const first = listTonePairRounds(entries, { seed: 42, limit: 3 });
    const second = listTonePairRounds(entries, { seed: 42, limit: 3 });
    const stamp = (rounds: typeof first) =>
      rounds.map((round) => [
        round.base,
        round.left.id,
        round.right.id,
        round.targetSide,
      ]);
    expect(stamp(first)).toEqual(stamp(second));
  });

  it("filters by curated difficulty pool", () => {
    const pair = findPoolPair("easy");
    const left = makeEntry(pair.left.simplified, pair.left.pinyin, {
      hskLevel: pair.left.hskLevel,
    });
    const right = makeEntry(pair.right.simplified, pair.right.pinyin, {
      hskLevel: pair.right.hskLevel,
    });
    const rounds = listTonePairRounds([left, right], { difficulty: "easy" });
    expect(rounds).toHaveLength(1);
    expect(new Set([rounds[0].left.id, rounds[0].right.id])).toEqual(
      new Set([left.id, right.id]),
    );
    expect(listTonePairRounds([left, right], { difficulty: "expert" })).toEqual([]);
  });

  it("filters by entry ids", () => {
    const ma = makeEntry("妈", "mā");
    const horse = makeEntry("马", "mǎ");
    const book = makeEntry("书", "shū");
    const tree = makeEntry("树", "shù");
    const entries = [ma, horse, book, tree];
    expect(listTonePairRounds(entries, { entryIds: [ma.id, horse.id] })[0].base).toBe(
      "ma",
    );
    expect(listTonePairRounds(entries, { entryIds: [ma.id] })).toEqual([]);
    expect(listTonePairRounds(entries, { entryIds: [] })).toEqual([]);
  });
});

describe("pinyin syllable alignment", () => {
  it("parses tone marks, numeric pinyin, erhua and preserves ü", () => {
    expect(splitPinyinSyllables("nǐhǎo")).toEqual(["nǐ", "hǎo"]);
    expect(splitPinyinSyllables("ni3hao3")).toEqual(["nǐ", "hǎo"]);
    expect(splitPinyinSyllables("lǜ")).toEqual(["lǜ"]);
    expect(splitPinyinSyllables("nǚ'ér")).toEqual(["nǚ", "ér"]);
    expect(splitPinyinSyllables("yīdiǎnr")).toEqual(["yī", "diǎnr"]);

    const aligned = syllablesFromTextAndPinyin("我还来。", "wǒ hái lái.");
    expect(aligned.ok).toBe(true);
    if (aligned.ok) {
      expect(aligned.entries.map((entry) => entry.citationPinyin)).toEqual([
        "wǒ",
        "hái",
        "lái",
      ]);
    }
    expect(syllablesFromTextAndPinyin("我还来。", "invalid pinyin mismatch").ok).toBe(
      false,
    );
  });
});

describe("listSentenceRounds", () => {
  it("blanks a sentence token and swaps in a same-sound, different-tone dictionary word", () => {
    const book = makeEntry("书", "shū");
    const tree = makeEntry("树", "shù");
    const sentence = makeSentence(
      id(),
      "书。",
      "shū.",
      [makeToken(book, "书", 0, 0, 1)],
    );
    const story = makeStory([sentence], { hskLevel: 1 });
    const rounds = listSentenceRounds([story], [book, tree], {
      hskLevel: 1,
      seed: 1,
    });
    expect(rounds).toHaveLength(1);
    const [round] = rounds;
    expect(round.sentence.id).toBe(sentence.id);
    expect(round.questionKey).toContain(`${sentence.id}-`);
    expect(round.blanks).toHaveLength(1);
    const [blank] = round.blanks;
    expect(blank.tokenPosition).toBe(0);
    expect(blank.entry.id).toBe(book.id);
    expect(new Set(blank.options.map((option) => option.id))).toEqual(
      new Set([book.id, tree.id]),
    );
    expect(new Set(blank.options.map((option) => option.simplified))).toEqual(
      new Set(["书", "树"]),
    );
    expect(
      blank.options.every((option) => basePinyin(option.pinyin) === "shu"),
    ).toBe(true);
    expect(toneSignature(book.pinyin)).not.toBe(toneSignature(tree.pinyin));
  });

  it("uses only published non-custom stories at the requested HSK level", () => {
    const book = makeEntry("书", "shū");
    const tree = makeEntry("树", "shù");
    const publishedSentence = makeSentence(
      id(),
      "书。",
      "shū.",
      [makeToken(book, "书", 0, 0, 1)],
    );
    const published = makeStory([publishedSentence], { hskLevel: 1 });
    const draft = makeStory(
      [makeSentence(id(), "书。", "shū.", [makeToken(book, "书", 0, 0, 1)])],
      { hskLevel: 1, status: "draft" },
    );
    const custom = makeStory(
      [makeSentence(id(), "书。", "shū.", [makeToken(book, "书", 0, 0, 1)])],
      { hskLevel: 1, source: "custom" },
    );
    const otherLevel = makeStory(
      [makeSentence(id(), "书。", "shū.", [makeToken(book, "书", 0, 0, 1)])],
      { hskLevel: 2 },
    );
    const rounds = listSentenceRounds(
      [draft, custom, otherLevel, published],
      [book, tree],
      { hskLevel: 1, seed: 1 },
    );
    expect(rounds).toHaveLength(1);
    expect(rounds[0].sentence.id).toBe(publishedSentence.id);
  });

  it("skips sentences with no token that has a tone contrast in the dictionary", () => {
    const cat = makeEntry("猫", "māo");
    const sentence = makeSentence(
      id(),
      "猫。",
      "māo.",
      [makeToken(cat, "猫", 0, 0, 1)],
    );
    const unlinked = makeSentence(id(), "喵。", "miāo.", [
      { position: 0, surface: "喵", pinyin: "miāo", charStart: 0, charEnd: 1 },
    ]);
    const story = makeStory([sentence, unlinked], { hskLevel: 1 });
    expect(listSentenceRounds([story], [cat], { hskLevel: 1, seed: 1 })).toEqual([]);
  });

  it("returns the same rounds, blanks, and option order for the same seed", () => {
    const book = makeEntry("书", "shū");
    const tree = makeEntry("树", "shù");
    const mother = makeEntry("妈", "mā");
    const horse = makeEntry("马", "mǎ");
    const entries = [book, tree, mother, horse];

    const firstSentence = makeSentence(
      id(),
      "书妈。",
      "shū mā.",
      [makeToken(book, "书", 0, 0, 1), makeToken(mother, "妈", 1, 1, 2)],
    );
    const secondSentence = makeSentence(
      id(),
      "书妈。",
      "shū mā.",
      [makeToken(book, "书", 0, 0, 1), makeToken(mother, "妈", 1, 1, 2)],
    );
    const story = makeStory([firstSentence, secondSentence], { hskLevel: 1 });

    const first = listSentenceRounds([story], entries, { hskLevel: 1, seed: 42 });
    const second = listSentenceRounds([story], entries, { hskLevel: 1, seed: 42 });
    const stamp = (rounds: typeof first) =>
      rounds.map((round) => [
        round.sentence.id,
        round.blanks.map((blank) => [
          blank.index,
          blank.tokenPosition,
          blank.entry.id,
          blank.options.map((option) => option.id),
        ]),
      ]);
    expect(stamp(first)).toEqual(stamp(second));
    expect(new Set(first.map((round) => round.sentence.id))).toEqual(
      new Set([firstSentence.id, secondSentence.id]),
    );
  });

  it("can ask for one or two missing words", () => {
    const book = makeEntry("书", "shū");
    const tree = makeEntry("树", "shù");
    const mother = makeEntry("妈", "mā");
    const horse = makeEntry("马", "mǎ");
    const sentence = makeSentence(
      id(),
      "书妈。",
      "shū mā.",
      [makeToken(book, "书", 0, 0, 1), makeToken(mother, "妈", 1, 1, 2)],
    );
    const story = makeStory([sentence], { hskLevel: 1 });
    const blankCounts: number[] = [];
    for (let seed = 1; seed <= 20; seed += 1) {
      for (const round of listSentenceRounds(
        [story],
        [book, tree, mother, horse],
        { hskLevel: 1, seed },
      )) {
        blankCounts.push(round.blanks.length);
      }
    }
    expect(blankCounts).toContain(1);
    expect(blankCounts).toContain(2);
    expect(blankCounts.every((count) => count === 1 || count === 2)).toBe(true);
  });

  it("uses sentence-context pronunciation for polyphonic blanks", () => {
    const huan = makeEntry("还", "huán");
    const sea = makeEntry("海", "hǎi");
    const sentence = makeSentence(id(), "我还来。", "wǒ hái lái.", [
      makeToken(huan, "还", 0, 1, 2),
    ]);
    const story = makeStory([sentence], { hskLevel: 1 });
    const [round] = listSentenceRounds([story], [huan, sea], {
      hskLevel: 1,
      seed: 1,
    });
    expect(round.blanks).toHaveLength(1);
    const [blank] = round.blanks;
    expect(blank.entry.id).toBe(huan.id);
    expect(blank.entry.pinyin).toBe("hái");
    expect(blank.options.every((option) => basePinyin(option.pinyin) === "hai")).toBe(
      true,
    );
    expect(blank.options.some((option) => option.id === sea.id)).toBe(true);
    expect(
      blank.options.some((option) => basePinyin(option.pinyin) === "huan"),
    ).toBe(false);
  });

  it("excludes ambiguous tokens when sentence pinyin cannot be resolved", () => {
    const huan = makeEntry("还", "huán");
    const sea = makeEntry("海", "hǎi");
    const sentence = makeSentence(id(), "我还来。", "invalid pinyin mismatch", [
      makeToken(huan, "还", 0, 1, 2),
    ]);
    const story = makeStory([sentence], { hskLevel: 1 });
    expect(listSentenceRounds([story], [huan, sea], { hskLevel: 1, seed: 1 })).toEqual(
      [],
    );
  });

  it("respects the limit and returns no rounds for an empty set", () => {
    const book = makeEntry("书", "shū");
    const tree = makeEntry("树", "shù");
    const stories = Array.from({ length: 3 }, () =>
      makeStory(
        [makeSentence(id(), "书。", "shū.", [makeToken(book, "书", 0, 0, 1)])],
        { hskLevel: 1 },
      ),
    );
    expect(
      listSentenceRounds(stories, [book, tree], {
        hskLevel: 1,
        seed: 1,
        limit: 2,
      }),
    ).toHaveLength(2);
    expect(
      listSentenceRounds(stories, [book, tree], { hskLevel: 3, seed: 1 }),
    ).toEqual([]);
    expect(
      listSentenceRounds(stories, [book, tree], {
        hskLevel: 1,
        seed: 1,
        limit: 0,
      }),
    ).toEqual([]);
  });
});

describe("ToneGuessLive helpers", () => {
  it("parses sets, legacy HSK levels and labels", () => {
    expect(parseSet({ set: "difficulty", level: "easy" })).toEqual({
      kind: "session",
      source: "difficulty",
      level: "easy",
    });
    expect(parseSet({ set: "difficulty", level: "impossible" })).toEqual({
      kind: "setup",
    });
    expect(parseSet({ set: "hsk", level: "1" })).toEqual({
      kind: "session",
      source: "difficulty",
      level: "easy",
    });
    expect(parseSet({ set: "hsk", level: "99" })).toEqual({ kind: "setup" });
    expect(parseSet({ set: "my" })).toEqual({
      kind: "session",
      source: "my_words",
      level: null,
    });
    expect(parseSet({ set: "sentence", level: 4 })).toEqual({
      kind: "session",
      source: "sentence",
      level: 4,
    });
    expect(parseSet({})).toEqual({ kind: "setup" });
    expect(legacyDifficulty(1)).toBe("easy");
    expect(legacyDifficulty(2)).toBe("easy");
    expect(legacyDifficulty(4)).toBe("medium");
    expect(legacyDifficulty(6)).toBe("hard");
    expect(legacyDifficulty(9)).toBe("expert");
    expect(selectionLabel("difficulty", "easy")).toBe("Easy");
    expect(selectionLabel("sentence", 1)).toBe("HSK 1 sentences");
    expect(selectionLabel("my_words", null)).toBe("My words");
    expect(emptyTitle("difficulty", "easy")).toBe("No Easy tone pairs yet");
    expect(emptyTitle("sentence", 1)).toBe("No sentence questions at HSK 1");
    expect(emptyDescription("my_words", null)).toContain("Save at least two words");
  });

  it("scores word sessions", () => {
    const left = makeEntry("妈", "mā");
    const right = makeEntry("马", "mǎ");
    const current = {
      base: "ma",
      left,
      right,
      targetSide: "left" as const,
    };
    expect(evaluateWordSession(0, 1, current, "left")).toEqual({
      picked: "left",
      selectedAnswers: [],
      answered: true,
      correct: true,
      answeredCount: 1,
    });
    expect(evaluateWordSession(0, 1, current, "right").correct).toBe(false);
    expect(evaluateWordSession(0, 1, current, null).answered).toBe(false);
    expect(correctSide("left", "left")).toBe(true);
    expect(parsePicked("right")).toBe("right");
    expect(parsePicked("up")).toBeNull();
    expect(questionNumber(0, false)).toBe(1);
    expect(questionNumber(1, true)).toBe(1);
    expect(questionNumber(2, true)).toBe(2);
    expect(progressPercent(1, 3)).toBe(33);
    expect(progressPercent(0, 0)).toBe(0);
    expect(lastRound(0, 1)).toBe(true);
    expect(lastRound(1, 1)).toBe(false);
    expect(blankPrompt(0, 1)).toBe("Guess the missing word");
    expect(blankPrompt(1, 2)).toBe("Guess word 2 of 2");
  });

  it("encodes/parses answers and validates partial selections", () => {
    const book = makeEntry("书", "shū");
    const tree = makeEntry("树", "shù");
    const mother = makeEntry("妈", "mā");
    const horse = makeEntry("马", "mǎ");
    const blanks = [
      { options: [book, tree], entry: book },
      { options: [mother, horse], entry: mother },
    ];
    expect(parseAnswers(`${book.id},`, 2)).toEqual([book.id, null]);
    expect(validateAnswers([book.id, null], blanks)).toEqual([book.id, null]);
    expect(validateAnswers([999999, mother.id], blanks)).toEqual([null, mother.id]);
    expect(encodeAnswers([book.id, null])).toBe(`${book.id},`);
    expect(encodeAnswers([null, null])).toBeNull();
    expect(encodeEntryIds([3, 1, 3, 2])).toBe("1,2,3");
    expect(encodeEntryIds([])).toBeNull();
    expect(parseEntryIds("2,1,2")).toEqual([1, 2]);
    expect(parseEntryIds("2,x")).toBeNull();
    expect(parseEntryIds("")).toBeNull();
    expect(parseLevel("9")).toBe(9);
    expect(parseLevel(0)).toBeNull();

    const sentence = makeSentence(
      id(),
      "书妈。",
      "shū mā.",
      [makeToken(book, "书", 0, 0, 1), makeToken(mother, "妈", 1, 1, 2)],
    );
    const current = {
      questionKey: `${sentence.id}-0:${book.id}-1:${mother.id}`,
      sentence,
      blanks: blanks.map((blank, index) => ({
        index,
        tokenPosition: index,
        charStart: index,
        charEnd: index + 1,
        ...blank,
      })),
    };
    const evaluation = evaluateSentenceSession(0, 1, current, `${book.id},${mother.id}`);
    expect(evaluation.answered).toBe(true);
    expect(evaluation.correct).toBe(true);
    expect(evaluation.answeredCount).toBe(1);
    const partial = evaluateSentenceSession(0, 1, current, `${book.id},`);
    expect(partial.answered).toBe(false);
    expect(partial.selectedAnswers).toEqual([book.id, null]);

    const segments = buildSentenceSegments(sentence, current.blanks, [
      book.id,
      null,
    ]);
    expect(segments.map((segment) => segment.type)).toEqual(["blank", "blank", "text"]);
    expect(segments[0].selectedEntry?.id).toBe(book.id);
    expect(segments[1].selectedEntry).toBeNull();
    expect(segments[2].text).toBe("。");
  });

  it("builds word/sentence rounds with question ids", () => {
    const book = makeEntry("书", "shū");
    const tree = makeEntry("树", "shù");
    const sentence = makeSentence(id(), "书。", "shū.", [
      makeToken(book, "书", 0, 0, 1),
    ]);
    const story = makeStory([sentence], { hskLevel: 1 });

    const wordRounds = buildWordRounds([book, tree], "my_words", null, 1, [
      book.id,
      tree.id,
    ]);
    expect(wordRounds).toHaveLength(1);
    expect(wordRounds[0].questionId).toMatch(/^0-\d+-\d+$/);

    const sentenceRounds = buildSentenceRounds([story], [book, tree], 1, 1);
    expect(sentenceRounds).toHaveLength(1);
    expect(sentenceRounds[0].questionId).toMatch(/^0-\d+-/);
  });
});

describe("bundled dictionary/catalog sanity", () => {
  const dictionary = JSON.parse(
    readFileSync(
      resolve(process.cwd(), "public/content/dictionary.json"),
      "utf8",
    ),
  ) as DictionaryFile;
  const catalog = JSON.parse(
    readFileSync(
      resolve(process.cwd(), "public/content/catalog.json"),
      "utf8",
    ),
  ) as Catalog;

  it("filters real dictionary entries against all four pools", () => {
    expect(dictionary.entries.length).toBeGreaterThan(10_000);
    for (const level of tonePoolLevels()) {
      const matched = filterTonePoolEntries(dictionary.entries, level);
      expect(matched.length).toBeGreaterThan(0);
      expect(matched.length).toBeLessThanOrEqual(100);
    }
  });

  it("builds deterministic word rounds from the real dictionary", () => {
    const first = listTonePairRounds(dictionary.entries, {
      difficulty: "easy",
      seed: 42,
      limit: 20,
    });
    expect(first.length).toBeGreaterThan(0);
    expect(first.length).toBeLessThanOrEqual(20);
    const easyKeys = tonePoolKeys("easy");
    for (const round of first) {
      expect(round.base).not.toBe("");
      expect(basePinyin(round.left.pinyin)).toBe(round.base);
      expect(basePinyin(round.right.pinyin)).toBe(round.base);
      expect(toneSignature(round.left.pinyin)).not.toBe(
        toneSignature(round.right.pinyin),
      );
      expect(
        easyKeys.has(`${round.left.simplified}\u0000${round.left.pinyin}`),
      ).toBe(true);
      expect(
        easyKeys.has(`${round.right.simplified}\u0000${round.right.pinyin}`),
      ).toBe(true);
    }
    const second = listTonePairRounds(dictionary.entries, {
      difficulty: "easy",
      seed: 42,
      limit: 20,
    });
    expect(
      second.map((round) => [round.base, round.left.id, round.right.id, round.targetSide]),
    ).toEqual(
      first.map((round) => [round.base, round.left.id, round.right.id, round.targetSide]),
    );
  });

  it("builds deterministic sentence rounds from the real catalog", () => {
    const first = listSentenceRounds(catalog.stories, dictionary.entries, {
      hskLevel: 1,
      seed: 42,
      limit: 5,
    });
    expect(first.length).toBeGreaterThan(0);
    expect(first.length).toBeLessThanOrEqual(5);
    for (const round of first) {
      expect(round.blanks.length).toBeGreaterThanOrEqual(1);
      expect(round.blanks.length).toBeLessThanOrEqual(2);
      for (const blank of round.blanks) {
        expect(blank.options.some((option) => option.id === blank.entry.id)).toBe(
          true,
        );
        for (const option of blank.options) {
          expect(basePinyin(option.pinyin)).toBe(basePinyin(blank.entry.pinyin));
        }
        expect(
          blank.options.some(
            (option) =>
              toneSignature(option.pinyin) !== toneSignature(blank.entry.pinyin),
          ),
        ).toBe(true);
      }
    }
    const second = listSentenceRounds(catalog.stories, dictionary.entries, {
      hskLevel: 1,
      seed: 42,
      limit: 5,
    });
    expect(second.map((round) => round.questionKey)).toEqual(
      first.map((round) => round.questionKey),
    );
  });
});
