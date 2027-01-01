import { describe, expect, it } from "vitest";
import type { DictionaryEntry } from "./types";
import type { Tag } from "./store";
import {
  AGAIN_REQUEUE_GAP,
  HARD_REQUEUE_MAX_GAP,
  HARD_REQUEUE_MIN_GAP,
  SESSION_LIMIT,
  URL_PARAM_KEYS,
  applyFlashcardRating,
  buildFlashcardSession,
  buildReviewParams,
  buildSessionParams,
  cardParamValue,
  dueLabel,
  dueLevelCounts,
  dueTagCounts,
  dueWords,
  emptyRatings,
  emptyStateTitle,
  entryMatches,
  formatInterval,
  hasUntaggedWords,
  inHskScope,
  inTagScope,
  insertRequeued,
  intervalLabel,
  levelDotClass,
  levelOptions,
  modeOptions,
  normalizeLegacyCategoryParam,
  normalizeLevel,
  normalizeMode,
  normalizeTagMatch,
  normalizeTagsParam,
  parseCardParam,
  parseIdList,
  parseRatingCounts,
  parseSeed,
  progressPercent,
  ratingIntervalLabel,
  ratingLabel,
  ratingOptions,
  requeueGap,
  resolveQueue,
  revealCard,
  sessionCapacity,
  shuffleEntries,
  tagFilterLabel,
  tagScope,
  truthy,
  type FlashcardProgress,
  type FlashcardSession,
} from "./flashcards";
import { createWordProgress } from "./srs";

const now = new Date("2026-01-15T12:00:00Z");
const past = new Date("2026-01-14T12:00:00Z");

const TAGS: Tag[] = [
  { id: 1, name: "Food", createdAt: "2026-01-01T00:00:00Z" },
  { id: 2, name: "Travel", createdAt: "2026-01-01T00:00:00Z" },
  { id: 3, name: "Verbs", createdAt: "2026-01-01T00:00:00Z" },
];

let nextEntryId = 1;
let nextProgressId = 1;

function makeEntry(attrs: Partial<DictionaryEntry> = {}): DictionaryEntry {
  const entryId = nextEntryId++;
  return {
    id: entryId,
    simplified: attrs.simplified ?? `词${entryId}`,
    pinyin: attrs.pinyin ?? `cí${entryId}`,
    definitions: attrs.definitions ?? [`meaning ${entryId}`],
    hskLevel: attrs.hskLevel ?? 1,
    ...attrs,
  };
}

function makeProgress(
  entry: DictionaryEntry,
  attrs: {
    status?: FlashcardProgress["status"];
    dueAt?: Date | null;
    tagIds?: number[];
  } = {},
): FlashcardProgress {
  return createWordProgress(entry.id, attrs.status ?? "needs_practice", {
    id: nextProgressId++,
    dueAt: attrs.dueAt !== undefined ? attrs.dueAt : past,
    tagIds: attrs.tagIds ?? [],
    dictionaryEntry: entry,
  }) as FlashcardProgress;
}

function makeDeck(
  count: number,
  attrs: { hskLevel?: number | null; tagIds?: number[] } = {},
): { entries: DictionaryEntry[]; rows: FlashcardProgress[] } {
  const entries: DictionaryEntry[] = [];
  const rows: FlashcardProgress[] = [];
  for (let i = 0; i < count; i += 1) {
    const entry = makeEntry({
      simplified: `词${nextEntryId}`,
      hskLevel: attrs.hskLevel ?? 1,
      pinyin: `cí${nextEntryId}`,
      definitions: [`meaning ${nextEntryId}`],
    });
    entries.push(entry);
    rows.push(makeProgress(entry, { tagIds: attrs.tagIds ?? [] }));
  }
  return { entries, rows };
}

function currentId(session: FlashcardSession): number {
  return session.current!.dictionaryEntryId;
}

