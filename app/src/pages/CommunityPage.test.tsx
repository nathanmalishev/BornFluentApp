import { beforeEach, describe, expect, test } from 'vitest';
import { fireEvent, within } from '@testing-library/react';
import { renderApp, screen, waitFor, defaultApiMock } from '../test/utils';
import { testStories } from '../test/fixtures';
import type { CommunityStory } from '../lib/types';

function makeCommunityEntry(
  id: number,
  overrides: Partial<CommunityStory> & { story?: Partial<CommunityStory['story']> } = {},
): CommunityStory {
  const { story: storyOverrides, ...rest } = overrides;
  return {
    story: {
      ...testStories[0],
      id,
      titleEn: `Community Story ${id}`,
      titleZh: `社区故事 ${id}`,
      description: 'Made from a learner word list.',
      hskLevel: 1,
      ...storyOverrides,
    },
    author_username: 'story_maker',
    word_list: ['学校', '老师', '朋友', '猫', '狗', '书', '苹果'],
    upvotes_count: 2,
    upvoted: false,
    created_at: '2026-01-05T00:00:00Z',
    ...rest,
  };
}

function communityApi(opts: {
  signedIn: boolean;
  entries: CommunityStory[];
  levels?: { level: number; count: number }[];
}) {
  const base = defaultApiMock({ signedIn: opts.signedIn });
  const liked = new Map<number, boolean>();
  const counts = new Map<number, number>();
  for (const entry of opts.entries) {
    if (entry.upvoted) liked.set(entry.story.id, true);
    counts.set(entry.story.id, entry.upvotes_count);
  }
  return (req: Parameters<typeof base>[0]) => {
    if (req.path === '/api/v1/community/stories' && req.method === 'GET') {
      const stories = opts.entries.map((entry) => ({
        ...entry,
        upvoted: opts.signedIn ? Boolean(liked.get(entry.story.id)) : false,
        upvotes_count: counts.get(entry.story.id) ?? entry.upvotes_count,
      }));
      return {
        stories,
        liked: opts.signedIn ? stories.filter((entry) => liked.get(entry.story.id)) : [],
      };
    }
    if (req.path === '/api/v1/community/levels' && req.method === 'GET') {
      return {
        levels: opts.levels ?? [
          { level: 1, count: 1 },
          { level: 2, count: 1 },
        ],
      };
    }
    const upvoteMatch = /^\/api\/v1\/community\/stories\/(\d+)\/upvote$/.exec(req.path);
    if (upvoteMatch && req.method === 'POST') {
      const id = Number(upvoteMatch[1]);
      const was = Boolean(liked.get(id));
      const nextCount = (counts.get(id) ?? 0) + (was ? -1 : 1);
      counts.set(id, nextCount);
      if (was) liked.delete(id);
      else liked.set(id, true);
      return { upvoted: !was, upvotes_count: nextCount };
    }
    return base(req);
  };
}

beforeEach(() => {
  sessionStorage.clear();
});

