import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { Catalog, Chapter, Sentence, Story } from "./types";
import {
  DEFAULT_LIMIT,
  MINIMUM_QUESTIONS,
  PASSING_SCORE,
  POOL_LIMIT,
  availableCounts,
  availableListeningCounts,
  defaultLimit,
  gradeListening,
  listListeningFocusSentenceIds,
  listListeningRounds,
  listRounds,
  missedCounts,
  minimumQuestions,
  poolLimit,
  recordListeningResult,
  type ListeningMiss,
} from "./listening";

let nextSentenceId = 1;
let nextStoryId = 1;
let nextChapterId = 1;

function makeSentence(
  position: number,
  attrs: Partial<Sentence> = {},
): Sentence {
  const sentenceId = nextSentenceId++;
  return {
    id: sentenceId,
    position,
    zhText: `句子${sentenceId}第${position}句。`,
    pinyin: `jù zi ${position}.`,
    enText: `Sentence ${sentenceId} number ${position}.`,
    tokens: [],
    ...attrs,
  };
}

function makeStoryWithSentences(
  level: number | null,
  count: number,
  opts: { storyAttrs?: Partial<Story> } = {},
): { story: Story; sentences: Sentence[] } {
  const storyId = nextStoryId++;
  const sentences = Array.from({ length: count }, (_, index) =>
    makeSentence(index + 1),
  );
  const chapter: Chapter = {
    id: nextChapterId++,
    position: 0,
    sentences,
  };
  const story: Story = {
    id: storyId,
    hskLevel: level,
    status: "published",
    source: "seed",
    chapters: [chapter],
    ...(opts.storyAttrs ?? {}),
  };
  return { story, sentences };
}

function createSentences(
  level: number,
  count: number,
  opts: { storyAttrs?: Partial<Story> } = {},
): { story: Story; sentences: Sentence[] } {
  return makeStoryWithSentences(level, count, opts);
}

describe("constants", () => {
  it("exposes game constants", () => {
    expect(minimumQuestions()).toBe(10);
    expect(defaultLimit()).toBe(10);
    expect(poolLimit()).toBe(200);
    expect(MINIMUM_QUESTIONS).toBe(10);
    expect(DEFAULT_LIMIT).toBe(10);
    expect(POOL_LIMIT).toBe(200);
    expect(PASSING_SCORE).toBe(80);
    expect(listRounds).toBe(listListeningRounds);
    expect(availableCounts).toBe(availableListeningCounts);
  });
});