describe("constants/helpers", () => {
  it("exposes session limits and parse helpers", () => {
    expect(SESSION_LIMIT).toBe(50);
    expect(AGAIN_REQUEUE_GAP).toBe(2);
    expect(HARD_REQUEUE_MIN_GAP).toBe(2);
    expect(HARD_REQUEUE_MAX_GAP).toBe(4);
    expect(URL_PARAM_KEYS).toContain("tags");
    expect(URL_PARAM_KEYS).toContain("tag_match");
    expect(URL_PARAM_KEYS).not.toContain("category");
    expect(parseSeed("42")).toBe(42);
    expect(parseSeed(0)).toBeNull();
    expect(parseSeed("abc")).toBeNull();
    expect(parseIdList("3, 1,3,,2")).toEqual([3, 1, 2]);
    expect(parseIdList([5, 5, 0, -1, 2])).toEqual([5, 2]);
    expect(parseCardParam("done")).toBe("done");
    expect(parseCardParam("12")).toBe(12);
    expect(parseCardParam("0")).toBeNull();
    expect(parseCardParam("x")).toBeNull();
    expect(cardParamValue({ dictionaryEntryId: 7 } as FlashcardProgress, false)).toBe(7);
    expect(cardParamValue(null, true)).toBe("done");
    expect(entryMatches("7", 7)).toBe(true);
    expect(entryMatches(7, 7)).toBe(true);
    expect(entryMatches("8", 7)).toBe(false);
    expect(truthy("true")).toBe(true);
    expect(truthy("1")).toBe(true);
    expect(truthy("false")).toBe(false);
    expect(normalizeLevel("9")).toBe(9);
    expect(normalizeLevel(0)).toBeNull();
    expect(normalizeMode("listen")).toBe("listen");
    expect(normalizeMode("bogus")).toBe("read");
  });

  it("provides rating labels, options, mode options and interval previews", () => {
    expect(ratingLabel("again")).toBe("Again");
    expect(ratingLabel("hard")).toBe("Hard");
    expect(ratingLabel("good")).toBe("Good");
    expect(ratingLabel("easy")).toBe("Easy");
    expect(ratingOptions().map((option) => option.key)).toEqual([
      "again",
      "hard",
      "good",
      "easy",
    ]);
    expect(modeOptions().map((option) => option.key)).toEqual([
      "read",
      "listen",
      "both",
    ]);
    expect(emptyRatings()).toEqual({ again: 0, hard: 0, good: 0, easy: 0 });

    expect(formatInterval(600 / 86_400)).toBe("10m");
    expect(formatInterval(0.5)).toBe("12h");
    expect(formatInterval(1)).toBe("1d");
    expect(formatInterval(2.5)).toBe("2.5d");
    expect(formatInterval(4)).toBe("4d");
    expect(formatInterval(30)).toBe("1mo");
    expect(formatInterval(45)).toBe("1.5mo");
    expect(formatInterval(0)).toBe("0m");
    expect(intervalLabel({ reps: 1, intervalDays: 2.5 })).toBe(
      "2.5d interval",
    );
    expect(intervalLabel({ reps: 0, intervalDays: 2.5 })).toBeNull();

    expect(ratingIntervalLabel({}, "again", now)).toBe("10m");
    expect(ratingIntervalLabel({}, "hard", now)).toBe("12h");
    expect(ratingIntervalLabel({}, "good", now)).toBe("1d");
    expect(ratingIntervalLabel({}, "easy", now)).toBe("4d");

    expect(dueLabel({ status: "known", dueAt: past }, now)).toBe("Not scheduled");
    expect(dueLabel({ status: "learning", dueAt: null }, now)).toBe("No due date");
    expect(dueLabel({ status: "learning", dueAt: now }, now)).toBe("Due now");
    expect(
      dueLabel({ status: "learning", dueAt: new Date(now.getTime() + 30_000) }, now),
    ).toBe("Due in <1m");
    expect(
      dueLabel({ status: "learning", dueAt: new Date(now.getTime() + 300_000) }, now),
    ).toBe("Due in 5m");
    expect(
      dueLabel({ status: "learning", dueAt: new Date(now.getTime() + 7_200_000) }, now),
    ).toBe("Due in 2h");
    expect(
      dueLabel(
        { status: "learning", dueAt: new Date(now.getTime() + 3 * 86_400_000) },
        now,
      ),
    ).toBe("Due in 3d");
    expect(
      dueLabel(
        { status: "learning", dueAt: new Date(now.getTime() + 10 * 86_400_000) },
        now,
      ),
    ).toBe("Due Jan 25");

    expect(progressPercent(0, 2)).toBe(0);
    expect(progressPercent(1, 2)).toBe(50);
    expect(progressPercent(2, 2)).toBe(100);
    expect(progressPercent(1, 0)).toBe(0);
    expect(levelDotClass(1)).toBe("bg-sky-400");
    expect(levelDotClass(9)).toBe("bg-red-400");
    expect(levelDotClass(null)).toBe("bg-primary");
  });
});

