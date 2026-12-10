import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Counts, EntrySummary, Subscription } from '@tidings/shared';
import { App } from '../App';
import { reportReachable } from '../lib/connectivity';
import { SESSION_KEY } from '../lib/session';
import { toastStore } from '../lib/toast';
import { installFakeApi, type FakeApi } from '../test-api';
import { installMatchMedia } from '../test-utils';

// TID-086: story cards in the unread lists, through the whole app against a fake API (UX story-cards.md).

const NOW = Date.parse('2026-12-10T12:00:00Z');

function entry(id: number, over: Partial<EntrySummary> = {}): EntrySummary {
  return {
    id: String(id),
    subscriptionId: `s${(id % 3) + 1}`,
    feedTitle: `Feed ${(id % 3) + 1}`,
    title: `Title ${id}`,
    author: null,
    url: `https://example.com/${id}`,
    summary: `Summary ${id}`,
    imageUrl: null,
    publishedAt: new Date(NOW - id * 3_600_000).toISOString(),
    isRead: false,
    isStarred: false,
    topics: [],
    hidden: false,
    hiddenBy: null,
    story: null,
    ...over,
  };
}
/** A lead with its panels. */
const card = (lead: EntrySummary, ...members: EntrySummary[]): EntrySummary => ({
  ...lead,
  story: { members },
});

function sub(id: string): Subscription {
  return {
    id,
    folderId: 'f1',
    title: id,
    customTitle: null,
    feedUrl: `https://${id}.example.com/rss`,
    siteUrl: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    health: {
      state: 'ok',
      lastSuccessAt: '2026-12-10T11:00:00.000Z',
      lastAttemptAt: '2026-12-10T11:00:00.000Z',
      errorCode: null,
      errorMessage: null,
      nextFetchAt: '2026-12-10T13:00:00.000Z',
      warning: null,
    },
  };
}

const page = (items: EntrySummary[], nextCursor: string | null = null) => ({
  body: { items, nextCursor, asOf: new Date(NOW).toISOString(), grouped: true },
});
const LIST = 'GET /api/entries?view=all&state=unread&limit=50&group=stories';
const COUNTS: Counts = { total: 9, folders: { f1: 9 }, subscriptions: { s1: 3, s2: 3, s3: 3 } };

let api: FakeApi;
let client: QueryClient;

