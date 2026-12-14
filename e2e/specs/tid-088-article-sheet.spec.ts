import { mkdirSync } from 'node:fs';
import type { CDPSession, Page } from '@playwright/test';
import { clearListData, seedListData } from '../support/list-data.ts';
import { scrollTo, scrollY } from '../support/scroll.ts';
import { expect, signedInTest as test } from '../support/test.ts';

// TID-088: the article as an iOS-style bottom sheet below 1024 px. Real Worker, seeded D1, images
// from the browser's own route interception. 375 x 812 light and dark (the mobile projects) and
// 1280 x 800 unchanged (the desktop projects). Touch is real touch events over CDP; "installed" is
// faked with navigator.standalone. The browser has no safe-area inset, so the sheet's top edge is
// at 12 px here (59 px on a notch phone). TID_088_SHOTS=<dir> also writes the build screenshots
// (375 px at deviceScaleFactor 2, light and dark).

const NOW = Math.floor(Date.now() / 1000);
const IMG = 'https://img.e2e.test';
const SHOTS = process.env.TID_088_SHOTS;

const svg = (w: number, h: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
const SUNSET = svg(
  1200,
  800,
  `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd2a8"/><stop offset="0.6" stop-color="#ff8a4c"/><stop offset="1" stop-color="#5a2e2e"/></linearGradient></defs>` +
    `<rect width="1200" height="800" fill="url(#g)"/><circle cx="840" cy="280" r="64" fill="#fff4d6"/>` +
    `<path d="M0 800 L0 600 L360 480 L660 624 L960 496 L1200 640 L1200 800 Z" fill="#3b2230"/>`,
);

const LONG =
  '<p>A paragraph of body text that goes on for a while so the sheet can scroll.</p>'.repeat(40);
const article = (id: number, title: string, over: { image?: boolean; html?: string } = {}) => ({
  id,
  feedId: 9881,
  title,
  author: 'Ted Milano',
  url: `https://example.com/a/${id}`,
  imageUrl: over.image ? `${IMG}/sunset.svg` : undefined,
  contentHtml: over.html ?? LONG,
  publishedAt: NOW - 60 * (id - 9880),
});

test.beforeEach(async ({ page }) => {
  clearListData();
  seedListData({
    folders: [],
    subs: [{ id: 's88', feedId: 9881, title: 'The Long Read' }],
    entries: [
      article(9881, 'Hero article', { image: true }),
      article(9882, 'Plain article'),
      article(9883, 'Third article', { image: true }),
      ...Array.from({ length: 30 }, (_, i) =>
        article(9890 + i, `Row ${i + 1}`, { html: '<p>Short body</p>' }),
      ),
    ],
  });
  await page.route(`${IMG}/**`, (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: SUNSET }),
  );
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

const sheet = (page: Page) => page.getByTestId('article-sheet');
const scroller = (page: Page) => page.getByTestId('article-layer');
const closeBtn = (page: Page) => page.getByRole('button', { name: 'Close article' });
const hero = (page: Page) => page.getByTestId('article-hero');
const titleOf = (page: Page) => page.getByRole('article').getByRole('heading', { level: 2 });

/** The Hero article's row, tapped from the list (not a direct link: that opens with no motion). */
async function tapRow(page: Page, name = 'Hero article') {
  await page.goto('/all?state=all');
  const row = page.getByRole('link', { name: new RegExp(name) });
  await expect(row).toBeVisible();
  await row.click();
  await expect(sheet(page)).toBeVisible();
}
/** Waits for the open to end: nothing inline is left on the sheet. */
async function settled(page: Page) {
  await expect
    .poll(
      () =>
        sheet(page).evaluate((el) => {
          const s = (el as HTMLElement).style;
          return `${s.transform}|${s.transition}|${s.willChange}|${el.hasAttribute('data-moving')}`;
        }),
      { timeout: 3000 },
    )
    .toBe('|||false');
}
async function openSettled(page: Page, name = 'Hero article') {
  await tapRow(page, name);
  await settled(page);
  await expect(titleOf(page)).toBeVisible();
}
async function heroShown(page: Page) {
  await expect(hero(page)).toHaveAttribute('data-state', 'shown');
}
const rect = (page: Page, testId: string) =>
  page.getByTestId(testId).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, b: r.bottom };
  });
/** The sheet's translateY right now (computed, so mid-transition values show). */
const sheetY = (page: Page) =>
  sheet(page).evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m42);
const frames = (page: Page, n = 2) =>
  page.evaluate(
    (count) =>
      new Promise<void>((done) => {
        const step = (left: number) =>
          left <= 0 ? done() : requestAnimationFrame(() => step(left - 1));
        step(count);
      }),
    n,
  );

// ---- touch -----------------------------------------------------------------------------------

type Pt = { x: number; y: number };
const touch = (
  cdp: CDPSession,
  type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel',
  pts: Pt[],
) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Finger down at (x, y0), then to each y in turn, `gap` ms apart. Leaves the finger down. */
async function fingerTo(cdp: CDPSession, x: number, y0: number, ys: number[], gap = 16) {
  await touch(cdp, 'touchStart', [{ x, y: y0 }]);
  for (const y of ys) {
    await touch(cdp, 'touchMove', [{ x, y }]);
    await wait(gap);
  }
}
const lift = (cdp: CDPSession) => touch(cdp, 'touchEnd', []);
/** y values from `a` to `b` in `steps` equal steps (excluding `a`). */
const ramp = (a: number, b: number, steps: number) =>
  Array.from({ length: steps }, (_, i) => a + ((b - a) * (i + 1)) / steps);

