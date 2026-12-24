import type { Story } from '../../lib/types';

export type LibraryCardSource = 'official' | 'community';

/** Port of the card map built by LibraryLive.build_cards/5. */
export interface LibraryCard {
  id: number;
  source: LibraryCardSource;
  sourceLabel: string | null;
  titleZh: string;
  titleEn: string;
  description: string;
  hskLevel: number;
  chapterCount: number;
  coverUrl: string | null;
  continueReading: boolean;
  progressPercent: number;
  progressLabel: string;
  knownWordPercent: number | null;
  publishedAt: string | null;
  authorUsername: string | null;
  upvotesCount: number;
  isMine: boolean;
  matchCount: number;
  matchSnippet: string | null;
  titleMatch: boolean;
  /** Underlying story (for content search). */
  story: Story;
}
