import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation, useNavigate, useNavigationType } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Entry, EntrySummary } from '@tidings/shared';
import { App } from '../App';
import { reportReachable } from '../lib/connectivity';
import { SESSION_KEY } from '../lib/session';
import { installFakeApi, type FakeApi } from '../test-api';
import { installMatchMedia, type FakeMedia } from '../test-utils';

// TID-088: the article as an iOS-style bottom sheet below lg, through the whole app against a fake
// API. The numbers (commit, rubber band, offsets) are unit-tested in lib/sheetMotion.test.ts and
// the gesture's rules in lib/useSheetDrag.test.tsx; here: the frame, the dialog behaviour, the
// motion's inline styles over time, the close paths and the history they end in. Layout and paint
// (the 59 px top edge, the undimmed list and the top shadow, 60 fps) are checked in e2e/specs/tid-088-article-sheet.spec.ts.

const NOW = Date.parse('2026-11-17T12:00:00Z');
const entry = (id: number, over: Partial<Entry> = {}): Entry => ({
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
  ...over,
});
const summary = (e: Entry): EntrySummary => {
  const rest: Partial<Entry> = { ...e };
  delete rest.contentHtml;
  return rest as EntrySummary;
};

let api: FakeApi;
let media: FakeMedia;
let clock = 0;
function Where() {
  const l = useLocation();
  return (
    <output data-testid="path" data-type={useNavigationType()}>{`${l.pathname}${l.search}`}</output>
  );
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
const path = () => screen.getByTestId('path').textContent;
const sheet = () => screen.getByTestId('article-sheet');
const h1 = () => screen.getByRole('heading', { level: 1 });

function load(entries: Entry[], standalone = false) {
  media = installMatchMedia({ 'display-mode: standalone': standalone });
  api = installFakeApi();
  api.set('GET /api/folders', { body: { items: [] } });
  api.set('GET /api/subscriptions', { body: { items: [] } });
  api.set('GET /api/counts', { body: { total: 3, folders: {}, subscriptions: {} } });
  api.set('GET /api/entries?view=all&state=unread&limit=50', {
    body: { items: entries.map(summary), nextCursor: null, asOf: new Date(NOW).toISOString() },
  });
  for (const e of entries) {
    api.set(`GET /api/entries/${e.id}`, { body: e });
    api.set(`PATCH /api/entries/${e.id}`, { body: { ...summary(e), isRead: true } });
  }
}
async function openFirst(entries = [entry(1), entry(2), entry(3)], standalone = false) {
  load(entries, standalone);
  const user = userEvent.setup();
  renderApp('/all');
  const row = await screen.findByRole('link', { name: /Title 1/ });
  await user.click(row);
  await screen.findByTestId('article-sheet');
  return { user, row };
}

beforeEach(() => {
  localStorage.clear();
  Object.defineProperty(window, 'innerWidth', { value: 375, configurable: true });
  clock = 0;
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  reportReachable(true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the frame (AC 1 to 3, 14, 16, 17)', () => {
  it('is a modal dialog named by the article title, holding header, scroller and bar', async () => {
    await openFirst();
    const dialog = await screen.findByRole('dialog', { name: 'Title 1' });
    expect(dialog).toBe(sheet());
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toContainElement(screen.getByTestId('article-layer'));
    expect(dialog).toContainElement(screen.getByTestId('article-scroll'));
    expect(dialog).toContainElement(screen.getByRole('button', { name: 'Close article' }));
    expect(dialog).toContainElement(document.getElementById('bottom-bar'));
    // Owner decision 2026-12-14: no scrim, so nothing dims the list behind the sheet.
    expect(screen.queryByTestId('article-scrim')).toBeNull();
  });

  it('falls back to "Article" while only the skeleton shows', async () => {
    load([entry(1)]);
    api.set('GET /api/entries/1', { body: entry(1), delayMs: 400 } as never);
    renderApp('/all/a/9');
    const dialog = await screen.findByTestId('article-sheet');
    expect(dialog).toHaveAttribute('aria-label', 'Article');
    expect(dialog).toHaveAttribute('aria-labelledby', 'article-title');
  });

  it('has a decorative grabber, no tap action', async () => {
    await openFirst();
    const grabber = screen.getByTestId('article-grabber');
    expect(grabber).toHaveAttribute('aria-hidden', 'true');
    expect(grabber.tagName).toBe('DIV');
    expect(grabber).not.toHaveAttribute('tabindex');
    expect(sheet()).toContainElement(grabber);
  });

  it('the X is the first control in the tab order; Share is the other header control when there is a URL', async () => {
    await openFirst();
    const stops = [...sheet().querySelectorAll<HTMLElement>('a[href], button:not([disabled])')];
    expect(stops[0]).toBe(screen.getByRole('button', { name: 'Close article' }));
    expect(stops[0]).toHaveClass('size-11'); // 44 px
    expect(stops[0]).toHaveClass('glass-ctl');
    expect(stops[1]).toBe(screen.getByRole('button', { name: 'Share article' }));
    expect(stops[1]).toHaveClass('size-11');
    expect(screen.queryByRole('link', { name: 'Open original' })).toBeNull();
  });

  it('has no title pill: the list name is for screen readers only', async () => {
    await openFirst();
    const header = sheet().querySelector('header') as HTMLElement;
    expect(header.querySelector('.glass-title, .hero-title')).toBeNull();
    expect(h1().parentElement).toHaveClass('sr-only');
    expect(h1()).toHaveTextContent('All articles');
  });

  it('has no Share for an entry with no URL, but keeps the X', async () => {
    await openFirst([entry(1, { url: null }), entry(2)]);
    expect(screen.queryByRole('button', { name: 'Share article' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Open original' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Close article' })).toBeInTheDocument();
  });

  it('the page behind is inert and hidden; the toast region is not', async () => {
    await openFirst();
    const under = screen.getByTestId('list-underlay');
    expect(under).toHaveAttribute('inert');
    expect(under).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('Skip to content')).toHaveAttribute('inert');
    const toasts = document.querySelector('[role="status"][aria-live="polite"]');
    expect(toasts?.closest('[inert]') ?? null).toBeNull();
    expect(sheet().closest('[inert]')).toBeNull();
  });

  it('is Back, with no dialog and no grabber, from lg', async () => {
    media = installMatchMedia({ 'min-width: 1024px': true });
    load([entry(1)]);
    media.set('min-width: 1024px', true);
    renderApp('/all/a/1');
    await screen.findByRole('article');
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close article' })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByTestId('article-grabber')).toBeNull();
    expect(sheet()).toHaveClass('lg:contents');
  });
});

describe('opening (AC 4, 5)', () => {
  it('rises from below (no scrim) with the image locked to it and the card settling a beat later, then clears every style', async () => {
    const { row } = await openFirst([
      entry(1, { imageUrl: 'https://img.example.com/a.jpg' }),
      entry(2),
    ]);
    expect(row).toBeTruthy();
    const image = screen.getByTestId('article-hero-img');
    const card = sheet().querySelector<HTMLElement>('.hero-card');
    expect(card).not.toBeNull();
    // At the first frame after the open starts: everything is at its end state with transitions set.
    expect(sheet().style.transition).toContain('transform 300ms');
    expect(sheet().style.transform).toBe('translateY(0px)');
    expect(sheet()).toHaveAttribute('data-moving');
    // The image has no motion of its own: it rides with the sheet.
    expect(image.style.transition).toBe('');
    expect(image.style.transform).toBe('');
    expect(card?.style.transition).toBe('transform 300ms var(--ease-ios) 70ms');
    expect(card?.style.transform).toBe('translateY(0px)');
    // Focus waits for the motion to end (370 ms), then lands on the heading.
    expect(h1()).not.toHaveFocus();
    await waitFor(() => expect(h1()).toHaveFocus(), { timeout: 1500 });
    for (const el of [sheet(), image, card as HTMLElement]) {
      expect(el.style.transform).toBe('');
      expect(el.style.transition).toBe('');
      expect(el.style.opacity).toBe('');
      expect(el.style.willChange).toBe('');
    }
    expect(sheet()).not.toHaveAttribute('data-moving');
  });

  it('the start frame is committed first: below the screen, card 40 px low, image untouched', async () => {
    load([entry(1, { imageUrl: 'https://img.example.com/a.jpg' })]);
    let start: Record<string, string> | null = null;
    // The sheet's layout is read once the start frame is in place: that is the commit.
    const real = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.dataset.testid === 'article-sheet' && !start) {
        const q = (sel: string) => document.querySelector<HTMLElement>(sel);
        start = {
          sheet: this.style.transform,
          image: q('.hero-img')?.style.transform ?? '',
          card: q('.hero-card')?.style.transform ?? '',
          transition: this.style.transition,
        };
      }
      return real.call(this);
    });
    const user = userEvent.setup();
    renderApp('/all');
    await user.click(await screen.findByRole('link', { name: /Title 1/ }));
    await screen.findByTestId('article-sheet');
    expect(start).toEqual({
      sheet: 'translateY(calc(100% + 12px))',
      image: '',
      card: 'translateY(40px)',
      transition: '', // no transition yet: the frame is placed, then the transitions start
    });
  });

  it('an article with no image has no layering: everything just moves with the sheet', async () => {
    await openFirst();
    expect(sheet().querySelector<HTMLElement>('.hero-card')?.style.transition ?? '').toBe('');
    expect(sheet().querySelector<HTMLElement>('.hero-card')?.style.transform ?? '').toBe('');
    expect(sheet().querySelector('.hero-img')).toBeNull();
  });

  it('a direct link or reload shows the sheet at rest, with no motion and no focus move', async () => {
    load([entry(1)]);
    renderApp('/all/a/1');
    await screen.findByRole('article');
    for (const el of [sheet()]) {
      expect(el.style.transition).toBe('');
      expect(el.style.transform).toBe('');
      expect(el.style.opacity).toBe('');
    }
    expect(sheet()).not.toHaveAttribute('data-moving');
    expect(h1()).not.toHaveFocus();
  });

  it('with reduced motion it fades in over 200 ms with no translation, using its own class', async () => {
    load([entry(1, { imageUrl: 'https://img.example.com/a.jpg' }), entry(2)]);
    media.set('prefers-reduced-motion', true);
    const user = userEvent.setup();
    renderApp('/all');
    await user.click(await screen.findByRole('link', { name: /Title 1/ }));
    await screen.findByTestId('article-sheet');
    expect(sheet()).toHaveClass('sheet-fade');
    expect(sheet().style.transform).toBe('');
    expect(screen.getByTestId('article-hero-img').style.transform).toBe('');
    expect(sheet().querySelector<HTMLElement>('.hero-card')?.style.transform).toBe('');
    expect(sheet()).not.toHaveAttribute('data-moving');
    await waitFor(() => expect(h1()).toHaveFocus(), { timeout: 1500 });
    expect(sheet()).not.toHaveClass('sheet-fade');
  });
});