describe("tag params and scopes", () => {
  it("normalizes tags params, match mode and legacy category params", () => {
    expect(normalizeTagsParam("2,1,2,999,0,-1", TAGS, true)).toEqual({
      tagIds: [1, 2],
      untagged: false,
    });
    expect(normalizeTagsParam("3, 1", TAGS, false)).toEqual({
      tagIds: [1, 3],
      untagged: false,
    });
    expect(normalizeTagsParam("1，2", TAGS, true)).toEqual({
      tagIds: [1, 2],
      untagged: false,
    });
    expect(normalizeTagsParam("untagged,1", TAGS, true)).toEqual({
      tagIds: [],
      untagged: true,
    });
    expect(normalizeTagsParam("untagged,1", TAGS, false)).toEqual({
      tagIds: [],
      untagged: false,
    });
    expect(normalizeTagsParam("untagged", TAGS, true)).toEqual({
      tagIds: [],
      untagged: true,
    });
    expect(normalizeTagsParam("all", TAGS, true)).toEqual({
      tagIds: [],
      untagged: false,
    });
    expect(normalizeTagsParam("", TAGS, true)).toEqual({
      tagIds: [],
      untagged: false,
    });
    expect(normalizeTagsParam(null, TAGS, true)).toEqual({
      tagIds: [],
      untagged: false,
    });

    expect(normalizeLegacyCategoryParam("1", TAGS, true)).toEqual({
      tagIds: [1],
      untagged: false,
    });
    expect(normalizeLegacyCategoryParam("999", TAGS, true)).toEqual({
      tagIds: [],
      untagged: false,
    });
    expect(normalizeLegacyCategoryParam("uncategorized", TAGS, true)).toEqual({
      tagIds: [],
      untagged: true,
    });
    expect(normalizeLegacyCategoryParam("uncategorized", TAGS, false)).toEqual({
      tagIds: [],
      untagged: false,
    });
    expect(normalizeLegacyCategoryParam("all", TAGS, true)).toEqual({
      tagIds: [],
      untagged: false,
    });

    expect(normalizeTagMatch("all")).toBe("all");
    expect(normalizeTagMatch("any")).toBe("any");
    expect(normalizeTagMatch("bogus")).toBe("any");

    expect(tagScope([], false)).toBe("all");
    expect(tagScope([], true)).toBe("untagged");
    expect(tagScope([2, 1], false, "all")).toEqual({
      tagIds: [1, 2],
      match: "all",
    });
    expect(tagScope([2, 1], false, "any")).toEqual({
      tagIds: [1, 2],
      match: "any",
    });

    expect(tagFilterLabel([TAGS[0], TAGS[1]], false)).toBe("Food, Travel");
    expect(tagFilterLabel([], true)).toBe("Untagged");
    expect(tagFilterLabel([], false)).toBeNull();
  });

  it("matches ANY / ALL / untagged tag scopes", () => {
    expect(inTagScope({ tagIds: [1, 2] }, "all")).toBe(true);
    expect(inTagScope({ tagIds: [] }, "all")).toBe(true);
    expect(inTagScope({ tagIds: [] }, "untagged")).toBe(true);
    expect(inTagScope({ tagIds: undefined }, "untagged")).toBe(true);
    expect(inTagScope({ tagIds: [1] }, "untagged")).toBe(false);
    expect(inTagScope({ tagIds: [1, 2] }, { tagIds: [2, 3], match: "any" })).toBe(true);
    expect(inTagScope({ tagIds: [1] }, { tagIds: [2, 3], match: "any" })).toBe(false);
    expect(inTagScope({ tagIds: [1, 2] }, { tagIds: [1, 2], match: "all" })).toBe(true);
    expect(inTagScope({ tagIds: [1] }, { tagIds: [1, 2], match: "all" })).toBe(false);
    expect(inTagScope({ tagIds: [9] }, { tagIds: [], match: "all" })).toBe(true);
  });

  it("builds tag-based empty state titles (and keeps legacy category calls working)", () => {
    expect(emptyStateTitle(null, false, 2)).toBe("No HSK 2 words due");
    expect(emptyStateTitle("Food", false, 2)).toBe("No HSK 2 words due in Food");
    expect(emptyStateTitle(null, false, null)).toBe("No words due");
    expect(emptyStateTitle(null, true, null)).toBe("No words due in Untagged");
    expect(emptyStateTitle("Untagged", true, 2)).toBe("No HSK 2 words due in Untagged");
    expect(emptyStateTitle("Food", false, 2, true)).toBe("No HSK 2 words in Food");
    expect(emptyStateTitle("Food", false, null, true)).toBe("No words in Food");
    expect(emptyStateTitle(null, false, null, true)).toBe("No saved words");
    expect(emptyStateTitle(null, false, 1, false, "ru")).toBe("No A1 words due");
    expect(emptyStateTitle("Food", false, 2, false, "ru")).toBe("No A2 words due in Food");
    expect(emptyStateTitle("all", null, 2)).toBe("No HSK 2 words due");
    expect(emptyStateTitle("1", "Food", 2, false, "ru")).toBe("No A2 words due in Food");
  });
});

