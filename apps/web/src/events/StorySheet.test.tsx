import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DevelopingStory, Entry, EntrySummary, EventResponse } from '@tidings/shared';
import { App } from '../App';
import { reportReachable } from '../lib/connectivity';
import { SESSION_KEY } from '../lib/session';
import { installFakeApi } from '../test-api';
import { installMatchMedia, type FakeMedia } from '../test-utils';

// TID-089 (owner request 2026-12-29): the developing-story screen as a bottom sheet below lg, and the
// article sheet stacked on it, through the whole app against a fake API. The shared motion and gesture
// rules are tested in lib/useBottomSheet.test.tsx; layout and paint in e2e/specs/tid-089-breaking-news.

const NOW = Date.parse('2026-11-17T12:00:00Z');
const entry = (id: number): Entry => ({
  id: String(id),
  subscriptionId: 's1',
  feedTitle: 'Feed',
  title: `Title ${id}`,
  author: null,
  url: `https://example.com/${id}`,
  summary: 'S',
  imageUrl: null,
  publishedAt: new Date(NOW - id * 3_600_000).toISOString(),
  isRead: false,
  isStarred: false,
  topics: [],
  hidden: false,
  hiddenBy: null,
  story: null,
  contentHtml: `<p>Body ${id}</p>`,
});
const summary = (e: Entry): EntrySummary => {
  const rest: Partial<Entry> = { ...e };
  delete rest.contentHtml;
  return rest as EntrySummary;
};
const entries = [entry(1), entry(2)];
const story: DevelopingStory = {
  id: '7',
  heading: 'Big news',
  unread: 2,
  total: 2,
  sources: 1,
  newestAt: entries[0]!.publishedAt!,
  headlines: entries.map(summary),
  members: entries.map((e) => ({ id: e.id, subscriptionId: 's1', isRead: false })),
};

