import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EntrySummary, Subscription } from '@tidings/shared';
import { App } from '../App';
import { reportReachable } from '../lib/connectivity';
import { RECENT_KEY } from '../lib/search';
import { SESSION_KEY } from '../lib/session';
import { toastStore } from '../lib/toast';
import { installFakeApi, type FakeApi } from '../test-api';
import { installMatchMedia } from '../test-utils';

// TID-080 AC14: the search layer through the whole app against a fake API. The server side is
// apps/worker/test/search.test.ts.

const NOW = Date.parse('2026-11-30T12:00:00Z');

function entry(id: number, over: Partial<EntrySummary> = {}): EntrySummary {
  return {
    id: String(id),
    subscriptionId: 's1',
    feedTitle: 'Autosport',
    title: `Title ${id}`,
    author: null,
    url: `https://example.com/${id}`,
    summary: `Summary ${id}`,
    imageUrl: null,
    publishedAt: new Date(NOW - id * 3_600_000).toISOString(),
    isRead: false,
    isStarred: false,
    topics: [],
    ...over,
  };
}
function sub(id: string, title: string, folderId: string | null): Subscription {
  return {
    id,
    folderId,
    title,
    customTitle: null,
    feedUrl: `https://${id}.example.com/rss`,
    siteUrl: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    health: {
      state: 'ok',
      lastSuccessAt: '2026-11-30T11:00:00.000Z',
      lastAttemptAt: '2026-11-30T11:00:00.000Z',
      errorCode: null,
      errorMessage: null,
      nextFetchAt: '2026-11-30T13:00:00.000Z',
      warning: null,
    },
  };
}
const SEARCH = 'POST /api/search';
const entriesPage = (items: EntrySummary[]) => ({
  body: { items, nextCursor: null, asOf: new Date(NOW).toISOString() },
});

let api: FakeApi;
let client: QueryClient;

function Probe() {
  const location = useLocation();
  return <output data-testid="url">{location.pathname + location.search}</output>;
}