describe("listListeningRounds", () => {
  it("returns ten unique sentences from the selected HSK level", () => {
    const levelOne = createSentences(1, 12);
    const levelTwo = createSentences(2, 12);
    const stories = [levelOne.story, levelTwo.story];

    const rounds = listListeningRounds(stories, {
      hskLevel: 1,
      seed: 42,
      limit: 10,
    });
    expect(rounds).toHaveLength(10);
    expect(new Set(rounds.map((round) => round.sentence.id)).size).toBe(10);
    expect(rounds.every((round) => round.sentence.zhText.includes("句子"))).toBe(
      true,
    );
    expect(rounds.every((round) => round.sentence.enText?.includes("Sentence"))).toBe(
      true,
    );
    expect(rounds.map((round) => round.questionKey)).toEqual(
      rounds.map((round, index) => `${index}-${round.sentence.id}`),
    );
  });

  it("is deterministic for a fixed seed and varies across seeds", () => {
    const { story } = createSentences(1, 20);
    const first = listListeningRounds([story], {
      hskLevel: 1,
      seed: 123,
      limit: 10,
    });
    const second = listListeningRounds([story], {
      hskLevel: 1,
      seed: 123,
      limit: 10,
    });
    const other = listListeningRounds([story], {
      hskLevel: 1,
      seed: 456,
      limit: 10,
    });
    expect(first.map((round) => round.sentence.id)).toEqual(
      second.map((round) => round.sentence.id),
    );
    expect(first.map((round) => round.questionKey)).toEqual(
      second.map((round) => round.questionKey),
    );
    expect(first.map((round) => round.sentence.id)).not.toEqual(
      other.map((round) => round.sentence.id),
    );
  });

  it("excludes drafts, custom stories, blank text, and other HSK levels", () => {
    const draft = createSentences(1, 10, { storyAttrs: { status: "draft" } });
    const custom = createSentences(1, 10, { storyAttrs: { source: "custom" } });
    const levelTwo = createSentences(2, 10);
    const blankStory = makeStoryWithSentences(1, 0);
    blankStory.story.chapters[0].sentences = [
      makeSentence(1, { zhText: "   ", enText: "Blank Chinese." }),
      makeSentence(2, { zhText: "空白英文。", enText: "  " }),
      makeSentence(3, { zhText: "", enText: "Empty Chinese." }),
    ];
    const stories = [
      draft.story,
      custom.story,
      levelTwo.story,
      blankStory.story,
    ];

    expect(
      listListeningRounds(stories, { hskLevel: 1, seed: 1, limit: 10 }),
    ).toEqual([]);
    expect(
      listListeningRounds(stories, { hskLevel: 2, seed: 1, limit: 10 }),
    ).toHaveLength(10);
  });

  it("returns fewer rounds when the corpus is sparse and handles invalid options", () => {
    const { story } = createSentences(1, 3);
    expect(
      listListeningRounds([story], { hskLevel: 1, seed: 5, limit: 10 }),
    ).toHaveLength(3);
    expect(
      listListeningRounds([story], { hskLevel: 1, seed: 5, limit: 0 }),
    ).toEqual([]);
    expect(listListeningRounds([story], { hskLevel: 99, seed: 5 })).toEqual([]);
    expect(listListeningRounds([story], { seed: 5 })).toEqual([]);
  });

  it("keeps a randomized pool of at most 200 sentences per HSK category", () => {
    const { story } = createSentences(1, 250);
    expect(poolLimit()).toBe(200);

    const pool = listListeningRounds([story], {
      hskLevel: 1,
      seed: 11,
      limit: 500,
    });
    expect(pool).toHaveLength(200);
    expect(new Set(pool.map((round) => round.sentence.id)).size).toBe(200);

    const samePool = listListeningRounds([story], {
      hskLevel: 1,
      seed: 11,
      limit: 500,
    });
    expect(pool.map((round) => round.sentence.id)).toEqual(
      samePool.map((round) => round.sentence.id),
    );

    const rounds = listListeningRounds([story], {
      hskLevel: 1,
      seed: 11,
      limit: 10,
    });
    expect(rounds).toHaveLength(10);
    expect(rounds.map((round) => round.sentence.id)).toEqual(
      pool.slice(0, 10).map((round) => round.sentence.id),
    );
  });

  it("places focus sentence ids first and fills the rest deterministically", () => {
    const { story, sentences } = createSentences(1, 15);
    const focusOne = sentences[3];
    const focusTwo = sentences[8];
    const focusIds = [focusOne.id, focusTwo.id];

    const rounds = listListeningRounds([story], {
      hskLevel: 1,
      seed: 42,
      limit: 10,
      focusSentenceIds: focusIds,
    });
    const ids = rounds.map((round) => round.sentence.id);
    expect(ids.slice(0, 2)).toEqual(focusIds);
    expect(ids).toHaveLength(10);
    expect(new Set(ids).size).toBe(10);
    expect(ids.slice(2)).not.toContain(focusOne.id);
    expect(ids.slice(2)).not.toContain(focusTwo.id);

    const same = listListeningRounds([story], {
      hskLevel: 1,
      seed: 42,
      limit: 10,
      focusSentenceIds: focusIds,
    });
    expect(same.map((round) => round.sentence.id)).toEqual(ids);
    expect(rounds.map((round) => round.questionKey)).toEqual(
      rounds.map((round, index) => `${index}-${round.sentence.id}`),
    );
  });

  it("ignores invalid or out-of-level focus sentence ids", () => {
    const { story, sentences } = createSentences(1, 12);
    const otherLevel = createSentences(2, 3);
    const rounds = listListeningRounds([story, otherLevel.story], {
      hskLevel: 1,
      seed: 11,
      limit: 10,
      focusSentenceIds: [999_999, otherLevel.sentences[0].id, sentences[2].id],
    });
    const ids = rounds.map((round) => round.sentence.id);
    expect(ids).toHaveLength(10);
    expect(ids[0]).toBe(sentences[2].id);
    expect(ids).not.toContain(otherLevel.sentences[0].id);
  });

  it("accepts string level and seed values", () => {
    const { story } = createSentences(1, 10);
    expect(
      listListeningRounds([story], {
        hskLevel: "1",
        seed: "77",
        limit: 10,
      }),
    ).toHaveLength(10);
  });
});

