import { Link } from 'react-router-dom';
import type { CommunityStory } from '../../lib/types';
import { Icon } from '../Icon';
import { storeExternalStory } from './storyStorage';
import { useApp } from '../../lib/store';
import { languagePath, levelLabel } from '../../lib/languages';

const LEVEL_GRADIENTS: Record<number, string> = {
  1: 'from-sky-500/80 to-emerald-500/70',
  2: 'from-emerald-500/80 to-teal-500/70',
  3: 'from-amber-500/80 to-orange-500/70',
  4: 'from-rose-500/80 to-pink-500/70',
  5: 'from-violet-500/80 to-purple-500/70',
  6: 'from-fuchsia-500/80 to-pink-500/70',
  7: 'from-teal-500/80 to-cyan-500/70',
  8: 'from-indigo-500/80 to-blue-500/70',
  9: 'from-red-500/80 to-orange-500/70',
};

export function levelGradient(level: number): string {
  return LEVEL_GRADIENTS[level] || 'from-primary/80 to-accent/70';
}

export function chapterCountLabel(count: number): string {
  return count === 1 ? '1 chapter' : `${count} chapters`;
}

export function StoryCard({
  entry,
  prefix,
  upvotePrefix,
  onUpvote,
  onReport,
  onBlockAuthor,
  onDelete,
}: {
  entry: CommunityStory;
  prefix: string;
  upvotePrefix: string;
  onUpvote: (storyId: number) => void;
  onReport?: (entry: CommunityStory) => void;
  onBlockAuthor?: (username: string) => void;
  onDelete?: (entry: CommunityStory) => void;
}) {
  const { language, signedIn, user } = useApp();
  const story = entry.story;
  const id = story.id;
  const coverUrl = story.coverUrl && story.coverUrl.trim() ? story.coverUrl : null;
  const chapters = story.chapters || [];
  const wordList = entry.word_list || [];
  const titleEn = story.titleEn || '';
  const titleZh = story.titleZh || '';
  const description = story.description || '';
  const author = entry.author_username || 'learner';
  const isOwn =
    signedIn &&
    !!user?.username &&
    author.toLowerCase() === user.username.toLowerCase();
  const go = () => storeExternalStory(story);

  return (
    <article
      id={`${prefix}-${id}`}
      className="group relative cursor-pointer overflow-hidden rounded-2xl border border-base-300/60 bg-base-200/40 shadow-sm transition-shadow duration-300 hover:shadow-md"
    >
      <div className="flex gap-3 p-3">
        <Link
          to={languagePath(language, `/stories/${id}`)}
          state={{ story }}
          onClick={go}
          id={`${prefix}-cover-link-${id}`}
          className="relative aspect-[16/10] w-24 shrink-0 overflow-hidden rounded-xl border border-base-300/40 bg-base-200 outline-none focus-visible:ring-2 focus-visible:ring-primary/60 sm:w-32"
        >
          {coverUrl ? (
            <img
              id={`${prefix}-cover-${id}`}
              src={coverUrl}
              alt=""
              loading="lazy"
              decoding="async"
              className="absolute inset-0 h-full w-full object-contain transition-transform duration-500 group-hover:scale-[1.04]"
            />
          ) : (
            <div
              id={`${prefix}-cover-placeholder-${id}`}
              className={`absolute inset-0 flex h-full w-full items-center justify-center bg-linear-to-br ${levelGradient(story.hskLevel)}`}
            >
              <Icon name="hero-book-open" className="size-7 text-white/75" />
            </div>
          )}
        </Link>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5 text-[0.7rem]">
            <span className="rounded-full bg-primary/10 px-2 py-0.5 font-semibold text-primary">
              {levelLabel(language, story.hskLevel)}
            </span>
            <span id={`${prefix}-author-${id}`} className="text-base-content/55">
              by {author}
            </span>
          </div>

          <h3
            id={`${prefix}-title-${id}`}
            className="line-clamp-2 text-sm font-semibold leading-snug text-base-content transition-colors group-hover:text-primary sm:text-base"
          >
            <Link
              to={languagePath(language, `/stories/${id}`)}
              state={{ story }}
              onClick={go}
              id={`${prefix}-link-${id}`}
              className="outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-primary/60 focus-visible:after:rounded-2xl"
            >
              {titleEn || titleZh}
            </Link>
          </h3>
          {titleEn && titleZh && (
            <p className="font-cjk truncate text-xs text-base-content/55">{titleZh}</p>
          )}
          {description && (
            <p className="line-clamp-2 text-xs leading-relaxed text-base-content/60">
              {description}
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 border-t border-base-300/50 px-3 py-2.5">
        {wordList.slice(0, 6).map((word, i) => (
          <span
            key={`${word}-${i}`}
            className="font-cjk rounded-md bg-base-100/70 px-1.5 py-0.5 text-[0.7rem] text-base-content/70 ring-1 ring-base-300/60"
          >
            {word}
          </span>
        ))}
        {wordList.length > 6 && (
          <span className="text-[0.7rem] text-base-content/45">+{wordList.length - 6}</span>
        )}
        <span className="ml-auto shrink-0 text-[0.7rem] text-base-content/50">
          {chapterCountLabel(chapters.length)}
        </span>
        {onDelete && isOwn ? (
          <button
            type="button"
            id={`${prefix}-delete-${id}`}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onDelete(entry);
            }}
            aria-label={`Delete story ${titleEn || titleZh || id}`}
            title="Delete story"
            className="relative z-10 inline-flex min-h-11 shrink-0 items-center justify-center rounded-full border border-base-300/70 bg-base-100/50 px-2.5 text-base-content/55 transition-colors hover:border-error/40 hover:bg-error/10 hover:text-error"
          >
            <Icon name="hero-trash" className="size-4" />
          </button>
        ) : null}
        {onReport ? (
          <button
            type="button"
            id={`${prefix}-report-${id}`}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onReport(entry);
            }}
            aria-label={`Report story ${titleEn || titleZh || id}`}
            title="Report story"
            className="relative z-10 inline-flex min-h-11 shrink-0 items-center justify-center rounded-full border border-base-300/70 bg-base-100/50 px-2.5 text-base-content/55 transition-colors hover:border-error/40 hover:text-error"
          >
            <Icon name="hero-flag" className="size-4" />
          </button>
        ) : null}
        {onBlockAuthor ? (
          <button
            type="button"
            id={`${prefix}-block-${id}`}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onBlockAuthor(author);
            }}
            aria-label={`Block author ${author}`}
            title="Block author"
            className="relative z-10 inline-flex min-h-11 shrink-0 items-center justify-center rounded-full border border-base-300/70 bg-base-100/50 px-2.5 text-base-content/55 transition-colors hover:border-error/40 hover:text-error"
          >
            <Icon name="hero-no-symbol" className="size-4" />
          </button>
        ) : null}
        <button
          type="button"
          id={`${upvotePrefix}-${id}`}
          onClick={() => onUpvote(id)}
          aria-pressed={entry.upvoted === true ? 'true' : 'false'}
          aria-label="Upvote story"
          className={[
            'relative z-10 inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all duration-150 active:scale-95',
            entry.upvoted
              ? 'border-primary/40 bg-primary/15 text-primary'
              : 'border-base-300/70 bg-base-100/50 text-base-content/65 hover:border-primary/35 hover:text-primary',
          ].join(' ')}
        >
          <Icon
            name={entry.upvoted ? 'hero-arrow-up-solid' : 'hero-arrow-up'}
            className="size-4"
          />
          <span id={`${upvotePrefix}-count-${id}`} className="tabular-nums">
            {entry.upvotes_count}
          </span>
        </button>
      </div>
    </article>
  );
}