describe("deck filtering and counts", () => {
  it("filters due rows by status, time, tag scope, HSK level and limit", () => {
    const a = makeEntry({ hskLevel: 1 });
    const b = makeEntry({ hskLevel: 2 });
    const c = makeEntry({ hskLevel: 1 });
    const rows = [
      makeProgress(a, { dueAt: new Date(past.getTime() - 1000), tagIds: [1, 2] }),
      makeProgress(b, { dueAt: past, tagIds: [1] }),
      makeProgress(a, { dueAt: past, tagIds: [] }),
      makeProgress(c, { status: "known", dueAt: past, tagIds: [1] }),
      makeProgress(b, { status: "learning", dueAt: new Date(now.getTime() + 1000), tagIds: [2] }),
      makeProgress(b, { status: "learning", dueAt: null, tagIds: [] }),
    ];
    expect(dueWords(rows, { now }).length).toBe(3);
    expect(dueWords(rows, { now, tags: { tagIds: [1, 2], match: "any" } }).length).toBe(2);
    expect(dueWords(rows, { now, tags: { tagIds: [1, 2], match: "all" } }).length).toBe(1);
    expect(dueWords(rows, { now, tags: { tagIds: [2], match: "any" } }).length).toBe(1);
    expect(dueWords(rows, { now, tags: "untagged" }).length).toBe(1);
    expect(dueWords(rows, { now, hskLevel: 2 }).length).toBe(1);
    expect(dueWords(rows, { now, limit: 1 }).length).toBe(1);
    expect(dueWords(rows, { now, includeNotDue: true }).length).toBe(6);

    expect(hasUntaggedWords(rows)).toBe(true);
    expect(hasUntaggedWords([makeProgress(a, { tagIds: [1] })])).toBe(false);
    expect(inHskScope(makeProgress(a), null)).toBe(true);
    expect(inHskScope(makeProgress(a), 1)).toBe(true);
    expect(inHskScope(makeProgress(a), 2)).toBe(false);
    expect(inHskScope(makeProgress(b), 2)).toBe(true);
  });

  it("computes due tag/level counts respecting tag scope", () => {
    const a = makeEntry({ hskLevel: 1 });
    const b = makeEntry({ hskLevel: 2 });
    const rows = [
      makeProgress(a, { tagIds: [1, 2] }),
      makeProgress(b, { tagIds: [1] }),
      makeProgress(a, { tagIds: [] }),
      makeProgress(b, { status: "known", tagIds: [1] }),
    ];
    expect(dueTagCounts(rows, { now })).toEqual({
      all: 3,
      untagged: 1,
      tags: { 1: 2, 2: 1 },
    });
    expect(dueTagCounts(rows, { now, hskLevel: 2 })).toEqual({
      all: 1,
      untagged: 0,
      tags: { 1: 1 },
    });
    expect(dueTagCounts(rows, { now, includeNotDue: true })).toEqual({
      all: 4,
      untagged: 1,
      tags: { 1: 3, 2: 1 },
    });
    expect(dueLevelCounts(rows, { now })).toEqual({
      all: 3,
      levels: { 1: 2, 2: 1 },
    });
    expect(dueLevelCounts(rows, { now, tags: { tagIds: [1], match: "any" } })).toEqual({
      all: 2,
      levels: { 1: 1, 2: 1 },
    });
    expect(dueLevelCounts(rows, { now, tags: "untagged" })).toEqual({
      all: 1,
      levels: { 1: 1 },
    });
    expect(dueLevelCounts(rows, { now, tags: { tagIds: [1, 2], match: "all" } })).toEqual({
      all: 1,
      levels: { 1: 1 },
    });
    expect(levelOptions(dueLevelCounts(rows, { now }), 4)).toEqual([1, 2, 4]);
  });

  it("reviews every word in a tag scope when all-review mode is enabled", () => {
    const rows: FlashcardProgress[] = [];
    for (let i = 0; i < 58; i += 1) {
      const entry = makeEntry({ hskLevel: 1 });
      const tagIds = i < 56 ? (i < 20 ? [1, 2] : [1]) : [2];
      const statuses: Array<FlashcardProgress["status"]> = [
        "needs_practice",
        "learning",
        "known",
        "saved",
      ];
      const status = statuses[i % statuses.length];
      const dueAt =
        i % 2 === 0
          ? past
          : new Date(now.getTime() + (i + 1) * 86_400_000);
      rows.push(makeProgress(entry, { status, dueAt, tagIds }));
    }

    const session = buildFlashcardSession(
      rows,
      { tags: "1", all: "true" },
      { now, randomSeed: 7, tags: TAGS },
    );
    expect(session.reviewAll).toBe(true);
    expect(session.tagIds).toEqual([1]);
    expect(session.untagged).toBe(false);
    expect(session.tagMatch).toBe("any");
    expect(session.tagLabel).toBe("Food");
    expect(session.total).toBe(56);
    expect(session.queue).toHaveLength(56);
    expect(session.queue.every((row) => (row.tagIds ?? []).includes(1))).toBe(true);
    expect(new Set(session.queue.map((row) => row.dictionaryEntryId)).size).toBe(56);

    const revealed = revealCard(session);
    const firstId = revealed.current!.dictionaryEntryId;
    const rated = applyFlashcardRating(revealed, "good", firstId, now);
    const params = buildSessionParams(rated);
    expect(params.all).toBe("true");
    expect(params.tags).toBe("1");
    expect(params.tag_match).toBeUndefined();
    expect(params.category).toBeUndefined();

    const restored = buildFlashcardSession(rated.progressRows, params, {
      now,
      tags: TAGS,
    });
    expect(restored.total).toBe(56);
    expect(restored.queue).toHaveLength(55);
    expect(restored.queue.some((row) => row.dictionaryEntryId === firstId)).toBe(false);
  });

  it("canonicalizes legacy category= links into tags and untagged", () => {
    const food = makeEntry({ hskLevel: 1 });
    const travel = makeEntry({ hskLevel: 2 });
    const untagged = makeEntry({ hskLevel: 1 });
    const rows = [
      makeProgress(food, { tagIds: [1] }),
      makeProgress(travel, { tagIds: [2] }),
      makeProgress(untagged, { tagIds: [] }),
    ];

    let session = buildFlashcardSession(
      rows,
      { category: "1" },
      { now, randomSeed: 1, tags: TAGS },
    );
    expect(session.tagIds).toEqual([1]);
    expect(session.tagLabel).toBe("Food");
    expect(session.tagScope).toEqual({ tagIds: [1], match: "any" });
    expect(session.queue.map((row) => row.dictionaryEntryId)).toEqual([food.id]);
    let params = buildSessionParams(session);
    expect(params.tags).toBe("1");
    expect(params.category).toBeUndefined();

    session = buildFlashcardSession(
      rows,
      { category: "uncategorized" },
      { now, randomSeed: 2, tags: TAGS },
    );
    expect(session.untagged).toBe(true);
    expect(session.tagIds).toEqual([]);
    expect(session.tagLabel).toBe("Untagged");
    expect(session.tagScope).toBe("untagged");
    expect(session.queue.map((row) => row.dictionaryEntryId)).toEqual([untagged.id]);
    params = buildSessionParams(session);
    expect(params.tags).toBe("untagged");
    expect(params.category).toBeUndefined();

    session = buildFlashcardSession(
      rows,
      { category: "1", all: "true" },
      { now, randomSeed: 3, tags: TAGS },
    );
    expect(session.reviewAll).toBe(true);
    expect(session.tagIds).toEqual([1]);
    params = buildSessionParams(session);
    expect(params.tags).toBe("1");
    expect(params.all).toBe("true");
    expect(params.category).toBeUndefined();

    // New-style tags param wins over stale legacy category param.
    session = buildFlashcardSession(
      rows,
      { tags: "2", category: "1" },
      { now, randomSeed: 4, tags: TAGS },
    );
    expect(session.tagIds).toEqual([2]);

    // Unknown legacy ids canonicalize to unfiltered.
    session = buildFlashcardSession(
      rows,
      { category: "999" },
      { now, randomSeed: 5, tags: TAGS },
    );
    expect(session.tagIds).toEqual([]);
    expect(session.untagged).toBe(false);
    expect(session.tagScope).toBe("all");
  });
});

