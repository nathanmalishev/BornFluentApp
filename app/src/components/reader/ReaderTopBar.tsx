import { Link } from 'react-router-dom';
import { Icon } from '../Icon';
import { useApp } from '../../lib/store';
import { languagePath } from '../../lib/languages';

export interface ReaderTopBarProps {
  chapterIndex: number;
  chapterCount: number;
  showChapterNav: boolean;
  onPrev: () => void;
  onNext: () => void;
  onOpenSettings: () => void;
}

/** Port of `ReaderComponents.reader_top_bar/1`. */
export function ReaderTopBar({
  chapterIndex,
  chapterCount,
  showChapterNav,
  onPrev,
  onNext,
  onOpenSettings,
}: ReaderTopBarProps) {
  const { language } = useApp();
  return (
    <header
      id="reader-top-bar"
      className="sticky top-0 z-30 -mx-3 flex items-center justify-between gap-2 border-b border-base-300/60 bg-base-100/90 px-3 py-2 backdrop-blur-md sm:-mx-5 sm:px-5"
    >
      <Link
        id="reader-back-link"
        to={languagePath(language, '/')}
        aria-label="Back to Library"
        className="flex size-9 shrink-0 items-center justify-center rounded-full text-base-content/70 transition-colors hover:bg-base-200/70 hover:text-base-content"
      >
        <Icon name="hero-chevron-left" className="size-5" />
      </Link>

      <div className="flex min-w-0 flex-1 items-center justify-center gap-1">
        {showChapterNav && (
          <button
            type="button"
            id="chapter-prev-button"
            onClick={onPrev}
            disabled={chapterIndex <= 0}
            aria-label="Previous chapter"
            className="flex size-9 shrink-0 items-center justify-center rounded-full text-base-content/70 transition-colors hover:bg-base-200 hover:text-base-content disabled:cursor-not-allowed disabled:opacity-30"
          >
            <Icon name="hero-chevron-left" className="size-4" />
          </button>
        )}

        <div className="flex min-w-0 flex-col items-center leading-none">
          <span
            id="reader-progress-label"
            className="text-[11px] font-semibold tabular-nums text-base-content/70"
          >
            {chapterCount > 0 ? `${chapterIndex + 1}/${chapterCount}` : '0/0'}
          </span>
          <span
            id="reader-chapter-position"
            className="mt-0.5 whitespace-nowrap text-[9px] font-medium uppercase tracking-[0.12em] text-base-content/45"
          >
            Chapter {chapterIndex + 1} / {chapterCount}
          </span>
        </div>

        {showChapterNav && (
          <button
            type="button"
            id="chapter-next-button"
            onClick={onNext}
            disabled={chapterCount === 0 || chapterIndex >= chapterCount - 1}
            aria-label="Next chapter"
            className="flex size-9 shrink-0 items-center justify-center rounded-full text-base-content/70 transition-colors hover:bg-base-200 hover:text-base-content disabled:cursor-not-allowed disabled:opacity-30"
          >
            <Icon name="hero-chevron-right" className="size-4" />
          </button>
        )}
      </div>

      <button
        type="button"
        id="reader-settings-button"
        onClick={onOpenSettings}
        aria-label="Reading settings"
        className="flex size-9 shrink-0 items-center justify-center rounded-full border border-base-300/70 bg-base-200/60 text-xs font-semibold text-base-content/80 transition-colors hover:bg-base-200 hover:text-base-content"
      >
        Aa
      </button>
    </header>
  );
}