describe('closing by X and Escape (AC 5, 6, 11)', () => {
  it('X plays the open in reverse, then goes back one step in a tab', async () => {
    const { user } = await openFirst([
      entry(1, { imageUrl: 'https://img.example.com/a.jpg' }),
      entry(2),
    ]);
    await waitFor(() => expect(h1()).toHaveFocus(), { timeout: 1500 });
    await user.click(screen.getByRole('button', { name: 'Close article' }));
    expect(sheet().style.transform).toBe('translateY(calc(100% + 12px))');
    expect(sheet().style.transition).toContain('300ms');
    // The image leads with the sheet; the card trails it 60 ms late, 40 px higher, with no fade.
    const card = sheet().querySelector<HTMLElement>('.hero-card');
    expect(card?.style.transform).toBe('translateY(-40px)');
    expect(card?.style.opacity).toBe('');
    expect(card?.style.transition).toBe('transform 300ms var(--ease-ios) 60ms');
    expect(screen.getByTestId('article-hero-img').style.transform).toBe('');
    expect(screen.getByTestId('article-hero-img').style.transition).toBe('');
    expect(path()).toBe('/all/a/1?state=unread'); // the motion goes first
    await waitFor(() => expect(screen.queryByTestId('article-sheet')).toBeNull(), {
      timeout: 1500,
    });
    expect(path()).toBe('/all');
    expect(screen.getByTestId('path').dataset.type).toBe('POP'); // navigate(-1)
  });

  it('Escape with focus anywhere closes it; a second press while closing does nothing', async () => {
    const { user } = await openFirst();
    await waitFor(() => expect(h1()).toHaveFocus(), { timeout: 1500 });
    screen.getByRole('link', { name: 'Title 1' }).focus();
    const back = vi.spyOn(history, 'back');
    await user.keyboard('{Escape}');
    expect(sheet().style.transform).toBe('translateY(calc(100% + 12px))');
    const stamp = sheet().style.transition;
    await user.keyboard('{Escape}');
    expect(sheet().style.transition).toBe(stamp);
    await waitFor(() => expect(screen.queryByTestId('article-sheet')).toBeNull(), {
      timeout: 1500,
    });
    expect(path()).toBe('/all');
    back.mockRestore();
  });

  it('Escape is ignored while an IME is composing', async () => {
    await openFirst();
    await waitFor(() => expect(h1()).toHaveFocus(), { timeout: 1500 });
    act(() => {
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true }),
      );
    });
    expect(sheet().style.transform).toBe('');
  });

  it('pressing X during the open closes at once with no reverse motion', async () => {
    const { user } = await openFirst();
    const rising = sheet();
    expect(rising.style.transition).toContain('300ms'); // still rising
    await user.click(screen.getByRole('button', { name: 'Close article' }));
    // No reverse motion: everything is cleared and the route goes back at once.
    expect(rising.style.transform).toBe('');
    expect(rising.style.transition).toBe('');
    await waitFor(() => expect(path()).toBe('/all'), { timeout: 500 });
  });

  it('in the installed app it replaces the article with the list, leaving no entry', async () => {
    const { user } = await openFirst([entry(1), entry(2)], true);
    await waitFor(() => expect(h1()).toHaveFocus(), { timeout: 1500 });
    await user.click(screen.getByRole('button', { name: 'Close article' }));
    await waitFor(() => expect(screen.queryByTestId('article-sheet')).toBeNull(), {
      timeout: 1500,
    });
    expect(path()).toBe('/all?state=unread');
    expect(screen.getByTestId('path').dataset.type).toBe('REPLACE');
  });

  it('on a direct link it goes to the list path', async () => {
    load([entry(1)]);
    const user = userEvent.setup();
    renderApp('/all/a/1');
    await screen.findByRole('article');
    await user.click(screen.getByRole('button', { name: 'Close article' }));
    await waitFor(() => expect(path()).toBe('/all'), { timeout: 1500 });
  });

  it('with reduced motion every close fades out over 150 ms, with no translation', async () => {
    load([entry(1), entry(2)]);
    media.set('prefers-reduced-motion', true);
    const user = userEvent.setup();
    renderApp('/all/a/1');
    await screen.findByRole('article');
    await user.click(screen.getByRole('button', { name: 'Close article' }));
    expect(sheet()).toHaveClass('sheet-fade');
    expect(sheet()).toHaveAttribute('data-leaving');
    expect(sheet().style.opacity).toBe('0');
    expect(sheet().style.transform).toBe('');
    await waitFor(() => expect(path()).toBe('/all'), { timeout: 1000 });
  });
});

