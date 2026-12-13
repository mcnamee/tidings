import { mkdirSync } from 'node:fs';
import type { CDPSession, Page } from '@playwright/test';
import { clearListData, seedListData } from '../support/list-data.ts';
import { scrollTo, scrollY } from '../support/scroll.ts';
import { expect, signedInTest as test } from '../support/test.ts';

// TID-083: the article view with a full-width hero image. Real Worker, seeded D1, images served by
// the browser's own route interception (no network). 375 px light and dark (mobile projects) and
// 1280 px (desktop projects). Touch swipes are real touch events over CDP; "installed" is faked
// with navigator.standalone. TID_083_SHOTS=<dir> also writes the review screenshots.

const NOW = Math.floor(Date.now() / 1000);
const IMG = 'https://img.e2e.test';
const SHOTS = process.env.TID_083_SHOTS;

const svg = (w: number, h: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
const SUNSET = (w: number, h: number) =>
  svg(
    w,
    h,
    `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd2a8"/><stop offset="0.6" stop-color="#ff8a4c"/><stop offset="1" stop-color="#5a2e2e"/></linearGradient></defs>` +
      `<rect width="${w}" height="${h}" fill="url(#g)"/><circle cx="${w * 0.7}" cy="${h * 0.35}" r="${h * 0.08}" fill="#fff4d6"/>` +
      `<path d="M0 ${h} L0 ${h * 0.75} L${w * 0.3} ${h * 0.6} L${w * 0.55} ${h * 0.78} L${w * 0.8} ${h * 0.62} L${w} ${h * 0.8} L${w} ${h} Z" fill="#3b2230"/>`,
  );
const FLAT = (color: string) => svg(1200, 800, `<rect width="1200" height="800" fill="${color}"/>`);

/** What each image URL serves. `fail.svg` is refused at the network; `slow.svg` is delayed. */
const IMAGES: Record<string, string> = {
  '/good.svg': SUNSET(1200, 800),
  '/other.svg': SUNSET(900, 600),
  '/slow.svg': SUNSET(1200, 800),
  '/small.svg': SUNSET(200, 150),
  '/black.svg': FLAT('#000'),
  '/white.svg': FLAT('#fff'),
};

const LONG =
  '<p>A paragraph of body text that goes on for a while so the page can scroll.</p>'.repeat(40);
const article = (id: number, title: string, over: { image?: string; html?: string } = {}) => ({
  id,
  feedId: 9831,
  title,
  author: 'Ted Milano',
  url: `https://example.com/a/${id}`,
  imageUrl: over.image ? `${IMG}${over.image}` : undefined,
  contentHtml: over.html ?? LONG,
  publishedAt: NOW - 60 * (id - 9830),
});

test.beforeEach(async ({ page }) => {
  clearListData();
  seedListData({
    folders: [],
    subs: [{ id: 's83', feedId: 9831, title: 'The Long Read' }],
    entries: [
      article(9831, 'Hero article', { image: '/good.svg' }),
      article(9832, 'Plain article'),
      article(9833, 'Small image article', { image: '/small.svg' }),
      article(9834, 'Broken image article', { image: '/fail.svg' }),
      article(9835, 'Duplicate image article', {
        image: '/good.svg',
        html:
          `<figure><img src="${IMG}/good.svg"><figcaption>Photo: Getty</figcaption></figure>` +
          `<p>Text between.</p><p><img src="${IMG}/other.svg"></p>` +
          LONG,
      }),
      article(9836, 'Slow image article', { image: '/slow.svg' }),
      article(9837, 'Small duplicate article', {
        image: '/small.svg',
        html: `<p><a href="https://example.com/x"><img src="${IMG}/small.svg"></a></p>${LONG}`,
      }),
      article(9838, 'Black photo article', { image: '/black.svg' }),
      article(9839, 'White photo article', { image: '/white.svg' }),
      ...Array.from({ length: 30 }, (_, i) =>
        article(9840 + i, `Row ${i + 1}`, { image: '/good.svg', html: '<p>Short body</p>' }),
      ),
    ],
  });
  await page.route(`${IMG}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/fail.svg') return route.abort('failed');
    const body = IMAGES[path];
    if (!body) return route.fulfill({ status: 404 });
    if (path === '/slow.svg') await new Promise((r) => setTimeout(r, 900));
    return route.fulfill({ contentType: 'image/svg+xml', body });
  });
});
test.afterAll(() => clearListData());

const mobileOnly = (name: string) => test.skip(!name.startsWith('mobile'), 'phone layout');
const desktopOnly = (name: string) => test.skip(!name.startsWith('desktop'), 'lg layout');
const installed = (page: Page) =>
  page.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
  });

const theme = (name: string) => (name.endsWith('dark') ? 'dark' : 'light');
const shot = async (page: Page, project: string, name: string) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/375-${theme(project)}-${name}.png` });
};

const hero = (page: Page) => page.getByTestId('article-hero');
// TID-088: below lg the article is a bottom sheet: its box starts 12 px from the top (plus its 1 px
// hairline), and the sheet's own scroller scrolls, not the document.
const SHEET_TOP = 13;
const headerFrame = (page: Page) => page.locator('[data-testid="article-sheet"] > div').first();
const scrollSheet = async (page: Page, y: number) => {
  await page.getByTestId('article-layer').evaluate((el, to) => (el.scrollTop = to), y);
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  );
};
const sheetScroll = (page: Page) =>
  page.getByTestId('article-layer').evaluate((el) => el.scrollTop);