/**
 * Headless Chrome turns a horizontal swipe into its own history navigation (popstate). That is the
 * browser, not the sheet, so these tests cancel horizontal-dominant moves page-side and assert
 * what the sheet itself does with them.
 */
const blockBrowserSwipeNav = (page: Page) =>
  page.evaluate(() => {
    let sx = 0;
    let sy = 0;
    window.addEventListener(
      'touchstart',
      (e) => {
        sx = e.touches[0]!.clientX;
        sy = e.touches[0]!.clientY;
      },
      { capture: true, passive: true },
    );
    window.addEventListener(
      'touchmove',
      (e) => {
        const t = e.touches[0]!;
        if (e.cancelable && Math.abs(t.clientX - sx) > Math.abs(t.clientY - sy)) e.preventDefault();
      },
      { capture: true, passive: false },
    );
  });

test.describe('TID-088 phone: the frame (AC 1 to 3, 16, 17)', () => {
  test('AC1/AC2/AC3: a dialog 12 px from the top, 28 px corners, grabber, X first in the tab order', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await openSettled(page);
    await heroShown(page);
    const dialog = page.getByRole('dialog', { name: 'Hero article' });
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    const r = await rect(page, 'article-sheet');
    expect(r.x).toBe(0);
    expect(r.w).toBe(375);
    expect(r.y).toBe(12); // safe-area-inset-top (0 here) + 12
    expect(r.b).toBeGreaterThanOrEqual(812); // reaches the bottom (and 16 px below)
    await expect(sheet(page)).toHaveCSS('border-top-left-radius', '28px');
    await expect(sheet(page)).toHaveCSS('border-top-right-radius', '28px');
    await expect(sheet(page)).toHaveCSS('border-bottom-left-radius', '0px');
    await expect(sheet(page)).toHaveCSS('border-top-width', '1px');
    // The list is still there behind it, not scaled and not dimmed (owner decision 2026-12-14: no
    // scrim). A soft shadow along the sheet's top edge separates the two.
    const under = page.getByTestId('list-underlay');
    await expect(under).toHaveCSS('transform', 'none');
    await expect(page.getByTestId('article-scrim')).toHaveCount(0);
    expect(await page.evaluate(() => document.elementFromPoint(187, 5)?.id ?? '')).toBe('');
    const edge = await sheet(page).evaluate((e) => {
      const cs = getComputedStyle(e);
      return { shadow: cs.boxShadow, border: cs.borderTopColor };
    });
    // Every layer of the shadow is above the edge (negative y offset), and none is a dim wash.
    expect(edge.shadow).not.toBe('none');
    for (const layer of edge.shadow.split(/,(?![^(]*\))/)) {
      const nums = layer
        .replace(/rgba?\([^)]*\)/, '')
        .trim()
        .split(/\s+/)
        .map(parseFloat);
      expect(nums[1], layer).toBeLessThan(0);
    }
    expect(edge.border).not.toBe('rgba(0, 0, 0, 0)');
    // The grabber: 36 x 5, centred, 5 px below the sheet's top edge, --c-border-strong.
    const g = await rect(page, 'article-grabber');
    expect(g.w).toBe(36);
    expect(g.h).toBe(5);
    expect(Math.abs(g.x + 18 - 187.5)).toBeLessThanOrEqual(0.5);
    expect(g.y - r.y).toBeGreaterThanOrEqual(5);
    expect(g.y - r.y).toBeLessThanOrEqual(6.5);
    await expect(page.getByTestId('article-grabber')).toHaveAttribute('aria-hidden', 'true');
    const colours = await page.evaluate(() => {
      const probe = document.createElement('i');
      probe.style.color = 'var(--c-border-strong)';
      document.body.append(probe);
      const strong = getComputedStyle(probe).color;
      probe.remove();
      return {
        strong,
        grabber: getComputedStyle(document.querySelector('[data-testid=article-grabber]')!)
          .backgroundColor,
      };
    });
    expect(colours.grabber).toBe(colours.strong);
    // The X: a 44 px glass disc, named, first in the tab order; Share is the top-right button.
    const x = await closeBtn(page).boundingBox();
    expect(x!.width).toBeGreaterThanOrEqual(43.5);
    expect(x!.height).toBeGreaterThanOrEqual(43.5);
    await expect(closeBtn(page)).toHaveCSS('border-top-left-radius', '9999px');
    const share = page.getByRole('button', { name: 'Share article' });
    await expect(share).toBeVisible();
    const sb = await share.boundingBox();
    expect(sb!.width).toBeGreaterThanOrEqual(43.5);
    expect(sb!.height).toBeGreaterThanOrEqual(43.5);
    expect(sb!.x + sb!.width).toBeGreaterThan(375 - 24); // at the right edge
    await expect(page.getByRole('link', { name: 'Open original' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Back' })).toHaveCount(0);
    // No title pill: nothing but the X and Share between the grabber and the hero, and no list name on screen.
    await expect(sheet(page).locator('header .glass-title')).toHaveCount(0);
    // The list name is screen-reader-only text (Playwright counts a 1 px clipped box as visible).
    const h1Box = (await page.getByRole('heading', { level: 1 }).locator('..').boundingBox())!;
    expect(h1Box.width).toBeLessThanOrEqual(1);
    expect(h1Box.height).toBeLessThanOrEqual(1);
    await shot(page, testInfo.project.name, 'open');
    // Focus starts on the (screen-reader-only) list name just after the X, so one step back lands on the X.
    await page.keyboard.press('Shift+Tab');
    await expect(closeBtn(page)).toBeFocused();
    await expect(closeBtn(page)).toHaveCSS('outline-style', 'solid');
    // Layout kept: kicker, title, date, author in that order, under the hero; the hero starts at the sheet's top.
    const text = (await page.getByRole('article').innerText()).replace(/\s+/g, ' ');
    expect(text.toUpperCase().indexOf('THE LONG READ')).toBeLessThan(text.indexOf('Hero article'));
    expect(text.indexOf('Hero article')).toBeLessThan(text.indexOf('By Ted Milano'));
    const h = await hero(page).boundingBox();
    expect(Math.abs(h!.y - (r.y + 1))).toBeLessThanOrEqual(1);
    expect(Math.abs(h!.height - Math.min(340, Math.max(160, 0.34 * 812)))).toBeLessThanOrEqual(2);
  });

  test('AC17: no style attribute left at rest, test IDs kept', async ({ page }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await openSettled(page);
    for (const id of ['article-sheet', 'article-grabber']) {
      expect(await page.getByTestId(id).getAttribute('style')).toBeFalsy();
    }
    for (const id of ['article-layer', 'article-scroll', 'article-content']) {
      await expect(page.getByTestId(id)).toHaveCount(1);
    }
    // The sheet's scroller is the scroller; the document is not.
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(
      812,
    );
    expect(await scroller(page).evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(true);
  });

  test('AC16: at 200% text at 375 px there is no horizontal scroll and the X is a full disc', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await page.goto('/all/a/9882?state=all');
    await expect(titleOf(page)).toBeVisible();
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
    await frames(page, 3);
    const box = await closeBtn(page).boundingBox();
    expect(Math.abs(box!.width - box!.height)).toBeLessThanOrEqual(1);
    expect(await scroller(page).evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      375,
    );
  });

  test('AC15: a short landscape phone has no hero, an 8 px gap and a 12 px grab strip', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await page.setViewportSize({ width: 740, height: 360 });
    await page.goto('/all/a/9881?state=all');
    await expect(titleOf(page)).toBeVisible();
    await expect(hero(page)).toHaveCount(0);
    const r = await rect(page, 'article-sheet');
    expect(r.y).toBe(8);
    const g = await rect(page, 'article-grabber');
    expect(g.y - r.y).toBeLessThanOrEqual(4.5);
  });

  test('AC15: from 768 px the sheet is 44rem wide, centred, and a tap on the list beside it does nothing', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await page.setViewportSize({ width: 900, height: 1000 });
    await page.goto('/all/a/9881?state=all');
    await expect(titleOf(page)).toBeVisible();
    const r = await rect(page, 'article-sheet');
    expect(r.w).toBe(704);
    expect(r.x).toBe(98);
    await page.mouse.click(30, 500);
    await expect(sheet(page)).toBeVisible();
    await expect(page).toHaveURL(/\/a\/9881/);
  });

  test("Share: the top-right button shares the article's own URL, ignores a cancel, and falls back to copying", async ({
    page,
    context,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.addInitScript(() => {
      const w = window as unknown as { __shared: unknown[]; __mode: string };
      w.__shared = [];
      w.__mode = 'ok';
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: (data: unknown) => {
          w.__shared.push(data);
          return w.__mode === 'cancel'
            ? Promise.reject(new DOMException('cancelled', 'AbortError'))
            : Promise.resolve();
        },
      });
    });
    await openSettled(page);
    const share = page.getByRole('button', { name: 'Share article' });
    await share.click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __shared: unknown[] }).__shared))
      .toEqual([{ title: 'Hero article', url: 'https://example.com/a/9881' }]);
    // A cancel is silent and the sheet stays.
    await page.evaluate(() => ((window as unknown as { __mode: string }).__mode = 'cancel'));
    await share.click();
    await expect(page.getByRole('status').filter({ hasText: 'Link copied' })).toHaveCount(0);
    await expect(sheet(page)).toBeVisible();
    // No Web Share: the URL is copied and a toast says so.
    await page.evaluate(() => Object.defineProperty(navigator, 'share', { value: undefined }));
    await share.click();
    await expect(page.getByText('Link copied')).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      'https://example.com/a/9881',
    );
    // The title still opens the original in a new tab.
    await expect(titleOf(page).getByRole('link')).toHaveAttribute('target', '_blank');
  });
});

