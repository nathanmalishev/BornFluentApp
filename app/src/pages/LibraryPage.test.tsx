import { describe, expect, it, vi } from 'vitest';
import { fireEvent } from '@testing-library/react';
import {
  defaultApiMock,
  renderApp,
  screen,
  waitFor,
  type MockApiHandler,
} from '../test/utils';
import { testStories } from '../test/fixtures';
import type { CommunityStory, Story } from '../lib/types';

const byId = (id: string) => document.getElementById(id);

function communityEntry(
  id: number,
  authorUsername: string,
  titleEn: string,
  upvotes: number,
): CommunityStory {
  const story = JSON.parse(JSON.stringify(testStories[2])) as Story;
  story.id = id;
  story.slug = `community-${id}`;
  story.titleEn = titleEn;
  story.titleZh = `社区故事${id}`;
  story.source = 'custom';
  story.status = 'published';
  story.hskLevel = 2;
  story.publishedAt = '2026-01-03T00:00:00Z';
  return {
    story,
    author_username: authorUsername,
    word_list: [],
    upvotes_count: upvotes,
    upvoted: false,
    created_at: '2026-01-03T00:00:00Z',
  };
}

describe('LibraryPage', () => {
  it('renders the header, category tiles, shelves, story cards, and guest state', async () => {
    await renderApp({
      route: '/',
      signedIn: false,
      state: {
        storyProgress: {
          '1': {
            storyId: 1,
            chapterId: 101,
            sentenceId: 1,
            percentComplete: 40,
            completedAt: null,
            lastReadAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
          },
        },
      },
    });

    expect(byId('library-page')).toBeInTheDocument();
    expect(byId('library-header')).toBeInTheDocument();
    expect(screen.getByText('你好，reader')).toBeInTheDocument();
    expect(screen.getByText('读故事')).toBeInTheDocument();
    expect(byId('library-sign-in')).toHaveAttribute('href', '/users/log-in');
    expect(byId('library-account-link')).toBeNull();

    // Guests have no Continue section even if local progress exists.
    expect(byId('library-continue-section')).toBeNull();
    expect(byId('story-known-percent-1')).toBeNull();

    expect(byId('library-categories')).toBeInTheDocument();
    expect(byId('library-category-library')?.textContent).toContain('Library');
    expect(byId('library-category-library')?.textContent).toContain('3 stories');
    expect(byId('library-category-community')?.textContent).toContain('Community');
    expect(byId('library-category-mine')).toBeNull();
    expect(byId('filter-category-mine')).toBeNull();

    expect(byId('library-new-shelf')).toBeInTheDocument();
    expect(screen.getByText('New stories')).toBeInTheDocument();
    expect(byId('new-shelf-card-1')).toBeInTheDocument();
    expect(byId('library-community-shelf')).toBeNull();

    expect(byId('library-count')?.textContent).toBe('3 stories');
    expect(byId('story-card-1')).toBeInTheDocument();
    expect(byId('story-card-2')).toBeInTheDocument();
    expect(byId('story-card-3')).toBeInTheDocument();
    expect(byId('story-title-en-1')?.textContent).toBe('My First Day');
    expect(byId('story-title-zh-1')?.textContent).toBe('我的第一天');
    expect(byId('story-meta-1')?.textContent).toBe('2 chapters');
    expect(byId('story-meta-3')?.textContent).toBe('1 chapter');
    expect(byId('story-cover-1')).toHaveAttribute('src', '/covers/authored-hsk1-01.svg');

    expect(byId('library-car-mode-link')).toHaveAttribute('href', '/car-mode');
    expect(byId('library-more-link')).toHaveAttribute('href', '/more');
    expect(byId('library-more-link')).toHaveTextContent(/^More$/);
    expect(byId('library-custom-link')).toBeNull();
    expect(byId('library-community-link')).toBeNull();
    expect(byId('library-rules-link')).toBeNull();
    expect(byId('library-tone-guess-link')).toBeNull();
    expect(byId('library-cloze-link')).toBeNull();
    expect(byId('library-listening-game-link')).toBeNull();

    expect(byId('filter-hsk-1')).toBeInTheDocument();
    expect(byId('filter-hsk-2')).toBeInTheDocument();
    expect(byId('filter-hsk-3')).toBeNull();
    expect(byId('filter-category-all')).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows signed-in state with Continue hero/shelf, progress, and personal shortcuts', async () => {
    await renderApp({
      route: '/',
      signedIn: true,
      state: {
        storyProgress: {
          '1': {
            storyId: 1,
            chapterId: 102,
            sentenceId: 12001,
            percentComplete: 62,
            completedAt: null,
            lastReadAt: '2026-02-02T00:00:00Z',
            updatedAt: '2026-02-02T00:00:00Z',
          },
          '2': {
            storyId: 2,
            chapterId: 201,
            sentenceId: 21001,
            percentComplete: 20,
            completedAt: null,
            lastReadAt: '2026-02-01T00:00:00Z',
            updatedAt: '2026-02-01T00:00:00Z',
          },
        },
      },
    });

    expect(screen.getByText('你好，demo')).toBeInTheDocument();
    expect(byId('library-account-link')).toHaveAttribute('href', '/account');
    expect(byId('library-sign-in')).toBeNull();
    expect(byId('library-custom-link')).toHaveAttribute('href', '/custom');
    expect(byId('library-car-mode-link')).toHaveAttribute('href', '/car-mode');
    expect(byId('library-tone-guess-link')).toHaveAttribute('href', '/vocab/tone-guess');
    expect(byId('library-more-link')).toHaveAttribute('href', '/more');
    expect(byId('library-more-link')).toHaveTextContent(/^More$/);
    expect(byId('library-community-link')).toBeNull();
    expect(byId('library-rules-link')).toBeNull();
    expect(byId('library-cloze-link')).toBeNull();
    expect(byId('library-listening-game-link')).toBeNull();
    expect(byId('library-category-mine')).toBeInTheDocument();
    expect(byId('filter-category-mine')).toBeInTheDocument();

    expect(byId('library-continue-section')).toBeInTheDocument();
    expect(byId('continue-hero')).toBeInTheDocument();
    expect(byId('continue-hero-link-1')).toHaveAttribute('href', '/stories/1');
    expect(byId('continue-hero-resume-1')).toHaveAttribute('href', '/stories/1');
    expect(byId('continue-hero-progress-1')).toHaveAttribute('aria-valuenow', '62');
    expect(byId('continue-hero-meta-1')?.textContent).toBe('Chapter 2 of 2');
    expect(byId('continue-story-card-2')).toBeInTheDocument();
    expect(byId('continue-story-card-1')).toBeNull();
    expect(byId('continue-story-continue-2')).toBeInTheDocument();

    // Primary in-progress story is HSK 1, so the curated shelf follows it.
    expect(screen.getByText('New at HSK 1')).toBeInTheDocument();

    expect(byId('story-continue-1')).toBeInTheDocument();
    expect(byId('story-progress-1')).toHaveAttribute('aria-valuenow', '62');
    expect(byId('story-progress-1')?.querySelector('div')).toHaveStyle({ width: '62%' });
    expect(byId('story-meta-1')?.textContent).toBe('Chapter 2 of 2');
    expect(byId('story-progress-label-1')?.textContent).toBe('62%');
    expect(byId('story-known-percent-1')?.textContent).toContain('0% known');
    expect(byId('story-continue-3')).toBeNull();
  });

  it('filters cards by content search and shows a search summary', async () => {
    await renderApp({ route: '/', signedIn: false });

    const input = screen.getByPlaceholderText(
      'Search English, pinyin, or Chinese characters…',
    ) as HTMLInputElement;
    expect(byId('library-search-hint')).toBeInTheDocument();
    expect(byId('library-search-summary')).toBeNull();

    fireEvent.change(input, { target: { value: '猫' } });

    await waitFor(
      () => {
        expect(byId('library-search-summary')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
    expect(byId('library-search-summary')?.textContent).toContain('猫');
    expect(byId('library-search-summary')?.textContent).toContain(
      '1 story contains this word',
    );
    expect(byId('library-search-hint')).toBeNull();
    expect(byId('library-count')?.textContent).toBe('1 story');
    expect(byId('story-card-2')).toBeInTheDocument();
    expect(byId('story-card-1')).toBeNull();
    expect(byId('story-card-3')).toBeNull();
    expect(byId('story-match-count-2')?.textContent).toContain('1 match');
    expect(byId('story-match-snippet-2')?.textContent).toContain('我的朋友喜欢猫');
    expect(input.value).toBe('猫');

    fireEvent.click(byId('library-search-clear') as HTMLElement);
    await waitFor(
      () => {
        expect(byId('story-card-1')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
    expect(byId('library-count')?.textContent).toBe('3 stories');
    expect(byId('library-search-hint')).toBeInTheDocument();
    expect(byId('library-search-summary')).toBeNull();
  });

  it('filters by HSK level and category pills, including empty state and clear filters', async () => {
    await renderApp({ route: '/', signedIn: false });

    fireEvent.click(byId('filter-hsk-2') as HTMLElement);
    await waitFor(() => {
      expect(byId('story-card-3')).toBeInTheDocument();
    });
    expect(byId('story-card-1')).toBeNull();
    expect(byId('story-card-2')).toBeNull();
    expect(byId('filter-hsk-2')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('filter-hsk-all')).toHaveAttribute('aria-pressed', 'false');
    expect(byId('library-count')?.textContent).toBe('1 story');

    fireEvent.click(byId('filter-hsk-all') as HTMLElement);
    await waitFor(() => {
      expect(byId('story-card-1')).toBeInTheDocument();
    });
    expect(byId('library-count')?.textContent).toBe('3 stories');

    fireEvent.click(byId('filter-category-community') as HTMLElement);
    await waitFor(() => {
      expect(byId('library-empty')).toBeInTheDocument();
    });
    expect(byId('library-empty')?.textContent).toContain('No stories match these filters');
    expect(byId('filter-category-community')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('library-count')?.textContent).toBe('No stories');

    fireEvent.click(byId('library-clear-filter') as HTMLElement);
    await waitFor(() => {
      expect(byId('story-card-1')).toBeInTheDocument();
    });
    expect(byId('library-empty')).toBeNull();
    expect(byId('story-card-3')).toBeInTheDocument();
    expect(byId('filter-category-all')).toHaveAttribute('aria-pressed', 'true');
  });

  it('canonicalizes invalid URL params back to the default state', async () => {
    await renderApp({
      route: '/?level=99&category=bogus&page=0',
      signedIn: false,
    });

    expect(byId('story-card-1')).toBeInTheDocument();
    expect(byId('library-count')?.textContent).toBe('3 stories');
    expect(byId('filter-hsk-all')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('filter-category-all')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('library-load-more')).toBeNull();
  });

  it('renders community shelves and filters My stories by author and published custom requests', async () => {
    const mineByAuthor = communityEntry(9001, 'demo', 'My Own Tale', 5);
    const other = communityEntry(9002, 'someone_else', 'Another Tale', 2);
    const mineByRequest = communityEntry(9003, 'other_writer', 'Requested Tale', 1);

    const base = defaultApiMock({ signedIn: true });
    const api: MockApiHandler = (req) => {
      if (req.path === '/api/v1/community/stories' && req.method === 'GET') {
        return { stories: [mineByAuthor, other, mineByRequest], liked: [] };
      }
      if (req.path === '/api/v1/community/levels' && req.method === 'GET') {
        return { levels: [{ level: 2, count: 3 }] };
      }
      if (req.path === '/api/v1/custom/requests' && req.method === 'GET') {
        return {
          requests: [
            {
              id: 77,
              status: 'published',
              storyId: 9003,
              title: 'Requested Tale',
              kind: 'prompt',
              format: 'story',
              prompt: null,
              hskLevel: 2,
              maxStoryTokens: 90,
              creditsCharged: 90,
              vocabPreference: 'level',
              voice: null,
              wordList: [],
              error: null,
              createdAt: '2026-01-01T00:00:00Z',
              updatedAt: '2026-01-01T00:00:00Z',
            },
          ],
          credits: 150,
        };
      }
      return base(req);
    };

    await renderApp({ route: '/', signedIn: true, api });

    await waitFor(() => {
      expect(byId('community-shelf-card-9001')).toBeInTheDocument();
    });
    expect(byId('library-community-shelf')).toBeInTheDocument();
    expect(byId('library-category-community')?.textContent).toContain('3 stories');
    expect(byId('library-category-mine')?.textContent).toContain('2 stories');
    expect(byId('filter-category-mine')?.textContent).toContain('2');
    expect(byId('story-source-9001')?.textContent).toContain('Your story');
    expect(byId('story-source-9001')?.textContent).toContain('@demo');
    expect(byId('story-source-9001')?.textContent).toContain('★ 5');
    expect(byId('story-source-9002')?.textContent).toContain('Community');
    expect(byId('story-source-9002')?.textContent).toContain('@someone_else');
    expect(byId('story-card-9003')).toBeInTheDocument();
    expect(byId('story-card-1')).toBeInTheDocument();
    expect(byId('library-count')?.textContent).toBe('6 stories');

    fireEvent.click(byId('filter-category-mine') as HTMLElement);
    await waitFor(() => {
      expect(byId('story-card-9003')).toBeInTheDocument();
    });
    expect(byId('story-card-9001')).toBeInTheDocument();
    expect(byId('story-card-9002')).toBeNull();
    expect(byId('story-card-1')).toBeNull();
    expect(byId('library-count')?.textContent).toBe('2 stories');

    fireEvent.click(byId('filter-category-community') as HTMLElement);
    await waitFor(() => {
      expect(byId('story-card-9002')).toBeInTheDocument();
    });
    expect(byId('library-count')?.textContent).toBe('3 stories');
    expect(byId('story-card-9001')).toBeInTheDocument();
    expect(byId('story-card-9003')).toBeInTheDocument();
    expect(byId('story-card-1')).toBeNull();
  });

  it('loads more stories progressively and restores page 2 from the URL', async () => {
    const pagedCommunity = Array.from({ length: 13 }, (_, index) => {
      const id = 9101 + index;
      const entry = communityEntry(id, `author_${index}`, `Paged Community ${index + 1}`, 1);
      entry.story.publishedAt = `2026-01-${String(index + 1).padStart(2, '0')}T00:00:00Z`;
      return entry;
    });
    const base = defaultApiMock({ signedIn: false });
    const api: MockApiHandler = (req) => {
      if (req.path === '/api/v1/community/stories' && req.method === 'GET') {
        return { stories: pagedCommunity, liked: [] };
      }
      return base(req);
    };

    // 3 official fixture stories + 13 community stories = 16 (page size 12).
    await renderApp({ route: '/', signedIn: false, api });
    await waitFor(() => {
      expect(byId('library-count')?.textContent).toBe('16 stories');
    });

    expect(byId('story-card-9113')).toBeInTheDocument();
    expect(byId('story-card-9101')).toBeNull();
    const loadMore = byId('library-load-more');
    expect(loadMore).toBeInTheDocument();
    expect(loadMore?.getAttribute('href')).toContain('page=2');

    fireEvent.click(loadMore as HTMLElement);
    await waitFor(() => {
      expect(byId('story-card-9101')).toBeInTheDocument();
    });
    expect(document.querySelectorAll('#story-grid > div').length).toBe(16);
    expect(byId('library-load-more')).toBeNull();
    expect(byId('library-count')?.textContent).toBe('16 stories');
  });

  it('falls back gracefully when community endpoints fail offline', async () => {
    const base = defaultApiMock({ signedIn: false });
    const api: MockApiHandler = (req) => {
      if (
        req.path === '/api/v1/community/stories' ||
        req.path === '/api/v1/community/levels'
      ) {
        throw new Error('offline');
      }
      return base(req);
    };

    await renderApp({ route: '/', signedIn: false, api });

    expect(byId('story-card-1')).toBeInTheDocument();
    expect(byId('library-count')?.textContent).toBe('3 stories');
    expect(byId('library-community-shelf')).toBeNull();
    expect(byId('flash-error')).toBeNull();
  });

  it('restores search, level, and category state from the URL', async () => {
    await renderApp({
      route: '/?q=%E7%8C%AB&level=1&category=official',
      signedIn: false,
    });

    const input = screen.getByPlaceholderText(
      'Search English, pinyin, or Chinese characters…',
    ) as HTMLInputElement;
    expect(input.value).toBe('猫');
    expect(byId('library-search-summary')?.textContent).toContain('猫');
    expect(byId('filter-hsk-1')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('filter-category-official')).toHaveAttribute('aria-pressed', 'true');
    expect(byId('story-card-2')).toBeInTheDocument();
    expect(byId('story-card-3')).toBeNull();
    expect(byId('library-count')?.textContent).toBe('1 story');
  });

  it('filters from category tiles and New shelf See all, scrolling to Browse', async () => {
    const original = (Element.prototype as any).scrollIntoView;
    const scrollSpy = vi.fn();
    (Element.prototype as any).scrollIntoView = scrollSpy;
    try {
      await renderApp({ route: '/', signedIn: false });

      fireEvent.click(byId('library-category-library') as HTMLElement);
      await waitFor(() => {
        expect(byId('filter-category-official')).toHaveAttribute('aria-pressed', 'true');
      });
      expect(byId('library-category-library')).toHaveAttribute('aria-pressed', 'true');
      await waitFor(() => {
        expect(scrollSpy).toHaveBeenCalled();
      });

      scrollSpy.mockClear();
      fireEvent.click(byId('library-new-shelf-see-all') as HTMLElement);
      await waitFor(() => {
        expect(scrollSpy).toHaveBeenCalled();
      });
      expect(byId('filter-category-official')).toHaveAttribute('aria-pressed', 'true');
    } finally {
      if (original === undefined) {
        delete (Element.prototype as any).scrollIntoView;
      } else {
        (Element.prototype as any).scrollIntoView = original;
      }
    }
  });

  it('navigates to the reader when a story card is clicked', async () => {
    await renderApp({ route: '/', signedIn: false });

    const link = byId('story-link-1') as HTMLAnchorElement;
    expect(link).toHaveAttribute('href', '/stories/1');
    fireEvent.click(link);
    await waitFor(() => {
      expect(byId('reader-page')).toBeInTheDocument();
    });
    expect(document.title).toContain('My First Day');
  });
});

describe('LibraryPage streak / goal card', () => {
  it('hides the streak card for signed-out readers', async () => {
    await renderApp({ route: '/', signedIn: false });
    expect(document.getElementById('library-page')).toBeInTheDocument();
    expect(document.getElementById('streak-card')).toBeNull();
  });

  it('shows the streak card for signed-in readers with local activity', async () => {
    const today = new Date();
    const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    await renderApp({
      route: '/',
      signedIn: true,
      state: {
        activity: [
          {
            occurredAt: today.toISOString(),
            localDate: key,
            tzOffsetMin: -today.getTimezoneOffset(),
            type: 'word_reviewed',
            count: 2,
          },
        ],
      },
    });
    const card = document.getElementById('streak-card');
    expect(card).toBeInTheDocument();
    expect(document.getElementById('streak-count')).toHaveTextContent('1');
    expect(document.getElementById('daily-goal-progress')).toHaveTextContent('2 / 5 reviews');
    expect(card?.getAttribute('href')).toBe('/progress');
  });
});
