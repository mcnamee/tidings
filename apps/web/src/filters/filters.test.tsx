import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TOPICS, type EntrySummary, type HideRule, type Subscription } from '@tidings/shared';
import { App } from '../App';
import { reportReachable } from '../lib/connectivity';
import { hiddenReason, retryTimeText, savedMessage, deletedMessage } from '../lib/hide';
import { SESSION_KEY } from '../lib/session';
import { toastStore } from '../lib/toast';
import { installFakeApi, type FakeApi } from '../test-api';
import { installMatchMedia } from '../test-utils';

// TID-079: the filter editor, Settings and Manage lists, delete with Undo, the Show hidden switch and the
// hidden list, through the whole app against a fake API.

const NOW = Date.parse('2026-12-09T02:00:00Z');
const entry = (id: number, over: Partial<EntrySummary> = {}): EntrySummary => ({
  id: String(id),
  subscriptionId: 's1',
  feedTitle: 'BBC World',
  title: `Title ${id}`,
  author: null,
  url: `https://example.com/${id}`,
  summary: null,
  imageUrl: null,
  publishedAt: new Date(NOW - id * 3_600_000).toISOString(),
  isRead: false,
  isStarred: false,
  topics: [],
  hidden: false,
  hiddenBy: null,
  story: null,
  ...over,
});
const page = (items: EntrySummary[]) => ({
  body: { items, nextCursor: null, asOf: new Date(NOW).toISOString() },
});
const health = {
  state: 'ok' as const,
  lastSuccessAt: '2026-12-09T01:00:00.000Z',
  lastAttemptAt: '2026-12-09T01:00:00.000Z',
  errorCode: null,
  errorMessage: null,
  nextFetchAt: '2026-12-09T03:00:00.000Z',
  warning: null,
};
const sub = (id: string, title: string, folderId: string | null): Subscription => ({
  id,
  folderId,
  title,
  customTitle: null,
  feedUrl: `https://${id}.example.com/rss`,
  siteUrl: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  health,
});
const SUBS = [sub('s1', 'BBC World', 'f1'), sub('s2', 'OzBargain', 'f2')];
const FOLDERS = [
  { id: 'f1', name: 'World news' },
  { id: 'f2', name: 'Deals' },
];
const RULES: HideRule[] = [
  {
    id: 'r1',
    scope: { kind: 'folder', id: 'f1' },
    match: { kind: 'topic', topic: 'sport' },
    createdAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'r2',
    scope: { kind: 'feed', id: 's2' },
    match: { kind: 'keyword', text: '[QLD]', in: 'title' },
    createdAt: '2026-12-02T00:00:00.000Z',
  },
  {
    id: 'r3',
    scope: { kind: 'all' },
    match: { kind: 'topic', topic: 'sport' },
    createdAt: '2026-12-03T00:00:00.000Z',
  },
];
/** user-event reads "[" as the start of a key name, so text with brackets is pasted. */
async function fill(
  user: Pick<ReturnType<typeof userEvent.setup>, 'click' | 'paste'>,
  el: HTMLElement,
  text: string,
) {
  await user.click(el);
  await user.paste(text);
}
const UNREAD = 'GET /api/entries?view=all&state=unread&limit=50';
const HIDDEN = 'GET /api/entries?view=all&state=all&limit=50&hidden=only';

let api: FakeApi;
let client: QueryClient;

function Probe() {
  const l = useLocation();
  return <output data-testid="url">{`${l.pathname}${l.search}`}</output>;
}

