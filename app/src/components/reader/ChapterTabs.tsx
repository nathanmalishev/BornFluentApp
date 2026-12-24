import { useCallback, useEffect, useRef, type MouseEvent } from 'react';
import type { Chapter } from '../../lib/types';
import { chapterLabel } from './readerModel';

export interface ChapterTabsProps {
  chapters: Chapter[];
  chapterIndex: number;
  onSelect: (chapterId: number) => void;
}

/** Port of `ReaderComponents.chapter_tabs/1` + `.ChapterTabs` hook. */
export function ChapterTabs({ chapters, chapterIndex, onSelect }: ChapterTabsProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scrollTab = useCallback((tab: HTMLElement | null) => {
    const container = containerRef.current;
    if (!container || !tab) return;
    const containerRect = container.getBoundingClientRect();
    const tabRect = tab.getBoundingClientRect();
    const delta = tabRect.left - containerRect.left - (containerRect.width - tabRect.width) / 2;
    if (Math.abs(delta) < 2) return;

    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const target = Math.max(0, container.scrollLeft + delta);
    if (typeof container.scrollTo === 'function') {
      container.scrollTo({ left: target, behavior: reduced ? 'auto' : 'smooth' });
    } else {
      container.scrollLeft = target;
    }
  }, []);

  const scrollActiveTab = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const active = container.querySelector<HTMLElement>('[aria-selected="true"]');
    scrollTab(active);
  }, [scrollTab]);

  useEffect(() => {
    scrollActiveTab();
  }, [chapterIndex, scrollActiveTab]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleClick = (chapter: Chapter, index: number, event: MouseEvent<HTMLButtonElement>) => {
    const tab = (event.target as HTMLElement | null)?.closest<HTMLElement>('[role="tab"]') ?? event.currentTarget;
    scrollTab(tab);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      scrollActiveTab();
    }, 120);
    onSelect(chapter.id);
    // Keep index referenced for parity with the tab markup.
    void index;
  };

  return (
    <div
      ref={containerRef}
      id="chapter-tabs"
      role="tablist"
      aria-label="Chapters"
      className="flex touch-pan-x snap-x gap-1.5 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {chapters.map((chapter, index) => {
        const active = index === chapterIndex;
        return (
          <button
            key={chapter.id}
            type="button"
            id={`chapter-tab-${chapter.id}`}
            role="tab"
            onClick={(event) => handleClick(chapter, index, event)}
            aria-selected={active ? 'true' : 'false'}
            aria-current={active ? 'page' : undefined}
            className={[
              'flex min-h-8 shrink-0 snap-start items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-all duration-200',
              active
                ? 'border-primary/50 bg-primary/15 text-primary shadow-sm'
                : 'border-base-300/70 bg-base-200/40 text-base-content/65 hover:border-base-300 hover:bg-base-200 hover:text-base-content',
            ].join(' ')}
          >
            <span className="tabular-nums opacity-60">{index + 1}</span>
            <span>{chapterLabel(chapter, index)}</span>
          </button>
        );
      })}
    </div>
  );
}
