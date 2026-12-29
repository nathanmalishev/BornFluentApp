import { describe, expect, it } from "vitest";
import type { DictionaryEntry } from "./types";
import {
  AGAIN_REQUEUE_GAP,
  HARD_REQUEUE_MAX_GAP,
  HARD_REQUEUE_MIN_GAP,
  SESSION_LIMIT,
  applyFlashcardRating,
  buildFlashcardSession,
  buildSessionParams,
  cardParamValue,
  categoryLabel,
  categoryOptionCount,
  categoryOptionLabel,
  categoryOptions,
  categoryScope,
  categorySelectOptions,
  dueCategoryCounts,
  dueLevelCounts,
  dueLabel,
  dueWords,
  emptyRatings,
  emptyStateTitle,
  entryMatches,
  formatInterval,
  hasUncategorizedWords,
  inCategoryScope,
  inHskScope,
  insertRequeued,
  intervalLabel,
  levelDotClass,
  levelOptions,
  modeOptions,
  normalizeCategory,
  normalizeLevel,
  normalizeMode,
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
  truthy,
  type FlashcardProgress,
  type FlashcardSession,
} from "./flashcards";
import { createWordProgress } from "./srs";

const now = new Date("2026-01-15T12:00:00Z");
const past = new Date("2026-01-14T12:00:00Z");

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
    categoryId?: number | null;
  } = {},
): FlashcardProgress {
  return createWordProgress(entry.id, attrs.status ?? "needs_practice", {
    id: nextProgressId++,
    dueAt:
      attrs.dueAt !== undefined ? attrs.dueAt : past,
    categoryId: attrs.categoryId ?? null,
    dictionaryEntry: entry,
  }) as FlashcardProgress;
}

function makeDeck(
  count: number,
  attrs: { hskLevel?: number | null; categoryId?: number | null } = {},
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
    rows.push(makeProgress(entry, { categoryId: attrs.categoryId ?? null }));
  }
  return { entries, rows };
}

function currentId(session: FlashcardSession): number {
  return session.current!.dictionaryEntryId;
}

function asNumberMapCounts(
  counts: Record<number, number>,
): Record<number, number> {
  return counts;
}