const titleOf = (page: Page) => page.getByRole('article').getByRole('heading', { level: 2 });

async function openArticle(page: Page, id: number) {
  await page.goto(`/all/a/${id}?state=all`);
  await expect(page.getByRole('article')).toBeVisible();
  await expect(titleOf(page)).toBeVisible();
}
/** The hero's image decoded and shown (not the placeholder). */
async function heroShown(page: Page) {
  await expect(hero(page)).toHaveAttribute('data-state', 'shown');
  await expect(page.getByTestId('article-hero-img')).toHaveCSS('opacity', '1');
}
const top = async (page: Page, testId: string) => (await page.getByTestId(testId).boundingBox())!.y;
const titleTop = async (page: Page) => (await titleOf(page).boundingBox())!.y;

/** A downward pull on the sheet's header, resting a moment before the finger lifts (no flick). */
async function pullDown(cdp: CDPSession, toY: number, steps = 24) {
  const pt = (y: number) => [{ x: 187, y }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(40) });
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: pt(40 + ((toY - 40) * i) / steps),
    });
    await new Promise((r) => setTimeout(r, 16));
  }
  await new Promise((r) => setTimeout(r, 150));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test.describe('TID-083 phone: the hero', () => {
  test('AC1: the photo runs from y 0, full width, 34dvh tall, under a 28px rounded card', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await openArticle(page, 9831);
    await heroShown(page);
    const box = (await hero(page).boundingBox())!;
    expect(box.x).toBe(0);
    expect(box.y).toBe(SHEET_TOP);
    expect(box.width).toBe(375);
    // 34dvh of an 812 px screen, no safe-area inset in desktop Chrome.
    expect(Math.abs(box.height - 0.34 * 812)).toBeLessThanOrEqual(2);
    const card = page.locator('.hero-card');
    const cardBox = (await card.boundingBox())!;
    expect(Math.abs(cardBox.y - box.y - (box.height - 28))).toBeLessThanOrEqual(1);
    await expect(card).toHaveCSS('border-top-left-radius', '28px');
    await expect(card).toHaveCSS('border-top-right-radius', '28px');
    await expect(card).toHaveCSS('border-bottom-left-radius', '0px');
    // The picture itself: decoded at its natural size, covering the box.
    const img = await page.getByTestId('article-hero-img').evaluate((e: HTMLImageElement) => ({
      w: e.naturalWidth,
      fit: getComputedStyle(e).objectFit,
      pos: getComputedStyle(e).objectPosition,
      alt: e.getAttribute('alt'),
    }));
    expect(img).toEqual({ w: 1200, fit: 'cover', pos: '50% 30%', alt: '' });
    // Kicker (feed name), title, date, author, in that order, under the photo.
    const text = (await page.getByRole('article').innerText()).replace(/\s+/g, ' ');
    expect(text.toUpperCase().indexOf('THE LONG READ')).toBeLessThan(text.indexOf('Hero article'));
    expect(text.indexOf('Hero article')).toBeLessThan(text.indexOf('By Ted Milano'));
    // A direct link shows the skeleton first, so the header's title fades out: wait for the end.
    await expect(headerFrame(page).locator('.hero-title')).toHaveCSS('opacity', '0');
    await expect(page.getByRole('button', { name: /^(Back|Close article)$/ })).toHaveCSS(
      'background-color',
      /0\.(5|6)\)$/,
    );
    await shot(page, testInfo.project.name, 'image');
  });

  test('AC2: Back and Open original are 44px round glass controls (TID-084: the disc and the pill) with a visible focus ring', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await openArticle(page, 9831);
    await heroShown(page);
    // Back is a glass disc; Open original is the one item of the header's glass pill, so the
    // glass (and the blur) is on the pill and the link is a plain round 44px target inside it.
    const link = page.getByRole('link', { name: 'Open original' });
    const linkBox = (await link.boundingBox())!;
    expect(linkBox.width).toBeGreaterThanOrEqual(43.5);
    expect(linkBox.height).toBeGreaterThanOrEqual(43.5);
    // Tailwind's rounded-full computes to a huge number (a pill), not 9999px.
    expect(
      await link.evaluate((e) => parseFloat(getComputedStyle(e).borderTopLeftRadius)),
    ).toBeGreaterThanOrEqual(22);
    for (const loc of [
      page.getByRole('button', { name: /^(Back|Close article)$/ }),
      link.locator('..'),
    ]) {
      const b = (await loc.boundingBox())!;
      expect(b.width).toBeGreaterThanOrEqual(43.5);
      expect(b.height).toBeGreaterThanOrEqual(43.5);
      await expect(loc).toHaveCSS('border-top-left-radius', '9999px');
      const css = await loc.evaluate((e) => {
        const cs = getComputedStyle(e);
        return { filter: cs.backdropFilter, bg: cs.backgroundColor };
      });
      expect(css.filter).toContain('blur');
      expect(css.bg).not.toBe('rgba(0, 0, 0, 0)');
    }
    // Keyboard: Tab sets the keyboard modality, then the control shows the ring and its halo.
    await page.keyboard.press('Tab');
    for (const loc of [page.getByRole('button', { name: /^(Back|Close article)$/ }), link]) {
      await loc.focus();
      await expect(loc).toBeFocused();
      await expect(loc).toHaveCSS('outline-style', 'solid');
      await expect(loc).toHaveCSS('outline-width', '2px');
      // TID-084: the ring is drawn inside the control, and the control stays round.
      await expect(loc).toHaveCSS('outline-offset', '-4px');
      await expect(loc).toHaveCSS('border-top-left-radius', '9999px');
    }
    await shot(page, testInfo.project.name, 'focus');
  });

  test('AC2: the icon reads at 3:1 on the glass over a black and a white photo', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    for (const id of [9838, 9839]) {
      await openArticle(page, id);
      await heroShown(page);
      // The discs fade in over 200 ms when the hero arrives after the skeleton: wait for the end.
      await expect
        .poll(() =>
          page
            .getByRole('button', { name: /^(Back|Close article)$/ })
            .evaluate((e) => getComputedStyle(e).backgroundColor),
        )
        .toMatch(/0\.(5|6)\)$/);
      const m = await page
        .getByRole('button', { name: /^(Back|Close article)$/ })
        .evaluate((e) => ({
          bg: getComputedStyle(e).backgroundColor,
          fg: getComputedStyle(e.querySelector('svg')!).color,
        }));
      const rgba = (s: string) => {
        const n = (s.match(/[\d.]+/g) ?? []).map(Number);
        return { c: n.slice(0, 3), a: n[3] ?? 1 };
      };
      const lum = (c: number[]) => {
        const [r, g, b] = c.map((v) => {
          const x = v / 255;
          return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const bg = rgba(m.bg);
      const fg = rgba(m.fg).c;
      for (const photo of [
        [0, 0, 0],
        [255, 255, 255],
      ]) {
        const blended = bg.c.map((v, i) => v * bg.a + photo[i]! * (1 - bg.a));
        const [hi, lo] = [lum(blended), lum(fg)].sort((a, b) => b - a);
        expect(
          (hi! + 0.05) / (lo! + 0.05),
          JSON.stringify({ id, photo, m }),
        ).toBeGreaterThanOrEqual(3);
      }
    }
  });

  test('AC3: the photo stays pinned while the card slides over it, and the glass header fades in and out', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await openArticle(page, 9831);
    await heroShown(page);
    const glass = headerFrame(page).locator('.hero-glass');
    const title = headerFrame(page).locator('.hero-title');
    await expect(headerFrame(page)).toHaveAttribute('data-hero', 'expanded');
    await expect(glass).toHaveCSS('opacity', '0');
    await expect(title).toHaveCSS('opacity', '0');
    await expect(hero(page)).toHaveCSS('position', 'sticky');
    // Part of the way: the card is still below the header, the photo has not moved.
    await scrollSheet(page, 120);
    await expect(headerFrame(page)).toHaveAttribute('data-hero', 'expanded');
    expect(await top(page, 'article-hero')).toBe(SHEET_TOP);
    // Past the card's top edge reaching the header: glass layer and title in. The discs and the
    // pill are glass in both states (TID-084).
    await scrollSheet(page, 400);
    await expect(headerFrame(page)).toHaveAttribute('data-hero', 'collapsed');
    await expect(glass).toHaveCSS('opacity', '1');
    await expect(title).toHaveCSS('opacity', '1');
    await expect(page.getByRole('button', { name: /^(Back|Close article)$/ })).toHaveCSS(
      'background-color',
      /0\.(5|6)\)$/,
    );
    await shot(page, testInfo.project.name, 'scrolled');
    await scrollSheet(page, 0);
    await expect(headerFrame(page)).toHaveAttribute('data-hero', 'expanded');
    await expect(glass).toHaveCSS('opacity', '0');
  });

  test('AC3: with reduced motion the photo scrolls away and the fades are instant', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openArticle(page, 9831);
    await heroShown(page);
    await expect(hero(page)).toHaveCSS('position', 'relative');
    await scrollSheet(page, 150);
    expect(Math.round(await top(page, 'article-hero'))).toBe(SHEET_TOP - 150);
    await scrollSheet(page, 400);
    await expect(headerFrame(page)).toHaveAttribute('data-hero', 'collapsed');
    const d = await headerFrame(page)
      .locator('.hero-glass')
      .evaluate((e) => parseFloat(getComputedStyle(e).transitionDuration));
    expect(d).toBeLessThan(0.001);
    await expect(headerFrame(page).locator('.hero-glass')).toHaveCSS('opacity', '1');
  });

  test('AC4: no image, a small image and a failed image give the plain layout, with no broken glyph', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await openArticle(page, 9832);
    await expect(hero(page)).toHaveCount(0);
    await expect(headerFrame(page)).not.toHaveAttribute('data-hero', /.*/);
    await expect(headerFrame(page).locator('.hero-glass')).toHaveCSS('opacity', '1');
    await expect(page.getByRole('button', { name: /^(Back|Close article)$/ })).toHaveClass(
      /glass-ctl/,
    );
    const plainTop = await titleTop(page);
    const plainBack = (await page
      .getByRole('button', { name: /^(Back|Close article)$/ })
      .boundingBox())!;
    await shot(page, testInfo.project.name, 'no-image');
    for (const id of [9833, 9834]) {
      await openArticle(page, id);
      // After the image has been judged, the page is the plain layout: no hero box, no image,
      // the title exactly where it is without an image (the spec allows one move on a cold open).
      await expect(hero(page)).toHaveCount(0);
      await expect(page.getByRole('article').locator('img')).toHaveCount(0);
      await expect(headerFrame(page)).not.toHaveAttribute('data-hero', /.*/);
      expect(Math.abs((await titleTop(page)) - plainTop)).toBeLessThanOrEqual(1);
      const back = (await page
        .getByRole('button', { name: /^(Back|Close article)$/ })
        .boundingBox())!;
      expect(back.x).toBe(plainBack.x);
      expect(back.y).toBe(plainBack.y);
    }
  });

  test('AC4: a known small or broken image decides before first paint, with no flash of a hero', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    const rowTitle = (t: string) => page.getByRole('heading', { level: 2, name: t, exact: true });
    const opened = async (t: string) => {
      await rowTitle(t).click();
      await expect(page.getByRole('article')).toBeVisible();
      await expect(titleOf(page)).toHaveText(t);
    };
    await page.goto('/all?state=all');
    // First time: the image is judged after it loads (small) or fails (broken), and the hero goes.
    for (const t of ['Small image article', 'Broken image article']) {
      await opened(t);
      await expect(hero(page)).toHaveCount(0);
      await page.getByRole('button', { name: /^(Back|Close article)$/ }).click();
      await expect(page.getByTestId('article-layer')).toHaveCount(0);
    }
    // Second time, in the same session (no reload): both are remembered, so the hero box is never
    // rendered, not even for a frame.
    await page.evaluate(() => {
      const w = window as unknown as { __heroSeen: number };
      w.__heroSeen = 0;
      new MutationObserver(() => {
        if (document.querySelector('[data-testid="article-hero"]')) w.__heroSeen++;
      }).observe(document.body, { childList: true, subtree: true });
    });
    for (const t of ['Small image article', 'Broken image article']) {
      await opened(t);
      await page.waitForTimeout(300);
      await page.getByRole('button', { name: /^(Back|Close article)$/ }).click();
      await expect(page.getByTestId('article-layer')).toHaveCount(0);
    }
    expect(
      await page.evaluate(() => (window as unknown as { __heroSeen: number }).__heroSeen),
    ).toBe(0);
  });

  test('AC4: a good image does not move the text when it loads', async ({ page }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await page.goto('/all/a/9836?state=all');
    await expect(hero(page)).toHaveAttribute('data-state', 'pending');
    await expect(titleOf(page)).toBeVisible();
    const before = await titleTop(page);
    await shot(page, testInfo.project.name, 'loading');
    await heroShown(page);
    expect(await titleTop(page)).toBe(before);
  });

  test('AC5: the body image that repeats the hero shows once, and its caption stays', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await openArticle(page, 9835);
    await heroShown(page);
    const body = page.getByTestId('article-content');
    await expect(body.locator('img').first()).toBeHidden();
    await expect(body.getByText('Photo: Getty')).toBeVisible();
    // A different second image is shown as normal.
    await expect(body.locator('img[src$="other.svg"]')).toBeVisible();
  });

  test('AC5: when the hero collapses the repeated picture comes back, link included', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await openArticle(page, 9837);
    await expect(hero(page)).toHaveCount(0);
    await expect(page.getByTestId('article-content').locator('a img')).toBeVisible();
  });

  test('AC7: Next and Previous slide to the next article at the top, with the header right', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await openArticle(page, 9831);
    await heroShown(page);
    await scrollSheet(page, 400);
    await expect(headerFrame(page)).toHaveAttribute('data-hero', 'collapsed');
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(titleOf(page)).toHaveText('Plain article');
    await expect(hero(page)).toHaveCount(0);
    expect(await sheetScroll(page)).toBe(0);
    await expect(headerFrame(page)).not.toHaveAttribute('data-hero', /.*/);
    await page.getByRole('button', { name: 'Previous' }).click();
    await expect(titleOf(page)).toHaveText('Hero article');
    await heroShown(page);
    expect(await sheetScroll(page)).toBe(0);
    await expect(headerFrame(page)).toHaveAttribute('data-hero', 'expanded');
  });

  test('AC8: at 200% text nothing scrolls sideways or overlaps the buttons, and the photo keeps its height', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await openArticle(page, 9831);
    await heroShown(page);
    const normal = (await hero(page).boundingBox())!.height;
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await expect(page.getByRole('button', { name: /^(Back|Close article)$/ })).toHaveCSS(
      'width',
      '88px',
    );
    expect(Math.abs((await hero(page).boundingBox())!.height - normal)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    const back = (await page
      .getByRole('button', { name: /^(Back|Close article)$/ })
      .boundingBox())!;
    const open = (await page.getByRole('link', { name: 'Open original' }).boundingBox())!;
    expect(back.x + back.width).toBeLessThanOrEqual(open.x);
    expect(open.x + open.width).toBeLessThanOrEqual(375);
    // The title is below the buttons' row, not under them.
    expect(await titleTop(page)).toBeGreaterThan(back.y + back.height);
    await shot(page, testInfo.project.name, 'text-200');
  });

  test('AC9: no style attribute in the hero markup, no CSP violation, and no new image request', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    const violations: string[] = [];
    page.on('console', (m) => {
      if (/content security policy/i.test(m.text())) violations.push(m.text());
    });
    const goodRequests: string[] = [];
    page.on('request', (r) => {
      if (r.url() === `${IMG}/good.svg`) goodRequests.push(r.url());
    });
    // From the list: the row's picture is in the browser cache, so opening adds no request.
    await page.goto('/all?state=all');
    await expect(
      page.getByRole('heading', { level: 2, name: 'Hero article', exact: true }),
    ).toBeVisible();
    await page.waitForLoadState('networkidle');
    const listRequests = goodRequests.length;
    await page.getByRole('heading', { level: 2, name: 'Hero article', exact: true }).click();
    await heroShown(page);
    await scrollSheet(page, 400);
    await page.waitForLoadState('networkidle');
    expect(goodRequests.length).toBe(listRequests);
    // The open motion's inline styles (CSSOM) are gone once it has ended.
    await expect
      .poll(() =>
        page.evaluate(() =>
          Array.from(
            document.querySelectorAll(
              '[data-testid="article-hero"], [data-testid="article-hero"] *, .hero-card, .hero-card *, .hero-glass',
            ),
          )
            .filter((e) => e.hasAttribute('style'))
            .map((e) => `${e.tagName}.${e.className}[${e.getAttribute('style')}]`)
            .join(' | '),
        ),
      )
      .toBe('');
    const styled = await page.evaluate(() =>
      Array.from(
        document.querySelectorAll(
          '[data-testid="article-hero"], [data-testid="article-hero"] *, .hero-card, .hero-card *, .hero-glass',
        ),
      )
        .filter((e) => e.hasAttribute('style'))
        .map((e) => e.tagName),
    );
    expect(styled).toEqual([]);
    expect(violations).toEqual([]);
  });

  test('AC7: the installed app: a swipe down on a hero article returns to the list at its scroll', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await installed(page);
    await page.goto('/all');
    await expect(
      page.getByRole('heading', { level: 2, name: 'Hero article', exact: true }),
    ).toBeVisible();
    await scrollTo(page, 2000);
    const y = await scrollY(page);
    const href = await page
      .getByRole('link', { name: /Row \d+/ })
      .and(page.locator(':visible'))
      .evaluateAll((els) => {
        const el = els.find((e) => {
          const r = e.getBoundingClientRect();
          return r.top > 150 && r.bottom < window.innerHeight - 100;
        });
        return el?.getAttribute('href') ?? '';
      });
    expect(href).not.toBe('');
    const before = await page.evaluate(() => history.length);
    await page.locator(`a[href="${href}"]`).click();
    await expect(page.getByRole('article')).toBeVisible();
    // Opened from the list: the list's summary already has the image, so the hero box is there.
    await expect(hero(page)).toBeVisible();
    await heroShown(page);
    await page.waitForTimeout(500); // the open motion ends first: a pull during it is ignored
    const cdp = await page.context().newCDPSession(page);
    await pullDown(cdp, 340);
    await expect(page.getByTestId('article-layer')).toHaveCount(0);
    await expect(page).toHaveURL(/\/all(\?|$)/);
    expect(Math.abs((await scrollY(page)) - y)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => history.length)).toBe(before);
  });

  test('AC7: Back from a hero article in a tab goes to the list at its scroll', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await page.goto('/all');
    await expect(
      page.getByRole('heading', { level: 2, name: 'Hero article', exact: true }),
    ).toBeVisible();
    await scrollTo(page, 2000);
    const y = await scrollY(page);
    const href = await page
      .getByRole('link', { name: /Row \d+/ })
      .and(page.locator(':visible'))
      .evaluateAll((els) => {
        const el = els.find((e) => {
          const r = e.getBoundingClientRect();
          return r.top > 150 && r.bottom < window.innerHeight - 100;
        });
        return el?.getAttribute('href') ?? '';
      });
    await page.locator(`a[href="${href}"]`).click();
    await heroShown(page);
    await page.getByRole('button', { name: /^(Back|Close article)$/ }).click();
    await expect(page.getByTestId('article-layer')).toHaveCount(0);
    expect(Math.abs((await scrollY(page)) - y)).toBeLessThanOrEqual(1);
  });
});