describe('CommunityPage', () => {
  test('renders community stories with author, chips, counts and liked section', async () => {
    const entries = [
      makeCommunityEntry(9001, {
        story: { titleEn: 'A Community Story', titleZh: '社区故事', description: 'Made from a learner word list.' },
      }),
      makeCommunityEntry(9002, {
        story: {
          ...testStories[1],
          id: 9002,
          titleEn: 'Level Two Story',
          titleZh: '二级故事',
          hskLevel: 2,
        },
        author_username: 'learner_active',
        word_list: ['学校'],
        upvotes_count: 1,
      }),
    ];
    const { container } = await renderApp({
      route: '/community',
      signedIn: true,
      api: communityApi({ signedIn: true, entries }),
    });

    await waitFor(() => expect(screen.getByText('A Community Story')).toBeInTheDocument());
    expect(screen.getByText('Community stories')).toBeInTheDocument();
    expect(container.querySelector('#community-brand')).toHaveAttribute('href', '/');
    expect(container.querySelector('#community-create-link')).toHaveAttribute('href', '/custom');
    expect(container.querySelector('#community-count')).toHaveTextContent('2 community stories');
    expect(container.querySelector('#community-filter-hsk-1')).toBeInTheDocument();
    expect(container.querySelector('#community-filter-hsk-2')).toBeInTheDocument();

    const card = container.querySelector('#community-story-9001') as HTMLElement;
    expect(card).toBeInTheDocument();
    expect(within(card).getByText('by story_maker')).toBeInTheDocument();
    expect(within(card).getByText('HSK 1')).toBeInTheDocument();
    expect(within(card).getByText('社区故事')).toBeInTheDocument();
    expect(within(card).getByText('Made from a learner word list.')).toBeInTheDocument();
    expect(within(card).getByText('2 chapters')).toBeInTheDocument();
    expect(within(card).getByText('+1')).toBeInTheDocument();
    expect(within(card).getByText('学校')).toBeInTheDocument();
    expect(container.querySelector('#community-story-link-9001')).toHaveAttribute(
      'href',
      '/stories/9001',
    );
    expect(container.querySelector('#community-story-cover-link-9001')).toHaveAttribute(
      'href',
      '/stories/9001',
    );

    expect(container.querySelector('#community-liked-section')).toBeInTheDocument();
    expect(container.querySelector('#community-liked-count')).toHaveTextContent('No liked stories');
    expect(container.querySelector('#community-liked-empty')).toBeInTheDocument();

    // Tapping a card stores the fetched story payload before navigating.
    fireEvent.click(container.querySelector('#community-story-link-9001')!);
    const stored = JSON.parse(sessionStorage.getItem('bf:external-story:9001') || 'null');
    expect(stored).toMatchObject({ id: 9001, titleEn: 'A Community Story' });
  });

  test('filters stories and liked stories by HSK level', async () => {
    const entries = [
      makeCommunityEntry(9001, { story: { hskLevel: 1, titleEn: 'Liked One' }, upvoted: true }),
      makeCommunityEntry(9002, {
        story: { ...testStories[1], id: 9002, hskLevel: 2, titleEn: 'Liked Two' },
        upvoted: true,
        word_list: ['学校'],
      }),
    ];
    const { container } = await renderApp({
      route: '/community',
      signedIn: true,
      api: communityApi({ signedIn: true, entries }),
    });

    await waitFor(() => expect(container.querySelector('#community-story-9001')).toBeInTheDocument());
    expect(container.querySelector('#community-liked-story-9001')).toBeInTheDocument();
    expect(container.querySelector('#community-liked-story-9002')).toBeInTheDocument();
    expect(container.querySelector('#community-liked-count')).toHaveTextContent('2 liked stories');

    fireEvent.click(container.querySelector('#community-filter-hsk-1')!);
    expect(container.querySelector('#community-filter-hsk-1')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(container.querySelector('#community-story-9001')).toBeInTheDocument();
    expect(container.querySelector('#community-story-9002')).not.toBeInTheDocument();
    expect(container.querySelector('#community-liked-story-9001')).toBeInTheDocument();
    expect(container.querySelector('#community-liked-story-9002')).not.toBeInTheDocument();
    expect(container.querySelector('#community-liked-count')).toHaveTextContent('1 liked story');
    expect(container.querySelector('#community-count')).toHaveTextContent('1 community story');

    fireEvent.click(container.querySelector('#community-filter-hsk-2')!);
    expect(container.querySelector('#community-story-9001')).not.toBeInTheDocument();
    expect(container.querySelector('#community-story-9002')).toBeInTheDocument();

    fireEvent.click(container.querySelector('#community-filter-hsk-all')!);
    expect(container.querySelector('#community-story-9001')).toBeInTheDocument();
    expect(container.querySelector('#community-story-9002')).toBeInTheDocument();
  });

  test('signed-in learner can upvote, updates counts in place, and liked list updates', async () => {
    const entries = [makeCommunityEntry(9001, { upvotes_count: 2 })];
    const { container } = await renderApp({
      route: '/community',
      signedIn: true,
      api: communityApi({ signedIn: true, entries }),
    });

    await waitFor(() => expect(container.querySelector('#community-upvote-9001')).toBeInTheDocument());
    expect(container.querySelector('#community-upvote-9001')).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(container.querySelector('#community-upvote-count-9001')).toHaveTextContent('2');

    fireEvent.click(container.querySelector('#community-upvote-9001')!);
    await waitFor(() =>
      expect(container.querySelector('#community-upvote-count-9001')).toHaveTextContent('3'),
    );
    expect(container.querySelector('#community-upvote-9001')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(container.querySelector('#community-liked-story-9001')).toBeInTheDocument();
    expect(container.querySelector('#community-liked-count')).toHaveTextContent('1 liked story');
    expect(container.querySelector('#community-liked-empty')).not.toBeInTheDocument();
    expect(container.querySelector('#community-liked-upvote-9001')).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    fireEvent.click(container.querySelector('#community-liked-upvote-9001')!);
    await waitFor(() =>
      expect(container.querySelector('#community-liked-story-9001')).not.toBeInTheDocument(),
    );
    expect(container.querySelector('#community-upvote-count-9001')).toHaveTextContent('2');
    expect(container.querySelector('#community-upvote-9001')).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(container.querySelector('#community-liked-empty')).toBeInTheDocument();
  });

  test('upvote updates optimistically and rolls back when the request fails', async () => {
    const entries = [makeCommunityEntry(9001, { upvotes_count: 2 })];
    const base = communityApi({ signedIn: true, entries });
    const failingApi = (req: Parameters<typeof base>[0]) => {
      if (/\/api\/v1\/community\/stories\/\d+\/upvote$/.test(req.path)) {
        return { __status: 500, body: { error: { code: 'error', message: 'nope' } } };
      }
      return base(req);
    };
    const { container } = await renderApp({
      route: '/community',
      signedIn: true,
      api: failingApi,
    });

    await waitFor(() => expect(container.querySelector('#community-upvote-9001')).toBeInTheDocument());
    fireEvent.click(container.querySelector('#community-upvote-9001')!);

    // Immediate optimistic state before the request resolves.
    expect(container.querySelector('#community-upvote-count-9001')).toHaveTextContent('3');
    expect(container.querySelector('#community-upvote-9001')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(container.querySelector('#community-liked-story-9001')).toBeInTheDocument();

    await waitFor(() =>
      expect(screen.getByText('Could not update that upvote.')).toBeInTheDocument(),
    );
    expect(container.querySelector('#community-upvote-count-9001')).toHaveTextContent('2');
    expect(container.querySelector('#community-upvote-9001')).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(container.querySelector('#community-liked-story-9001')).not.toBeInTheDocument();
  });

  test('signed-in learner can report a story and cancel/close the report panel', async () => {
    const entries = [makeCommunityEntry(9001, { author_username: 'story_maker' })];
    const base = communityApi({ signedIn: true, entries });
    const requests: Array<{ path: string; body: any }> = [];
    const api = (req: Parameters<typeof base>[0]) => {
      if (req.path === '/api/v1/community/stories/9001/report' && req.method === 'POST') {
        requests.push({ path: req.path, body: req.body });
        return { __status: 201, body: { reported: true } };
      }
      return base(req);
    };
    const { container } = await renderApp({ route: '/community', signedIn: true, api });
    await waitFor(() => expect(container.querySelector('#community-story-report-9001')).toBeInTheDocument());

    fireEvent.click(container.querySelector('#community-story-report-9001')!);
    expect(container.querySelector('#community-report-panel')).toBeInTheDocument();
    expect(container.querySelector('#community-story-link-9001')).toHaveAttribute('href', '/stories/9001');

    fireEvent.change(container.querySelector('#community-report-reason')!, {
      target: { value: 'harmful' },
    });
    fireEvent.change(container.querySelector('#community-report-details')!, {
      target: { value: 'Contains unsafe advice' },
    });
    fireEvent.click(container.querySelector('#community-report-submit')!);
    await waitFor(() =>
      expect(screen.getByText('Thanks — this story has been reported.')).toBeInTheDocument(),
    );
    expect(requests).toHaveLength(1);
    expect(requests[0].body).toMatchObject({
      reason: 'harmful',
      details: 'Contains unsafe advice',
    });
    expect(container.querySelector('#community-report-panel')).not.toBeInTheDocument();

    fireEvent.click(container.querySelector('#community-story-report-9001')!);
    fireEvent.click(container.querySelector('#community-report-cancel')!);
    expect(container.querySelector('#community-report-panel')).not.toBeInTheDocument();
  });

  test('signed-in learner can block an author and hide their stories', async () => {
    const entries = [
      makeCommunityEntry(9001, { author_username: 'story_maker' }),
      makeCommunityEntry(9002, {
        story: { ...testStories[1], id: 9002, titleEn: 'Other Author Story' },
        author_username: 'learner_active',
      }),
    ];
    const base = communityApi({ signedIn: true, entries });
    const blocked: string[] = [];
    const api = (req: Parameters<typeof base>[0]) => {
      if (req.path === '/api/v1/community/users/story_maker/block' && req.method === 'POST') {
        blocked.push('story_maker');
        return { blocked: true, username: 'story_maker' };
      }
      return base(req);
    };
    const { container } = await renderApp({ route: '/community', signedIn: true, api });
    await waitFor(() => expect(container.querySelector('#community-story-block-9001')).toBeInTheDocument());

    fireEvent.click(container.querySelector('#community-story-block-9001')!);
    await waitFor(() => expect(container.querySelector('#community-story-9001')).not.toBeInTheDocument());
    expect(blocked).toEqual(['story_maker']);
    expect(container.querySelector('#community-story-9002')).toBeInTheDocument();
    expect(screen.getByText('Blocked @story_maker. Their stories are hidden.')).toBeInTheDocument();
  });

  test('guests are prompted to sign in before reporting or blocking', async () => {
    const entries = [makeCommunityEntry(9001)];
    const { container } = await renderApp({
      route: '/community',
      signedIn: false,
      api: communityApi({ signedIn: false, entries }),
    });
    await waitFor(() => expect(container.querySelector('#community-story-report-9001')).toBeInTheDocument());
    fireEvent.click(container.querySelector('#community-story-report-9001')!);
    await waitFor(() =>
      expect(screen.getByText('Sign in to report community stories.')).toBeInTheDocument(),
    );
    expect(container.querySelector('#community-report-panel')).not.toBeInTheDocument();

    fireEvent.click(container.querySelector('#community-story-block-9001')!);
    await waitFor(() =>
      expect(screen.getByText('Sign in to block authors in community stories.')).toBeInTheDocument(),
    );
  });

  test('guests can see counts but upvoting flashes a sign-in error', async () => {
    const entries = [makeCommunityEntry(9001, { upvotes_count: 0 })];
    const { container } = await renderApp({
      route: '/community',
      signedIn: false,
      api: communityApi({ signedIn: false, entries }),
    });

    await waitFor(() => expect(container.querySelector('#community-upvote-9001')).toBeInTheDocument());
    expect(container.querySelector('#community-liked-section')).not.toBeInTheDocument();
    expect(container.querySelector('#community-upvote-count-9001')).toHaveTextContent('0');

    fireEvent.click(container.querySelector('#community-upvote-9001')!);
    await waitFor(() =>
      expect(screen.getByText('Sign in to upvote community stories.')).toBeInTheDocument(),
    );
    expect(container.querySelector('#flash-error')).toBeInTheDocument();
    expect(container.querySelector('#community-upvote-count-9001')).toHaveTextContent('0');
  });

  test('shows empty state when there are no community stories', async () => {
    const { container } = await renderApp({
      route: '/community',
      signedIn: true,
      api: communityApi({ signedIn: true, entries: [] }),
    });

    await waitFor(() => expect(container.querySelector('#community-empty')).toBeInTheDocument());
    expect(container.querySelector('#community-count')).toHaveTextContent('No community stories');
    expect(screen.getByText('No community stories yet')).toBeInTheDocument();
    expect(container.querySelector('#community-empty-create-link')).toHaveAttribute('href', '/custom');
    expect(container.querySelector('#community-liked-empty')).toBeInTheDocument();
  });

  test('shows delete only on the signed-in user\'s own stories and deletes after confirmation', async () => {
    const entries = [
      makeCommunityEntry(9001, {
        author_username: 'demo',
        story: { titleEn: 'My Own Story', titleZh: '我的故事' },
        upvoted: true,
      }),
      makeCommunityEntry(9002, {
        story: { ...testStories[1], id: 9002, titleEn: 'Someone Else Story' },
        author_username: 'story_maker',
      }),
    ];
    const base = communityApi({ signedIn: true, entries });
    const deletedIds: number[] = [];
    const api = (req: Parameters<typeof base>[0]) => {
      const match = /^\/api\/v1\/community\/stories\/(\d+)$/.exec(req.path);
      if (match && req.method === 'DELETE') {
        const id = Number(match[1]);
        deletedIds.push(id);
        return { deleted: true, story_id: id };
      }
      return base(req);
    };
    const { container } = await renderApp({
      route: '/community',
      signedIn: true,
      api,
    });

    await waitFor(() => expect(container.querySelector('#community-story-9001')).toBeInTheDocument());
    expect(container.querySelector('#community-story-delete-9001')).toBeInTheDocument();
    expect(container.querySelector('#community-story-delete-9002')).toBeNull();
    expect(container.querySelector('#community-liked-story-delete-9001')).toBeInTheDocument();
    expect(container.querySelector('#community-liked-story-delete-9002')).toBeNull();

    fireEvent.click(container.querySelector('#community-story-delete-9001')!);
    expect(container.querySelector('#community-delete-panel')).toBeInTheDocument();
    expect(container.querySelector('#community-delete-panel')).toHaveTextContent('My Own Story');
    expect(container.querySelector('#community-story-9001')).toBeInTheDocument();

    fireEvent.click(container.querySelector('#community-delete-cancel')!);
    expect(container.querySelector('#community-delete-panel')).not.toBeInTheDocument();
    expect(container.querySelector('#community-story-9001')).toBeInTheDocument();

    fireEvent.click(container.querySelector('#community-liked-story-delete-9001')!);
    fireEvent.click(container.querySelector('#community-delete-confirm')!);
    await waitFor(() => expect(deletedIds).toEqual([9001]));
    await waitFor(() => expect(container.querySelector('#community-story-9001')).not.toBeInTheDocument());
    expect(container.querySelector('#community-liked-story-9001')).not.toBeInTheDocument();
    expect(container.querySelector('#community-liked-empty')).toBeInTheDocument();
    expect(container.querySelector('#community-count')).toHaveTextContent('1 community story');
    expect(container.querySelector('#community-delete-panel')).not.toBeInTheDocument();
    expect(screen.getByText('Deleted “My Own Story”.')).toBeInTheDocument();
    expect(container.querySelector('#community-story-9002')).toBeInTheDocument();
  });

  test('keeps the story and reports an error when deletion fails', async () => {
    const entries = [makeCommunityEntry(9001, { author_username: 'demo' })];
    const base = communityApi({ signedIn: true, entries });
    const api = (req: Parameters<typeof base>[0]) => {
      if (req.path === '/api/v1/community/stories/9001' && req.method === 'DELETE') {
        return {
          __status: 500,
          body: { error: { code: 'server_error', message: 'Server down' } },
        };
      }
      return base(req);
    };
    const { container } = await renderApp({
      route: '/community',
      signedIn: true,
      api,
    });

    await waitFor(() => expect(container.querySelector('#community-story-delete-9001')).toBeInTheDocument());
    fireEvent.click(container.querySelector('#community-story-delete-9001')!);
    fireEvent.click(container.querySelector('#community-delete-confirm')!);
    await waitFor(() =>
      expect(screen.getByText('Could not delete that story.')).toBeInTheDocument(),
    );
    expect(container.querySelector('#community-story-9001')).toBeInTheDocument();
    expect(container.querySelector('#community-delete-panel')).toBeInTheDocument();
  });

  test('shows an error state and retries loading', async () => {
    let fail = true;
    const entries = [makeCommunityEntry(9001, { story: { titleEn: 'Recovered Story' } })];
    const baseMock = communityApi({ signedIn: true, entries });
    const api = (req: Parameters<typeof baseMock>[0]) => {
      if (req.path === '/api/v1/community/stories' && req.method === 'GET' && fail) {
        return {
          __status: 500,
          body: { error: { code: 'server_error', message: 'Server down' } },
        };
      }
      return baseMock(req);
    };
    const { container } = await renderApp({
      route: '/community',
      signedIn: true,
      api,
    });

    await waitFor(() => expect(container.querySelector('#community-error')).toBeInTheDocument());
    expect(container.querySelector('#community-error')).toHaveTextContent(
      'Could not load community stories.',
    );
    expect(container.querySelector('#community-empty')).not.toBeInTheDocument();

    fail = false;
    fireEvent.click(container.querySelector('#community-retry')!);
    await waitFor(() => expect(screen.getByText('Recovered Story')).toBeInTheDocument());
    expect(container.querySelector('#community-error')).not.toBeInTheDocument();
  });
});