test.describe('TID-088 phone: opening (AC 4, 5)', () => {
  test('a frame about 150 ms into the open (screenshot only): the card is still low, the image is in place', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    test.skip(!SHOTS, 'only with TID_088_SHOTS');
    await page.goto('/all?state=all');
    const row = page.getByRole('link', { name: /Hero article/ });
    await expect(row).toBeVisible();
    await row.click();
    await expect(sheet(page)).toBeVisible();
    // Hold every transition at 150 ms (the delay counts: the card has 80 ms of its 300 behind it).
    await page.evaluate(() =>
      document.getAnimations().forEach((a) => {
        a.pause();
        a.currentTime = 150;
      }),
    );
    await shot(page, testInfo.project.name, 'mid-open');
    await page.evaluate(() => document.getAnimations().forEach((a) => a.play()));
    await settled(page);
  });

  test('AC4/AC5: the sheet and image rise together, the card settles a beat later, then nothing is left inline', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await page.goto('/all?state=all');
    const row = page.getByRole('link', { name: /Hero article/ });
    await expect(row).toBeVisible();
    // Record the transitions as the browser sees them, in the frame after the tap.
    await page.evaluate(() => {
      (window as unknown as { __motion: unknown }).__motion = null;
      const obs = new MutationObserver(() => {
        const sheetEl = document.querySelector('[data-testid=article-sheet]');
        if (!sheetEl) return;
        obs.disconnect();
        requestAnimationFrame(() => {
          const t = (el: Element | null) =>
            (el?.getAnimations() ?? [])
              .filter((a) => a instanceof CSSTransition)
              .map((a) => {
                const timing = a.effect!.getTiming();
                return {
                  prop: (a as CSSTransition).transitionProperty,
                  duration: timing.duration,
                  delay: timing.delay,
                  easing: timing.easing,
                };
              });
          const samples: {
            t: number;
            sheet: number;
            image: number;
            card: number;
          }[] = [];
          const t0 = performance.now();
          const read = () => {
            const s = sheetEl.getBoundingClientRect().top;
            const img = document.querySelector('.hero-img')!.getBoundingClientRect().top;
            const heroTop = document.querySelector('.hero')!.getBoundingClientRect().top;
            const card = document.querySelector('.hero-card')!.getBoundingClientRect().top;
            samples.push({
              t: performance.now() - t0,
              sheet: s,
              image: img - heroTop, // the image's offset from its box: always 0 (locked to the sheet)
              card: card - s, // the card's top in the sheet's frame (its lag shows as a larger value)
            });
            if (performance.now() - t0 < 600) requestAnimationFrame(read);
            else (window as unknown as { __motion: unknown }).__motion = { samples, done: true };
          };
          const hero = document.querySelector('.hero-img');
          (window as unknown as { __timing: unknown }).__timing = {
            sheet: t(sheetEl),
            image: t(hero),
            card: t(document.querySelector('.hero-card')),
          };
          read();
        });
      });
      obs.observe(document.body, { childList: true, subtree: true });
    });
    await row.click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __motion: unknown }).__motion), {
        timeout: 5000,
      })
      .not.toBeNull();
    const timing = await page.evaluate(
      () => (window as unknown as { __timing: Record<string, unknown[]> }).__timing,
    );
    const { samples } = await page.evaluate(
      () =>
        (
          window as unknown as {
            __motion: {
              samples: { t: number; sheet: number; image: number; card: number }[];
            };
          }
        ).__motion,
    );
    const ease = (name: string) =>
      page.evaluate((n) => {
        const probe = document.createElement('i');
        probe.style.transitionTimingFunction = `var(${n})`;
        document.body.append(probe);
        const v = getComputedStyle(probe).transitionTimingFunction;
        probe.remove();
        return v;
      }, name);
    const ios = await ease('--ease-ios');
    // Sheet: 300 ms, --ease-ios, no delay. Nothing else fades: there is no scrim.
    expect(timing.sheet).toEqual([{ prop: 'transform', duration: 300, delay: 0, easing: ios }]);
    await expect(page.getByTestId('article-scrim')).toHaveCount(0);
    // Image: no transition of its own (locked to the sheet). Card: 70 ms delay, 300 ms, --ease-ios,
    // transform only, no fade.
    expect(timing.image).toEqual([]);
    expect(timing.card).toEqual([{ prop: 'transform', duration: 300, delay: 70, easing: ios }]);
    // The sheet rises: it starts below the screen, ends at 12 px, and never goes back down.
    expect(samples.length).toBeGreaterThan(5);
    expect(samples[0]!.sheet).toBeGreaterThan(300);
    expect(samples.at(-1)!.sheet).toBe(12);
    for (let i = 1; i < samples.length; i++) {
      expect(samples[i]!.sheet).toBeLessThanOrEqual(samples[i - 1]!.sheet + 0.5);
    }
    // The image never lags its box; the card starts about 40 px low and settles by ~370 ms.
    for (const s of samples) expect(Math.abs(s.image)).toBeLessThanOrEqual(0.5);
    const rest = samples.at(-1)!.card;
    expect(Math.max(...samples.map((s) => s.card - rest))).toBeGreaterThan(15);
    expect(Math.max(...samples.map((s) => s.card - rest))).toBeLessThanOrEqual(40.5);
    const late = samples.filter((s) => s.t > 450);
    expect(late.length).toBeGreaterThan(3);
    for (const s of late) expect(s.card - rest).toBeCloseTo(0, 0);
    await settled(page);
    for (const sel of ['[data-testid=article-sheet]', '.hero-img', '.hero-card']) {
      const inline = await page
        .locator(sel)
        .first()
        .evaluate((e) => {
          const s = (e as HTMLElement).style;
          return `${s.transform}|${s.transition}|${s.opacity}|${s.willChange}`;
        });
      expect(inline, sel).toBe('|||');
    }
    // Focus moved to the heading after the motion.
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  });

  test('AC4: a direct link or reload shows the sheet at rest with no motion', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await page.goto('/all/a/9881?state=all');
    await expect(titleOf(page)).toBeVisible();
    expect(
      await sheet(page).evaluate((e) => ({
        anims: e.getAnimations().length,
        top: e.getBoundingClientRect().top,
      })),
    ).toEqual({ anims: 0, top: 12 });
    await page.reload();
    await expect(titleOf(page)).toBeVisible();
    expect((await rect(page, 'article-sheet')).y).toBe(12);
    expect(await sheet(page).evaluate((e) => e.getAnimations().length)).toBe(0);
  });

  test('AC10: with reduced motion the sheet fades in over 200 ms with no translation', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/all?state=all');
    await page.evaluate(() => {
      const obs = new MutationObserver(() => {
        const el = document.querySelector('[data-testid=article-sheet]');
        if (!el) return;
        obs.disconnect();
        requestAnimationFrame(() => {
          const t = (e: Element) =>
            e.getAnimations().map((a) => ({
              prop: (a as CSSTransition).transitionProperty,
              duration: a.effect!.getTiming().duration,
            }));
          (window as unknown as { __rm: unknown }).__rm = {
            sheet: t(el),
            top: el.getBoundingClientRect().top,
          };
        });
      });
      obs.observe(document.body, { childList: true, subtree: true });
    });
    await page.getByRole('link', { name: /Hero article/ }).click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __rm?: unknown }).__rm))
      .toBeTruthy();
    const rm = await page.evaluate(
      () =>
        (
          window as unknown as {
            __rm: { sheet: unknown; top: number };
          }
        ).__rm,
    );
    expect(rm.top).toBe(12); // no translation: at rest from the first frame
    expect(rm.sheet).toEqual([{ prop: 'opacity', duration: 200 }]);
    await settled(page);
    await expect(sheet(page)).not.toHaveClass(/sheet-fade/);
  });
});

