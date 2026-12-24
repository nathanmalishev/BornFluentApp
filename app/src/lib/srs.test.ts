import { describe, expect, it } from "vitest";
import {
  AGAIN_INTERVAL_DAYS,
  DEFAULT_EASE,
  KNOWN_PROMOTION_STREAK,
  MAX_EASE,
  MIN_EASE,
  SECONDS_PER_DAY,
  createWordProgress,
  dueAt,
  dueAtForNow,
  knownPromotionStreak,
  newSrsState,
  normalizeRating,
  ratings,
  scheduleReview,
} from "./srs";

const now = new Date("2026-01-15T12:00:00Z");

function expectDate(actual: Date, iso: string) {
  expect(actual.toISOString()).toBe(iso);
}

describe("newSrsState/0", () => {
  it("returns default SM-2-like state", () => {
    const state = newSrsState();
    expect(state.intervalDays).toBe(0.0);
    expect(state.easeFactor).toBe(2.5);
    expect(state.reps).toBe(0);
    expect(state.lapses).toBe(0);
    expect(state.knownStreak).toBe(0);
  });

  it("exposes the known promotion streak threshold", () => {
    expect(knownPromotionStreak()).toBe(3);
    expect(KNOWN_PROMOTION_STREAK).toBe(3);
    expect(ratings()).toEqual(["again", "hard", "good", "easy"]);
    expect(DEFAULT_EASE).toBe(2.5);
    expect(MIN_EASE).toBe(1.3);
    expect(MAX_EASE).toBe(3.0);
    expect(SECONDS_PER_DAY).toBe(86_400);
  });
});

describe("scheduleReview for a new word", () => {
  it("good graduates to a 1 day interval", () => {
    const result = scheduleReview(newSrsState(), "good", now);
    expect(result.intervalDays).toBe(1.0);
    expect(result.easeFactor).toBe(2.5);
    expect(result.reps).toBe(1);
    expect(result.lapses).toBe(0);
    expect(result.status).toBe("learning");
    expect(result.lastReviewedAt).toBe(now);
    expectDate(result.dueAt, "2026-01-16T12:00:00.000Z");
  });

  it("hard gives a 0.5 day interval and lowers ease", () => {
    const result = scheduleReview(newSrsState(), "hard", now);
    expect(result.intervalDays).toBe(0.5);
    expect(result.easeFactor).toBe(2.35);
    expect(result.reps).toBe(1);
    expect(result.lapses).toBe(0);
    expect(result.status).toBe("learning");
    expectDate(result.dueAt, "2026-01-16T00:00:00.000Z");
  });

  it("easy gives a 4 day interval and raises ease", () => {
    const result = scheduleReview(newSrsState(), "easy", now);
    expect(result.intervalDays).toBe(4.0);
    expect(result.easeFactor).toBe(2.65);
    expect(result.reps).toBe(1);
    expect(result.status).toBe("learning");
    expectDate(result.dueAt, "2026-01-19T12:00:00.000Z");
  });

  it("again schedules a 10 minute learning step and counts a lapse", () => {
    const result = scheduleReview(newSrsState(), "again", now);
    expect(result.intervalDays).toBeCloseTo(600 / 86_400, 4);
    expect(result.easeFactor).toBe(2.3);
    expect(result.reps).toBe(0);
    expect(result.lapses).toBe(1);
    expect(result.status).toBe("needs_practice");
    expectDate(result.dueAt, "2026-01-15T12:10:00.000Z");
  });
});

describe("known promotion", () => {
  it("three consecutive good/easy reviews promote a word to known", () => {
    const first = scheduleReview(newSrsState(), "good", now);
    expect(first.status).toBe("learning");
    expect(first.knownStreak).toBe(1);

    const second = scheduleReview(first, "easy", first.dueAt);
    expect(second.status).toBe("learning");
    expect(second.knownStreak).toBe(2);

    const third = scheduleReview(second, "good", second.dueAt);
    expect(third.status).toBe("known");
    expect(third.knownStreak).toBe(3);
  });

  it("hard and again reset the known streak", () => {
    const first = scheduleReview(newSrsState(), "good", now);
    const second = scheduleReview(first, "easy", first.dueAt);
    expect(second.knownStreak).toBe(2);

    const hard = scheduleReview(second, "hard", second.dueAt);
    expect(hard.status).toBe("learning");
    expect(hard.knownStreak).toBe(0);

    const good = scheduleReview(hard, "good", hard.dueAt);
    expect(good.knownStreak).toBe(1);
    expect(good.status).toBe("learning");

    const again = scheduleReview(good, "again", good.dueAt);
    expect(again.status).toBe("needs_practice");
    expect(again.knownStreak).toBe(0);
  });

  it("known words stay known on non-again ratings", () => {
    const known = scheduleReview(
      { ...newSrsState(), knownStreak: 2 },
      "good",
      now,
    );
    expect(known.status).toBe("known");

    const hard = scheduleReview(
      { ...known, status: "known" },
      "hard",
      known.dueAt,
    );
    expect(hard.status).toBe("known");

    const again = scheduleReview(
      { ...known, status: "known" },
      "again",
      known.dueAt,
    );
    expect(again.status).toBe("needs_practice");
  });
});