function renderApp(path: string, settings: Record<string, unknown> = {}) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(SESSION_KEY, {
    user: { id: 'u1', displayName: 'M', role: 'owner', settings },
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

beforeEach(() => {
  localStorage.clear();
  installMatchMedia();
  api = installFakeApi();
  api.set('GET /api/folders', { body: { items: FOLDERS } });
  api.set('GET /api/subscriptions', { body: { items: SUBS } });
  api.set('GET /api/counts', {
    body: { total: 2, folders: { f1: 1, f2: 1 }, subscriptions: { s1: 1, s2: 1 } },
  });
  api.set('GET /api/topics', {
    body: { items: TOPICS.map((t) => ({ id: t.slug, name: t.name })), version: 1 },
  });
  api.set('GET /api/hide-rules', { body: { items: RULES } });
  api.set(UNREAD, page([entry(1), entry(2)]));
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  reportReachable(true);
  toastStore.dismiss();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('copy helpers', () => {
  const lookup = {
    folders: FOLDERS,
    subscriptions: SUBS,
    topics: TOPICS.map((t) => ({ id: t.slug, name: t.name })),
  };
  it('reasons: topic on a folder, keyword on a feed, All feeds, held, and a filter that is gone', () => {
    const by = (id: string | null) => hiddenReason({ hidden: true, hiddenBy: id }, RULES, lookup);
    expect(by('r1')?.text).toBe('Hidden by Sport · World news folder');
    expect(by('r2')?.text).toBe('Hidden by “[QLD]” · this feed');
    expect(by('r3')?.text).toBe('Hidden by Sport · All feeds');
    expect(by(null)).toEqual({ kind: 'held', text: 'Waiting for topics' });
    expect(by('nope')?.text).toBe('Hidden by a filter');
    expect(by('unknown')?.text).toBe('Hidden by a filter');
    expect(hiddenReason({ hidden: false, hiddenBy: null }, RULES, lookup)).toBeNull();
  });
  it('a long keyword is cut to 30 characters in the reason', () => {
    const long: HideRule = {
      ...RULES[1]!,
      id: 'long',
      match: { kind: 'keyword', text: 'x'.repeat(50), in: 'title' },
    };
    expect(hiddenReason({ hidden: true, hiddenBy: 'long' }, [long], lookup)?.text).toContain(
      `“${'x'.repeat(30)}…”`,
    );
  });
  it('toasts say what changed', () => {
    expect(savedMessage('added', { hidden: 38, shown: 0 })).toBe(
      'Filter added. 38 articles hidden.',
    );
    expect(savedMessage('added', { hidden: 1, shown: 0 })).toBe('Filter added. 1 article hidden.');
    expect(savedMessage('added', { hidden: 0, shown: 0 })).toBe('Filter added.');
    expect(savedMessage('saved', { hidden: 12, shown: 3 })).toBe(
      'Filter saved. 12 articles hidden, 3 back.',
    );
    expect(deletedMessage({ hidden: 0, shown: 14 })).toBe('Filter deleted. 14 articles are back.');
    expect(deletedMessage({ hidden: 0, shown: 1 })).toBe('Filter deleted. 1 article is back.');
    expect(deletedMessage({ hidden: 0, shown: 0 })).toBe('Filter deleted.');
  });
  it('the retry time is a local clock time, tomorrow when it is not today, and "tomorrow" with no header', () => {
    expect(retryTimeText(null)).toBe('tomorrow');
    expect(retryTimeText(3600, NOW)).toMatch(/^after \d{1,2}:\d{2} (am|pm)$/);
    expect(retryTimeText(3 * 86_400, NOW)).toMatch(/^tomorrow after /);
  });
});

describe('Settings: the Filters row and the Filters page', () => {
  it('the Settings row shows the count and opens the page, which groups filters by where they apply', async () => {
    renderApp('/settings');
    const row = await screen.findByRole('link', { name: /Filters/ });
    expect(await within(row).findByText('3 filters')).toBeInTheDocument();
    await userEvent.click(row);
    expect(screen.getByTestId('url')).toHaveTextContent('/settings/filters');
    const headings = (await screen.findAllByRole('heading', { level: 2 })).map(
      (h) => h.textContent,
    );
    // All feeds first, then folders, then feeds, then About filters.
    expect(headings.slice(0, 3)).toEqual(['All feeds', 'World news', 'OzBargain']);
    expect(headings).toContain('About filters');
    expect(screen.getByText('Delays all new articles by up to 15 minutes.')).toBeInTheDocument();
    // TID-087 AC14: the About filters bullet.
    expect(
      screen.getByText(
        'Topic filters wait for each new article to be tagged, usually within 15 minutes. Keyword filters apply at once.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Edit filter: hide Sport in World news' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Delete filter: hide “[QLD]” in OzBargain' }),
    ).toBeInTheDocument();
  });

  it('empty: says what a filter is for, with Add filter still there', async () => {
    api.set('GET /api/hide-rules', { body: { items: [] } });
    renderApp('/settings/filters');
    expect(await screen.findByText('No filters yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add filter' })).toBeInTheDocument();
    expect(screen.queryByText('About filters')).not.toBeInTheDocument();
  });

  it('error: a retry card, and Add filter is aria-disabled', async () => {
    api.set('GET /api/hide-rules', {
      status: 500,
      body: { error: { code: 'internal', message: 'x' } },
    });
    renderApp('/settings/filters');
    expect(
      await screen.findByText("Couldn't load your filters. Check your connection."),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add filter' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('delete is optimistic with an Undo toast; Undo creates it again with restore:true', async () => {
    let live = RULES;
    api.set('GET /api/hide-rules', () => ({ body: { items: live } }));
    api.set('DELETE /api/hide-rules/r2', () => {
      live = RULES.filter((r) => r.id !== 'r2');
      return { body: { changed: { hidden: 0, shown: 14 } } };
    });
    api.set('POST /api/hide-rules', {
      status: 201,
      body: { rule: RULES[1], changed: { hidden: 14, shown: 0 } },
    });
    renderApp('/settings/filters');
    const del = await screen.findByRole('button', {
      name: 'Delete filter: hide “[QLD]” in OzBargain',
    });
    await userEvent.click(del);
    await waitFor(() => expect(screen.queryByText('“[QLD]”')).not.toBeInTheDocument());
    expect(await screen.findByText('Filter deleted. 14 articles are back.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(api.calls.some((c) => c.method === 'POST')).toBe(true));
    expect(api.calls.find((c) => c.method === 'POST')?.body).toEqual({
      scope: { kind: 'feed', id: 's2' },
      match: { kind: 'keyword', text: '[QLD]', in: 'title' },
      restore: true,
    });
    expect(await screen.findByText('Filter restored.')).toBeInTheDocument();
  });

  it('a failed delete brings the row back and says so', async () => {
    api.set('DELETE /api/hide-rules/r2', {
      status: 500,
      body: { error: { code: 'internal', message: 'x' } },
    });
    renderApp('/settings/filters');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Delete filter: hide “[QLD]” in OzBargain' }),
    );
    expect(await screen.findByText("Couldn't delete the filter. Try again.")).toBeInTheDocument();
    expect(await screen.findByText('“[QLD]”')).toBeInTheDocument();
  });

  it('Undo refused by the daily cap says when to try again', async () => {
    api.set('DELETE /api/hide-rules/r2', { body: { changed: { hidden: 0, shown: 3 } } });
    api.set('POST /api/hide-rules', {
      status: 429,
      headers: { 'Retry-After': '3600' },
      body: { error: { code: 'rate_limited', message: 'x', details: { wouldChange: 9000 } } },
    });
    renderApp('/settings/filters');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Delete filter: hide “[QLD]” in OzBargain' }),
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(
      await screen.findByText(/Can't restore it today: too many changes\. Add it again after /),
    ).toBeInTheDocument();
  });
});

describe('the filter editor', () => {
  async function openEditor() {
    renderApp('/settings/filters');
    await userEvent.click(await screen.findByRole('button', { name: 'Add filter' }));
    return within(await screen.findByRole('dialog', { name: 'Add filter' }));
  }

  it('Save validates on press: each message, focus on the first invalid control', async () => {
    const ed = await openEditor();
    await userEvent.click(ed.getByRole('button', { name: 'Save filter' }));
    expect((await ed.findAllByText('Choose a topic to continue.')).length).toBeGreaterThan(0);
    expect(ed.getAllByText('Choose where this applies.').length).toBeGreaterThan(0);
    expect(api.calls.some((c) => c.method === 'POST')).toBe(false);

    await userEvent.click(ed.getByRole('radio', { name: 'Keyword' }));
    await userEvent.click(ed.getByRole('button', { name: 'Save filter' }));
    expect((await ed.findAllByText('Enter a keyword to continue.')).length).toBeGreaterThan(0);
    await fill(userEvent, ed.getByRole('textbox', { name: 'Keyword' }), 'a');
    await userEvent.click(ed.getByRole('button', { name: 'Save filter' }));
    expect((await ed.findAllByText('Use at least 2 characters.')).length).toBeGreaterThan(0);
    await fill(userEvent, ed.getByRole('textbox', { name: 'Keyword' }), 'b');
    expect(ed.queryAllByText('Use at least 2 characters.')).toHaveLength(0);

    await userEvent.click(ed.getByRole('radio', { name: 'A folder' }));
    await userEvent.click(ed.getByRole('button', { name: 'Save filter' }));
    expect((await ed.findAllByText('Choose a folder to continue.')).length).toBeGreaterThan(0);
  });

  it('keeps what was typed when switching kind and back, and shows the wait note for a topic', async () => {
    const ed = await openEditor();
    await userEvent.click(ed.getByRole('radio', { name: 'Keyword' }));
    await fill(userEvent, ed.getByRole('textbox', { name: 'Keyword' }), '[QLD]');
    await userEvent.click(ed.getByRole('radio', { name: 'Topic' }));
    await userEvent.click(ed.getByRole('radio', { name: 'A folder' }));
    await userEvent.selectOptions(ed.getByLabelText('Folder'), 'f1');
    expect(
      ed.getByText(
        'New articles in World news show up to 15 minutes late, while Tidings works out their topic.',
      ),
    ).toBeInTheDocument();
    await userEvent.click(ed.getByRole('radio', { name: 'All feeds' }));
    expect(ed.getByText('Every new article will wait.')).toBeInTheDocument();
    // TID-087 AC14: the All feeds warning.
    expect(
      ed.getByText(
        /usually within 15 minutes\. Everything you follow will arrive up to 15 minutes late\. A keyword filter has no delay\./,
      ),
    ).toBeInTheDocument();
    await userEvent.click(ed.getByRole('radio', { name: 'Keyword' }));
    expect(ed.getByRole('textbox', { name: 'Keyword' })).toHaveValue('[QLD]');
    expect(ed.queryByText('Every new article will wait.')).not.toBeInTheDocument();
  });

  it('previews 800 ms after the last change, never per keystroke, and saves with a toast', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.set('POST /api/hide-rules/preview', { body: { matches: 24, unread: 9 } });
    api.set('POST /api/hide-rules', {
      status: 201,
      body: { rule: RULES[1], changed: { hidden: 24, shown: 0 } },
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp('/settings/filters');
    await user.click(await screen.findByRole('button', { name: 'Add filter' }));
    const ed = within(await screen.findByRole('dialog', { name: 'Add filter' }));
    expect(ed.getByTestId('rule-preview')).toHaveTextContent(
      'Fill this in to see how many articles it would hide.',
    );
    await user.click(ed.getByRole('radio', { name: 'Keyword' }));
    await fill(user, ed.getByRole('textbox', { name: 'Keyword' }), '[QLD]');
    await user.click(ed.getByRole('radio', { name: 'A feed' }));
    await user.selectOptions(ed.getByLabelText('Feed'), 's2');
    const previews = () => api.calls.filter((c) => c.path === '/api/hide-rules/preview');
    expect(previews()).toHaveLength(0);
    await act(() => vi.advanceTimersByTimeAsync(600));
    expect(previews()).toHaveLength(0);
    await act(() => vi.advanceTimersByTimeAsync(300));
    await waitFor(() => expect(previews()).toHaveLength(1));
    expect(await ed.findByText(/Would hide/)).toHaveTextContent(
      'Would hide 24 articles now (9 unread).',
    );
    await user.click(ed.getByRole('button', { name: 'Save filter' }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Add filter' })).not.toBeInTheDocument(),
    );
    expect(await screen.findByText('Filter added. 24 articles hidden.')).toBeInTheDocument();
  });

  it('stops after 6 previews in a session ("Preview paused"), and Check again runs one more', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.set('POST /api/hide-rules/preview', { body: { matches: 0, unread: 0 } });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp('/settings/filters');
    await user.click(await screen.findByRole('button', { name: 'Add filter' }));
    const ed = within(await screen.findByRole('dialog', { name: 'Add filter' }));
    await user.click(ed.getByRole('radio', { name: 'Keyword' }));
    await user.click(ed.getByRole('radio', { name: 'All feeds' }));
    const previews = () => api.calls.filter((c) => c.path === '/api/hide-rules/preview');
    const field = ed.getByRole('textbox', { name: 'Keyword' });
    for (let i = 0; i < 6; i++) {
      await user.clear(field);
      await user.type(field, `word${i}`);
      await act(() => vi.advanceTimersByTimeAsync(900));
      await waitFor(() => expect(previews()).toHaveLength(i + 1));
    }
    await user.clear(field);
    await user.type(field, 'seventh');
    await act(() => vi.advanceTimersByTimeAsync(900));
    expect(previews()).toHaveLength(6);
    expect(ed.getByTestId('rule-preview')).toHaveTextContent('Preview paused.');
    await user.click(ed.getByRole('button', { name: 'Check again' }));
    await act(() => vi.advanceTimersByTimeAsync(900));
    await waitFor(() => expect(previews()).toHaveLength(7));
    // Going back to a definition already counted is free.
    await user.clear(field);
    await user.type(field, 'word0');
    await act(() => vi.advanceTimersByTimeAsync(900));
    expect(previews()).toHaveLength(7);
    expect(ed.getByTestId('rule-preview')).toHaveTextContent('No current articles match.');
  });

  it('server answers show in a banner and keep the sheet open: duplicate, limit, and the daily cap', async () => {
    const user = userEvent.setup();
    api.set('POST /api/hide-rules/preview', { body: { matches: 1, unread: 1 } });
    const answers = [
      { status: 409, body: { error: { code: 'conflict', message: 'x' } } },
      { status: 422, body: { error: { code: 'limit_reached', message: 'x' } } },
      {
        status: 429,
        headers: { 'Retry-After': '3600' },
        body: { error: { code: 'rate_limited', message: 'x', details: { wouldChange: 4200 } } },
      },
      {
        status: 429,
        headers: { 'Retry-After': '3600' },
        body: {
          error: {
            code: 'rate_limited',
            message: 'x',
            details: { wouldChange: 0, limit: 'saves' },
          },
        },
      },
    ];
    let n = 0;
    api.set('POST /api/hide-rules', () => answers[n++]!);
    renderApp('/settings/filters');
    await user.click(await screen.findByRole('button', { name: 'Add filter' }));
    const ed = within(await screen.findByRole('dialog', { name: 'Add filter' }));
    await user.click(ed.getByRole('radio', { name: 'Keyword' }));
    await fill(user, ed.getByRole('textbox', { name: 'Keyword' }), 'Sponsored');
    await user.click(ed.getByRole('radio', { name: 'All feeds' }));
    await user.click(ed.getByRole('button', { name: 'Save filter' }));
    expect(await ed.findByText('You already have this filter.')).toBeInTheDocument();
    await user.click(ed.getByRole('button', { name: 'Save filter' }));
    expect(
      await ed.findByText('You have 100 filters, which is the limit. Delete one to add another.'),
    ).toBeInTheDocument();
    await user.click(ed.getByRole('button', { name: 'Save filter' }));
    expect(await ed.findByText('Too many changes today.')).toBeInTheDocument();
    expect(ed.getByText(/about 4,200 articles/)).toBeInTheDocument();
    // Save stays blocked until a control changes.
    expect(ed.getByRole('button', { name: 'Save filter' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await user.click(ed.getByRole('radio', { name: 'Title or summary' }));
    expect(ed.getByRole('button', { name: 'Save filter' })).not.toHaveAttribute('aria-disabled');
    // The 30-saves-a-day cap has its own words and blocks Save the same way.
    await user.click(ed.getByRole('button', { name: 'Save filter' }));
    expect(await ed.findByText(/changed filters 30 times today/)).toBeInTheDocument();
    expect(ed.getByRole('button', { name: 'Save filter' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByRole('dialog', { name: 'Add filter' })).toBeInTheDocument();
  });

  it('a keyword with [, % and _ is sent and shown as text', async () => {
    const user = userEvent.setup();
    api.set('POST /api/hide-rules/preview', { body: { matches: 0, unread: 0 } });
    api.set('POST /api/hide-rules', {
      status: 201,
      body: { rule: RULES[1], changed: { hidden: 0, shown: 0 } },
    });
    renderApp('/settings/filters');
    await user.click(await screen.findByRole('button', { name: 'Add filter' }));
    const ed = within(await screen.findByRole('dialog', { name: 'Add filter' }));
    await user.click(ed.getByRole('radio', { name: 'Keyword' }));
    await fill(user, ed.getByRole('textbox', { name: 'Keyword' }), '100% [VIC] a_b');
    await user.click(ed.getByRole('radio', { name: 'All feeds' }));
    await user.click(ed.getByRole('button', { name: 'Save filter' }));
    await waitFor(() =>
      expect(api.calls.some((c) => c.method === 'POST' && c.path === '/api/hide-rules')).toBe(true),
    );
    expect(
      api.calls.find((c) => c.method === 'POST' && c.path === '/api/hide-rules')?.body,
    ).toEqual({
      scope: { kind: 'all' },
      match: { kind: 'keyword', text: '100% [VIC] a_b', in: 'title' },
    });
  });
});

describe('Manage: Filters for a folder or a feed', () => {
  it('the folder row has a Filters button with the count; the sheet lists its own and inherited filters', async () => {
    renderApp('/manage');
    const btn = await screen.findByRole('button', { name: 'Filters for World news, 1 filter' });
    expect(screen.getByText(/1 feed · 1 filter/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Filters for Deals, none' })).toBeInTheDocument();
    await userEvent.click(btn);
    const dlg = within(await screen.findByRole('dialog', { name: 'Filters for World news' }));
    expect(dlg.getAllByText('Sport')).toHaveLength(2);
    expect(dlg.getByText('Also applies here')).toBeInTheDocument();
    expect(dlg.getByText('Topic · from All feeds')).toBeInTheDocument();
    expect(dlg.getByRole('link', { name: 'Edit these in Settings' })).toHaveAttribute(
      'href',
      '/settings/filters',
    );
    // Add filter opens the editor with this folder chosen.
    await userEvent.click(dlg.getByRole('button', { name: 'Add filter' }));
    const ed = within(await screen.findByRole('dialog', { name: 'Add filter' }));
    expect(ed.getByRole('radio', { name: 'A folder' })).toBeChecked();
    expect(ed.getByLabelText('Folder')).toHaveValue('f1');
  });

  it('the feed options sheet has a Filters button after Move to folder, with its count', async () => {
    renderApp('/manage');
    await userEvent.click(await screen.findByRole('button', { name: 'OzBargain, options' }));
    const dlg = within(await screen.findByRole('dialog', { name: 'OzBargain' }));
    const names = dlg.getAllByRole('button').map((b) => b.textContent);
    expect(names.indexOf('Move to folder') + 1).toBe(
      names.findIndex((t) => t?.startsWith('Filters')),
    );
    expect(dlg.getByRole('button', { name: /^Filters/ })).toHaveTextContent('1');
    await userEvent.click(dlg.getByRole('button', { name: /^Filters/ }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Filters for OzBargain' }));
    expect(sheet.getByText('“[QLD]”')).toBeInTheDocument();
    expect(sheet.getByText('Topic · from All feeds')).toBeInTheDocument();
  });
});

describe('Show hidden and the hidden list', () => {
  const panel = async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Filters' }));
    return within(await screen.findByRole('dialog', { name: 'Filters' }));
  };

  it('the switch shows the count (asked when the panel opens), and Manage filters links to the page', async () => {
    api.set('GET /api/counts/hidden?view=all', { body: { count: 14, capped: false } });
    renderApp('/all');
    await screen.findByText('Title 1');
    expect(api.calls.some((c) => c.path.startsWith('/api/counts/hidden'))).toBe(false);
    const p = await panel();
    expect(await p.findByText('14 articles')).toBeInTheDocument();
    expect(p.getByRole('switch', { name: 'Show hidden' })).toHaveAccessibleDescription(
      '14 articles',
    );
    expect(p.getByRole('link', { name: 'Manage filters' })).toHaveAttribute(
      'href',
      '/settings/filters',
    );
  });

  it.each([
    [{ count: 1, capped: false }, '1 article', false],
    [{ count: 1000, capped: true }, '1,000+ articles', false],
    [{ count: 0, capped: false }, 'Nothing hidden here', true],
  ])('count line %j reads "%s" (switch disabled: %s)', async (body, line, disabled) => {
    api.set('GET /api/counts/hidden?view=all', { body });
    renderApp('/all');
    await screen.findByText('Title 1');
    const p = await panel();
    expect(await p.findByText(line)).toBeInTheDocument();
    const sw = p.getByRole('switch', { name: 'Show hidden' });
    if (disabled) expect(sw).toHaveAttribute('aria-disabled', 'true');
    else expect(sw).not.toHaveAttribute('aria-disabled');
  });

  it('a failed count says so and leaves the switch usable', async () => {
    api.set('GET /api/counts/hidden?view=all', {
      status: 500,
      body: { error: { code: 'internal', message: 'x' } },
    });
    renderApp('/all');
    await screen.findByText('Title 1');
    const p = await panel();
    expect(await p.findByText("Couldn't count")).toBeInTheDocument();
    expect(p.getByRole('switch', { name: 'Show hidden' })).not.toHaveAttribute('aria-disabled');
  });

  it('turning it on sets ?hidden=1 (replace), drops ?topic=, and shows the hidden list with reasons and no tick', async () => {
    api.set('GET /api/counts/hidden?view=all', { body: { count: 2, capped: false } });
    api.set('GET /api/entries?view=all&state=unread&limit=50&topic=sport', page([]));
    api.set(
      HIDDEN,
      page([
        entry(7, { hidden: true, hiddenBy: 'r1', title: 'Lewis wins the sprint' }),
        entry(8, { hidden: true, hiddenBy: null, title: 'Fresh arrival' }),
      ]),
    );
    renderApp('/all?topic=sport&state=unread', { topicChips: ['sport'] });
    await screen.findByRole('button', { name: 'Filters' });
    const p = await panel();
    await userEvent.click(await p.findByRole('switch', { name: 'Show hidden' }));
    expect(screen.getByTestId('url')).toHaveTextContent('/all?state=unread&hidden=1');
    expect(await screen.findByText('Lewis wins the sprint')).toBeInTheDocument();
    expect(screen.getByText('Hidden by Sport · World news folder')).toBeInTheDocument();
    expect(screen.getByText('Waiting for topics')).toBeInTheDocument();
    expect(screen.getByTestId('hidden-card')).toHaveAccessibleName('Hidden articles');
    // TID-087 AC14: the mode card says how long a held article waits.
    expect(screen.getByTestId('hidden-card')).toHaveTextContent(
      'Articles marked Waiting for topics are held until Tidings has tagged them, usually within 15 minutes.',
    );
    expect(screen.getByTestId('header-hidden')).toHaveTextContent('Hidden articles');
    expect(document.title).toBe('Hidden - All articles - Tidings');
    expect(screen.queryByRole('button', { name: 'Mark all as read' })).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /topic/i })).not.toBeInTheDocument();
    // Unread only keeps its value but is not used here; Recommended order is gone.
    const unread = p.getByRole('switch', { name: 'Unread only' });
    expect(unread).toHaveAttribute('aria-disabled', 'true');
    expect(unread).toBeChecked();
    expect(p.getByText('Not used while showing hidden articles')).toBeInTheDocument();
    expect(p.queryByRole('switch', { name: 'Recommended order' })).not.toBeInTheDocument();
    expect(screen.getByTestId('filter-dot')).toBeInTheDocument();
    // Back to normal list.
    await userEvent.click(
      within(screen.getByTestId('hidden-card')).getByRole('button', {
        name: 'Back to normal list',
      }),
    );
    expect(screen.getByTestId('url')).not.toHaveTextContent('hidden=1');
    expect(screen.queryByTestId('hidden-card')).not.toBeInTheDocument();
  });

  it('opens straight into the hidden list from ?hidden=1 and its empty state offers the way out', async () => {
    api.set('GET /api/entries?view=folder&state=all&limit=50&id=f1&hidden=only', page([]));
    renderApp('/folders/f1?hidden=1');
    expect(await screen.findByText('Nothing hidden here')).toBeInTheDocument();
    expect(
      screen.getByText('Articles your filters hide in World news will show here.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Manage filters' })).toHaveAttribute(
      'href',
      '/settings/filters',
    );
    await userEvent.click(screen.getAllByRole('button', { name: 'Back to normal list' })[0]!);
    expect(screen.getByTestId('url')).toHaveTextContent(/^\/folders\/f1$/);
  });

  it('hidden rows are not marked read on scroll and keep their own cache', async () => {
    api.set(HIDDEN, page([entry(7, { hidden: true, hiddenBy: 'r1' })]));
    renderApp('/all?hidden=1');
    await screen.findByText('Title 7');
    expect(
      client.getQueryData(['entries', 'all', null, 'all', 'newest', null, true, false]),
    ).toBeDefined();
    expect(
      client.getQueryData(['entries', 'all', null, 'all', 'newest', null, false, false]),
    ).toBeUndefined();
    expect(api.calls.filter((c) => c.method === 'POST' || c.method === 'PATCH')).toHaveLength(0);
  });
});