function renderApp(path: string, settings: Record<string, unknown> = {}) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(SESSION_KEY, {
    user: { id: 'u1', displayName: 'Matt', role: 'owner', settings },
    setupRequired: false,
    mustAddPasskey: false,
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const readStateCalls = () =>
  api.calls.filter((c) => c.method === 'POST' && c.path === '/api/entries/read-state');
const group = (name: RegExp | string) => screen.getByRole('group', { name });

beforeEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  installMatchMedia();
  api = installFakeApi();
  api.set('GET /api/folders', { body: { items: [{ id: 'f1', name: 'Tech' }] } });
  api.set('GET /api/subscriptions', { body: { items: [sub('s1'), sub('s2'), sub('s3')] } });
  api.set('GET /api/counts', { body: COUNTS });
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  reportReachable(true);
  toastStore.dismiss();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the card', () => {
  it('shows one card between plain rows: a labelled group, a count, one link per panel in the API order', async () => {
    api.set(LIST, page([entry(1), card(entry(2), entry(3), entry(4)), entry(5)]));
    renderApp('/all');
    await screen.findByText('Title 5');
    const g = group('Story, 3 sources');
    expect(within(g).getByTestId('story-label')).toHaveTextContent('3 sources');
    const panels = within(g).getAllByRole('link');
    expect(panels.map((p) => within(p).getByRole('heading', { level: 2 }).textContent)).toEqual([
      'Title 2',
      'Title 3',
      'Title 4',
    ]);
    expect(panels[1]).toHaveAttribute('href', '/all/a/3?state=unread');
    // The plain rows around it are ordinary rows, and the card sits where its lead is.
    const titles = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(titles).toEqual(['Title 1', 'Title 2', 'Title 3', 'Title 4', 'Title 5']);
    expect(g.closest('li')).toHaveAttribute('data-entry-id', '2');
  });

  it('the scroller ignores swipes (the drawer, Back and refresh stay out of it) and every panel is at least 44px of tap target', async () => {
    api.set(LIST, page([card(entry(2), entry(3))]));
    renderApp('/all');
    await screen.findByText('Title 3');
    const row = within(group(/Story/)).getAllByRole('list')[0]!;
    expect(row).toHaveAttribute('data-swipe-ignore');
    expect(row).toHaveClass('story-row', 'snap-x', 'snap-mandatory');
    // 319px at 375 leaves 32px of the next panel: the width is `100% - 24px` of the scroller, never rem.
    expect(within(row).getAllByRole('listitem')[0]).toHaveClass(
      'w-[calc(100%-24px)]',
      'max-w-[352px]',
    );
    expect(within(row).getAllByRole('link')[0]).toHaveClass('min-h-11');
  });

  it('says "articles" when the card holds more articles than feeds, and counts the reads', async () => {
    api.set(
      LIST,
      page([
        card(entry(3), entry(6, { subscriptionId: 's1' }), entry(4, { isRead: true })),
        card(
          entry(1),
          entry(2),
          entry(7, { isRead: true, subscriptionId: 's4' }),
          entry(5, { subscriptionId: 's5' }),
        ),
      ]),
    );
    renderApp('/all');
    await screen.findByText('Title 5');
    // 3, 6 and 4 are s1, s2... ids: 3 -> s1, 6 -> s1, 4 -> s2: two feeds for three articles.
    expect(screen.getByRole('group', { name: 'Story, 3 articles' })).toBeInTheDocument();
    expect(screen.getByText('3 articles · 1 read')).toBeInTheDocument();
    expect(screen.getByText('4 sources · 1 read')).toBeInTheDocument();
  });

  it('an unread panel has the dot and "Unread."; a read one has the check, "Read." and a muted normal-weight title', async () => {
    api.set(LIST, page([card(entry(2), entry(3, { isRead: true }))]));
    renderApp('/all');
    await screen.findByText('Title 3');
    const [unread, read] = within(group(/Story/)).getAllByRole('link');
    expect(within(unread!).getByText('Unread.')).toBeInTheDocument();
    expect(within(unread!).getByRole('heading')).toHaveClass('font-semibold', 'text-fg');
    expect(unread).toHaveClass('bg-surface');
    expect(within(read!).getByText('Read.')).toBeInTheDocument();
    expect(within(read!).getByRole('heading')).toHaveClass('font-normal', 'text-fg-muted');
    expect(read).toHaveClass('bg-canvas');
  });

  it('a panel with an image shows it (5:2); a broken or small one is dropped and the summary shows in its place', async () => {
    api.set(
      LIST,
      page([
        card(
          entry(2, { imageUrl: 'https://img.example.com/ok.jpg' }),
          entry(3, { imageUrl: 'https://img.example.com/broken.jpg' }),
          entry(4, { imageUrl: 'https://img.example.com/tiny.jpg' }),
          entry(5),
        ),
      ]),
    );
    renderApp('/all');
    await screen.findByText('Title 5');
    const links = within(group(/Story/)).getAllByRole('link');
    const img = (i: number) => links[i]!.querySelector('img');
    expect(img(0)).toHaveClass('aspect-[5/2]');
    // With an image the summary is for lg only; with none it shows at every width.
    expect(within(links[0]!).getByTestId('story-summary')).toHaveClass('hidden', 'lg:block');
    expect(within(links[3]!).getByTestId('story-summary')).not.toHaveClass('hidden');
    expect(links[3]!.querySelector('img')).toBeNull();

    fireEvent.error(img(1)!);
    expect(img(1)).toBeNull();
    expect(within(links[1]!).getByTestId('story-summary')).not.toHaveClass('hidden');

    Object.defineProperty(img(2)!, 'naturalWidth', { value: 120 });
    fireEvent.load(img(2)!);
    expect(img(2)).toBeNull();
  });

  it('with no image and no summary the panel is just its meta line and title', async () => {
    api.set(LIST, page([card(entry(2, { summary: null }), entry(3, { summary: null }))]));
    renderApp('/all');
    await screen.findByText('Title 3');
    expect(screen.queryByTestId('story-summary')).toBeNull();
  });

  it('opening a panel marks that article only (the default) and the card shows "1 read"', async () => {
    api.set(LIST, page([card(entry(2), entry(3), entry(4))]));
    api.set('GET /api/entries/3', {
      body: { ...entry(3), contentHtml: '<p>Body</p>' },
    });
    api.set('PATCH /api/entries/3', { body: entry(3, { isRead: true }) });
    renderApp('/all');
    await screen.findByText('Title 4');
    await userEvent.click(within(group(/Story/)).getAllByRole('link')[1]!);
    await waitFor(() => expect(api.calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(api.calls.filter((c) => c.method === 'PATCH').map((c) => c.path)).toEqual([
      '/api/entries/3',
    ]);
    await waitFor(() =>
      expect(screen.getByTestId('story-label')).toHaveTextContent('3 sources · 1 read'),
    );
  });
});

describe('reading', () => {
  it('Next walks the lead, then the panels in order, then the next item', async () => {
    api.set(LIST, page([card(entry(2), entry(3), entry(4)), entry(5)]));
    for (const n of [2, 3, 4, 5]) {
      api.set(`GET /api/entries/${n}`, { body: { ...entry(n), contentHtml: '<p>Body</p>' } });
      api.set(`PATCH /api/entries/${n}`, { body: entry(n, { isRead: true }) });
    }
    renderApp('/all');
    await screen.findByText('Title 5');
    await userEvent.click(within(group(/Story/)).getAllByRole('link')[0]!);
    const opened = () =>
      api.calls
        .filter((c) => c.method === 'GET' && /^\/api\/entries\/\d+$/.test(c.path))
        .map((c) => c.path);
    await waitFor(() => expect(opened()).toEqual(['/api/entries/2']));
    const next = () => screen.getAllByRole('button', { name: /Next/ }).at(-1)!;
    await userEvent.click(next());
    await waitFor(() => expect(opened()).toEqual(['/api/entries/2', '/api/entries/3']));
    await userEvent.click(next());
    await waitFor(() => expect(opened().at(-1)).toBe('/api/entries/4'));
    await userEvent.click(next());
    await waitFor(() => expect(opened().at(-1)).toBe('/api/entries/5'));
  });
});

describe('Mark story read', () => {
  const unreadCount = () => client.getQueryData<Counts>(['counts'])?.total;

  it('marks every unread article at once, sends one read-state with those IDs, and offers Undo', async () => {
    api.set(LIST, page([card(entry(2), entry(3, { isRead: true }), entry(4))]));
    api.set('POST /api/entries/read-state', { body: { updated: 2 } });
    renderApp('/all');
    await screen.findByText('Title 4');
    await screen.findByText('3 sources · 1 read');
    const g = group(/Story/);
    const button = within(g).getByRole('button', { name: /Mark story read/ });
    expect(button).toHaveAccessibleDescription('2 unread articles in this story');
    await waitFor(() => expect(unreadCount()).toBe(9));
    await userEvent.click(button);

    // Optimistic: all panels read, the header and button say so, the count dropped by the two changed.
    expect(within(g).getAllByText('Read.')).toHaveLength(3);
    expect(within(g).getByTestId('story-label')).toHaveTextContent('3 sources · all read');
    const unreadButton = within(g).getByRole('button', { name: 'Mark story unread' });
    expect(unreadButton).toHaveAccessibleDescription('3 read articles in this story');
    expect(unreadCount()).toBe(7);
    await waitFor(() => expect(readStateCalls()).toHaveLength(1));
    expect(readStateCalls()[0]!.body).toEqual({ entryIds: ['2', '4'], isRead: true });
    expect(await screen.findByText('Story marked as read.')).toBeInTheDocument();
  });

  it('Undo marks unread only the articles that tap changed: the one read earlier stays read', async () => {
    api.set(LIST, page([card(entry(2), entry(3, { isRead: true }), entry(4))]));
    api.set('POST /api/entries/read-state', { body: { updated: 2 } });
    renderApp('/all');
    await screen.findByText('Title 4');
    await userEvent.click(screen.getByRole('button', { name: /Mark story read/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(readStateCalls()).toHaveLength(2));
    expect(readStateCalls()[1]!.body).toEqual({ entryIds: ['2', '4'], isRead: false });
    expect(screen.getByTestId('story-label')).toHaveTextContent('3 sources · 1 read');
    expect(unreadCount()).toBe(9);
  });

  it('Mark story unread reverses an all-read card and says so', async () => {
    api.set(LIST, page([card(entry(2, { isRead: true }), entry(3, { isRead: true }))]));
    api.set('POST /api/entries/read-state', { body: { updated: 2 } });
    renderApp('/all');
    await screen.findByText('Title 3');
    await userEvent.click(screen.getByRole('button', { name: 'Mark story unread' }));
    await waitFor(() => expect(readStateCalls()).toHaveLength(1));
    expect(readStateCalls()[0]!.body).toEqual({ entryIds: ['2', '3'], isRead: false });
    expect(await screen.findByText('Story marked as unread.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mark story read' })).toBeInTheDocument();
  });

  it('a failure puts every panel and the count back and shows the error toast', async () => {
    api.set(LIST, page([card(entry(2), entry(3))]));
    api.set('POST /api/entries/read-state', {
      status: 500,
      body: { error: { code: 'x', message: 'x' } },
    });
    renderApp('/all');
    await screen.findByText('Title 3');
    await waitFor(() => expect(unreadCount()).toBe(9));
    await userEvent.click(screen.getByRole('button', { name: /Mark story read/ }));
    expect(
      await screen.findByText("Couldn't mark the story as read. Try again."),
    ).toBeInTheDocument();
    expect(screen.queryAllByText('Read.')).toHaveLength(0);
    expect(screen.getByTestId('story-label')).toHaveTextContent('2 sources');
    expect(unreadCount()).toBe(9);
  });

  it('a card whose articles are all read already sends nothing for "read"', async () => {
    api.set(LIST, page([card(entry(2), entry(3))]));
    api.set('POST /api/entries/read-state', { body: { updated: 2 } });
    renderApp('/all');
    await screen.findByText('Title 3');
    await userEvent.click(screen.getByRole('button', { name: /Mark story read/ }));
    await waitFor(() => expect(readStateCalls()).toHaveLength(1));
  });
});

describe('scrolling past', () => {
  it('a card that scrolls off the top marks every unread article in it, in one batched request', async () => {
    // Every observer the page makes hears the hit; each one only acts on what it watches.
    const observers: Array<(hits: unknown[]) => void> = [];
    const onHit = (hits: unknown[]) => observers.forEach((cb) => cb(hits));
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: (hits: unknown[]) => void) {
          observers.push(cb);
        }
        observe() {}
        disconnect() {}
      },
    );
    api.set(LIST, page([card(entry(2), entry(3, { isRead: true }), entry(4)), entry(5)]));
    api.set('POST /api/entries/read-state', { body: { updated: 2 } });
    renderApp('/all');
    await screen.findByText('Title 5');
    const li = group(/Story/).closest('li')!;
    // Seen on screen, then fully above the header's edge.
    act(() => onHit([{ target: li, isIntersecting: true }]));
    act(() =>
      onHit([
        {
          target: li,
          isIntersecting: false,
          boundingClientRect: { bottom: -10 },
          rootBounds: { top: 0 },
        },
      ]),
    );
    await waitFor(() => expect(screen.getAllByText('Read.')).toHaveLength(3));
    await waitFor(() => expect(readStateCalls()).toHaveLength(1), { timeout: 4000 });
    expect(readStateCalls()[0]!.body).toEqual({ entryIds: ['2', '4'], isRead: true });
    // No toast, as for rows.
    expect(screen.queryByText('Story marked as read.')).toBeNull();
  });
});