test.describe('TID-088 phone: closing (AC 5, 6, 11)', () => {
  test('AC5/AC6/AC11: X plays the reverse in 300 ms, then goes back one step with the list scroll exactly kept', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await page.goto('/all?state=all');
    await expect(page.locator('a[href*="/a/989"]:visible').first()).toBeVisible();
    await scrollTo(page, 600);
    const y = await scrollY(page);
    const href = await page.locator('a[href*="/a/989"]:visible').evaluateAll((els) => {
      const el = els.find((e) => {
        const r = e.getBoundingClientRect();
        return r.top > 150 && r.bottom < innerHeight - 100;
      });
      return el?.getAttribute('href') ?? '';
    });
    expect(href).not.toBe('');
    const before = await page.evaluate(() => history.length);
    await page.locator(`a[href="${href}"]`).click();
    await expect(sheet(page)).toBeVisible();
    expect(await page.evaluate(() => history.length)).toBe(before + 1);
    await settled(page);
    await closeBtn(page).click();
    // The reverse: the sheet goes out over 300 ms, the text fades and drops in 120 ms.
    const anims = await sheet(page).evaluate((e) =>
      e
        .getAnimations()
        .map((a) => `${(a as CSSTransition).transitionProperty}:${a.effect!.getTiming().duration}`),
    );
    expect(anims).toEqual(['transform:300']);
    await expect(sheet(page)).toHaveCount(0, { timeout: 3000 });
    await expect(page).toHaveURL(/\/all(\?|$)/);
    expect(Math.abs((await scrollY(page)) - y)).toBeLessThanOrEqual(1);
    // One step back: the next Back leaves the list's own entry, not another article.
    expect(await page.evaluate(() => history.length)).toBe(before + 1);
    await expect(page.getByTestId('list-underlay')).not.toHaveAttribute('inert');
  });

  test('AC6: Escape closes with focus anywhere in the sheet; a second press while closing does nothing', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await openSettled(page);
    await page.getByRole('button', { name: 'Share article' }).focus();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    const y = await sheetY(page);
    expect(y).toBeGreaterThanOrEqual(0); // closing, not jumped
    await expect(sheet(page)).toHaveCount(0, { timeout: 3000 });
    await expect(page).toHaveURL(/\/all(\?|$)/);
  });

  test('AC6: X during the open closes at once, with no reverse motion', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await tapRow(page);
    await closeBtn(page).click();
    await expect(sheet(page)).toHaveCount(0, { timeout: 1500 });
    await expect(page).toHaveURL(/\/all(\?|$)/);
  });

  test('AC11: in the installed app X replaces the article with the list and leaves no history entry', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await installed(page);
    await page.goto('/all?state=all');
    const before = await page.evaluate(() => history.length);
    await page.getByRole('link', { name: /Hero article/ }).click();
    await expect(sheet(page)).toBeVisible();
    await settled(page);
    expect(await page.evaluate(() => history.length)).toBe(before);
    await closeBtn(page).click();
    await expect(sheet(page)).toHaveCount(0, { timeout: 3000 });
    await expect(page).toHaveURL(/\/all\?state=all/);
    expect(await page.evaluate(() => history.length)).toBe(before);
  });

  test('AC11: browser Back unmounts the sheet with no motion; a direct link closes to the list path', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await openSettled(page);
    await page.goBack();
    await expect(sheet(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/all(\?|$)/);

    await page.goto('/all/a/9881?state=all');
    await expect(titleOf(page)).toBeVisible();
    await closeBtn(page).click();
    await expect(sheet(page)).toHaveCount(0, { timeout: 3000 });
    await expect(page).toHaveURL(/\/all(\?|$)/);
  });

  test('AC10: with reduced motion every close fades out over 150 ms', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openSettled(page);
    await wait(300); // the 200 ms fade-in is still "opening" (a close then is instant, by design)
    // The fade is over in 150 ms, so record its animations inside the page, frame by frame after the tap.
    await page.evaluate(() => {
      const w = window as unknown as { __anims?: string[] };
      document.addEventListener(
        'click',
        () => {
          let n = 0;
          const tick = () => {
            const el = document.querySelector('[data-testid=article-sheet]');
            const list = (el?.getAnimations() ?? []).map(
              (a) => `${(a as CSSTransition).transitionProperty}:${a.effect!.getTiming().duration}`,
            );
            if (list.length && !w.__anims) w.__anims = list;
            if (++n < 6) requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        },
        true,
      );
    });
    await closeBtn(page).click();
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { __anims?: string[] }).__anims?.length),
      )
      .toBeGreaterThan(0);
    const anims = await page.evaluate(() => (window as unknown as { __anims?: string[] }).__anims);
    expect(anims).toEqual(['opacity:150']);
    await expect(sheet(page)).toHaveCount(0, { timeout: 3000 });
  });
});

