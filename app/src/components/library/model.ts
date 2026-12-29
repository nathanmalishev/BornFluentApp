import type { CommunityStory, DictionaryEntry, Story } from '../../lib/types';
import type { StoryProgress, WordProgress } from '../../lib/store';
import { storyKnownWordStats } from '../../lib/catalog';
import { searchStoryMatches } from './search';
import type { LibraryCard, LibraryCardSource } from './types';
import type { LibraryCategory } from './params';
import { levelLabel, type LanguageCode } from '../../lib/languages';

export function timestampMs(value: string | null | undefined): number {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function resolveCoverUrl(key: string | null | undefined): string | null {
  if (typeof key !== 'string') return null;
  const trimmed = key.trim();
  return trimmed === '' ? null : trimmed;
}

export function chapterCountLabel(count: number): string {
  return count === 1 ? '1 chapter' : `${count} chapters`;
}

export function progressPercent(progress: StoryProgress | null): number {
  if (!progress) return 0;
  const percent = progress.percentComplete;
  if (typeof percent !== 'number') return 0;
  return Math.round(Math.min(100, Math.max(0, percent)));
}

export function progressLabel(
  progress: StoryProgress | null,
  chapters: Story['chapters'],
  chapterCount: number,
): string {
  if (progress && typeof progress.chapterId === 'number' && Number.isInteger(progress.chapterId)) {
    const index = (chapters || []).findIndex((chapter) => chapter.id === progress.chapterId);
    if (index >= 0) return `Chapter ${index + 1} of ${chapterCount}`;
  }
  return chapterCountLabel(chapterCount);
}

export interface CardContext {
  signedIn: boolean;
  user: { id: number; username: string } | null;
  getStoryProgress: (storyId: number) => StoryProgress | null;
  storyStats: (storyId: number) => { known: number; total: number; percent: number };
  wordProgress: Record<string, WordProgress>;
  myPublishedStoryIds: Set<number>;
}

export interface CardExtra {
  authorUsername?: string | null;
  upvotesCount?: number;
  isMine?: boolean;
}

export function buildCard(
  story: Story,
  source: LibraryCardSource,
  extra: CardExtra,
  ctx: CardContext,
): LibraryCard {
  const chapters = story.chapters || [];
  const chapterCount = chapters.length;
  const progress = ctx.signedIn ? ctx.getStoryProgress(story.id) : null;
  const isMine = source === 'community' && extra.isMine === true;

  const sourceLabel =
    source === 'community' ? (isMine ? 'Your story' : 'Community') : null;

  let knownWordPercent: number | null = null;
  if (ctx.signedIn) {
    if (source === 'official') {
      knownWordPercent = ctx.storyStats(story.id).percent;
    } else {
      knownWordPercent = storyKnownWordStats(story, (entryId) =>
        entryId != null ? ctx.wordProgress[String(entryId)]?.status ?? null : null,
      ).percent;
    }
  }

  return {
    id: story.id,
    source,
    sourceLabel,
    titleZh: story.titleZh ?? '',
    titleEn: story.titleEn ?? '',
    description: story.description ?? '',
    hskLevel: story.hskLevel,
    chapterCount,
    coverUrl: resolveCoverUrl(story.coverUrl),
    continueReading: progress !== null,
    progressPercent: progressPercent(progress),
    progressLabel: progressLabel(progress, chapters, chapterCount),
    knownWordPercent,
    publishedAt: story.publishedAt ?? null,
    authorUsername: extra.authorUsername ?? null,
    upvotesCount: extra.upvotesCount ?? 0,
    isMine,
    matchCount: 0,
    matchSnippet: null,
    titleMatch: false,
    story,
  };
}

export function buildCommunityCard(
  entry: CommunityStory,
  ctx: CardContext,
): LibraryCard {
  const story = entry.story;
  const storyRecord = story as unknown as Record<string, unknown>;
  const authorId = storyRecord.author_id ?? storyRecord.authorId;
  const isMine =
    ctx.signedIn &&
    (ctx.myPublishedStoryIds.has(story.id) ||
      (!!entry.author_username && entry.author_username === ctx.user?.username) ||
      (typeof authorId === 'number' && authorId === ctx.user?.id));
  return buildCard(story, 'community', {
    authorUsername: entry.author_username ?? null,
    upvotesCount: entry.upvotes_count ?? 0,
    isMine,
  }, ctx);
}

function compareLevelAndPublished(a: LibraryCard, b: LibraryCard): number {
  const levelA = a.hskLevel ?? 99;
  const levelB = b.hskLevel ?? 99;
  if (levelA !== levelB) return levelA - levelB;
  const published = timestampMs(b.publishedAt) - timestampMs(a.publishedAt);
  if (published !== 0) return published;
  return b.id - a.id;
}

export function sortCards(cards: LibraryCard[]): LibraryCard[] {
  return cards.slice().sort(compareLevelAndPublished);
}

function sortSearchResults(cards: LibraryCard[]): LibraryCard[] {
  return cards.slice().sort((a, b) => {
    if (b.matchCount !== a.matchCount) return b.matchCount - a.matchCount;
    const titleA = a.titleMatch ? 0 : 1;
    const titleB = b.titleMatch ? 0 : 1;
    if (titleA !== titleB) return titleA - titleB;
    return compareLevelAndPublished(a, b);
  });
}

export function filterCards(
  cards: LibraryCard[],
  category: LibraryCategory,
  level: number | null,
  query: string,
  dictionaryById: Map<number, DictionaryEntry>,
): LibraryCard[] {
  const filtered = cards
    .filter((card) => {
      if (category === 'official') return card.source === 'official';
      if (category === 'community') return card.source === 'community';
      if (category === 'mine') return card.isMine;
      return true;
    })
    .filter((card) => level === null || card.hskLevel === level);

  const trimmed = (query || '').trim();
  if (trimmed === '') {
    return sortCards(
      filtered.map((card) => ({
        ...card,
        matchCount: 0,
        matchSnippet: null,
        titleMatch: false,
      })),
    );
  }

  const matches = searchStoryMatches(
    trimmed,
    filtered.map((card) => card.story),
    dictionaryById,
  );

  const matched: LibraryCard[] = [];
  for (const card of filtered) {
    const match = matches.get(card.id);
    if (!match) continue;
    matched.push({
      ...card,
      matchCount: match.count,
      matchSnippet: match.snippet,
      titleMatch: match.titleMatch,
    });
  }
  return sortSearchResults(matched);
}

export function sortCommunityShelf(cards: LibraryCard[]): LibraryCard[] {
  return cards.slice().sort((a, b) => {
    if (b.upvotesCount !== a.upvotesCount) return b.upvotesCount - a.upvotesCount;
    const published = timestampMs(b.publishedAt) - timestampMs(a.publishedAt);
    if (published !== 0) return published;
    return b.id - a.id;
  });
}

export function newShelfData(
  officialCards: LibraryCard[],
  targetLevel: number | null,
  language: LanguageCode = 'zh',
): {
  shelfLevel: number | null;
  title: string;
  cards: LibraryCard[];
} {
  const hasTarget =
    typeof targetLevel === 'number' &&
    officialCards.some((card) => card.hskLevel === targetLevel);
  const shelfLevel = hasTarget ? targetLevel : null;
  const title =
    shelfLevel !== null ? `New at ${levelLabel(language, shelfLevel)}` : 'New stories';
  const matching =
    shelfLevel !== null
      ? officialCards.filter((card) => card.hskLevel === shelfLevel)
      : [];
  const candidates = matching.length === 0 ? officialCards : matching;
  const cards = candidates
    .slice()
    .sort((a, b) => {
      const published = timestampMs(b.publishedAt) - timestampMs(a.publishedAt);
      if (published !== 0) return published;
      return b.id - a.id;
    })
    .slice(0, 6);
  return { shelfLevel, title, cards };
}

export function orderedProgressRecords(
  storyProgress: Record<string, StoryProgress>,
): StoryProgress[] {
  return Object.values(storyProgress || {}).sort((a, b) => {
    const lastRead = timestampMs(b.lastReadAt) - timestampMs(a.lastReadAt);
    if (lastRead !== 0) return lastRead;
    const updated = timestampMs(b.updatedAt) - timestampMs(a.updatedAt);
    if (updated !== 0) return updated;
    return b.storyId - a.storyId;
  });
}

export function continueSelection(
  progressRecords: StoryProgress[],
  cards: LibraryCard[],
): { hero: LibraryCard | null; rest: LibraryCard[] } {
  const cardsById = new Map(cards.map((card) => [card.id, card]));
  const seen = new Set<number>();
  const selected: LibraryCard[] = [];
  for (const record of progressRecords) {
    if (record.completedAt != null) continue;
    const card = cardsById.get(record.storyId);
    if (!card || seen.has(card.id)) continue;
    seen.add(card.id);
    selected.push(card);
    if (selected.length >= 3) break;
  }
  return { hero: selected[0] ?? null, rest: selected.slice(1) };
}

export function targetLevelFromProgress(
  progressRecords: StoryProgress[],
  storiesById: Map<number, Story>,
): number | null {
  if (progressRecords.length === 0) return null;
  const primary =
    progressRecords.find((record) => record.completedAt == null) ?? progressRecords[0];
  const story = storiesById.get(primary.storyId);
  if (story && Number.isInteger(story.hskLevel)) return story.hskLevel;
  return null;
}