describe('swipe down (AC 7 to 9, 12)', () => {
  const touch = (type: string, y: number, target: EventTarget, x = 100) => {
    const e = new Event(type, { bubbles: true, cancelable: true });
    const t = { identifier: 3, clientX: x, clientY: y };
    Object.defineProperty(e, 'changedTouches', { value: [t] });
    Object.defineProperty(e, 'touches', { value: type === 'touchend' ? [] : [t] });
    act(() => {
      target.dispatchEvent(e);
    });
    return e;
  };
  beforeEach(() => {
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
      fn(clock);
      return 1;
    });
  });
  /** Waits out the open, gives the sheet a height, and returns it. */
  async function ready(entries?: Entry[], standalone = false) {
    const r = await openFirst(entries, standalone);
    await waitFor(() => expect(h1()).toHaveFocus(), { timeout: 1500 });
    Object.defineProperty(sheet(), 'offsetHeight', { value: 769, configurable: true });
    return r;
  }
  function drag(target: Element, ys: number[], gap = 90) {
    touch('touchstart', ys[0] ?? 100, target);
    for (const y of ys.slice(1)) {
      clock += gap;
      touch('touchmove', y, target);
    }
  }
  const header = () => sheet().querySelector('header') as HTMLElement;

  it('follows the finger 1:1 from the header: sheet, no dimming, image locked, and the card lagging above it', async () => {
    await ready([entry(1, { imageUrl: 'https://img.example.com/a.jpg' }), entry(2)]);
    drag(header(), [100, 115, 215]); // locks at 115, travel 100
    expect(sheet().style.transform).toBe('translateY(100px)');
    expect(sheet().style.opacity).toBe('');
    expect(screen.getByTestId('article-hero-img').style.transform).toBe('');
    // 15% of 100 px: the card sits 15 px higher, easing in a beat late.
    const card = sheet().querySelector<HTMLElement>('.hero-card');
    expect(card?.style.transform).toBe('translateY(-15px)');
    expect(card?.style.transition).toBe('transform 90ms ease-out');
    expect(sheet().style.transition).toBe('');
    expect(sheet()).toHaveAttribute('data-moving');
    touch('touchcancel', 215, document);
  });

  it('pulling up from rest moves the sheet at most 12 px, and it returns in 200 ms', async () => {
    await ready();
    drag(header(), [100, 115, 15]); // 100 above the lock point
    const y = parseFloat(sheet().style.transform.slice(11));
    expect(y).toBeLessThan(0);
    expect(y).toBeGreaterThan(-12);
    clock += 300;
    touch('touchend', 15, document);
    expect(sheet().style.transform).toBe('translateY(0px)');
    expect(sheet().style.transition).toContain('200ms');
    await waitFor(() => expect(sheet().style.transform).toBe(''), { timeout: 1000 });
  });

  it('a slow pull past 25% commits, finishes the slide, then goes back', async () => {
    await ready();
    drag(header(), [100, 115, 200, 330, 330]); // 215 of 753: past a quarter
    clock += 300;
    touch('touchend', 330, document);
    expect(sheet().style.transform).toBe('translateY(765px)'); // H + 12
    const ms = parseInt(/(\d+)ms/.exec(sheet().style.transition)?.[1] ?? '0', 10);
    expect(ms).toBeGreaterThanOrEqual(160);
    expect(ms).toBeLessThanOrEqual(300);
    expect(path()).toBe('/all/a/1?state=unread');
    await waitFor(() => expect(path()).toBe('/all'), { timeout: 1500 });
  });

  it('a short, slow pull springs back in 300 ms and clears every inline style', async () => {
    await ready([entry(1, { imageUrl: 'https://img.example.com/a.jpg' }), entry(2)]);
    drag(header(), [100, 115, 170, 200, 200]);
    clock += 300;
    touch('touchend', 200, document);
    expect(sheet().style.transform).toBe('translateY(0px)');
    expect(sheet().style.transition).toContain('300ms');
    await waitFor(() => expect(sheet().style.transform).toBe(''), { timeout: 1000 });
    for (const el of [
      sheet(),
      screen.getByTestId('article-hero-img'),
      sheet().querySelector<HTMLElement>('.hero-card') as HTMLElement,
    ]) {
      expect(el.style.transform).toBe('');
      expect(el.style.transition).toBe('');
      expect(el.style.opacity).toBe('');
      expect(el.style.willChange).toBe('');
    }
    expect(sheet()).not.toHaveAttribute('data-moving');
    expect(path()).toBe('/all/a/1?state=unread');
  });

  it('a quick downward flick commits with a short travel', async () => {
    await ready();
    drag(header(), [100, 112, 150], 15);
    touch('touchend', 150, document); // no pause: the speed is the release speed
    expect(sheet().style.transform).toBe('translateY(765px)');
    await waitFor(() => expect(path()).toBe('/all'), { timeout: 1500 });
  });

  it('touchcancel is a cancel', async () => {
    await ready();
    drag(header(), [100, 115, 400]);
    touch('touchcancel', 400, document);
    await waitFor(() => expect(sheet().style.transform).toBe(''), { timeout: 1000 });
    expect(path()).toBe('/all/a/1?state=unread');
  });

  it('from the body only when it is scrolled to the top; never from the bottom bar', async () => {
    await ready();
    const body = screen.getByTestId('article-content');
    const scroller = screen.getByTestId('article-layer');

    scroller.scrollTop = 120;
    drag(body, [100, 120, 220]);
    expect(sheet().style.transform).toBe('');
    touch('touchend', 220, document);

    drag(document.getElementById('bottom-bar') as HTMLElement, [100, 120, 300]);
    expect(sheet().style.transform).toBe('');
    touch('touchend', 300, document);

    scroller.scrollTop = 0;
    drag(body, [100, 115, 215]);
    expect(sheet().style.transform).toBe('translateY(100px)');
    touch('touchcancel', 215, document);
    await waitFor(() => expect(sheet().style.transform).toBe(''), { timeout: 1000 });
  });

  it('a drag cannot start while the sheet is opening or closing', async () => {
    const { user } = await openFirst(); // still rising
    Object.defineProperty(sheet(), 'offsetHeight', { value: 769, configurable: true });
    const rising = sheet().style.transform;
    drag(header(), [100, 115, 215]);
    expect(sheet().style.transform).toBe(rising);
    touch('touchend', 215, document);
    await waitFor(() => expect(h1()).toHaveFocus(), { timeout: 1500 });
    await user.click(screen.getByRole('button', { name: 'Close article' }));
    const closing = sheet().style.transform;
    drag(header(), [100, 115, 215]);
    expect(sheet().style.transform).toBe(closing);
  });

  it('with reduced motion nothing follows the finger, and a swipe past the threshold fades it out', async () => {
    load([entry(1), entry(2)]);
    media.set('prefers-reduced-motion', true);
    renderApp('/all/a/1');
    await screen.findByRole('article');
    Object.defineProperty(sheet(), 'offsetHeight', { value: 769, configurable: true });
    drag(header(), [100, 115, 200, 330, 330]);
    expect(sheet().style.transform).toBe('');
    expect(sheet()).not.toHaveAttribute('data-moving');
    clock += 300;
    touch('touchend', 330, document);
    expect(sheet()).toHaveClass('sheet-fade');
    expect(sheet()).toHaveAttribute('data-leaving');
    await waitFor(() => expect(path()).toBe('/all'), { timeout: 1000 });
  });

  it('a drag that began on the X is not also a press of it', async () => {
    await ready();
    const x = screen.getByRole('button', { name: 'Close article' });
    drag(x, [100, 115, 215]);
    clock += 300; // released slowly: a cancel
    touch('touchend', 215, document);
    expect(sheet().style.transform).not.toBe('');
    x.click(); // the browser's own click after the touch
    expect(sheet().style.transform).toBe('translateY(0px)'); // it cancelled (a slow release), and nothing else
    await waitFor(() => expect(sheet().style.transform).toBe(''), { timeout: 1000 });
    expect(path()).toBe('/all/a/1?state=unread');
  });
});