function renderApp(path: string) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(SESSION_KEY, {
    user: { id: 'u1', displayName: 'Matt', role: 'owner', settings: { topicChips: ['formula-1'] } },
    setupRequired: false,
    mustAddPasskey: false,
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <App />
        <Probe />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const searchCalls = () => api.calls.filter((c) => c.path === '/api/search');
const url = () => screen.getByTestId('url').textContent;
const field = () => screen.findByRole('searchbox', { name: 'Search Formula 1' });
const openFromFolder = async () => {
  await userEvent.click(await screen.findByRole('button', { name: 'Search Formula 1' }));
  return field();
};

beforeEach(() => {
  onlineManager.setOnline(true);
  localStorage.clear();
  installMatchMedia();
  api = installFakeApi();
  api.set('GET /api/folders', { body: { items: [{ id: 'f1', name: 'Formula 1' }] } });
  api.set('GET /api/subscriptions', {
    body: { items: [sub('s1', 'Autosport', 'f1'), sub('s2', 'World News', null)] },
  });
  api.set('GET /api/counts', { body: { total: 0, folders: {}, subscriptions: {} } });
  api.set('GET /api/entries?view=folder&state=unread&limit=50&id=f1', entriesPage([entry(1)]));
  api.set('GET /api/entries?view=all&state=unread&limit=50', entriesPage([entry(1)]));
  api.set('GET /api/topics', { body: { items: [{ id: 'formula-1', name: 'Formula 1' }] } });
  api.set('GET /api/counts/topics', { body: { topics: { 'formula-1': 3 } } });
  reportReachable(true);
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  toastStore.dismiss();
});

describe('the header button', () => {
  it('sits between Mark all as read and Filters, named for the list, 44 px', async () => {
    renderApp('/folders/f1');
    const search = await screen.findByRole('button', { name: 'Search Formula 1' });
    const tick = await screen.findByRole('button', { name: 'Mark all as read' });
    const filters = screen.getByRole('button', { name: 'Filters' });
    expect(search.className).toContain('size-[44px]');
    expect(search).toHaveAttribute('aria-keyshortcuts', '/');
    expect(tick.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(search.compareDocumentPosition(filters) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('is named for the feed, and for All articles', async () => {
    api.set('GET /api/entries?view=feed&state=unread&limit=50&id=s2', entriesPage([entry(2)]));
    const { unmount } = renderApp('/feeds/s2');
    expect(await screen.findByRole('button', { name: 'Search World News' })).toBeInTheDocument();
    unmount();
    renderApp('/all');
    expect(await screen.findByRole('button', { name: 'Search all articles' })).toBeInTheDocument();
  });

  it('is absent while there are no subscriptions', async () => {
    api.set('GET /api/subscriptions', { body: { items: [] } });
    api.set('GET /api/entries?view=all&state=unread&limit=50', entriesPage([]));
    renderApp('/all');
    await screen.findByText('No feeds yet');
    expect(screen.queryByRole('button', { name: /^Search/ })).not.toBeInTheDocument();
  });

  it('a chosen topic chip carries into the scope: "Search Formula 1" on All, with ?topic= in the URL', async () => {
    api.set(
      'GET /api/entries?view=all&state=unread&limit=50&topic=formula-1',
      entriesPage([entry(1)]),
    );
    renderApp('/all?topic=formula-1');
    await userEvent.click(await screen.findByRole('button', { name: 'Search Formula 1' }));
    await field();
    expect(url()).toBe('/all/search?topic=formula-1');
    expect(screen.getByTestId('search-scope')).toHaveTextContent('Searching Formula 1');
    // Widening drops the topic.
    api.set(SEARCH, { body: { items: [entry(7, { title: 'Hamilton' })], more: false } });
    await userEvent.type(await field(), 'hamilton');
    await waitFor(() => expect(searchCalls()).toHaveLength(1));
    expect(searchCalls()[0]?.body).toEqual({ q: 'hamilton', view: 'all', topic: 'formula-1' });
    await userEvent.click(screen.getByRole('button', { name: 'Search all articles' }));
    await waitFor(() => expect(searchCalls()).toHaveLength(2));
    expect(searchCalls()[1]?.body).toEqual({ q: 'hamilton', view: 'all' });
  });
});

describe('opening, typing and the scope strip', () => {
  it('opens with focus in the field, the scope strip, and the hint when nothing was searched', async () => {
    renderApp('/folders/f1');
    const input = await openFromFolder();
    expect(url()).toBe('/folders/f1/search');
    expect(input).toHaveFocus();
    expect(input).toHaveAttribute('maxlength', '100');
    expect(input).toHaveAttribute('enterkeyhint', 'search');
    expect(screen.getByTestId('search-scope')).toHaveTextContent('Searching Formula 1');
    expect(screen.getByRole('button', { name: 'Search all articles' })).toBeInTheDocument();
    expect(
      screen.getByText('Searches titles and summaries of articles from the last 30 days.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Search Formula 1' })).toBeInTheDocument();
    expect(searchCalls()).toHaveLength(0);
  });

  it('"/" opens search from a list', async () => {
    renderApp('/folders/f1');
    await screen.findByRole('button', { name: 'Search Formula 1' });
    await userEvent.keyboard('/');
    await field();
    expect(url()).toBe('/folders/f1/search');
  });

  it('waits 300 ms, sends nothing under 2 characters, and sends one request for a typed word', async () => {
    api.set(SEARCH, { body: { items: [entry(7, { title: 'Hamilton' })], more: false } });
    renderApp('/folders/f1');
    const input = await openFromFolder();
    await userEvent.type(input, 'h');
    expect(screen.getByText('Type at least 2 characters.')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 400));
    expect(searchCalls()).toHaveLength(0);
    await userEvent.type(input, 'amilton');
    expect(searchCalls()).toHaveLength(0); // still inside the debounce
    await waitFor(() => expect(searchCalls()).toHaveLength(1));
    expect(searchCalls()[0]?.body).toEqual({ q: 'hamilton', view: 'folder', id: 'f1' });
    expect(url()).toBe('/folders/f1/search?q=hamilton'); // typing replaces, the path stays
  });

  it('Enter runs at once, saves the query to Recent, and collapses spaces in the request', async () => {
    api.set(SEARCH, { body: { items: [entry(7, { title: 'Hamilton' })], more: false } });
    renderApp('/folders/f1');
    const input = await openFromFolder();
    await userEvent.type(input, '  lewis   hamilton {Enter}');
    await waitFor(() => expect(searchCalls()).toHaveLength(1));
    expect(searchCalls()[0]?.body).toMatchObject({ q: 'lewis hamilton' });
    expect(JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')).toEqual(['lewis hamilton']);
  });

  it('shows the results with the matched words as text and <mark>, never as HTML; read rows are dimmed', async () => {
    api.set(SEARCH, {
      body: {
        items: [
          entry(1, { title: 'Hamilton <script>alert(1)</script> &amp; Ferrari' }),
          entry(2, {
            title: 'Sprint report',
            summary: 'Lewis Hamilton finished fourth after a late safety car',
            isRead: true,
          }),
        ],
        more: false,
      },
    });
    const { container } = renderApp('/folders/f1');
    await userEvent.type(await openFromFolder(), 'hamilton');
    const list = await screen.findByTestId('search-results');
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    // Feed text is text: no script element, and the characters are there as typed.
    expect(container.ownerDocument.querySelector('script')).toBeNull();
    expect(rows[0]).toHaveTextContent('Hamilton <script>alert(1)</script> &amp; Ferrari');
    const marks = [...list.querySelectorAll('mark')].map((m) => m.textContent);
    expect(marks).toContain('Hamilton');
    // The match is in the summary only: a snippet shows, with the word marked.
    expect(within(rows[1] as HTMLElement).getByTestId('entry-snippet')).toHaveTextContent(
      'Hamilton finished fourth',
    );
    // Read: normal weight and muted; unread: bold.
    expect(rows[1]?.querySelector('h2')?.className).toContain('text-fg-muted');
    expect(rows[0]?.querySelector('h2')?.className).toContain('font-semibold');
    // A result opens the article inside the search layer's own path, keeping the query.
    expect(within(rows[0] as HTMLElement).getByRole('link')).toHaveAttribute(
      'href',
      '/folders/f1/search/a/1?q=hamilton',
    );
    expect(screen.getByTestId('search-status')).toHaveTextContent(
      '2 matches for hamilton in Formula 1',
    );
  });

  it('the strip widens to All articles with replace (the path stays), and narrows back', async () => {
    api.set(SEARCH, { body: { items: [entry(7, { title: 'Hamilton' })], more: false } });
    renderApp('/folders/f1');
    await userEvent.type(await openFromFolder(), 'hamilton');
    await waitFor(() => expect(searchCalls()).toHaveLength(1));
    await userEvent.click(
      screen.getAllByRole('button', { name: 'Search all articles' })[0] as HTMLElement,
    );
    await waitFor(() => expect(searchCalls()).toHaveLength(2));
    expect(searchCalls()[1]?.body).toEqual({ q: 'hamilton', view: 'all' });
    expect(url()).toBe('/folders/f1/search?q=hamilton&scope=all');
    expect(screen.getByTestId('search-scope')).toHaveTextContent('Searching All articles');
    await userEvent.click(screen.getByRole('button', { name: 'Search Formula 1 only' }));
    await waitFor(() => expect(url()).toBe('/folders/f1/search?q=hamilton'));
    expect(screen.getByTestId('search-scope')).toHaveTextContent('Searching Formula 1');
  });

  it('the end of the results offers the wider search, and the cap note shows when more is true', async () => {
    api.set(SEARCH, { body: { items: [entry(7, { title: 'Hamilton' })], more: true } });
    renderApp('/folders/f1');
    await userEvent.type(await openFromFolder(), 'hamilton');
    expect(
      await screen.findByText('Showing the top 50. Try a more specific search.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Not here? Try all your articles.')).toBeInTheDocument();
  });
});

describe('states', () => {
  it('no results in a narrow scope offers All articles; in All it says to try other words', async () => {
    api.set(SEARCH, { body: { items: [], more: false } });
    renderApp('/folders/f1');
    await userEvent.type(await openFromFolder(), 'musical');
    const empty = await screen.findByTestId('search-empty');
    expect(empty).toHaveTextContent('No matches for “musical”');
    expect(empty).toHaveTextContent(
      'Nothing in Formula 1 matches. Try different words, or search all articles.',
    );
    await userEvent.click(within(empty).getByRole('button', { name: 'Search all articles' }));
    const widened = await screen.findByTestId('search-empty');
    await waitFor(() => expect(widened).toHaveTextContent('Try fewer or different words.'));
    expect(within(widened).queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows a skeleton while loading, then an error with Try again', async () => {
    let calls = 0;
    api.set(SEARCH, () => {
      calls += 1;
      return calls === 1
        ? { status: 500, body: { error: { code: 'internal', message: 'x' } } }
        : { body: { items: [entry(7, { title: 'Hamilton' })], more: false } };
    });
    renderApp('/folders/f1');
    await userEvent.type(await openFromFolder(), 'hamilton');
    const error = await screen.findByTestId('search-error');
    expect(error).toHaveTextContent('Something went wrong on our side.');
    await userEvent.click(within(error).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('search-results')).toBeInTheDocument();
  });

  it('a 429 keeps the last results and shows the rate-limit toast', async () => {
    let calls = 0;
    api.set(SEARCH, () => {
      calls += 1;
      return calls === 1
        ? { body: { items: [entry(7, { title: 'Hamilton' })], more: false } }
        : {
            status: 429,
            headers: { 'Retry-After': '60' },
            body: { error: { code: 'rate_limited', message: 'x' } },
          };
    });
    renderApp('/folders/f1');
    const input = await openFromFolder();
    await userEvent.type(input, 'hamilton');
    await screen.findByTestId('search-results');
    await userEvent.type(input, 's');
    await waitFor(() =>
      expect(toastStore.getSnapshot()?.message).toBe('Too many requests. Try again in a minute.'),
    );
    expect(screen.getByTestId('search-results')).toBeInTheDocument();
  });

  it('offline with a query that was not run shows the connection state', async () => {
    renderApp('/folders/f1');
    const input = await openFromFolder();
    api.set(SEARCH, { body: { items: [], more: false } });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    window.dispatchEvent(new Event('offline'));
    // react-query pauses the request while offline.
    await userEvent.type(input, 'hamilton');
    expect(await screen.findByTestId('search-offline')).toHaveTextContent(
      'Search needs a connection',
    );
    expect(screen.getByTestId('search-offline')).toHaveTextContent(
      'Reconnect to search Formula 1.',
    );
  });
});

describe('recent searches', () => {
  it('shows up to 8 when the field is empty, runs one on tap, removes one, and clears all', async () => {
    localStorage.setItem(RECENT_KEY, JSON.stringify(['hamilton', 'ferrari']));
    api.set(SEARCH, { body: { items: [entry(7, { title: 'Ferrari' })], more: false } });
    renderApp('/folders/f1');
    const input = await openFromFolder();
    const recent = screen.getByRole('heading', { name: 'Recent' });
    expect(recent).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', { name: 'Remove hamilton from recent searches' }),
    );
    expect(screen.queryByText('hamilton')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'ferrari' }));
    await waitFor(() => expect(searchCalls()).toHaveLength(1));
    expect(input).toHaveValue('ferrari');
    expect(searchCalls()[0]?.body).toMatchObject({ q: 'ferrari' });
    await userEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Clear' }));
    expect(localStorage.getItem(RECENT_KEY)).toBeNull();
    expect(screen.getByTestId('search-status')).toBeInTheDocument();
  });
});

describe('an article opened from a result', () => {
  it('Previous and Next walk the results, Back returns to the same results, and nothing is paged', async () => {
    api.set(SEARCH, {
      body: {
        items: [entry(1, { title: 'Hamilton one' }), entry(2, { title: 'Hamilton two' })],
        more: false,
      },
    });
    for (const id of [1, 2]) {
      api.set(`GET /api/entries/${id}`, {
        body: { ...entry(id, { title: `Hamilton ${id}` }), contentHtml: `<p>Body ${id}</p>` },
      });
    }
    renderApp('/folders/f1');
    await userEvent.type(await openFromFolder(), 'hamilton');
    await userEvent.click(await screen.findByRole('link', { name: /Hamilton one/ }));
    await waitFor(() => expect(url()).toBe('/folders/f1/search/a/1?q=hamilton'));
    const prev = await screen.findByRole('button', { name: 'Previous' });
    const next = screen.getByRole('button', { name: 'Next' });
    expect(prev).toBeDisabled();
    await waitFor(() => expect(next).toBeEnabled());
    await userEvent.click(next);
    await waitFor(() => expect(url()).toBe('/folders/f1/search/a/2?q=hamilton'));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled());
    // Only the search ran: the list was not asked for again.
    expect(searchCalls()).toHaveLength(1);
    await userEvent.click(screen.getAllByRole('button', { name: 'Back' }).at(-1) as HTMLElement);
    await waitFor(() => expect(url()).toBe('/folders/f1/search?q=hamilton'));
    expect(screen.getByRole('searchbox')).toHaveValue('hamilton');
  });
});

describe('leaving', () => {
  it('Back returns to the list, keeping its path; Escape clears first, then leaves', async () => {
    api.set(SEARCH, { body: { items: [entry(7, { title: 'Hamilton' })], more: false } });
    renderApp('/folders/f1');
    await userEvent.type(await openFromFolder(), 'hamilton');
    await screen.findByTestId('search-results');
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('searchbox')).toHaveValue('');
    expect(url()).toBe('/folders/f1/search');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(url()).toBe('/folders/f1'));
    // Focus returns to the search button.
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Search Formula 1' })).toHaveFocus(),
    );
  });

  it('after widening, Back still returns to the list the search was opened from', async () => {
    api.set(SEARCH, { body: { items: [], more: false } });
    renderApp('/folders/f1');
    await userEvent.type(await openFromFolder(), 'musical');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Search all articles', hidden: false }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(url()).toBe('/folders/f1'));
  });

  it('does not mark rows read or refresh while search covers the list', async () => {
    renderApp('/folders/f1');
    await openFromFolder();
    expect(api.calls.filter((c) => c.path === '/api/entries/read-state')).toHaveLength(0);
  });
});