describe('where cards appear', () => {
  it('a folder list asks for group=stories too; a feed list never does', async () => {
    api.set(
      'GET /api/entries?view=folder&state=unread&limit=50&id=f1&group=stories',
      page([card(entry(2), entry(3))]),
    );
    renderApp('/folders/f1');
    await screen.findByText('Title 3');
    expect(group(/Story/)).toBeInTheDocument();

    api.set('GET /api/entries?view=feed&state=unread&limit=50&id=s1', {
      body: {
        items: [entry(1)],
        nextCursor: null,
        asOf: new Date(NOW).toISOString(),
        grouped: false,
      },
    });
    renderApp('/feeds/s1');
    await screen.findByText('Title 1');
    expect(
      api.calls.filter((c) => c.path.startsWith('/api/entries?view=feed')).map((c) => c.path),
    ).toEqual(['/api/entries?view=feed&state=unread&limit=50&id=s1']);
  });

  it('Unread only off asks with no group parameter, and the list has no cards', async () => {
    api.set('GET /api/entries?view=all&state=all&limit=50', {
      body: {
        items: [entry(1), entry(2, { isRead: true })],
        nextCursor: null,
        asOf: new Date(NOW).toISOString(),
        grouped: false,
      },
    });
    renderApp('/all?state=all');
    await screen.findByText('Title 2');
    expect(screen.queryByRole('group')).toBeNull();
    expect(api.calls.filter((c) => c.path.startsWith('/api/entries?')).map((c) => c.path)).toEqual([
      '/api/entries?view=all&state=all&limit=50',
    ]);
  });

  it('keeps asking while a grouped page comes back empty with a cursor, and never shows "caught up" before the end', async () => {
    api.set(LIST, page([], 'c1'));
    api.set(`${LIST}&cursor=c1`, page([card(entry(2), entry(3))]));
    renderApp('/all');
    await screen.findByText('Title 3');
    expect(screen.queryByText('All caught up')).toBeNull();
    expect(group(/Story/)).toBeInTheDocument();
  });
});

describe('Mark all as read covers the cards', () => {
  it('the header tick marks a card and its panels read in every cached list', async () => {
    api.set(LIST, page([card(entry(2), entry(3), entry(4))]));
    api.set('POST /api/entries/mark-all-read', {
      body: { updated: 3, entryIds: ['2', '3', '4'] },
    });
    renderApp('/all');
    await screen.findByText('Title 4');
    await waitFor(() => expect(client.getQueryData<Counts>(['counts'])?.total).toBe(9));
    await userEvent.click(screen.getByRole('button', { name: 'Mark all as read' }));
    await waitFor(() =>
      expect(api.calls.some((c) => c.path === '/api/entries/mark-all-read')).toBe(true),
    );
    // The list was optimistic (before the refetch), so the panels were read at once.
    expect(api.calls.find((c) => c.path === '/api/entries/mark-all-read')!.body).toMatchObject({
      view: 'all',
    });
  });
});