describe("queue helpers", () => {
  it("shuffles deterministically and inserts requeued cards at offsets", () => {
    const { rows } = makeDeck(8);
    const first = shuffleEntries(rows, 42);
    const second = shuffleEntries(rows, 42);
    expect(first.map((row) => row.dictionaryEntryId)).toEqual(
      second.map((row) => row.dictionaryEntryId),
    );
    expect(new Set(first.map((row) => row.dictionaryEntryId)).size).toBe(8);

    const rest = [1, 2, 3].map(
      (id) => ({ dictionaryEntryId: id }) as FlashcardProgress,
    );
    const card = { dictionaryEntryId: 9 } as FlashcardProgress;
    expect(insertRequeued(rest, card, 2).map((row) => row.dictionaryEntryId)).toEqual(
      [1, 2, 9, 3],
    );
    expect(insertRequeued(rest, card, 10).map((row) => row.dictionaryEntryId)).toEqual(
      [1, 2, 3, 9],
    );
    expect(requeueGap("again", 42, 9)).toBe(2);
    for (let seed = 1; seed <= 50; seed += 1) {
      const gap = requeueGap("hard", seed, 9);
      expect(gap).toBeGreaterThanOrEqual(2);
      expect(gap).toBeLessThanOrEqual(4);
    }
    expect(sessionCapacity(0, [])).toBe(50);
    expect(sessionCapacity(10, [card])).toBe(40);
    expect(sessionCapacity(50, [card])).toBe(1);

    const queue = resolveQueue(rows, rows[3].dictionaryEntryId, 0);
    expect(queue.queue).toHaveLength(rows.length - 3);
    expect(queue.cardMatched).toBe(true);
    expect(queue.finished).toBe(false);
    expect(resolveQueue(rows, "done", 0).finished).toBe(true);
    expect(resolveQueue([], "done", 0)).toEqual({
      queue: [],
      cardMatched: false,
      finished: true,
    });
    expect(resolveQueue([], 12, 1)).toEqual({
      queue: [],
      cardMatched: false,
      finished: true,
    });
    expect(resolveQueue(rows, 999_999, 0)).toEqual({
      queue: rows,
      cardMatched: false,
      finished: false,
    });
    expect(parseRatingCounts({ good: "2", again: 1, bad: 9 })).toEqual({
      again: 1,
      hard: 0,
      good: 2,
      easy: 0,
    });
  });
});