describe('dialog behaviour (AC 14)', () => {
  it('Tab and Shift+Tab cycle inside the sheet', async () => {
    const { user } = await openFirst();
    await waitFor(() => expect(h1()).toHaveFocus(), { timeout: 1500 });
    const next = screen.getByRole('button', { name: /Next/ });
    const close = screen.getByRole('button', { name: 'Close article' });
    next.focus();
    await user.tab();
    expect(close).toHaveFocus();
    await user.tab({ shift: true });
    expect(next).toHaveFocus();
    // Focus that has fallen out to the page enters at the first control.
    (document.body as HTMLElement).focus();
    await user.tab();
    expect(sheet()).toContainElement(document.activeElement as HTMLElement);
  });

  it('on close, focus returns to the row that opened it', async () => {
    const { user, row } = await openFirst();
    await waitFor(() => expect(h1()).toHaveFocus(), { timeout: 1500 });
    await user.click(screen.getByRole('button', { name: 'Close article' }));
    await waitFor(() => expect(row).toHaveFocus(), { timeout: 2000 });
  });

  it('on close, focus goes to the list heading when the row is gone', async () => {
    const { user, row } = await openFirst();
    await waitFor(() => expect(h1()).toHaveFocus(), { timeout: 1500 });
    row.remove();
    await user.click(screen.getByRole('button', { name: 'Close article' }));
    await waitFor(() => expect(screen.queryByTestId('article-sheet')).toBeNull(), {
      timeout: 1500,
    });
    await waitFor(
      () => expect(screen.getByRole('heading', { level: 1, name: 'All articles' })).toHaveFocus(),
      { timeout: 1000 },
    );
  });

  it('browser Back unmounts the sheet at once, with no motion and no focus move', async () => {
    let go: ((delta: number) => void) | null = null;
    function Nav() {
      const navigate = useNavigate();
      go = (d) => void navigate(d);
      return null;
    }
    load([entry(1), entry(2)]);
    const user = userEvent.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(SESSION_KEY, {
      user: { id: 'u1', displayName: 'M', role: 'owner', settings: {} },
      setupRequired: false,
      mustAddPasskey: false,
    });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/all']}>
          <App />
          <Where />
          <Nav />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await user.click(await screen.findByRole('link', { name: /Title 1/ }));
    await waitFor(() => expect(h1()).toHaveFocus(), { timeout: 1500 });
    const open = sheet();
    act(() => go?.(-1));
    expect(screen.queryByTestId('article-sheet')).toBeNull();
    expect(open.style.transform).toBe(''); // never animated
    expect(open.style.transition).toBe('');
    await new Promise((r) => setTimeout(r, 50));
    // Back does not move focus (as today): it is not put on the row.
    expect(document.activeElement).not.toBe(screen.getByRole('link', { name: /Title 1/ }));
    expect(path()).toBe('/all');
  });
});