describe("constants/helpers", () => {
  it("exposes session limits and parse helpers", () => {
    expect(SESSION_LIMIT).toBe(50);
    expect(AGAIN_REQUEUE_GAP).toBe(2);
    expect(HARD_REQUEUE_MIN_GAP).toBe(2);
    expect(HARD_REQUEUE_MAX_GAP).toBe(4);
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

    expect(
      dueLabel({ status: "known", dueAt: past }, now),
    ).toBe("Not scheduled");
    expect(dueLabel({ status: "learning", dueAt: null }, now)).toBe(
      "No due date",
    );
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

describe("deck filtering and counts", () => {
  it("filters due rows by status, time, category, HSK level and limit", () => {
    const a = makeEntry({ hskLevel: 1 });
    const b = makeEntry({ hskLevel: 2 });
    const rows = [
      makeProgress(a, { dueAt: new Date(past.getTime() - 1000), categoryId: 1 }),
      makeProgress(b, { dueAt: past, categoryId: null }),
      makeProgress(a, { status: "known", dueAt: past }),
      makeProgress(a, { status: "learning", dueAt: new Date(now.getTime() + 1000) }),
      makeProgress(b, { status: "learning", dueAt: null }),
    ];
    expect(dueWords(rows, { now }).length).toBe(2);
    expect(dueWords(rows, { now, category: 1 }).length).toBe(1);
    expect(dueWords(rows, { now, category: "uncategorized" }).length).toBe(1);
    expect(dueWords(rows, { now, hskLevel: 2 }).length).toBe(1);
    expect(dueWords(rows, { now, limit: 1 }).length).toBe(1);

    expect(inCategoryScope({ categoryId: null }, "all")).toBe(true);
    expect(inCategoryScope({ categoryId: null }, "uncategorized")).toBe(true);
    expect(inCategoryScope({ categoryId: 3 }, 3)).toBe(true);
    expect(inCategoryScope({ categoryId: 3 }, 4)).toBe(false);
    expect(inHskScope(makeProgress(a), null)).toBe(true);
    expect(inHskScope(makeProgress(a), 1)).toBe(true);
    expect(inHskScope(makeProgress(a), 2)).toBe(false);
    expect(inHskScope(makeProgress(b), 2)).toBe(true);
    expect(hasUncategorizedWords(rows)).toBe(true);
    expect(hasUncategorizedWords([makeProgress(a, { categoryId: 1 })])).toBe(false);
  });

  it("computes due category/level counts and option helpers", () => {
    const a = makeEntry({ hskLevel: 1 });
    const b = makeEntry({ hskLevel: 2 });
    const rows = [
      makeProgress(a, { categoryId: 1 }),
      makeProgress(b, { categoryId: 1 }),
      makeProgress(a, { categoryId: null }),
      makeProgress(b, { status: "known", categoryId: 1 }),
    ];
    expect(dueCategoryCounts(rows, { now })).toEqual({
      all: 3,
      uncategorized: 1,
      categories: { 1: 2 },
    });
    expect(dueCategoryCounts(rows, { now, hskLevel: 2 })).toEqual({
      all: 1,
      uncategorized: 0,
      categories: { 1: 1 },
    });
    expect(dueLevelCounts(rows, { now })).toEqual({
      all: 3,
      levels: { 1: 2, 2: 1 },
    });
    expect(dueLevelCounts(rows, { now, category: "uncategorized" })).toEqual({
      all: 1,
      levels: { 1: 1 },
    });
    expect(levelOptions(dueLevelCounts(rows, { now }), 4)).toEqual([1, 2, 4]);

    const categories = [
      { id: 1, name: "Food" },
      { id: 2, name: "Travel" },
    ];
    const options = categoryOptions(
      categories,
      { all: 3, uncategorized: 1, categories: { 1: 2 } },
      true,
    );
    expect(options).toEqual([
      { id: "all", label: "All categories", count: 3 },
      { id: "uncategorized", label: "Uncategorized", count: 1 },
      { id: "1", label: "Food", count: 2 },
      { id: "2", label: "Travel", count: 0 },
    ]);
    expect(categoryOptionLabel(options, "1")).toBe("Food");
    expect(categoryOptionLabel(options, "missing")).toBe("All categories");
    expect(categoryOptionCount(options, "2")).toBe(0);
    expect(categorySelectOptions(options)[1]).toEqual([
      "Uncategorized (1)",
      "uncategorized",
    ]);
    expect(normalizeCategory("1", categories, true)).toBe("1");
    expect(normalizeCategory("2", categories, false)).toBe("2");
    expect(normalizeCategory("999", categories, true)).toBe("all");
    expect(normalizeCategory("uncategorized", categories, true)).toBe(
      "uncategorized",
    );
    expect(normalizeCategory("uncategorized", categories, false)).toBe("all");
    expect(normalizeCategory("99", categories, true)).toBe("all");
    expect(categoryScope("uncategorized")).toBe("uncategorized");
    expect(categoryScope("2")).toBe(2);
    expect(categoryLabel("all", categories[0])).toBeNull();
    expect(categoryLabel("uncategorized", null)).toBe("Uncategorized");
    expect(categoryLabel("1", categories[0])).toBe("Food");
    expect(emptyStateTitle("all", null, 2)).toBe("No HSK 2 words due");
    expect(emptyStateTitle("1", "Food", 2)).toBe("No HSK 2 words due in Food");
    expect(emptyStateTitle("1", "Food", null)).toBe("No words due in Food");
    expect(emptyStateTitle("all", null, null)).toBe("No words due");
  });

  it("reviews every word in a category when all-review mode is enabled", () => {
    const rows: FlashcardProgress[] = [];
    for (let i = 0; i < 58; i += 1) {
      const entry = makeEntry({ hskLevel: 1 });
      const categoryId = i < 56 ? 1 : 2;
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
      rows.push(makeProgress(entry, { status, dueAt, categoryId }));
    }

    const session = buildFlashcardSession(
      rows,
      { category: "1", all: "true" },
      {
        now,
        randomSeed: 7,
        categories: [
          { id: 1, name: "Food" },
          { id: 2, name: "Travel" },
        ],
      },
    );
    expect(session.reviewAll).toBe(true);
    expect(session.total).toBe(56);
    expect(session.queue).toHaveLength(56);
    expect(
      session.queue.every((row) => row.categoryId === 1),
    ).toBe(true);
    expect(new Set(session.queue.map((row) => row.dictionaryEntryId)).size).toBe(56);

    const revealed = revealCard(session);
    const firstId = revealed.current!.dictionaryEntryId;
    const rated = applyFlashcardRating(revealed, "good", firstId, now);
    const params = buildSessionParams(rated);
    expect(params.all).toBe("true");
    expect(params.category).toBe("1");

    const restored = buildFlashcardSession(rated.progressRows, params, {
      now,
      categories: [
        { id: 1, name: "Food" },
        { id: 2, name: "Travel" },
      ],
    });
    expect(restored.total).toBe(56);
    expect(restored.queue).toHaveLength(55);
    expect(restored.queue.some((row) => row.dictionaryEntryId === firstId)).toBe(false);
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
    expect(hardOrder[hardOrder.length - 1]).toBe(initialCurrent);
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

  it("normalizes category/level filters and restores mode from params", () => {
    const food = makeEntry({ hskLevel: 1 });
    const travel = makeEntry({ hskLevel: 2 });
    const rows = [
      makeProgress(food, { categoryId: 1 }),
      makeProgress(travel, { categoryId: 2 }),
    ];
    const categories = [
      { id: 1, name: "Food" },
      { id: 2, name: "Travel" },
    ];

    let session = buildFlashcardSession(
      rows,
      { mode: "listen", category: "1", level: "1" },
      { now, randomSeed: 1, categories, hasUncategorized: false },
    );
    expect(session.mode).toBe("listen");
    expect(session.category).toBe("1");
    expect(session.categoryScope).toBe(1);
    expect(session.categoryLabel).toBe("Food");
    expect(session.selectedLevel).toBe(1);
    expect(session.levels).toEqual([1]);
    expect(session.queue).toHaveLength(1);
    expect(session.current!.dictionaryEntryId).toBe(food.id);
    expect(session.hasCategoryPicker).toBe(true);
    expect(session.categoryOptions.map((option) => option.id)).toEqual([
      "all",
      "1",
      "2",
    ]);

    session = buildFlashcardSession(
      rows,
      { mode: "both", category: "999", level: "99" },
      { now, randomSeed: 2, categories, hasUncategorized: false },
    );
    expect(session.mode).toBe("both");
    expect(session.category).toBe("all");
    expect(session.selectedLevel).toBeNull();
    expect(session.queue).toHaveLength(2);

    session = buildFlashcardSession(rows, {}, {
      now,
      randomSeed: 3,
      categories,
      hasUncategorized: false,
      defaultMode: "listen",
    });
    expect(session.mode).toBe("listen");
    expect(normalizeCategory("1", categories, false)).toBe("1");
  });

  it("builds review params and canonical card values", () => {
    const { rows } = makeDeck(2);
    let session = buildFlashcardSession(rows, {}, { now, randomSeed: 1 });
    expect(buildSessionParams(session).card).toBe(String(currentId(session)));
    expect(buildSessionParams(session).mode).toBe("read");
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
    expect(JSON.stringify(asNumberMapCounts({ 1: 2 }))).toBe('{"1":2}');
  });
});