describe("availableListeningCounts", () => {
  it("counts usable published official sentences per HSK level", () => {
    const one = createSentences(1, 10);
    const two = createSentences(2, 3);
    const three = createSentences(3, 4, { storyAttrs: { status: "draft" } });
    const four = createSentences(4, 4, { storyAttrs: { source: "custom" } });
    const blank = makeStoryWithSentences(2, 0);
    blank.story.chapters[0].sentences = [
      makeSentence(1, { zhText: "  ", enText: "Blank Chinese." }),
      makeSentence(2, { zhText: " \t\n ", enText: "Whitespace Chinese." }),
      makeSentence(3, { zhText: "空白。", enText: "" }),
      makeSentence(4, { zhText: "空白英文。", enText: " \n\t " }),
    ];

    const counts = availableListeningCounts([
      one.story,
      two.story,
      three.story,
      four.story,
      blank.story,
    ]);
    expect(Object.keys(counts).map(Number).sort((a, b) => a - b)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9,
    ]);
    expect(counts[1]).toBe(10);
    expect(counts[2]).toBe(3);
    expect(counts[3]).toBe(0);
    expect(counts[4]).toBe(0);
  });
});

describe("listening miss logic", () => {
  it("records misses with an incrementing count and clears on pass", () => {
    const { story, sentences } = createSentences(1, 1);
    const sentence = sentences[0];
    const userId = 1;

    let misses: ListeningMiss[] = [];
    let outcome = recordListeningResult(misses, userId, sentence.id, 79, {
      now: "2026-01-01T10:00:00Z",
    });
    misses = outcome.misses;
    expect(outcome.status).toBe("recorded");
    expect(outcome.miss!.missCount).toBe(1);
    expect(outcome.miss!.lastScore).toBe(79);

    outcome = recordListeningResult(misses, userId, sentence.id, 40, {
      now: "2026-01-01T11:00:00Z",
    });
    misses = outcome.misses;
    expect(outcome.miss!.missCount).toBe(2);
    expect(outcome.miss!.lastScore).toBe(40);

    expect(listListeningFocusSentenceIds(misses, [story], userId, 1)).toEqual([
      sentence.id,
    ]);
    expect(missedCounts(misses, [story], userId)[1]).toBe(1);

    outcome = recordListeningResult(misses, userId, sentence.id, 80);
    misses = outcome.misses;
    expect(outcome.status).toBe("cleared");
    expect(listListeningFocusSentenceIds(misses, [story], userId, 1)).toEqual([]);
    expect(missedCounts(misses, [story], userId)[1]).toBe(0);
  });

  it("keeps misses separate per user and HSK level", () => {
    const levelOne = createSentences(1, 1);
    const levelTwo = createSentences(2, 1);
    const stories = [levelOne.story, levelTwo.story];
    const user = 1;
    const otherUser = 2;

    let misses: ListeningMiss[] = [];
    misses = recordListeningResult(
      misses,
      user,
      levelOne.sentences[0].id,
      50,
    ).misses;
    misses = recordListeningResult(
      misses,
      user,
      levelTwo.sentences[0].id,
      50,
    ).misses;

    expect(
      listListeningFocusSentenceIds(misses, stories, user, 1),
    ).toEqual([levelOne.sentences[0].id]);
    expect(
      listListeningFocusSentenceIds(misses, stories, user, 2),
    ).toEqual([levelTwo.sentences[0].id]);
    expect(listListeningFocusSentenceIds(misses, stories, otherUser, 1)).toEqual(
      [],
    );

    const counts = missedCounts(misses, stories, user);
    expect(counts[1]).toBe(1);
    expect(counts[2]).toBe(1);
    expect(counts[3]).toBe(0);
  });

  it("lists only unresolved misses from published official sentences", () => {
    const user = 1;
    const eligible = createSentences(1, 1);
    const draft = createSentences(1, 1, { storyAttrs: { status: "draft" } });
    const custom = createSentences(1, 1, { storyAttrs: { source: "custom" } });
    const stories = [eligible.story, draft.story, custom.story];

    let misses: ListeningMiss[] = [];
    for (const sentenceId of [
      eligible.sentences[0].id,
      draft.sentences[0].id,
      custom.sentences[0].id,
    ]) {
      misses = recordListeningResult(misses, user, sentenceId, 60).misses;
    }

    expect(listListeningFocusSentenceIds(misses, stories, user, 1)).toEqual([
      eligible.sentences[0].id,
    ]);
    expect(missedCounts(misses, stories, user)[1]).toBe(1);
  });

  it("orders focus ids oldest miss first and respects the limit", () => {
    const { story, sentences } = createSentences(1, 3);
    const [first, second, third] = sentences;
    const user = 1;
    let misses: ListeningMiss[] = [];
    misses = recordListeningResult(misses, user, second.id, 50, {
      now: "2026-01-01T10:00:00Z",
    }).misses;
    misses = recordListeningResult(misses, user, first.id, 50, {
      now: "2026-01-01T09:00:00Z",
    }).misses;
    misses = recordListeningResult(misses, user, third.id, 50, {
      now: "2026-01-01T11:00:00Z",
    }).misses;
    expect(listListeningFocusSentenceIds(misses, [story], user, 1)).toEqual([
      first.id,
      second.id,
      third.id,
    ]);
    expect(listListeningFocusSentenceIds(misses, [story], user, 1, 2)).toEqual([
      first.id,
      second.id,
    ]);
    expect(listListeningFocusSentenceIds(misses, [story], user, 1, 0)).toEqual([]);
  });
});

