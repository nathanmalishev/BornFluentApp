/**
 * Car Mode story cards + small pure UI helpers shared by the page steps.
 */
import type { CommunityStory, Story } from '../../lib/types';
import { levelLabel, type LanguageCode } from '../../lib/languages';
import { STORY_PAGE_SIZE } from './queue';

export type CarStoryKind = 'official' | 'community';

export interface CarStoryCard {
  id: number;
  titleZh: string;
  titleEn: string;
  hskLevel: number;
  chapterCount: number;
  kind: CarStoryKind;
  authorUsername: string | null;
  yours: boolean;
  story: Story;
}

export function officialStoryCard(story: Story): CarStoryCard {
  return {
    id: story.id,
    titleZh: story.titleZh,
    titleEn: story.titleEn,
    hskLevel: story.hskLevel,
    chapterCount: (story.chapters || []).length,
    kind: 'official',
    authorUsername: null,
    yours: false,
    story,
  };
}

export function communityStoryCard(
  item: CommunityStory,
  viewer: { id?: number; username?: string } | null,
): CarStoryCard {
  const story = item.story;
  const runtime = story as unknown as { authorId?: number; author_id?: number };
  const authorId = runtime?.authorId ?? runtime?.author_id;
  const yours =
    viewer != null &&
    ((typeof authorId === 'number' && typeof viewer.id === 'number' && authorId === viewer.id) ||
      (!!item.author_username && item.author_username === viewer.username));
  return {
    id: story.id,
    titleZh: story.titleZh,
    titleEn: story.titleEn,
    hskLevel: story.hskLevel,
    chapterCount: (story.chapters || []).length,
    kind: 'community',
    authorUsername: item.author_username || null,
    yours,
    story,
  };
}

export function storyKindLabel(card: Pick<CarStoryCard, 'kind' | 'yours'>): string {
  if (card.kind === 'official') return 'Official';
  if (card.yours) return 'Your story';
  return 'Community';
}

export function chapterCountLabel(count: number): string {
  return count === 1 ? '1 chapter' : `${count} chapters`;
}

export function selectedCountLabel(count: number): string {
  if (count === 0) return 'No stories selected';
  if (count === 1) return '1 story selected';
  return `${count} stories selected`;
}

export function storyResultsLabel(count: number, page: number): string {
  if (count === 0) return 'No matching stories';
  const first = (page - 1) * STORY_PAGE_SIZE + 1;
  const last = Math.min(count, page * STORY_PAGE_SIZE);
  return `${first}-${last} of ${count}`;
}

export function storyPositionLabel(storyIndex: number, playlistLength: number): string {
  return `${storyIndex + 1}/${playlistLength}`;
}

export function storyPlayLabel(storyPlayNumber: number, repeatStory: boolean, repeatStoryCount: number): string {
  const total = repeatStory ? repeatStoryCount : 1;
  return `${storyPlayNumber}/${total}`;
}

export function carMediaTitle(story: Pick<CarStoryCard, 'titleEn' | 'titleZh'> | null | undefined): string {
  return (story && (story.titleEn || story.titleZh)) || 'Car mode';
}

export function carPauseId(seconds: number): string {
  if (Math.abs(seconds - 2) < 0.001) return '2';
  if (Math.abs(seconds - 3) < 0.001) return '3';
  if (Math.abs(seconds - 5) < 0.001) return '5';
  if (Math.abs(seconds - 8) < 0.001) return '8';
  return String(seconds);
}

export function speedClose(a: number, b: number): boolean {
  return typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 0.001;
}

export function carPillClass(active: boolean): string {
  return active
    ? 'min-h-11 rounded-xl border border-primary bg-primary px-3 py-2 text-xs font-semibold text-primary-content transition-colors'
    : 'min-h-11 rounded-xl border border-base-300/70 bg-base-200/50 px-3 py-2 text-xs font-medium text-base-content/70 transition-colors hover:bg-base-300 hover:text-base-content';
}

export function storyIdsForLevel(cards: CarStoryCard[], level: number): number[] {
  return cards.filter((card) => card.hskLevel === level).map((card) => card.id);
}

export function levelSelected(cards: CarStoryCard[], selectedIds: number[], level: number): boolean {
  const ids = storyIdsForLevel(cards, level);
  return ids.length > 0 && ids.every((id) => selectedIds.includes(id));
}

/** Mirrors `filtered_stories/2` from car_mode_live.ex. */
export function filterStories(
  cards: CarStoryCard[],
  query: string,
  language: LanguageCode = 'zh',
): CarStoryCard[] {
  const terms = (query || '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (terms.length === 0) return cards;
  return cards.filter((card) => {
    const haystack = [
      card.titleEn,
      card.titleZh,
      card.authorUsername,
      storyKindLabel(card),
      language === 'ru'
        ? levelLabel(language, card.hskLevel)
        : `hsk ${card.hskLevel}`,
    ]
      .filter((part) => part != null && part !== '')
      .join(' ')
      .toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

export function paginateStories(
  cards: CarStoryCard[],
  search: string,
  requestedPage: number,
  language: LanguageCode = 'zh',
) {
  const filtered = filterStories(cards, search, language);
  const count = filtered.length;
  const pageCount = Math.max(1, Math.ceil(count / STORY_PAGE_SIZE));
  const page = Math.min(Math.max(1, requestedPage), pageCount);
  const offset = (page - 1) * STORY_PAGE_SIZE;
  const paged = filtered.slice(offset, offset + STORY_PAGE_SIZE);
  return { filtered, count, page, pageCount, paged };
}

export function uniqCardsById(cards: CarStoryCard[]): CarStoryCard[] {
  const seen = new Set<number>();
  const out: CarStoryCard[] = [];
  for (const card of cards) {
    if (seen.has(card.id)) continue;
    seen.add(card.id);
    out.push(card);
  }
  return out;
}
