import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation, useNavigate } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Counts, Entry, EntrySummary, Subscription } from '@tidings/shared';
import { App } from '../App';
import { reportReachable } from '../lib/connectivity';
import { resetEngagementForTests } from '../lib/engagement';
import { SESSION_KEY } from '../lib/session';
import { toast, toastStore } from '../lib/toast';
import { installFakeApi, type FakeApi } from '../test-api';
import { installMatchMedia, type FakeMedia } from '../test-utils';

// TID-019: the article view and read state, through the whole app against a fake API. The server
// side is tested in apps/worker/test/entry-read.test.ts; the sanitiser in lib/sanitize.test.ts.

const NOW = Date.parse('2026-11-17T12:00:00Z');

function entry(id: number, over: Partial<Entry> = {}): Entry {
  return {
    id: String(id),
    subscriptionId: 's1',
    feedTitle: 'Daring Fireball',
    title: `Title ${id}`,
    author: 'John Gruber',
    url: `https://example.com/post/${id}`,
    summary: `Summary ${id}`,
    imageUrl: null,
    publishedAt: new Date(NOW - id * 3_600_000).toISOString(),
    isRead: false,
    isStarred: false,
    topics: [],
    hidden: false,
    hiddenBy: null,
    story: null,
    contentHtml: `<p>Body of ${id}</p>`,
    ...over,
  };
}
const summary = (e: Entry): EntrySummary => {
  const rest: Partial<Entry> = { ...e };
  delete rest.contentHtml;
  return rest as EntrySummary;
};

function sub(id: string, title: string, folderId: string | null = null): Subscription {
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
      lastSuccessAt: '2026-11-17T11:00:00.000Z',
      lastAttemptAt: '2026-11-17T11:00:00.000Z',
      errorCode: null,
      errorMessage: null,
      nextFetchAt: '2026-11-17T13:00:00.000Z',
      warning: null,
    },
  };
}

const page = (items: Entry[], nextCursor: string | null = null) => ({
  body: { items: items.map(summary), nextCursor, asOf: new Date(NOW).toISOString() },
});
const LIST = (view: string, state = 'unread', id?: string, cursor?: string) =>
  `GET /api/entries?view=${view}&state=${state}&limit=50${id ? `&id=${id}` : ''}${
    cursor ? `&cursor=${cursor}` : ''
  }`;
const COUNTS: Counts = { total: 3, folders: { f1: 3 }, subscriptions: { s1: 3 } };

let api: FakeApi;
let client: QueryClient;

function Probe() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <div>
      <output data-testid="path">{`${location.pathname}${location.search}`}</output>
      <button type="button" onClick={() => navigate(-1)}>
        system back
      </button>
    </div>
  );
}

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
        <Probe />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const patches = () => api.calls.filter((c) => c.method === 'PATCH');
const counts = () => client.getQueryData<Counts>(['counts']);
const path = () => screen.getByTestId('path').textContent;
const entries = [entry(1), entry(2), entry(3)];

beforeEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  installMatchMedia();
  api = installFakeApi();
  api.set('GET /api/folders', { body: { items: [{ id: 'f1', name: 'Tech' }] } });
  api.set('GET /api/subscriptions', {
    body: { items: [sub('s1', 'Daring Fireball', 'f1')] },
  });
  api.set('GET /api/counts', { body: COUNTS });
  api.set(LIST('all'), page(entries));
  for (const e of entries) {
    api.set(`GET /api/entries/${e.id}`, { body: e });
    api.set(`PATCH /api/entries/${e.id}`, { body: { ...summary(e), isRead: true } });
  }
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  reportReachable(true);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('AC1: the article', () => {
  it('shows title, feed, author, date and content, and the title opens the original in a new tab safely', async () => {
    const user = userEvent.setup();
    renderApp('/all');
    await user.click(await screen.findByRole('link', { name: /Title 2/ }));

    expect(await screen.findByRole('heading', { level: 2, name: 'Title 2' })).toBeInTheDocument();
    const article = screen.getByRole('article');
    expect(within(article).getByText('Daring Fireball')).toBeInTheDocument();
    expect(within(article).getByText('By John Gruber')).toBeInTheDocument();
    expect(within(article).getByText(/2026/)).toBeInTheDocument();
    expect(await within(article).findByText('Body of 2')).toBeInTheDocument();

    const original = within(article).getByRole('link', { name: 'Title 2' });
    expect(original).toHaveAttribute('href', 'https://example.com/post/2');
    expect(original).toHaveAttribute('target', '_blank');
    expect(original.getAttribute('rel')).toMatch(/noopener/);
    expect(original.getAttribute('rel')).toMatch(/noreferrer/);
    // Below lg the header action is Share, not Open original.
    expect(screen.queryByRole('link', { name: 'Open original' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Share article' })).toBeInTheDocument();
  });

  it('from lg up the header keeps Open original (a new tab, noopener) and has no Share', async () => {
    installMatchMedia({ 'min-width: 1024px': true });
    const user = userEvent.setup();
    renderApp('/all');
    await user.click(await screen.findByRole('link', { name: /Title 2/ }));
    const original = await screen.findByRole('link', { name: 'Open original' });
    expect(original).toHaveAttribute('href', 'https://example.com/post/2');
    expect(original).toHaveAttribute('target', '_blank');
    expect(original.getAttribute('rel')).toMatch(/noopener/);
    expect(screen.queryByRole('button', { name: 'Share article' })).toBeNull();
  });

  it('shows the assigned topics as plain tags under the date, and none when untagged', async () => {
    api.set('GET /api/entries/1', { body: entry(1, { topics: ['formula-1', 'uk-politics'] }) });
    renderApp('/all/a/1');
    const tags = await screen.findByRole('list', { name: 'Topics' });
    const items = within(tags).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual(['Formula 1', 'UK politics']);
    expect(within(tags).queryByRole('link')).toBeNull();
    expect(within(tags).queryByRole('button')).toBeNull();
  });

  it('has no topic list for an untagged article', async () => {
    api.set('GET /api/entries/1', { body: entry(1) });
    renderApp('/all/a/1');
    expect(await screen.findByRole('heading', { level: 2 })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Topics' })).toBeNull();
  });

  it('an entry with no URL has no Share or Open original, and one with no content says so', async () => {
    api.set('GET /api/entries/1', { body: entry(1, { url: null, contentHtml: null }) });
    renderApp('/all/a/1');
    expect(await screen.findByText('This article has no content here.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Open original' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Share article' })).toBeNull();
    expect(screen.queryByText(/Tap the title/)).toBeNull();
  });

  it('an article with a URL but no content points at the title', async () => {
    api.set('GET /api/entries/1', { body: entry(1, { contentHtml: null }) });
    renderApp('/all/a/1');
    expect(
      await screen.findByText(
        'This article has no content here. Tap the title to read it on the website.',
      ),
    ).toBeInTheDocument();
  });

  it('a missing article says so, with no retry', async () => {
    api.set('GET /api/entries/9', {
      status: 404,
      body: { error: { code: 'not_found', message: 'x' } },
    });
    renderApp('/all/a/9');
    expect(await screen.findByText("We couldn't find that article.")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });
});

describe('header title on article routes (TID-018 open point)', () => {
  it('never says "Feed" or "Folder": a skeleton while the name loads, then the name', async () => {
    let release: () => void = () => undefined;
    api.set('GET /api/subscriptions', async () => {
      await new Promise<void>((r) => (release = r));
      return { body: { items: [sub('s1', 'Daring Fireball')] } };
    });
    renderApp('/feeds/s1/a/1');
    const h1 = await screen.findByRole('heading', { level: 1 });
    expect(h1).toHaveAttribute('aria-busy', 'true');
    expect(h1).not.toHaveTextContent(/Feed|Folder/);
    expect(document.title).toBe('Feed - Tidings');
    release();
    await waitFor(() => expect(h1).toHaveTextContent('Daring Fireball'));
    expect(document.title).toBe('Daring Fireball - Tidings');
  });

  it('is the folder name under a folder, and "All articles" under All', async () => {
    api.set(LIST('folder', 'unread', 'f1'), page(entries));
    renderApp('/folders/f1/a/1');
    expect(await screen.findByRole('heading', { level: 1, name: 'Tech' })).toBeInTheDocument();
  });

  it('is "All articles" under All, with no skeleton', async () => {
    renderApp('/all/a/1');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('All articles');
  });
});

describe('AC2: mark as read when opened', () => {
  it('shows as read and drops the counts at once, then PATCHes {isRead:true}', async () => {
    // The server does not answer until the end: everything seen below is the optimistic state.
    let answer: () => void = () => undefined;
    api.set('PATCH /api/entries/2', async () => {
      await new Promise<void>((r) => (answer = r));
      return { body: {} };
    });
    const user = userEvent.setup();
    renderApp('/all');
    await user.click(await screen.findByRole('link', { name: /Title 2/ }));

    expect(await screen.findByRole('button', { name: 'Mark as unread' })).toBeInTheDocument();
    expect(counts()).toEqual({ total: 2, folders: { f1: 2 }, subscriptions: { s1: 2 } });
    expect(patches()).toEqual([
      { method: 'PATCH', path: '/api/entries/2', body: { isRead: true } },
    ]);
    // The list row is read too, and stays in the list.
    const list = client.getQueryData<{ pages: { items: EntrySummary[] }[] }>([
      'entries',
      'all',
      null,
      'unread',
      'newest',
      null,
      false,
      true,
    ]);
    expect(list?.pages[0]?.items.map((i) => [i.id, i.isRead])).toEqual([
      ['1', false],
      ['2', true],
      ['3', false],
    ]);
    answer();
  });

  it('with the setting off, opening sends nothing', async () => {
    renderApp('/all/a/1', { markReadOnOpen: false });
    await screen.findByRole('button', { name: 'Mark as read' });
    await new Promise((r) => setTimeout(r, 50));
    expect(patches()).toHaveLength(0);
  });

  it('an article that is already read is not sent again', async () => {
    api.set('GET /api/entries/3', { body: entry(3, { isRead: true }) });
    renderApp('/all/a/3');
    await screen.findByRole('button', { name: 'Mark as unread' });
    expect(patches()).toHaveLength(0);
  });
});

describe('AC3: a failed change rolls back', () => {
  it('restores the read state and the counts, and shows a toast', async () => {
    api.set('PATCH /api/entries/2', {
      status: 500,
      body: { error: { code: 'internal', message: 'x' } },
    });
    const user = userEvent.setup();
    renderApp('/all');
    await user.click(await screen.findByRole('link', { name: /Title 2/ }));

    expect(await screen.findByText("Couldn't update that article. Try again.")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mark as read' })).toBeInTheDocument();
    expect(counts()).toEqual(COUNTS);
    const list = client.getQueryData<{ pages: { items: EntrySummary[] }[] }>([
      'entries',
      'all',
      null,
      'unread',
      'newest',
      null,
      false,
      true,
    ]);
    expect(list?.pages[0]?.items.find((i) => i.id === '2')?.isRead).toBe(false);
  });
});

describe('AC4: mark as unread', () => {
  it('becomes unread again, in the entry, the list and the counts', async () => {
    api.set('PATCH /api/entries/2', { body: {} });
    const user = userEvent.setup();
    renderApp('/all');
    await user.click(await screen.findByRole('link', { name: /Title 2/ }));
    await user.click(await screen.findByRole('button', { name: 'Mark as unread' }));

    expect(await screen.findByRole('button', { name: 'Mark as read' })).toBeInTheDocument();
    expect(counts()).toEqual(COUNTS);
    expect(patches().map((p) => p.body)).toEqual([{ isRead: true }, { isRead: false }]);
    // It stays unread: opening is only marked once.
    await new Promise((r) => setTimeout(r, 50));
    expect(patches()).toHaveLength(2);
  });
});

describe('AC7: Next and Previous', () => {
  it('walk the list in its order with replace, and Back goes straight to the list', async () => {
    const user = userEvent.setup();
    renderApp('/all');
    await user.click(await screen.findByRole('link', { name: /Title 1/ }));
    expect(path()).toBe('/all/a/1?state=unread');
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Title 2' })).toBeInTheDocument();
    expect(path()).toBe('/all/a/2?state=unread');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Title 3' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Previous' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Title 2' })).toBeInTheDocument();

    // One system Back from any article returns to the list: the articles replaced each other.
    await user.click(screen.getByRole('button', { name: 'system back' }));
    expect(path()).toBe('/all');
    expect(await screen.findByRole('link', { name: /Title 1/ })).toBeInTheDocument();
    // The list was not refetched: it shows what was loaded, with the articles read meanwhile.
    expect(api.calls.filter((c) => c.path.startsWith('/api/entries?'))).toHaveLength(1);
  });

  // DEF-070: current Chromium's window.scrollTo returns a Promise; the article's mount effect
  // returned it, so React treated it as a cleanup and threw when the article was replaced.
  it('DEF-070: Next works when window.scrollTo returns a Promise', async () => {
    vi.spyOn(window, 'scrollTo').mockImplementation((() => Promise.resolve()) as never);
    const user = userEvent.setup();
    renderApp('/all');
    await user.click(await screen.findByRole('link', { name: /Title 1/ }));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Title 2' })).toBeInTheDocument();
  });

  it('Next at the end of the loaded pages loads the next page first', async () => {
    api.set(LIST('all'), page([entry(1), entry(2)], 'CUR1'));
    api.set(LIST('all', 'unread', undefined, 'CUR1'), page([entry(3)]));
    const user = userEvent.setup();
    renderApp('/all');
    await user.click(await screen.findByRole('link', { name: /Title 2/ }));
    const next = await screen.findByRole('button', { name: 'Next' });
    expect(next).toBeEnabled();
    await user.click(next);
    expect(await screen.findByRole('heading', { level: 2, name: 'Title 3' })).toBeInTheDocument();
    expect(path()).toBe('/all/a/3?state=unread');
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });

  it('keeps the list’s filter: an All articles list steps through read ones too', async () => {
    api.set(LIST('all', 'all'), page([entry(1, { isRead: true }), entry(2, { isRead: true })]));
    const user = userEvent.setup();
    renderApp('/all?state=all');
    await user.click(await screen.findByRole('link', { name: /Title 1/ }));
    expect(path()).toBe('/all/a/1?state=all');
    await user.click(await screen.findByRole('button', { name: 'Next' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Title 2' })).toBeInTheDocument();
  });

  it('keeps the list mounted under the article, so Back finds it as it was (no scroll restore)', async () => {
    const scrollTo = vi.fn();
    window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
    const user = userEvent.setup();
    renderApp('/all');
    await user.click(await screen.findByRole('link', { name: /Title 1/ }));
    const list = screen.getByTestId('list-underlay').querySelector('ul');
    expect(list).not.toBeNull();
    await user.click(await screen.findByRole('button', { name: 'Next' }));
    await user.click(await screen.findByRole('button', { name: 'Previous' }));
    await user.click(screen.getByRole('button', { name: 'system back' }));
    await screen.findByRole('link', { name: /Title 1/ });
    expect(screen.getByTestId('list-underlay').querySelector('ul')).toBe(list);
    // TID-069: the list's scroll (0 here) is put back exactly by AppShell's unfreeze.
    expect(scrollTo).toHaveBeenLastCalledWith(0, 0);
  });

  it('freezes the list at its scroll while the article is open and restores it on Back', async () => {
    const scrollTo = vi.fn();
    window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
    Object.defineProperty(window, 'scrollY', { value: 340, configurable: true });
    const user = userEvent.setup();
    renderApp('/all');
    await screen.findByRole('link', { name: /Title 1/ });
    fireEvent.scroll(window);
    await user.click(screen.getByRole('link', { name: /Title 1/ }));
    await screen.findByTestId('article-layer');
    expect(screen.getByTestId('main-scroll').style.top).toBe('-340px');
    expect(scrollTo).toHaveBeenLastCalledWith(0, 0); // the article starts at the top
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
    await user.click(screen.getByRole('button', { name: 'system back' }));
    await screen.findByRole('link', { name: /Title 1/ });
    expect(screen.getByTestId('main-scroll').style.top).toBe('');
    expect(scrollTo).toHaveBeenLastCalledWith(0, 340);
  });
});

describe('AC11: feed text is text', () => {
  it('shows a title, author and feed title containing markup as literal characters', async () => {
    api.set('GET /api/entries/1', {
      body: entry(1, {
        title: 'Vec<T> & <b>x</b><script>alert(1)</script>',
        author: '<img src=x onerror=alert(2)>',
        feedTitle: '<i>Feed</i>',
        contentHtml: '<p>Safe</p>',
      }),
    });
    renderApp('/all/a/1');
    const article = await screen.findByRole('article');
    expect(
      await within(article).findByRole('heading', {
        level: 2,
        name: 'Vec<T> & <b>x</b><script>alert(1)</script>',
      }),
    ).toBeInTheDocument();
    expect(within(article).getByText('By <img src=x onerror=alert(2)>')).toBeInTheDocument();
    expect(within(article).getByText('<i>Feed</i>')).toBeInTheDocument();
    expect(article.querySelector('script, img, b, i')).toBeNull();
    await within(article).findByText('Safe');
  });
});

// TID-066 (ADR 0018): engagement signals. The server side is tested in
// apps/worker/test/engagement.test.ts; lib/engagement.test.ts covers the sender itself.
describe('TID-066: engagement signals', () => {
  const engagement = () => api.calls.filter((c) => c.path.endsWith('/engagement'));
  const kinds = () => engagement().map((c) => (c.body as { kind: string }).kind);
  const sentKeepalive = () =>
    vi
      .mocked(fetch)
      .mock.calls.filter(([url]) => String(url).endsWith('/engagement'))
      .map(([, init]) => init?.keepalive);

  beforeEach(() => {
    resetEngagementForTests();
    toast.dismiss(); // one left by an earlier test would hide a real one
    for (const e of entries) {
      api.set(`POST /api/entries/${e.id}/engagement`, { body: { recorded: true } });
    }
  });

  it('opening from the list sends one open for that article, with keepalive', async () => {
    const user = userEvent.setup();
    renderApp('/all');
    await user.click(await screen.findByRole('link', { name: /Title 2/ }));
    await screen.findByRole('heading', { level: 2, name: 'Title 2' });
    await waitFor(() => expect(engagement()).toHaveLength(1));
    expect(engagement()[0]).toMatchObject({
      method: 'POST',
      path: '/api/entries/2/engagement',
      body: { kind: 'open' },
    });
    expect(sentKeepalive()).toEqual([true]);
  });

  it('Next and Previous count as opening: one open per article, none repeated when stepping back', async () => {
    const user = userEvent.setup();
    renderApp('/all');
    await user.click(await screen.findByRole('link', { name: /Title 1/ }));
    await screen.findByRole('heading', { level: 2, name: 'Title 1' });
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByRole('heading', { level: 2, name: 'Title 2' });
    await user.click(screen.getByRole('button', { name: 'Previous' }));
    await screen.findByRole('heading', { level: 2, name: 'Title 1' });
    await waitFor(() => expect(engagement()).toHaveLength(2));
    expect(engagement().map((c) => c.path)).toEqual([
      '/api/entries/1/engagement',
      '/api/entries/2/engagement',
    ]);
    expect(kinds()).toEqual(['open', 'open']);
  });

  it('a direct link or reload sends nothing, and neither does marking it read', async () => {
    const user = userEvent.setup();
    renderApp('/all/a/2');
    await screen.findByText('Body of 2');
    await user.click(await screen.findByRole('button', { name: /Mark as (un)?read/ }));
    expect(engagement()).toEqual([]);
  });

  it('the title link sends one click, however many times it is tapped', async () => {
    const user = userEvent.setup();
    renderApp('/all');
    await user.click(await screen.findByRole('link', { name: /Title 3/ }));
    const title = await screen.findByRole('link', { name: 'Title 3' });
    await waitFor(() => expect(engagement()).toHaveLength(1)); // the open
    await user.click(title);
    await user.click(title);
    await waitFor(() => expect(engagement()).toHaveLength(2));
    expect(engagement()[1]).toMatchObject({
      path: '/api/entries/3/engagement',
      body: { kind: 'click' },
    });
    expect(sentKeepalive()).toEqual([true, true]);
    // It is still a plain link: it opens the original in a new tab.
    expect(title).toHaveAttribute('href', 'https://example.com/post/3');
    expect(title).toHaveAttribute('target', '_blank');
  });

  it('Open original sends a click', async () => {
    installMatchMedia({ 'min-width: 1024px': true });
    const user = userEvent.setup();
    renderApp('/all');
    await user.click(await screen.findByRole('link', { name: /Title 1/ }));
    await user.click(await screen.findByRole('link', { name: 'Open original' }));
    await waitFor(() => expect(engagement()).toHaveLength(2));
    expect(kinds()).toEqual(['open', 'click']);
  });

  it('a failed send is silent: no toast, the article stays, and the next signal still goes', async () => {
    api.set('POST /api/entries/1/engagement', { status: 500, body: {} });
    const user = userEvent.setup();
    renderApp('/all');
    await user.click(await screen.findByRole('link', { name: /Title 1/ }));
    await screen.findByRole('heading', { level: 2, name: 'Title 1' });
    await waitFor(() => expect(engagement()).toHaveLength(1));
    expect(toastStore.getSnapshot()).toBeNull();
    api.set('POST /api/entries/1/engagement', { body: { recorded: true } });
    await user.click(await screen.findByRole('link', { name: 'Title 1' }));
    await waitFor(() => expect(engagement()).toHaveLength(2));
    expect(toastStore.getSnapshot()).toBeNull();
  });
});

// Owner decision 2026-12-14: below lg the header's action is Share, with the article's own URL.
describe('Share (below lg)', () => {
  const setNav = (props: Record<string, unknown>) => {
    for (const [k, v] of Object.entries(props)) {
      Object.defineProperty(navigator, k, { value: v, configurable: true, writable: true });
    }
  };
  // userEvent.setup() installs its own clipboard, so the navigator is set after it.
  const opened = async (nav: Record<string, unknown>) => {
    const user = userEvent.setup();
    setNav(nav);
    renderApp('/all');
    await user.click(await screen.findByRole('link', { name: /Title 1/ }));
    return { user, share: await screen.findByRole('button', { name: 'Share article' }) };
  };
  afterEach(() => {
    toastStore.dismiss();
    delete (navigator as unknown as Record<string, unknown>).share;
    delete (navigator as unknown as Record<string, unknown>).clipboard;
  });

  it('shares the title and the original URL, never a Tidings URL', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const { user, share: button } = await opened({ share });
    await user.click(button);
    expect(share).toHaveBeenCalledWith({ title: 'Title 1', url: 'https://example.com/post/1' });
    expect(toastStore.getSnapshot()).toBeNull();
  });

  it('a cancelled share (AbortError) does nothing more', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('cancelled', 'AbortError'));
    const writeText = vi.fn();
    const { user, share: button } = await opened({ share, clipboard: { writeText } });
    await user.click(button);
    await waitFor(() => expect(share).toHaveBeenCalled());
    expect(writeText).not.toHaveBeenCalled();
    expect(toastStore.getSnapshot()).toBeNull();
  });

  it('without navigator.share it copies the URL and says so', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const { user, share: button } = await opened({ clipboard: { writeText } });
    await user.click(button);
    await waitFor(() => expect(toastStore.getSnapshot()?.message).toBe('Link copied'));
    expect(writeText).toHaveBeenCalledWith('https://example.com/post/1');
  });

  it('if copying fails too, it opens the original in a new tab', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const { user, share: button } = await opened({
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    });
    await user.click(button);
    await waitFor(() =>
      expect(open).toHaveBeenCalledWith(
        'https://example.com/post/1',
        '_blank',
        'noopener,noreferrer',
      ),
    );
    expect(toastStore.getSnapshot()).toBeNull();
  });
});

// TID-083: the hero. jsdom loads no images, so load and error are fired by hand.
describe('TID-083: article hero', () => {
  let media: FakeMedia;
  let n = 0;
  const imageFor = () => `https://img.example.com/hero-${++n}.jpg`;
  const header = () => document.querySelector('[data-hero="expanded"], [data-hero="collapsed"]');
  const open = async (over: Partial<Entry>) => {
    api.set('GET /api/entries/1', { body: entry(1, over) });
    renderApp('/all/a/1');
    await screen.findByRole('article');
  };
  const load = (w: number, h: number) => {
    const img = screen.getByTestId('article-hero-img') as HTMLImageElement;
    Object.defineProperty(img, 'naturalWidth', { value: w, configurable: true });
    Object.defineProperty(img, 'naturalHeight', { value: h, configurable: true });
    fireEvent.load(img);
  };

  beforeEach(() => {
    media = installMatchMedia();
  });

  it('reserves the hero for an entry with an image, and shows it once it loads well', async () => {
    await open({ imageUrl: imageFor() });
    const hero = screen.getByTestId('article-hero');
    expect(hero).toHaveAttribute('data-state', 'pending');
    expect(screen.getByTestId('article-hero-img')).toHaveAttribute('alt', '');
    expect(screen.getByTestId('article-hero-img')).toHaveAttribute('referrerpolicy', 'no-referrer');
    expect(header()).toHaveAttribute('data-hero', 'expanded');
    expect(document.querySelector('.hero-card')).toHaveAttribute('data-hero', 'pending');
    load(1200, 630);
    expect(hero).toHaveAttribute('data-state', 'shown');
    expect(document.querySelector('.hero-card')).toHaveAttribute('data-hero', 'shown');
    // TID-084 / TID-088: the Close (X) disc below lg, and Share sits in the header's glass pill.
    expect(screen.getByRole('button', { name: 'Close article' })).toHaveClass('glass-ctl');
    expect(screen.getByRole('button', { name: 'Share article' }).parentElement).toHaveClass(
      'glass-ctl',
    );
  });

  it('collapses without a trace when the image fails, and remembers it', async () => {
    const url = imageFor();
    await open({ imageUrl: url });
    fireEvent.error(screen.getByTestId('article-hero-img'));
    expect(screen.queryByTestId('article-hero')).toBeNull();
    expect(header()).toBeNull();
    expect(document.querySelector('.hero-card')).toBeNull();
    expect(screen.getByRole('button', { name: 'Close article' })).toHaveClass('glass-ctl');
    // Opened again in this session: decided before paint, no hero box at all.
    cleanup();
    api.set('GET /api/entries/1', { body: entry(1, { imageUrl: url }) });
    renderApp('/all/a/1');
    await screen.findByRole('article');
    expect(screen.queryByTestId('article-hero')).toBeNull();
  });

  it('collapses an image under 300 px wide or one that would be stretched', async () => {
    await open({ imageUrl: imageFor() });
    load(299, 400);
    expect(screen.queryByTestId('article-hero')).toBeNull();
    cleanup();
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(375);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(323);
    await open({ imageUrl: imageFor() });
    load(1200, 100);
    expect(screen.queryByTestId('article-hero')).toBeNull();
  });

  it('has no hero for an entry with no image, or a short landscape phone', async () => {
    await open({ imageUrl: null });
    expect(screen.queryByTestId('article-hero')).toBeNull();
    expect(header()).toBeNull();
    cleanup();
    media.set('orientation: landscape', true);
    await open({ imageUrl: imageFor() });
    expect(screen.queryByTestId('article-hero')).toBeNull();
  });

  it('is a rounded lead image in the column from lg up, with a plain header', async () => {
    media.set('min-width: 1024px', true);
    await open({ imageUrl: imageFor() });
    expect(screen.getByTestId('article-hero')).toHaveClass('rounded-lg', 'aspect-[2/1]');
    expect(header()).toBeNull();
    expect(document.querySelector('.hero-card')).toBeNull();
    expect(screen.getByRole('button', { name: 'Back' })).toHaveClass('glass-ctl');
  });

  it('fades the header in when the card reaches it, and back out', async () => {
    const callbacks: IntersectionObserverCallback[] = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: IntersectionObserverCallback) {
          callbacks.push(cb);
        }
        observe() {}
        disconnect() {}
        unobserve() {}
      },
    );
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(60);
    await open({ imageUrl: imageFor() });
    load(1200, 630);
    await waitFor(() => expect(callbacks.length).toBeGreaterThan(0));
    const at = (top: number) =>
      act(() =>
        callbacks[callbacks.length - 1]!(
          [{ boundingClientRect: { top } } as IntersectionObserverEntry],
          {} as IntersectionObserver,
        ),
      );
    expect(header()).toHaveAttribute('data-hero', 'expanded');
    at(40);
    expect(header()).toHaveAttribute('data-hero', 'collapsed');
    at(300);
    expect(header()).toHaveAttribute('data-hero', 'expanded');
  });

  it('shows kicker, title, date, "By author" and tags in order, with no dangling separator', async () => {
    await open({ imageUrl: null, topics: ['ai'] });
    const article = screen.getByRole('article');
    const text = article.textContent ?? '';
    expect(text).not.toContain('·');
    const order = ['Daring Fireball', 'Title 1', 'By John Gruber', 'Body of 1'].map((t) =>
      text.indexOf(t),
    );
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(within(article).getByText('Daring Fireball')).toHaveClass('uppercase', 'text-accent');
    expect(article.querySelector('time')).not.toBeNull();
  });

  it('has no author line when the feed gives none', async () => {
    await open({ author: null, imageUrl: null });
    expect(screen.getByRole('article').textContent).not.toContain('By ');
  });

  it('marks the body image that repeats the hero, and not a different one', async () => {
    const url = imageFor();
    await open({
      imageUrl: url,
      contentHtml: `<p><a href="https://example.com/x"><img src="${url}"></a></p><p>Text</p>`,
    });
    const body = screen.getByTestId('article-content');
    expect(body.querySelectorAll('[data-hero-dup]')).toHaveLength(1);
    expect(body.querySelector('[data-hero-dup]')?.tagName).toBe('P');
    cleanup();
    await open({
      imageUrl: imageFor(),
      contentHtml: '<p><img src="https://other.example.com/z.jpg"></p>',
    });
    expect(screen.getByTestId('article-content').querySelector('[data-hero-dup]')).toBeNull();
  });
});