describe("scheduleReview progression", () => {
  it("good multiplies by ease factor and keeps ease", () => {
    const state = {
      intervalDays: 1.0,
      easeFactor: 2.5,
      reps: 1,
      lapses: 0,
    };
    const result = scheduleReview(state, "good", now);
    expect(result.intervalDays).toBe(2.5);
    expect(result.easeFactor).toBe(2.5);
    expect(result.reps).toBe(2);
    expectDate(result.dueAt, "2026-01-18T00:00:00.000Z");
  });

  it("hard multiplies by 1.2 with a 1 day minimum", () => {
    const state = {
      intervalDays: 2.5,
      easeFactor: 2.5,
      reps: 2,
      lapses: 0,
    };
    const result = scheduleReview(state, "hard", now);
    expect(result.intervalDays).toBe(3.0);
    expect(result.easeFactor).toBe(2.35);
    expect(result.reps).toBe(3);

    const tiny = scheduleReview(
      { intervalDays: 0.5, easeFactor: 2.5, reps: 1, lapses: 0 },
      "hard",
      now,
    );
    expect(tiny.intervalDays).toBe(1.0);
  });

  it("easy multiplies by ease * 1.3 with a 4 day minimum", () => {
    const state = {
      intervalDays: 10.0,
      easeFactor: 2.5,
      reps: 3,
      lapses: 0,
    };
    const result = scheduleReview(state, "easy", now);
    expect(result.intervalDays).toBe(32.5);
    expect(result.easeFactor).toBe(2.65);
    expect(result.reps).toBe(4);

    const small = scheduleReview(
      { intervalDays: 1.0, easeFactor: 2.5, reps: 1, lapses: 0 },
      "easy",
      now,
    );
    expect(small.intervalDays).toBe(4.0);
  });

  it("again after a long interval resets reps and increases lapses", () => {
    const state = {
      intervalDays: 30.0,
      easeFactor: 2.65,
      reps: 5,
      lapses: 1,
    };
    const result = scheduleReview(state, "again", now);
    expect(result.intervalDays).toBeCloseTo(600 / 86_400, 4);
    expect(result.reps).toBe(0);
    expect(result.lapses).toBe(2);
    expect(result.easeFactor).toBe(2.45);
    expectDate(result.dueAt, "2026-01-15T12:10:00.000Z");
  });

  it("ease factor is clamped between 1.3 and 3.0", () => {
    const low = {
      intervalDays: 1.0,
      easeFactor: 1.3,
      reps: 1,
      lapses: 0,
    };
    expect(scheduleReview(low, "again", now).easeFactor).toBe(1.3);
    expect(scheduleReview(low, "hard", now).easeFactor).toBe(1.3);

    const high = {
      intervalDays: 1.0,
      easeFactor: 3.0,
      reps: 1,
      lapses: 0,
    };
    expect(scheduleReview(high, "easy", now).easeFactor).toBe(3.0);
  });

  it("accepts string ratings", () => {
    expect(scheduleReview(newSrsState(), "good", now).intervalDays).toBe(1.0);
    expect(scheduleReview(newSrsState(), "Easy", now).intervalDays).toBe(4.0);
    expect(normalizeRating(" HARD ")).toBe("hard");
  });

  it("throws on unknown ratings", () => {
    expect(() => scheduleReview(newSrsState(), "impossible", now)).toThrow(
      /invalid SRS rating/,
    );
  });

  it("accepts a map with missing fields by falling back to defaults", () => {
    const result = scheduleReview({}, "good", now);
    expect(result.intervalDays).toBe(1.0);
    expect(result.easeFactor).toBe(2.5);
  });

  it("dueAt/2 handles sub-day intervals deterministically", () => {
    expectDate(dueAt(now, 600 / 86_400), "2026-01-15T12:10:00.000Z");
    expectDate(dueAt(now, 1.0), "2026-01-16T12:00:00.000Z");
    expectDate(dueAt(now, 2.5), "2026-01-18T00:00:00.000Z");
    expectDate(dueAtForNow(now, 1.0), "2026-01-16T12:00:00.000Z");
    expect(AGAIN_INTERVAL_DAYS).toBeCloseTo(600 / 86_400, 10);
  });
});

describe("createWordProgress", () => {
  it("creates defaults with SRS state and supplied status", () => {
    const progress = createWordProgress(42, "learning", {
      dueAt: now,
      categoryId: 3,
      referenceSentenceId: 99,
    });
    expect(progress.dictionaryEntryId).toBe(42);
    expect(progress.status).toBe("learning");
    expect(progress.dueAt).toBe(now);
    expect(progress.intervalDays).toBe(0);
    expect(progress.easeFactor).toBe(2.5);
    expect(progress.reps).toBe(0);
    expect(progress.lapses).toBe(0);
    expect(progress.knownStreak).toBe(0);
    expect(progress.lastReviewedAt).toBeNull();
    expect(progress.categoryId).toBe(3);
    expect(progress.referenceSentenceId).toBe(99);
  });

  it("can populate dueAt from opts.now for due statuses", () => {
    const progress = createWordProgress(7, "needs_practice", { now });
    expect(progress.dueAt).toBe(now);
    const known = createWordProgress(8, "known", { now });
    expect(known.dueAt).toBeNull();
    const blank = createWordProgress(9);
    expect(blank.status).toBe("new");
  });
});
