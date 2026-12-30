import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent } from '@testing-library/react';
import { renderApp } from '../../test/utils';
import { testStories } from '../../test/fixtures';
import type { Catalog, Story } from '../../lib/types';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
}

function makeEightStoryCatalog(): Catalog {
  const stories: Story[] = [];
  for (let i = 1; i <= 8; i += 1) {
    const copy: Story = JSON.parse(JSON.stringify(testStories[0]));
    copy.id = 10 + i;
    copy.slug = `story-${i}`;
    copy.titleEn = `Story ${i}`;
    copy.titleZh = `故事${i}`;
    copy.hskLevel = 1;
    copy.publishedAt = '2026-01-01T00:00:00Z';
    // Unique chapter/sentence ids so selecting/queueing remains valid.
    let sentenceId = (10 + i) * 100000 + 1;
    copy.chapters = copy.chapters.map((chapter, ci) => ({
      ...chapter,
      id: (10 + i) * 100 + ci + 1,
      sentences: chapter.sentences.map((sentence) => ({
        ...sentence,
        id: sentenceId++,
        chapterId: (10 + i) * 100 + ci + 1,
      })),
    }));
    stories.push(copy);
  }
  return { schemaVersion: 1, generatedAt: null, stories };
}

describe('CarModePage pagination', () => {
  it('paginates stories six per page and searches across pages', async () => {
    await renderApp({
      route: '/car-mode/stories',
      signedIn: false,
      catalog: makeEightStoryCatalog(),
    });

    expect(byId('car-story-page-label')).toHaveTextContent('Page 1 of 2');
    expect(byId('car-story-range')).toHaveTextContent('1-6 of 8');
    expect(byId('car-story-prev-page')).toBeDisabled();
    expect(byId('car-story-next-page')).toBeEnabled();
    expect(byId('car-story-option-11')).toBeInTheDocument();
    expect(document.getElementById('car-story-option-17')).toBeNull();

    fireEvent.click(byId('car-story-next-page'));
    expect(byId('car-story-page-label')).toHaveTextContent('Page 2 of 2');
    expect(byId('car-story-range')).toHaveTextContent('7-8 of 8');
    expect(byId('car-story-prev-page')).toBeEnabled();
    expect(byId('car-story-next-page')).toBeDisabled();
    expect(byId('car-story-option-17')).toBeInTheDocument();
    expect(document.getElementById('car-story-option-11')).toBeNull();

    const search = byId<HTMLInputElement>('car-story-search');
    fireEvent.change(search, { target: { value: 'Story 8' } });
    expect(byId('car-story-page-label')).toHaveTextContent('Page 1 of 1');
    expect(byId('car-story-option-18')).toBeInTheDocument();
    expect(document.getElementById('car-story-option-11')).toBeNull();

    fireEvent.click(byId('car-story-option-18'));
    expect(byId('car-continue-button')).toBeEnabled();
    expect(byId('car-selected-count')).toHaveTextContent('1 story selected');
    fireEvent.change(search, { target: { value: 'zzz-no-match' } });
    expect(byId('car-stories-search-empty')).toBeInTheDocument();
    fireEvent.click(byId('car-clear-story-search'));
    expect(byId('car-story-page-label')).toHaveTextContent('Page 1 of 2');
    expect(byId('car-story-option-11')).toBeInTheDocument();
    expect(byId('car-selected-count')).toHaveTextContent('1 story selected');
    fireEvent.click(byId('car-story-next-page'));
    expect(byId('car-story-option-18')).toHaveAttribute('aria-pressed', 'true');
  });
});