describe("flashcard session", () => {
  it("shows an empty state when there are no due words", () => {
    const known = makeEntry({ simplified: "知道" });
    const notDue = makeEntry({ simplified: "学习" });
    const rows = [
      makeProgress(known, { status: "known", dueAt: null }),
      makeProgress(notDue, { status: "learning", dueAt: new Date(now.getTime() + 86_400_000) }),
    ];
    const session = buildFlashcardSession(rows, {}, { now, randomSeed: 1 });
    expect(session.current).toBeNull();
    expect(session.queue).toEqual([]);
    expect(session.total).toBe(0);
    expect(session.tagLabel).toBeNull();
    expect(session.tagScope).toBe("all");
    expect(dueWords(rows, { now })).toEqual([]);
    const done = buildFlashcardSession(rows, { card: "done" }, { now, randomSeed: 1 });
    expect(done.finished).toBe(true);
  });

  it("reviews due words, updates SRS, and advances through the queue", () => {
    const apple = makeEntry({
      simplified: "苹果",
      pinyin: "píng guǒ",
      definitions: ["apple"],
      hskLevel: 1,
    });
    const book = makeEntry({
      simplified: "书",
      pinyin: "shū",
      definitions: ["book"],
      hskLevel: 2,
    });
    const rows = [
      makeProgress(apple, { status: "needs_practice" }),
      makeProgress(book, { status: "learning" }),
    ];
    let session = buildFlashcardSession(rows, {}, { now, randomSeed: 1 });
    expect(session.queue).toHaveLength(2);
    expect(session.total).toBe(2);
    expect(session.reviewedCount).toBe(0);
    expect(session.revealed).toBe(false);
    const firstId = currentId(session);
    const firstCard = session.current!;
    const otherId = firstId === apple.id ? book.id : apple.id;

    // Ratings before reveal are ignored.
    const ignored = applyFlashcardRating(session, "good", firstId, now);
    expect(ignored).toBe(session);
    expect(ignored.completed).toBe(0);

    session = revealCard(session);
    expect(session.revealed).toBe(true);
    session = applyFlashcardRating(session, "good", firstId, now);
    expect(session.completed).toBe(1);
    expect(session.reviewedCount).toBe(1);
    expect(session.ratings.good).toBe(1);
    expect(session.current!.dictionaryEntryId).toBe(otherId);
    expect(session.revealed).toBe(false);
    expect(session.remaining).toBe(1);

    const reviewed = session.progressRows.find(
      (row) => row.dictionaryEntryId === firstId,
    )!;
    expect(reviewed.status).toBe("learning");
    expect(reviewed.reps).toBe(1);
    expect(reviewed.intervalDays).toBe(1.0);
    expect(reviewed.easeFactor).toBe(2.5);
    expect(reviewed.dueAt!.getTime()).toBeGreaterThan(now.getTime());
    expect(firstCard.dictionaryEntryId).toBe(firstId);

    session = revealCard(session);
    session = applyFlashcardRating(session, "again", otherId, now);
    expect(session.finished).toBe(false);
    expect(session.current!.dictionaryEntryId).toBe(otherId);
    expect(session.completed).toBe(1);
    expect(session.reviewedCount).toBe(2);
    expect(session.remaining).toBe(1);
    expect(session.requeuedIds).toEqual([otherId]);
    expect(session.ratings.again).toBe(1);
    const progress2 = session.current!;
    expect(progress2.status).toBe("needs_practice");
    expect(progress2.lapses).toBe(1);
    expect(progress2.reps).toBe(0);
    expect(progress2.intervalDays).toBeLessThan(0.01);
    expect(progress2.dueAt!.getTime()).toBeGreaterThan(now.getTime());

    session = revealCard(session);
    session = applyFlashcardRating(session, "hard", otherId, now);
    expect(session.finished).toBe(false);
    expect(session.completed).toBe(1);
    expect(session.remaining).toBe(1);
    expect(session.requeuedIds).toEqual([otherId]);
    expect(session.ratings.hard).toBe(1);
    expect(session.current!.dictionaryEntryId).toBe(otherId);

    session = revealCard(session);
    session = applyFlashcardRating(session, "good", otherId, now);
    expect(session.finished).toBe(true);
    expect(session.current).toBeNull();
    expect(session.remaining).toBe(0);
    expect(session.completed).toBe(2);
    expect(session.ratings).toEqual({ again: 1, hard: 1, good: 2, easy: 0 });
    expect(session.requeuedIds).toEqual([]);
    expect(session.reviewedCount).toBe(2);
  });

  it("requeues again-rated cards and persists across reload", () => {
    const first = makeEntry({ simplified: "苹果", pinyin: "píng guǒ" });
    const second = makeEntry({ simplified: "书", pinyin: "shū" });
    const rows = [makeProgress(first), makeProgress(second)];

    let session = buildFlashcardSession(rows, {}, { now, randomSeed: 1 });
    const firstId = currentId(session);
    const otherId = firstId === first.id ? second.id : first.id;

    session = revealCard(session);
    session = applyFlashcardRating(session, "again", firstId, now);
    expect(session.current!.dictionaryEntryId).toBe(otherId);
    expect(session.reviewedCount).toBe(1);
    expect(session.remaining).toBe(2);
    expect(session.revealed).toBe(false);

    let params = buildSessionParams(session);
    expect(params.card).toBe(String(otherId));
    expect(params.requeue).toBe(String(firstId));
    expect(params.order).toBe(`${otherId},${firstId}`);
    expect(params.completed).toBe("0");

    let restored = buildFlashcardSession(session.progressRows, params, { now });
    expect(restored.current!.dictionaryEntryId).toBe(otherId);
    expect(restored.queue.map((row) => row.dictionaryEntryId)).toEqual([
      otherId,
      firstId,
    ]);

    restored = revealCard(restored);
    restored = applyFlashcardRating(restored, "good", otherId, now);
    expect(restored.current!.dictionaryEntryId).toBe(firstId);
    expect(restored.reviewedCount).toBe(2);
    expect(restored.remaining).toBe(1);

    params = buildSessionParams(restored);
    expect(params.card).toBe(String(firstId));
    expect(params.requeue).toBe(String(firstId));
    expect(params.order).toBe(String(firstId));

    let reloaded = buildFlashcardSession(restored.progressRows, params, { now });
    expect(reloaded.current!.dictionaryEntryId).toBe(firstId);
    expect(reloaded.revealed).toBe(false);

    reloaded = revealCard(reloaded);
    reloaded = applyFlashcardRating(reloaded, "again", firstId, now);
    expect(reloaded.finished).toBe(false);
    expect(reloaded.current!.dictionaryEntryId).toBe(firstId);
    expect(reloaded.reviewedCount).toBe(2);
    expect(reloaded.remaining).toBe(1);

    reloaded = revealCard(reloaded);
    reloaded = applyFlashcardRating(reloaded, "good", firstId, now);
    expect(reloaded.finished).toBe(true);
    expect(reloaded.ratings).toEqual({ again: 2, hard: 0, good: 2, easy: 0 });
  });

  it("feeds requeued cards back into the queue instead of the end", () => {
    const { rows } = makeDeck(6);
    let session = buildFlashcardSession(rows, {}, { now, randomSeed: 1 });
    const initialCurrent = currentId(session);
    session = revealCard(session);
    session = applyFlashcardRating(session, "again", initialCurrent, now);

    let params = buildSessionParams(session);
    const againOrder = params.order!.split(",").map(Number);
    expect(againOrder).toHaveLength(6);
    expect(params.requeue).toBe(String(initialCurrent));
    expect(againOrder.indexOf(initialCurrent)).toBe(2);
    expect(againOrder[0]).not.toBe(initialCurrent);
    expect(session.queue[0].dictionaryEntryId).toBe(againOrder[0]);

    session = revealCard(session);
    session = applyFlashcardRating(session, "good", session.current!.dictionaryEntryId, now);
    expect(session.current!.dictionaryEntryId).toBe(againOrder[1]);

    session = revealCard(session);
    session = applyFlashcardRating(session, "good", session.current!.dictionaryEntryId, now);
    expect(session.current!.dictionaryEntryId).toBe(initialCurrent);

    session = revealCard(session);
    session = applyFlashcardRating(session, "hard", initialCurrent, now);

    params = buildSessionParams(session);
    const hardOrder = params.order!.split(",").map(Number);
    expect(hardOrder).toHaveLength(4);
    expect(params.requeue).toBe(String(initialCurrent));
    const expectedHardIndex = Math.min(
      requeueGap("hard", 1, initialCurrent),
      3,
    );
    expect(hardOrder[expectedHardIndex]).toBe(initialCurrent);
    expect(session.current!.dictionaryEntryId).toBe(hardOrder[0]);

    const restored = buildFlashcardSession(session.progressRows, params, { now });
    expect(restored.current!.dictionaryEntryId).toBe(hardOrder[0]);
    expect(restored.queue.map((row) => row.dictionaryEntryId)).toEqual(hardOrder);
  });

  it("requeues hard-rated cards 2 to 4 cards away when enough cards remain", () => {
    const { rows } = makeDeck(50);
    let session = buildFlashcardSession(rows, {}, { now, randomSeed: 1 });

    for (let i = 0; i < 10; i += 1) {
      const rateId = currentId(session);
      session = revealCard(session);
      session = applyFlashcardRating(session, "good", rateId, now);
    }
    expect(session.reviewedCount).toBe(10);
    expect(session.total).toBe(50);

    const hardEntryId = currentId(session);
    session = revealCard(session);
    session = applyFlashcardRating(session, "hard", hardEntryId, now);

    const params = buildSessionParams(session);
    const hardOrder = params.order!.split(",").map(Number);
    expect(params.requeue).toBe(String(hardEntryId));
    expect(hardOrder).toHaveLength(40);
    const hardIndex = hardOrder.indexOf(hardEntryId);
    expect(hardIndex).toBeGreaterThanOrEqual(2);
    expect(hardIndex).toBeLessThanOrEqual(4);

    const restored = buildFlashcardSession(session.progressRows, params, { now });
    expect(restored.reviewedCount).toBe(11);
    expect(restored.total).toBe(50);
    expect(restored.current!.dictionaryEntryId).toBe(hardOrder[0]);

    let advanced = restored;
    for (let i = 0; i < hardIndex; i += 1) {
      const rateId = currentId(advanced);
      advanced = revealCard(advanced);
      advanced = applyFlashcardRating(advanced, "good", rateId, now);
    }
    expect(advanced.current!.dictionaryEntryId).toBe(hardEntryId);
  });

  it("ignores ratings before reveal and stale double-tap ratings for the next card", () => {
    const first = makeEntry({ simplified: "苹果", hskLevel: 1 });
    const second = makeEntry({ simplified: "书", hskLevel: 2 });
    const rows = [makeProgress(first), makeProgress(second)];
    let session = buildFlashcardSession(rows, {}, { now, randomSeed: 1 });
    const firstId = currentId(session);
    const otherId = firstId === first.id ? second.id : first.id;

    session = applyFlashcardRating(session, "good", firstId, now);
    expect(session.completed).toBe(0);
    expect(session.revealed).toBe(false);
    expect(session.current!.dictionaryEntryId).toBe(firstId);

    session = revealCard(session);
    session = applyFlashcardRating(session, "good", firstId, now);
    expect(session.current!.dictionaryEntryId).toBe(otherId);
    expect(session.revealed).toBe(false);

    // Stale event for the previous card after the queue advanced.
    const stale = applyFlashcardRating(session, "good", firstId, now);
    expect(stale).toBe(session);
    expect(stale.current!.dictionaryEntryId).toBe(otherId);
    expect(stale.revealed).toBe(false);

    session = revealCard(session);
    const staleAfterReveal = applyFlashcardRating(session, "easy", firstId, now);
    expect(staleAfterReveal).toBe(session);
    expect(staleAfterReveal.revealed).toBe(true);
    expect(staleAfterReveal.ratings.easy).toBe(0);
  });

  it("normalizes tag/level filters, forces match mode, and restores mode from params", () => {
    const food = makeEntry({ hskLevel: 1 });
    const travel = makeEntry({ hskLevel: 2 });
    const verbs = makeEntry({ hskLevel: 1 });
    const untagged = makeEntry({ hskLevel: 1 });
    const rows = [
      makeProgress(food, { tagIds: [1] }),
      makeProgress(travel, { tagIds: [2] }),
      makeProgress(verbs, { tagIds: [1, 2] }),
      makeProgress(untagged, { tagIds: [] }),
    ];

    let session = buildFlashcardSession(
      rows,
      { mode: "listen", tags: "2,1,999", tag_match: "all", level: "1" },
      { now, randomSeed: 1, tags: TAGS, hasUntagged: false },
    );
    expect(session.mode).toBe("listen");
    expect(session.tagIds).toEqual([1, 2]);
    expect(session.untagged).toBe(false);
    expect(session.tagMatch).toBe("all");
    expect(session.selectedTags.map((tag) => tag.id)).toEqual([1, 2]);
    expect(session.tagLabel).toBe("Food, Travel");
    expect(session.tagScope).toEqual({ tagIds: [1, 2], match: "all" });
    expect(session.selectedLevel).toBe(1);
    expect(session.levels).toEqual([1]);
    expect(session.queue.map((row) => row.dictionaryEntryId)).toEqual([verbs.id]);
    expect(session.hasTagPicker).toBe(true);
    expect(session.hasUntagged).toBe(false);
    expect(session.tagCounts).toEqual({
      all: 3,
      untagged: 1,
      tags: { 1: 2, 2: 1 },
    });
    expect(session).not.toHaveProperty("category");
    expect(session).not.toHaveProperty("categoryId");

    session = buildFlashcardSession(
      rows,
      { mode: "both", tags: "1,2", tag_match: "any", level: "99" },
      { now, randomSeed: 2, tags: TAGS, hasUntagged: false },
    );
    expect(session.mode).toBe("both");
    expect(session.tagIds).toEqual([1, 2]);
    expect(session.tagMatch).toBe("any");
    expect(session.tagScope).toEqual({ tagIds: [1, 2], match: "any" });
    expect(session.selectedLevel).toBeNull();
    expect(session.queue).toHaveLength(3);

    // One selected tag forces match=any.
    session = buildFlashcardSession(
      rows,
      { tags: "1", tag_match: "all" },
      { now, randomSeed: 3, tags: TAGS, hasUntagged: false },
    );
    expect(session.tagMatch).toBe("any");
    expect(session.tagScope).toEqual({ tagIds: [1], match: "any" });
    expect(session.queue).toHaveLength(2);

    // Untagged forces match=any and clears selected tags.
    session = buildFlashcardSession(
      rows,
      { tags: "1,untagged", tag_match: "all" },
      { now, randomSeed: 4, tags: TAGS, hasUntagged: true },
    );
    expect(session.untagged).toBe(true);
    expect(session.tagIds).toEqual([]);
    expect(session.tagMatch).toBe("any");
    expect(session.tagLabel).toBe("Untagged");
    expect(session.tagScope).toBe("untagged");
    expect(session.queue.map((row) => row.dictionaryEntryId)).toEqual([untagged.id]);

    // Untagged is dropped when the user has no untagged words.
    session = buildFlashcardSession(
      rows,
      { tags: "untagged" },
      { now, randomSeed: 5, tags: TAGS, hasUntagged: false },
    );
    expect(session.untagged).toBe(false);
    expect(session.tagScope).toBe("all");
    expect(session.queue).toHaveLength(4);

    // Invalid/unknown tags canonicalize to unfiltered.
    session = buildFlashcardSession(
      rows,
      { tags: "999,0" },
      { now, randomSeed: 6, tags: TAGS, hasUntagged: false },
    );
    expect(session.tagIds).toEqual([]);
    expect(session.tagScope).toBe("all");
    expect(session.tagLabel).toBeNull();
    expect(session.queue).toHaveLength(4);

    session = buildFlashcardSession(rows, {}, {
      now,
      randomSeed: 7,
      tags: TAGS,
      hasUntagged: false,
      defaultMode: "listen",
    });
    expect(session.mode).toBe("listen");
  });

  it("builds review params with canonical tags/tag_match and no category", () => {
    const { rows } = makeDeck(2);
    let session = buildFlashcardSession(rows, {}, { now, randomSeed: 1 });
    expect(buildSessionParams(session).card).toBe(String(currentId(session)));
    expect(buildSessionParams(session).mode).toBe("read");
    expect(buildSessionParams(session).tags).toBeUndefined();
    expect(buildSessionParams(session).tag_match).toBeUndefined();
    expect(buildSessionParams(session).category).toBeUndefined();

    session = revealCard(session);
    expect(buildSessionParams(session).revealed).toBe("true");
    session = applyFlashcardRating(session, "good", currentId(session), now);
    session = revealCard(session);
    session = applyFlashcardRating(session, "easy", currentId(session), now);
    const params = buildSessionParams(session);
    expect(params.card).toBe("done");
    expect(params.completed).toBe("2");
    expect(params.total).toBe("2");
    expect(params.good).toBe("1");
    expect(params.easy).toBe("1");
    expect(params.revealed).toBeUndefined();
    expect(JSON.stringify(params)).not.toContain("category");

    expect(
      buildReviewParams({
        mode: "read",
        tagIds: [3, 1, 1],
        untagged: false,
        tagMatch: "all",
        completed: 0,
        total: 0,
        ratings: emptyRatings(),
        requeuedIds: [],
        seed: 1,
      }),
    ).toMatchObject({ tags: "1,3", tag_match: "all" });

    expect(
      buildReviewParams({
        mode: "read",
        tagIds: [2],
        untagged: false,
        tagMatch: "all",
        completed: 0,
        total: 0,
        ratings: emptyRatings(),
        requeuedIds: [],
        seed: 1,
      }),
    ).not.toHaveProperty("tag_match");

    expect(
      buildReviewParams({
        mode: "read",
        tagIds: [],
        untagged: true,
        tagMatch: "all",
        completed: 0,
        total: 0,
        ratings: emptyRatings(),
        requeuedIds: [],
        seed: 1,
      }),
    ).toMatchObject({ tags: "untagged" });

    expect(
      buildReviewParams({
        mode: "read",
        tagIds: [],
        untagged: true,
        tagMatch: "all",
        completed: 0,
        total: 0,
        ratings: emptyRatings(),
        requeuedIds: [],
        seed: 1,
      }),
    ).not.toHaveProperty("tag_match");
  });
});

describe("Spanish flashcards (CEFR 1..6)", () => {
  it("parses CEFR levels, labels empty states and uses Spanish mode copy", () => {
    expect(normalizeLevel("B2", "es")).toBe(4);
    expect(normalizeLevel("C2", "es")).toBe(6);
    expect(normalizeLevel("7", "es")).toBeNull();
    expect(normalizeLevel("A1", "zh")).toBeNull();
    expect(emptyStateTitle(null, false, 1, false, "es")).toBe("No A1 words due");
    expect(emptyStateTitle("Food", false, 6, false, "es")).toBe(
      "No C2 words due in Food",
    );
    expect(emptyStateTitle("Food", false, 4, true, "es")).toBe("No B2 words in Food");
    expect(levelOptions({ all: 2, levels: { 1: 1, 2: 1, 9: 1 } }, null, "es")).toEqual([
      1, 2,
    ]);
    const modes = modeOptions("es");
    expect(modes.map((option) => option.description)).toEqual([
      "Show the Spanish text",
      "Play the audio and hide the text until reveal",
      "Show the text and play the audio",
    ]);
    expect(modeOptions("ru")[0].description).toBe("Show the Russian text");
    expect(modeOptions("zh")[0].description).toBe("Show the Mandarin characters");
  });
});