describe("bundled catalog sanity", () => {
  const catalog = JSON.parse(
    readFileSync(
      resolve(process.cwd(), "public/content/catalog.json"),
      "utf8",
    ),
  ) as Catalog;

  it("reports usable counts per HSK level from the real catalog", () => {
    const counts = availableListeningCounts(catalog.stories);
    expect(Object.keys(counts).map(Number).sort((a, b) => a - b)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9,
    ]);
    expect(Object.values(counts).reduce((sum, value) => sum + value, 0)).toBeGreaterThan(
      100,
    );
    expect(counts[1]).toBeGreaterThan(10);
    expect(counts[2]).toBeGreaterThan(10);
  });

  it("builds deterministic rounds and focus ordering from the real catalog", () => {
    const first = listListeningRounds(catalog.stories, {
      hskLevel: 1,
      seed: 42,
      limit: 10,
    });
    expect(first).toHaveLength(10);
    expect(new Set(first.map((round) => round.sentence.id)).size).toBe(10);
    expect(
      first.every(
        (round) => round.sentence.zhText !== "" && round.sentence.enText !== "",
      ),
    ).toBe(true);

    const second = listListeningRounds(catalog.stories, {
      hskLevel: 1,
      seed: 42,
      limit: 10,
    });
    expect(first.map((round) => round.sentence.id)).toEqual(
      second.map((round) => round.sentence.id),
    );

    const focusId = first[1].sentence.id;
    const focused = listListeningRounds(catalog.stories, {
      hskLevel: 1,
      seed: 7,
      limit: 10,
      focusSentenceIds: [focusId],
    });
    expect(focused[0].sentence.id).toBe(focusId);
    expect(new Set(focused.map((round) => round.sentence.id)).size).toBe(10);
  });
});