describe('article to article (AC 13)', () => {
  it('Next leaves the sheet, grabber, header and bar in place, with no open motion', async () => {
    const { user } = await openFirst([
      entry(1, { imageUrl: 'https://img.example.com/a.jpg' }),
      entry(2),
    ]);
    await waitFor(() => expect(h1()).toHaveFocus(), { timeout: 1500 });
    const before = {
      sheet: sheet(),
      grabber: screen.getByTestId('article-grabber'),
      header: sheet().querySelector('header'),
      bar: document.getElementById('bottom-bar'),
    };
    await user.click(screen.getByRole('button', { name: /Next/ }));
    await screen.findByText('Body 2');
    expect(sheet()).toBe(before.sheet);
    expect(screen.getByTestId('article-grabber')).toBe(before.grabber);
    expect(sheet().querySelector('header')).toBe(before.header);
    expect(document.getElementById('bottom-bar')).toBe(before.bar);
    expect(sheet().style.transform).toBe('');
    expect(sheet().style.transition).toBe('');
    expect(sheet()).not.toHaveAttribute('data-moving');
    // The new text slides in from the side the button is on, 32 px, 180 ms.
    const main = screen.getByTestId('article-scroll');
    expect(main.style.transition).toContain('180ms');
    // The layered open motion did not replay (no card offset).
    expect(sheet().querySelector<HTMLElement>('.hero-card')?.style.transform ?? '').toBe('');
    await waitFor(() => expect(main.style.transition).toBe(''), { timeout: 1000 });
    expect(path()).toMatch(/^\/all\/a\/2/);
  });
});
