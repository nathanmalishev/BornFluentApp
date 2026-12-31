import { Link } from 'react-router-dom';
import { Icon } from '../Icon';
import { levelGradient, matchCountLabel } from './styles';
import { storeExternalStory } from '../community/storyStorage';
import { useApp } from '../../lib/store';
import { languagePath, levelLabel } from '../../lib/languages';
import type { LibraryCard } from './types';

/** Port of `LanguageAppWeb.LibraryComponents.story_card/1`. */
export function StoryCard({
  card,
  domId,
  prefix = 'story',
  variant = 'grid',
}: {
  card: LibraryCard;
  domId: string;
  prefix?: string;
  variant?: 'grid' | 'shelf';
}) {
  const { language } = useApp();
  const titleEnPresent = card.titleEn !== null && card.titleEn !== undefined && card.titleEn !== '';
  const titleZhPresent = card.titleZh !== null && card.titleZh !== undefined && card.titleZh !== '';
  const title = titleEnPresent ? card.titleEn : card.titleZh;

  return (
    <div
      id={domId}
      className={[
        'group min-w-0',
        variant === 'shelf' && 'w-[9.5rem] shrink-0 snap-start',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <Link
        to={languagePath(language, `/stories/${card.id}`)}
        state={{ story: card.story }}
        onClick={() => storeExternalStory(card.story)}
        id={`${prefix}-link-${card.id}`}
        className="block rounded-2xl outline-none transition-transform duration-200 focus-visible:ring-2 focus-visible:ring-primary/60 active:scale-[0.98]"
      >
        <div className="relative aspect-[16/10] overflow-hidden rounded-2xl border border-base-300/40 bg-base-200 shadow-sm transition-shadow duration-300 group-hover:shadow-lg">
          {card.coverUrl ? (
            <img
              id={`${prefix}-cover-${card.id}`}
              src={card.coverUrl}
              alt=""
              loading="lazy"
              decoding="async"
              className="absolute inset-0 h-full w-full object-contain transition-transform duration-500 group-hover:scale-[1.04]"
            />
          ) : (
            <div
              id={`${prefix}-cover-placeholder-${card.id}`}
              className={`absolute inset-0 flex h-full w-full items-center justify-center bg-linear-to-br ${levelGradient(card.hskLevel)}`}
            >
              <Icon name="hero-book-open" className="size-9 text-white/75" />
            </div>
          )}

          {card.continueReading && (
            <span
              id={`${prefix}-continue-${card.id}`}
              className="absolute left-2 top-2 rounded-full bg-base-100/90 px-2.5 py-1 text-[0.68rem] font-semibold text-base-content shadow-sm backdrop-blur-sm"
            >
              Continue
            </span>
          )}

          {card.source !== 'official' && !card.continueReading && (
            <span className="absolute left-2 top-2 rounded-full bg-base-100/90 px-2 py-0.5 text-[0.62rem] font-semibold uppercase tracking-wide text-base-content/70 shadow-sm backdrop-blur-sm">
              {card.sourceLabel}
            </span>
          )}

          <span className="absolute right-2 top-2 rounded-full bg-black/45 px-2 py-0.5 text-[0.65rem] font-semibold text-white backdrop-blur-sm">
            {levelLabel(language, card.hskLevel)}
          </span>

          {card.matchCount > 0 && (
            <span
              id={`${prefix}-match-count-${card.id}`}
              className="absolute right-2 top-9 inline-flex items-center gap-1 rounded-full bg-primary/95 px-2 py-0.75 text-[0.62rem] font-semibold text-primary-content shadow-sm backdrop-blur-sm"
            >
              <Icon name="hero-sparkles" className="size-3" />
              {matchCountLabel(card.matchCount)}
            </span>
          )}

          {card.continueReading && (
            <div className="absolute inset-x-0 bottom-0 bg-black/25 p-1.5 backdrop-blur-[1px]">
              <div
                id={`${prefix}-progress-${card.id}`}
                role="progressbar"
                aria-valuenow={card.progressPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-1.5 overflow-hidden rounded-full bg-white/25"
              >
                <div
                  className="h-full rounded-full bg-primary transition-all duration-300"
                  style={{ width: `${card.progressPercent}%` }}
                ></div>
              </div>
            </div>
          )}
        </div>

        <div className="mt-2.5 space-y-0.5 px-0.5">
          <h3
            id={`${prefix}-title-en-${card.id}`}
            className="line-clamp-2 text-[0.95rem] font-semibold leading-snug text-base-content transition-colors duration-200 group-hover:text-primary"
          >
            {title}
          </h3>
          {titleEnPresent && titleZhPresent && (
            <p
              id={`${prefix}-title-zh-${card.id}`}
              className="truncate font-cjk text-xs text-base-content/55"
            >
              {card.titleZh}
            </p>
          )}
          {card.matchSnippet !== null && card.matchSnippet !== '' && (
            <p
              id={`${prefix}-match-snippet-${card.id}`}
              className="line-clamp-2 pt-1 font-cjk text-[0.68rem] leading-snug text-base-content/45"
            >
              {card.matchSnippet}
            </p>
          )}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <p
              id={`${prefix}-meta-${card.id}`}
              className="truncate text-xs text-base-content/55"
            >
              {card.progressLabel}
            </p>
            <div className="flex shrink-0 items-center gap-1.5">
              {card.knownWordPercent !== null && (
                <span
                  id={`${prefix}-known-percent-${card.id}`}
                  className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[0.65rem] font-semibold tabular-nums text-primary"
                  title="Percentage of this story's words you have marked as known"
                >
                  {card.knownWordPercent}% known
                </span>
              )}
              {card.continueReading && (
                <span
                  id={`${prefix}-progress-label-${card.id}`}
                  className="shrink-0 text-[0.7rem] font-semibold tabular-nums text-primary"
                >
                  {card.progressPercent}%
                </span>
              )}
            </div>
          </div>
          {card.source !== 'official' && (
            <p
              id={`${prefix}-source-${card.id}`}
              className="truncate pt-0.5 text-[0.68rem] font-medium text-base-content/45"
            >
              {card.sourceLabel}
              {card.authorUsername ? ` · @${card.authorUsername}` : ''}
              {card.upvotesCount > 0 ? ` · ★ ${card.upvotesCount}` : ''}
            </p>
          )}
        </div>
      </Link>
    </div>
  );
}
