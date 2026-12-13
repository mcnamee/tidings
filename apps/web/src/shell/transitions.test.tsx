import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Entry, EntrySummary } from '@tidings/shared';
import { App } from '../App';
import { reportReachable } from '../lib/connectivity';
import { SESSION_KEY } from '../lib/session';
import { installFakeApi, type FakeApi } from '../test-api';
import { installMatchMedia } from '../test-utils';

// TID-058: native-feel transitions. Pulling a list down stretches its content, never the header.
// (The article's slide became the bottom sheet of TID-088: reader/ArticleSheet.test.tsx.)
// (Setup shared in shape with layers.test.tsx.) TID-055: the swipe gestures on a phone in the installed app. The article is a layer above its
// list (the list stays mounted, inert and hidden, and moves with the finger); the drawer keeps
// the same element from the first peek through to open, and through a swipe-close.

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

let api: FakeApi;
function Where() {
  const l = useLocation();
  return <output data-testid="path">{`${l.pathname}${l.search}`}</output>;
}
function renderApp(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(SESSION_KEY, {
    user: { id: 'u1', displayName: 'M', role: 'owner', settings: {} },
    setupRequired: false,
    mustAddPasskey: false,
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <App />
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  installMatchMedia({ 'display-mode: standalone': true });
  Object.defineProperty(window, 'innerWidth', { value: 375, configurable: true });
  api = installFakeApi();
  const entries = [entry(1), entry(2)];
  api.set('GET /api/folders', { body: { items: [] } });
  api.set('GET /api/subscriptions', { body: { items: [] } });
  api.set('GET /api/counts', { body: { total: 2, folders: {}, subscriptions: {} } });
  api.set('GET /api/entries?view=all&state=unread&limit=50', {
    body: { items: entries.map(summary), nextCursor: null, asOf: new Date(NOW).toISOString() },
  });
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
});

const ready = async () => {
  await screen.findByRole('link', { name: /Title 1/ });
};
describe('pull to refresh stretches the content, not the header (TID-058)', () => {
  const header = () => screen.getByRole('banner').parentElement as HTMLElement;
  const content = () => screen.getByRole('list').closest('div.relative') as HTMLElement;
  // TID-069: the window is the scroller; touches on the content bubble up to it.
  const main = () => screen.getByTestId('main-scroll');

  it('moves the list content down with resistance and leaves the header alone, then springs back', async () => {
    renderApp('/all');
    await ready();
    fireEvent.touchStart(main(), { touches: [{ clientY: 100 }] });
    const move = (y: number) =>
      fireEvent.touchMove(main(), { touches: [{ clientY: y }], cancelable: true });
    move(140);
    expect(content().style.transform).toBe('translateY(20px)'); // half the finger travel
    expect(header().style.transform).toBe('');
    expect(screen.getByText('Pull to refresh')).toBeInTheDocument();
    move(600); // far past the threshold: stiffer, and capped
    const px = parseFloat(content().style.transform.slice(11));
    expect(px).toBeGreaterThan(64);
    expect(px).toBeLessThan(104);
    expect(header().style.transform).toBe('');
    expect(screen.getByText('Release to refresh')).toBeInTheDocument();
    fireEvent.touchEnd(main());
    await waitFor(() => expect(content().style.transform).toBe(''), { timeout: 2000 });
    expect(header().style.transform).toBe('');
  });

  it('a pull does not block ordinary scrolling: only a downward pull from the top is cancelled', async () => {
    renderApp('/all');
    await ready();
    fireEvent.touchStart(main(), { touches: [{ clientY: 300 }] });
    // Scrolling up is never cancelled (and there is no JS stretch at the bottom any more).
    const up = new TouchEvent('touchmove', {
      touches: [{ clientY: 200 } as Touch],
      cancelable: true,
      bubbles: true,
    });
    act(() => void main().dispatchEvent(up));
    expect(up.defaultPrevented).toBe(false);
    const down = new TouchEvent('touchmove', {
      touches: [{ clientY: 380 } as Touch],
      cancelable: true,
      bubbles: true,
    });
    act(() => void main().dispatchEvent(down));
    expect(down.defaultPrevented).toBe(true);
    fireEvent.touchEnd(main());
  });

  it('with reduced motion nothing stretches, the indicator still shows', async () => {
    installMatchMedia({ 'prefers-reduced-motion': true });
    renderApp('/all');
    await ready();
    fireEvent.touchStart(main(), { touches: [{ clientY: 100 }] });
    fireEvent.touchMove(main(), { touches: [{ clientY: 300 }] });
    expect(await screen.findByText('Release to refresh')).toBeInTheDocument();
    expect(content().style.transform).toBe('');
    fireEvent.touchEnd(main());
  });
});