test.describe('TID-083 desktop: the lead image', () => {
  test('AC6: a 2:1 rounded lead image in the column, a normal glass header, no floating buttons', async ({
    page,
  }, testInfo) => {
    desktopOnly(testInfo.project.name);
    await openArticle(page, 9831);
    await heroShown(page);
    const box = (await hero(page).boundingBox())!;
    expect(Math.abs(box.width / box.height - 2)).toBeLessThan(0.02);
    expect(box.width).toBeGreaterThan(600);
    expect(box.width).toBeLessThanOrEqual(672);
    await expect(hero(page)).toHaveCSS('border-top-left-radius', '16px');
    // Same left edge as the text under it.
    const title = (await titleOf(page).boundingBox())!;
    expect(Math.abs(title.x - box.x)).toBeLessThanOrEqual(1);
    expect(title.y).toBeGreaterThan(box.y + box.height);
    await expect(headerFrame(page)).not.toHaveAttribute('data-hero', /.*/);
    await expect(headerFrame(page).locator('.hero-glass')).toHaveCSS('opacity', '1');
    await expect(page.locator('.hero-card')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^(Back|Close article)$/ })).toHaveClass(
      /glass-ctl/,
    );
    const header = (await page.getByRole('banner').first().boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(header.y + header.height);
    if (SHOTS) {
      mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({
        path: `${SHOTS}/1280-${theme(testInfo.project.name)}-desktop.png`,
      });
    }
  });

  test('AC6: no image, a small image and a failed image give the plain column', async ({
    page,
  }, testInfo) => {
    desktopOnly(testInfo.project.name);
    for (const id of [9832, 9833, 9834]) {
      await openArticle(page, id);
      await expect(hero(page)).toHaveCount(0);
    }
  });

  test('AC6: the repeated body image is hidden under the lead image', async ({
    page,
  }, testInfo) => {
    desktopOnly(testInfo.project.name);
    await openArticle(page, 9835);
    await heroShown(page);
    await expect(page.getByTestId('article-content').locator('img').first()).toBeHidden();
    await expect(page.getByTestId('article-content').getByText('Photo: Getty')).toBeVisible();
  });
});
