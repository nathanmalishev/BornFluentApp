import { describe, expect, it } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderApp, defaultApiMock } from '../test/utils';
import { testStories } from '../test/fixtures';
import type { CommunityStory, Story } from '../lib/types';

const externalStory: Story = {
  ...testStories[0],
  id: 9001,
  slug: 'community-9001',
  titleZh: '社区故事',
  titleEn: 'Community Resume Story',
  source: 'custom',
  status: 'published',
  chapters: testStories[0].chapters.map((chapter, ci) => ({
    ...chapter,
    id: 900101 + ci,
    sentences: chapter.sentences.map((sentence, si) => ({
      ...sentence,
      id: 900101001 + ci * 1000 + si,
    })),
  })),
};

const communityEntry: CommunityStory = {
  story: externalStory,
  author_username: 'demo_writer',
  word_list: ['我', '是'],
  upvotes_count: 1,
  upvoted: false,
  created_at: '2026-01-04T10:00:00Z',
};

function makeApi(includeStory: boolean) {
  const base = defaultApiMock({ signedIn: true });
  return (req: Parameters<typeof base>[0]) => {
    if (req.path === '/api/v1/community/stories' && req.method === 'GET') {
      return { stories: includeStory ? [communityEntry] : [], liked: [] };
    }
    if (req.path === '/api/v1/community/levels' && req.method === 'GET') {
      return { levels: includeStory ? [{ level: 1, count: 1 }] : [] };
    }
    return base(req);
  };
}

describe('external/community story navigation', () => {
  it('loads a community story by direct route via the API when no payload is cached', async () => {
    const { container } = await renderApp({ route: '/stories/9001', signedIn: true, api: makeApi(true) });
    await waitFor(() => expect(container.querySelector('#reader-page')).toBeInTheDocument());
    expect(screen.getByText('第一章')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '你好' })).toBeInTheDocument();
    expect(screen.queryByText('Story not found.')).toBeNull();
  });

  it('Resume from the Library continue hero opens a community story without "Story not found"', async () => {
    await renderApp({
      route: '/',
      signedIn: true,
      api: makeApi(true),
      state: {
        storyProgress: {
          '9001': {
            storyId: 9001,
            chapterId: 900101,
            sentenceId: 900101001,
            percentComplete: 40,
            completedAt: null,
            lastReadAt: '2026-01-02T00:00:00Z',
            updatedAt: '2026-01-02T00:00:00Z',
          },
        },
      },
    });
    const resume = await waitFor(() => {
      const el = document.getElementById('continue-hero-resume-9001');
      if (!el) throw new Error('resume link not rendered yet');
      return el;
    });
    fireEvent.click(resume);
    await waitFor(() => expect(document.querySelector('#reader-page')).toBeInTheDocument());
    await waitFor(() => expect(screen.getByText('第一章')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: '你好' })).toBeInTheDocument();
    expect(screen.queryByText('Story not found.')).toBeNull();
  });

  it('lets a signed-in reader report a community story from the reader', async () => {
    const base = makeApi(true);
    const reports: any[] = [];
    const api = (req: Parameters<typeof base>[0]) => {
      if (req.path === '/api/v1/community/stories/9001/report' && req.method === 'POST') {
        reports.push(req.body);
        return { __status: 201, body: { reported: true } };
      }
      return base(req);
    };
    await renderApp({ route: '/stories/9001', signedIn: true, api });
    await waitFor(() => expect(document.getElementById('reader-page')).toBeInTheDocument());
    fireEvent.click(document.getElementById('reader-report-button')!);
    expect(document.getElementById('reader-report-panel')).toBeInTheDocument();
    fireEvent.change(document.getElementById('reader-report-reason')!, {
      target: { value: 'spam' },
    });
    fireEvent.change(document.getElementById('reader-report-details')!, {
      target: { value: 'Duplicate spam story' },
    });
    fireEvent.click(document.getElementById('reader-report-submit')!);
    await waitFor(() =>
      expect(screen.getByText('Thanks — this story has been reported.')).toBeInTheDocument(),
    );
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ reason: 'spam', details: 'Duplicate spam story' });
    expect(document.getElementById('reader-report-panel')).not.toBeInTheDocument();
  });

  it('redirects with "Story not found" when an unknown external id is not returned by the API', async () => {
    const { container } = await renderApp({ route: '/stories/777777', signedIn: true, api: makeApi(false) });
    await waitFor(() => expect(screen.getByText('Story not found.')).toBeInTheDocument());
    await waitFor(() => expect(container.querySelector('#library-page')).toBeInTheDocument());
  });
});