let media: FakeMedia;
function Where() {
  return <output data-testid="path">{useLocation().pathname}</output>;
}
function start(path: string, { standalone = false, desktop = false, reduced = false } = {}) {
  media = installMatchMedia({
    'display-mode: standalone': standalone,
    'min-width: 1024px': desktop,
    'prefers-reduced-motion': reduced,
  });
  const api = installFakeApi();
  api.set('GET /api/folders', { body: { items: [] } });
  api.set('GET /api/subscriptions', { body: { items: [] } });
  api.set('GET /api/counts', { body: { total: 2, folders: {}, subscriptions: {} } });
  api.set('GET /api/entries?view=all&state=unread&limit=50', {
    body: { items: [], nextCursor: null, asOf: new Date(NOW).toISOString(), breaking: [story] },
  });
  api.set('GET /api/events/7', {
    body: { ...story, items: entries.map(summary), storyKeys: [null, null] } as EventResponse,
  });
  for (const e of entries) {
    api.set(`GET /api/entries/${e.id}`, { body: e });
    api.set(`PATCH /api/entries/${e.id}`, { body: { ...summary(e), isRead: true } });
  }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(SESSION_KEY, {
    user: { id: 'u1', displayName: 'M', role: 'owner', settings: {} },
    setupRequired: false,
    mustAddPasskey: false,
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <App />
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const path = () => screen.getByTestId('path').textContent;
const sheet = () => screen.getByTestId('story-sheet');
const title = () => screen.getByRole('heading', { level: 1, name: 'Big news' });
const atRest = (el: HTMLElement) => {
  expect(el).not.toHaveAttribute('style');
  expect(el).not.toHaveAttribute('data-moving');
};
const gone = () =>
  waitFor(() => expect(screen.queryByTestId('story-sheet')).toBeNull(), { timeout: 1500 });
async function openStory(options?: Parameters<typeof start>[1]) {
  start('/all', options);
  const user = userEvent.setup();
  const link = await screen.findByRole('link', { name: /Big news/ });
  await user.click(link);
  await screen.findByTestId('story-sheet');
  return { user, link };
}
async function openSettled(options?: Parameters<typeof start>[1]) {
  const opened = await openStory(options);
  await waitFor(() => expect(title()).toHaveFocus(), { timeout: 1500 });
  atRest(sheet());
  return opened;
}

beforeEach(() => {
  localStorage.clear();
  Object.defineProperty(window, 'innerWidth', { value: 375, configurable: true });
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  reportReachable(true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the story sheet below lg', () => {
  it('rises from below as a dialog with a grabber and an X, then takes focus with nothing inline', async () => {
    await openStory();
    expect(sheet().style.transition).toBe('transform 300ms var(--ease-ios) 0ms');
    expect(sheet().style.transform).toBe('translateY(0px)');
    expect(sheet()).toHaveAttribute('data-moving');
    await waitFor(() => expect(title()).toHaveFocus(), { timeout: 1500 });
    atRest(sheet());
    expect(screen.getByRole('dialog', { name: 'Big news' })).toBe(sheet());
    expect(sheet()).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByTestId('story-grabber')).toHaveAttribute('aria-hidden', 'true');
    const x = screen.getByRole('button', { name: 'Close story' });
    expect(sheet().querySelector('button')).toBe(x);
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    // No title pill below lg: the heading is only in the content.
    expect(screen.getByTestId('story-sheet').querySelector('header p')).toBeNull();
    expect(screen.getByTestId('list-underlay')).toHaveAttribute('inert');
  });

  it.each(['X', 'Escape'])('%s plays the open in reverse, then returns focus', async (how) => {
    const { user, link } = await openSettled();
    if (how === 'X') await user.click(screen.getByRole('button', { name: 'Close story' }));
    else await user.keyboard('{Escape}');
    expect(sheet().style.transform).toBe('translateY(calc(100% + 12px))');
    expect(path()).toBe('/all/d/7');
    await gone();
    expect(path()).toBe('/all');
    await waitFor(() => expect(link).toHaveFocus());
  });

  it('a direct link shows it at rest, and closing goes to the parent list', async () => {
    start('/all/d/7');
    const user = userEvent.setup();
    await screen.findByRole('heading', { level: 1, name: 'Big news' });
    atRest(sheet());
    await user.click(screen.getByRole('button', { name: 'Close story' }));
    await gone();
    expect(path()).toBe('/all');
  });

  it('with reduced motion it fades, with no translation', async () => {
    const { user } = await openStory({ reduced: true });
    expect(sheet()).toHaveClass('sheet-fade');
    expect(sheet().style.transform).toBe('');
    await waitFor(() => expect(title()).toHaveFocus(), { timeout: 1500 });
    await user.click(screen.getByRole('button', { name: 'Close story' }));
    expect(sheet()).toHaveAttribute('data-leaving');
    expect(sheet().style.opacity).toBe('0');
    await gone();
  });

  it('is unchanged from lg: Back, no dialog, no grabber, no sheet motion', async () => {
    await openStory({ desktop: true });
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByTestId('story-grabber')).toBeNull();
    atRest(sheet());
    expect(media).toBeTruthy();
  });
});

describe('the article sheet stacked on the story sheet', () => {
  it.each([false, true])(
    'covers it, takes Escape first, and returns to it (installed app: %s)',
    async (standalone) => {
      const { user } = await openSettled({ standalone });
      const scroller = screen.getByTestId('story-scroll');
      scroller.scrollTop = 120;
      const headline = screen.getByRole('link', { name: /Title 2/ });
      await user.click(headline);
      const article = await screen.findByTestId('article-sheet');
      expect(path()).toBe('/all/d/7/a/2');
      expect(sheet()).toHaveAttribute('inert');
      expect(article.closest('[inert]')).toBeNull();
      // Later in the tree, so it paints above (the story sheet also has the lower z-index).
      expect(
        sheet().compareDocumentPosition(article) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      atRest(sheet()); // no scale-back or nudge of the sheet underneath
      await waitFor(() => expect(article).not.toHaveAttribute('data-moving'), { timeout: 1500 });

      await user.keyboard('{Escape}');
      expect(sheet().style.transform).toBe('');
      await waitFor(() => expect(screen.queryByTestId('article-sheet')).toBeNull(), {
        timeout: 1500,
      });
      expect(path()).toBe('/all/d/7');
      expect(sheet()).not.toHaveAttribute('inert');
      expect(screen.getByTestId('story-scroll')).toBe(scroller);
      expect(scroller.scrollTop).toBe(120);
      atRest(sheet()); // it did not rise again
      await waitFor(() => expect(headline).toHaveFocus());

      await act(async () => void (await user.keyboard('{Escape}')));
      await gone();
      expect(path()).toBe('/all');
    },
  );
});