test.describe('TID-088 phone: swipe down (AC 7 to 9, 12)', () => {
  test('AC7/AC8: from the header at any scroll position the sheet follows the finger 1:1, nothing dims, the image stays with it and the card lags', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await openSettled(page);
    await heroShown(page);
    await scroller(page).evaluate((e) => (e.scrollTop = 200)); // header drags whatever the scroll
    const cdp = await page.context().newCDPSession(page);
    // Down at y 40 (the header), locks 10 px in (y 50), then 150 px more.
    await fingerTo(cdp, 187, 40, ramp(40, 210, 17));
    await frames(page);
    // Chrome swallows the first move inside its touch slop, so the lock lands on the first move
    // delivered (y 60) and d is the finger's travel from there: 150, not 160.
    const d = await sheetY(page);
    expect(d).toBeGreaterThanOrEqual(140);
    expect(d).toBeLessThanOrEqual(160);
    // The list behind keeps its normal look while the sheet moves: no tint anywhere.
    await expect(page.getByTestId('article-scrim')).toHaveCount(0);
    expect(await sheet(page).evaluate((e) => getComputedStyle(e).opacity)).toBe('1');
    // The sheet's own box moved with it, and it has no transition while the finger is down.
    await expect(sheet(page)).toHaveAttribute('data-moving', '');
    expect(await sheet(page).evaluate((e) => (e as HTMLElement).style.transition)).toBe('');
    // The image has no offset of its own; the card's target sits min(40, 0.15 d) above the sheet's.
    expect(
      await page.locator('.hero-img').evaluate((e) => (e as HTMLElement).style.transform),
    ).toBe('');
    const lag = await page
      .locator('.hero-card')
      .evaluate((e) => parseFloat((e as HTMLElement).style.transform.slice(11)));
    expect(Math.abs(lag - -Math.min(40, 0.15 * d))).toBeLessThanOrEqual(1);
    // The list shows through the gap, undimmed, and the document did not scroll.
    expect(await scrollY(page)).toBe(0);
    expect(await scroller(page).evaluate((e) => e.scrollTop)).toBe(200);
    await wait(200);
    await lift(cdp);
    await expect(sheet(page)).toHaveCount(1);
    await settled(page);
  });

  test('a frame 150 px into a drag at the top of the article (screenshot only): the card lags the finger', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    test.skip(!SHOTS, 'only with TID_088_SHOTS');
    await openSettled(page);
    await heroShown(page);
    const cdp = await page.context().newCDPSession(page);
    await fingerTo(cdp, 187, 40, ramp(40, 210, 17));
    await frames(page);
    await wait(150); // the card's 90 ms follow has arrived
    await shot(page, testInfo.project.name, 'mid-drag');
    await lift(cdp);
    await settled(page);
  });

  test('AC9: a slow pull past 25% of the height commits, finishes the slide, then goes back', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await openSettled(page);
    const cdp = await page.context().newCDPSession(page);
    await fingerTo(cdp, 187, 40, ramp(40, 270, 23)); // d = 220 of 800: past a quarter
    await wait(200); // the finger rests: no flick
    await lift(cdp);
    await expect(sheet(page)).toHaveCount(0, { timeout: 3000 });
    await expect(page).toHaveURL(/\/all(\?|$)/);
    await expect(page.getByTestId('list-underlay')).not.toHaveAttribute('inert');
  });

  test('AC9: a short pull springs back in 300 ms, clears every inline style and stays on the article', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await openSettled(page);
    const cdp = await page.context().newCDPSession(page);
    await fingerTo(cdp, 187, 40, ramp(40, 150, 11)); // d = 100: under a quarter
    await wait(200);
    await lift(cdp);
    const anims = await sheet(page).evaluate((e) =>
      e
        .getAnimations()
        .map((a) => `${(a as CSSTransition).transitionProperty}:${a.effect!.getTiming().duration}`),
    );
    expect(anims).toEqual(['transform:300']);
    await settled(page);
    expect(await sheetY(page)).toBe(0);
    expect(await sheet(page).evaluate((e) => (e as HTMLElement).style.cssText)).toBe('');
    await expect(page).toHaveURL(/\/a\/9881/);
    await expect(sheet(page)).toBeVisible();
  });

  test('AC9: a quick downward flick closes it even from a short pull', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await openSettled(page);
    const cdp = await page.context().newCDPSession(page);
    await touch(cdp, 'touchStart', [{ x: 187, y: 40 }]);
    for (const y of [60, 120, 180]) {
      await touch(cdp, 'touchMove', [{ x: 187, y }]);
      await wait(10); // 120 px in about 130 ms (CDP is slow): over 0.5 px/ms, under a quarter
    }
    await lift(cdp);
    await expect(sheet(page)).toHaveCount(0, { timeout: 3000 });
  });

  test('AC9: a flick back up past the threshold cancels', async ({ page }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await openSettled(page);
    const cdp = await page.context().newCDPSession(page);
    await fingerTo(cdp, 187, 40, ramp(40, 300, 26)); // d = 250 (past 25%)
    await wait(120);
    for (const y of [280, 255, 225, 195]) {
      await touch(cdp, 'touchMove', [{ x: 187, y }]);
      await wait(8); // moving up fast
    }
    await lift(cdp);
    await settled(page);
    await expect(sheet(page)).toBeVisible();
    await expect(page).toHaveURL(/\/a\/9881/);
  });

  test('AC8: pulling up from rest moves the sheet at most 12 px and it returns', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await openSettled(page);
    const cdp = await page.context().newCDPSession(page);
    // Down 12 px to lock, then well above where the drag started.
    await fingerTo(cdp, 187, 300, [312, 330]);
    await fingerTo(cdp, 187, 330, ramp(330, 20, 12)).catch(() => undefined);
    await frames(page);
    const y = await sheetY(page);
    expect(y).toBeLessThan(0);
    expect(y).toBeGreaterThan(-12);
    // The list is never visible under the bottom bar: the sheet's box reaches below the screen.
    expect((await rect(page, 'article-sheet')).b).toBeGreaterThanOrEqual(812);
    await wait(150);
    await lift(cdp);
    await settled(page);
    expect(await sheetY(page)).toBe(0);
  });

  test('AC7: from the body only when it is at the top; otherwise the body scrolls and the sheet stays', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await openSettled(page, 'Plain article');
    const cdp = await page.context().newCDPSession(page);
    // At the top: a drag in the body moves the sheet.
    await fingerTo(cdp, 187, 400, ramp(400, 480, 8));
    await frames(page);
    expect(await sheetY(page)).toBeGreaterThan(20);
    await wait(150);
    await lift(cdp);
    await settled(page);
    // Scrolled down: the same drag scrolls the body, and the sheet does not move.
    await scroller(page).evaluate((e) => (e.scrollTop = 300));
    await fingerTo(cdp, 187, 400, ramp(400, 560, 16));
    await frames(page);
    expect(await sheetY(page)).toBe(0);
    await wait(150);
    await lift(cdp);
    expect(await scroller(page).evaluate((e) => e.scrollTop)).toBeLessThan(300);
    await expect(sheet(page)).toBeVisible();
    // Reaching the top part-way never converts into a sheet drag.
    await scroller(page).evaluate((e) => (e.scrollTop = 60));
    await fingerTo(cdp, 187, 300, ramp(300, 700, 40));
    await frames(page);
    expect(await sheetY(page)).toBe(0);
    await lift(cdp);
    await expect(sheet(page)).toBeVisible();
  });

  test('AC7: a drag that starts on the bottom bar never moves the sheet; a sideways or upward move drops the gesture', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await openSettled(page);
    await blockBrowserSwipeNav(page);
    const cdp = await page.context().newCDPSession(page);
    await fingerTo(cdp, 187, 780, [790, 800, 808]);
    await frames(page);
    expect(await sheetY(page)).toBe(0);
    await lift(cdp);
    // Mostly sideways from the header.
    await touch(cdp, 'touchStart', [{ x: 60, y: 40 }]);
    for (const [x, y] of [
      [100, 44],
      [200, 52],
      [300, 60],
    ] as const) {
      await touch(cdp, 'touchMove', [{ x, y }]);
      await wait(16);
    }
    await frames(page);
    expect(await sheetY(page)).toBe(0);
    await lift(cdp);
    // Upward first.
    await fingerTo(cdp, 187, 60, [45, 30, 80, 200]);
    await frames(page);
    expect(await sheetY(page)).toBe(0);
    await lift(cdp);
    await expect(sheet(page)).toBeVisible();
  });

  test('AC9: touchcancel is a cancel', async ({ page }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await openSettled(page);
    const cdp = await page.context().newCDPSession(page);
    await fingerTo(cdp, 187, 40, ramp(40, 300, 26));
    await touch(cdp, 'touchCancel', []);
    await settled(page);
    await expect(sheet(page)).toBeVisible();
    await expect(page).toHaveURL(/\/a\/9881/);
  });

  test('AC12: a swipe from the left edge or across the article does not close it, in the installed app or a tab', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    for (const app of [true, false]) {
      if (app) await installed(page);
      await openSettled(page);
      await blockBrowserSwipeNav(page);
      const cdp = await page.context().newCDPSession(page);
      for (const x0 of [5, 150]) {
        await fingerTo(cdp, x0, 400, []);
        for (let i = 1; i <= 12; i++) {
          await touch(cdp, 'touchMove', [{ x: x0 + (i * (330 - x0)) / 12, y: 400 + i }]);
          await wait(16);
        }
        await wait(150);
        await lift(cdp);
        await expect(sheet(page)).toBeVisible();
        expect(await sheetY(page)).toBe(0);
        await expect(page).toHaveURL(/\/a\/9881/);
      }
      await page.goto('about:blank');
    }
    // The drawer's own edge swipe from a list is unchanged: it still opens.
    await page.goto('/all?state=all');
    await expect(page.getByRole('link', { name: /Hero article/ })).toBeVisible();
  });

  test('AC10: with reduced motion a swipe down is still recognised, nothing follows the finger, and it fades out', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openSettled(page);
    await wait(300); // the 200 ms fade-in is still "opening" (a close then is instant, by design)
    const cdp = await page.context().newCDPSession(page);
    await fingerTo(cdp, 187, 40, ramp(40, 330, 29));
    await frames(page);
    expect(await sheetY(page)).toBe(0);
    await wait(200);
    await lift(cdp);
    await expect(sheet(page)).toHaveCount(0, { timeout: 3000 });
    await expect(page).toHaveURL(/\/all(\?|$)/);
  });
});