describe("offline listening grader", () => {
  const sentence = {
    zhText: "我喜欢学习。",
    pinyin: "wǒ xǐhuan xuéxí.",
    enText: "I like to study.",
  };

  it("scores exact Chinese 100, pinyin 85, and English 82", () => {
    expect(gradeListening(sentence, "我喜欢学习。")).toEqual({ score: 100, passed: true });
    expect(gradeListening(sentence, "我喜欢学习")).toEqual({ score: 100, passed: true });
    expect(gradeListening(sentence, "wo xihuan xuexi")).toEqual({ score: 85, passed: true });
    expect(gradeListening(sentence, "I like to study.")).toEqual({ score: 82, passed: true });
    expect(gradeListening(sentence, "I like study")).toEqual({ score: 82, passed: true });
  });

  it("scores partial answers below passing and handles unrelated answers", () => {
    const partial = gradeListening(sentence, "我喜欢");
    expect(partial.score).toBeGreaterThan(0);
    expect(partial.score).toBeLessThan(PASSING_SCORE);
    expect(partial.passed).toBe(false);
    expect(gradeListening(sentence, "完全不对")).toEqual({ score: 0, passed: false });
  });

  const spanishSentence = {
    zhText: "Soy una mujer y vivo en una casa pequeña.",
    pinyin: "Soy úna mujér y vívo en úna cása pequéña.",
    enText: "I am a woman and I live in a small house.",
  };

  it("grades Spanish exactly 100 only for a correct Spanish sentence", () => {
    expect(gradeListening(spanishSentence, spanishSentence.zhText, "es")).toEqual({
      score: 100,
      passed: true,
    });
    expect(
      gradeListening(spanishSentence, "soy una mujer y vivo en una casa pequena", "es"),
    ).toEqual({ score: 100, passed: true });
    expect(gradeListening(spanishSentence, spanishSentence.enText, "es")).toEqual({
      score: 90,
      passed: true,
    });
    expect(gradeListening(spanishSentence, "A woman, a small house, I live.", "es")).toEqual({
      score: 90,
      passed: true,
    });
    const partial = gradeListening(spanishSentence, "Soy una mujer", "es");
    expect(partial.score).toBeLessThan(PASSING_SCORE);
    expect(partial.passed).toBe(false);
    expect(
      gradeListening(spanishSentence, "Soy una mujer y vivo en una casa", "es").score,
    ).toBeLessThanOrEqual(90);
    expect(gradeListening(spanishSentence, "El gato duerme.", "es")).toEqual({
      score: 0,
      passed: false,
    });
  });

  it("keeps Russian exact-target grading on the legacy branch", () => {
    const ru = {
      zhText: "Вчера вечером я шла домой.",
      pinyin: "",
      enText: "Yesterday evening I walked home.",
    };
    expect(gradeListening(ru, ru.zhText, "ru")).toEqual({ score: 100, passed: true });
  });
});

describe("Spanish listening rounds", () => {
  it("accepts CEFR labels/numbers and 1..6 bounds for Spanish", () => {
    const levelThree = createSentences(3, 12);
    const stories = [levelThree.story];
    const byLabel = listListeningRounds(stories, {
      hskLevel: "B1",
      seed: 42,
      limit: 10,
      language: "es",
    });
    expect(byLabel).toHaveLength(10);
    expect(
      listListeningRounds(stories, {
        hskLevel: 3,
        seed: 42,
        limit: 10,
        language: "es",
      }).map((round) => round.sentence.id),
    ).toEqual(byLabel.map((round) => round.sentence.id));
    expect(listListeningRounds(stories, { hskLevel: 7, language: "es" })).toEqual([]);
    expect(listListeningRounds(stories, { hskLevel: "C2", language: "es" })).toEqual([]);
    expect(Object.keys(availableListeningCounts(stories, "es"))).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
    ]);
  });
});