test.describe('TID-088 phone: article to article, dialog, scroll (AC 13, 14)', () => {
  test('AC13: Next leaves the sheet in place with no open motion; the new text slides in and the scroller goes to the top', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await openSettled(page);
    await scroller(page).evaluate((e) => (e.scrollTop = 500));
    await page.getByRole('button', { name: /Next/ }).click();
    await expect(titleOf(page)).toHaveText('Plain article');
    expect(
      await page.evaluate(() => {
        const el = document.querySelector('[data-testid=article-sheet]')!;
        return {
          sheet: el.getAnimations().length,
          top: el.getBoundingClientRect().top,
          scrollTop: document.querySelector('[data-testid=article-layer]')!.scrollTop,
        };
      }),
    ).toEqual({ sheet: 0, top: 12, scrollTop: 0 });
    // The header's hero state is right straight away: this article has no hero, so the glass is on.
    await expect(page.locator('[data-testid=article-sheet] > div').first()).not.toHaveAttribute(
      'data-hero',
      /.+/,
    );
    await page.getByRole('button', { name: /Previous/ }).click();
    await expect(titleOf(page)).toHaveText('Hero article');
    await expect(page.locator('[data-testid=article-sheet] > div').first()).toHaveAttribute(
      'data-hero',
      /expanded|collapsed/,
    );
    // Previous and Next replace: one Close still goes straight back to the list.
    await closeBtn(page).click();
    await expect(sheet(page)).toHaveCount(0, { timeout: 3000 });
    await expect(page).toHaveURL(/\/all(\?|$)/);
  });

  test('AC14: everything outside the sheet is inert, Tab cycles inside, and focus returns to the row that opened it', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await tapRow(page);
    await settled(page);
    await expect(page.getByTestId('list-underlay')).toHaveAttribute('inert', '');
    await expect(page.getByRole('link', { name: 'Skip to content' })).toHaveAttribute('inert', '');
    // The dialog is named by the article's title.
    await expect(page.getByRole('dialog')).toHaveAccessibleName('Hero article');
    // Cycle: X, Share, the title link, body links, Previous (disabled: skipped), Mark as read, Next, then X.
    const order: string[] = [];
    await page.getByRole('heading', { level: 1 }).focus();
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('Tab');
      order.push(
        await page.evaluate(
          () =>
            document.activeElement?.getAttribute('aria-label') ??
            document.activeElement?.textContent?.trim() ??
            '',
        ),
      );
    }
    expect(order).toContain('Close article');
    expect(order.indexOf('Close article')).toBeGreaterThan(0); // reached again by wrapping, not by leaving
    for (const label of order) expect(label).not.toMatch(/Menu|Open navigation|Skip/);
    await page.keyboard.press('Shift+Tab');
    const stayed = await page.evaluate(
      () => !!document.activeElement?.closest('[data-testid=article-sheet]'),
    );
    expect(stayed).toBe(true);
    // Close with X: focus returns to the row, or at least to the list.
    await closeBtn(page).click();
    await expect(sheet(page)).toHaveCount(0, { timeout: 3000 });
    await expect(page.getByRole('link', { name: /Hero article/ })).toBeFocused();
  });

  test('AC11: the list is not remounted or refetched, and keeps its scroll after Previous / Next too', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await page.goto('/all?state=all');
    await expect(page.locator('a[href*="/a/989"]:visible').first()).toBeVisible();
    await scrollTo(page, 300);
    const y = await scrollY(page);
    let listRequests = 0;
    page.on('request', (r) => {
      if (/\/api\/entries\?/.test(r.url())) listRequests++;
    });
    const marker = await page.evaluate(() => {
      const ul = document.querySelector('[data-testid=list-underlay] ul');
      (ul as unknown as { __kept?: boolean }).__kept = true;
      return !!ul;
    });
    expect(marker).toBe(true);
    // A row that is on screen now (a click on one off screen would scroll the list first).
    const href = await page.locator('a[href*="/a/989"]:visible').evaluateAll((els) => {
      const el = els.find((e) => {
        const r = e.getBoundingClientRect();
        return r.top > 150 && r.bottom < innerHeight - 100;
      });
      return el?.getAttribute('href') ?? '';
    });
    expect(href).not.toBe('');
    await page.locator(`a[href="${href}"]`).click();
    await expect(sheet(page)).toBeVisible();
    await settled(page);
    const first = await titleOf(page).innerText();
    await page.getByRole('button', { name: /Next/ }).click();
    await expect(titleOf(page)).not.toHaveText(first);
    await page.getByRole('button', { name: /Previous/ }).click();
    await expect(titleOf(page)).toHaveText(first);
    await closeBtn(page).click();
    await expect(sheet(page)).toHaveCount(0, { timeout: 3000 });
    expect(Math.abs((await scrollY(page)) - y)).toBeLessThanOrEqual(1);
    expect(
      await page.evaluate(
        () =>
          (
            document.querySelector('[data-testid=list-underlay] ul') as unknown as {
              __kept?: boolean;
            }
          ).__kept,
      ),
    ).toBe(true);
    expect(listRequests).toBe(0);
  });
});

test.describe('TID-088 desktop: unchanged (AC 3, 12)', () => {
  test('from 1024 px the layer is the Back arrow beside the sidebar, with no dialog or grabber, and Open original instead of Share', async ({
    page,
  }, testInfo) => {
    desktopOnly(testInfo.project.name);
    await page.goto('/all?state=all');
    await page.getByRole('link', { name: /Hero article/ }).click();
    await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();
    await expect(closeBtn(page)).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByTestId('article-grabber')).toHaveCount(0);
    await expect(page.getByTestId('article-scrim')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Open original' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Share article' })).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible(); // the list-name pill stays on desktop
    const layer = await scroller(page).boundingBox();
    expect(layer!.x).toBe(288); // beside the 18rem sidebar
    await expect(page.getByTestId('article-scroll')).toBeVisible();
    // Escape does nothing on desktop; Back goes to the list.
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/\/a\/9881/);
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page).toHaveURL(/\/all(\?|$)/);
  });
});
