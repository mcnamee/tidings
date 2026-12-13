import { mkdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { clearListData, seedListData } from '../support/list-data.ts';
import { scrollTo } from '../support/scroll.ts';
import { expect, signedInTest as test } from '../support/test.ts';

// TID-085 (supersedes TID-084): the glass header. No bar: a blur layer that fades out downward, a round glass disc on
// the left and one glass pill for the actions on the right, on every screen with a header (the
// shell, the article, search). Real Worker, seeded D1, images served by route interception.
// 375 px light and dark (mobile projects); the lg bar and the shared controls on the desktop
// projects. TID_085_SHOTS=<dir> also writes the review screenshots (mobile projects).

const NOW = Math.floor(Date.now() / 1000);
const IMG = 'https://img.e2e.test';
const SHOTS = process.env.TID_085_SHOTS;
/** The control fill: the canvas at 50% (light) or 60% (dark) alpha. */
const GLASS_ALPHA = /0\.(5|6)\)$/;

// A deliberately busy picture (black and white checks): the worst case under a header.
const BUSY = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800">
<defs><pattern id="c" width="60" height="60" patternUnits="userSpaceOnUse"><rect width="30" height="30" fill="#000"/><rect x="30" y="30" width="30" height="30" fill="#000"/><rect x="30" width="30" height="30" fill="#fff"/><rect y="30" width="30" height="30" fill="#fff"/></pattern></defs>
<rect width="1200" height="800" fill="url(#c)"/>
<circle cx="300" cy="300" r="220" fill="#e11d48" opacity="0.8"/><circle cx="800" cy="320" r="260" fill="#facc15" opacity="0.85"/>
</svg>`;

const FEED = 9861;
const LONG =
  '<p>A paragraph of body text that goes on for a while so the page can scroll.</p>'.repeat(40);

test.beforeEach(async ({ page }) => {
  clearListData();
  seedListData({
    folders: [{ id: 'f85', name: '\u{1F3CE}️ F1' }],
    subs: [{ id: 's84', feedId: FEED, title: 'Glass Feed', folderId: 'f85' }],
    entries: [
      {
        id: 9861,
        feedId: FEED,
        title: 'Article with a photo',
        author: 'Ted Milano',
        url: 'https://example.com/a/9861',
        imageUrl: `${IMG}/busy.svg`,
        contentHtml: LONG,
        publishedAt: NOW - 60,
      },
      {
        id: 9862,
        feedId: FEED,
        title: 'Article with no image',
        author: 'Ted Milano',
        url: 'https://example.com/a/9862',
        contentHtml: LONG,
        publishedAt: NOW - 120,
      },
      ...Array.from({ length: 20 }, (_, i) => ({
        id: 9870 + i,
        feedId: FEED,
        title: `Glass row ${i + 1}`,
        summary: `Summary of glass row ${i + 1}, long enough to take a line or two on a phone.`,
        imageUrl: `${IMG}/busy.svg`,
        contentHtml: '<p>Short body</p>',
        publishedAt: NOW - 600 - 60 * i,
      })),
    ],
  });
  await page.route(`${IMG}/**`, (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: BUSY }),
  );
});
test.afterAll(() => clearListData());

const mobileOnly = (name: string) => test.skip(!name.startsWith('mobile'), 'phone layout');
const desktopOnly = (name: string) => test.skip(!name.startsWith('desktop'), 'lg layout');
const theme = (name: string) => (name.endsWith('dark') ? 'dark' : 'light');
const shot = async (page: Page, project: string, name: string) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/375-${theme(project)}-${name}.png` });
};

const firstRow = (page: Page) => page.locator('li[data-entry-id]').first();
const layer = (page: Page) => page.locator('header .glass-header').first();
const menu = (page: Page) => page.getByRole('button', { name: 'Open navigation' });
const markAll = (page: Page) => page.getByRole('button', { name: 'Mark all as read' });
/** The pill: the element the header's actions are portalled into. */
const pill = (page: Page) => markAll(page).locator('..');

const style = (loc: Locator) =>
  loc.evaluate((e) => {
    const s = getComputedStyle(e);
    return {
      backdrop: s.backdropFilter,
      bg: s.backgroundColor,
      bgImage: s.backgroundImage,
      mask: s.maskImage || s.webkitMaskImage,
      borderBottom: s.borderBottomWidth,
      radius: s.borderTopLeftRadius,
      shadow: s.boxShadow,
    };
  });

async function size(loc: Locator) {
  const b = (await loc.boundingBox())!;
  return { w: b.width, h: b.height };
}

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
/** Contrast of `fg` against `glass` (rgba string) composited over a black and a white backdrop. */
function contrastsOver(glass: string, fg: string) {
  const bg = rgba(glass);
  const f = rgba(fg).c;
  return [
    [0, 0, 0],
    [255, 255, 255],
  ].map((backdrop) => {
    const blended = bg.c.map((v, i) => v * bg.a + backdrop[i]! * (1 - bg.a));
    const [hi, lo] = [lum(blended), lum(f)].sort((a, b) => b - a);
    return (hi! + 0.05) / (lo! + 0.05);
  });
}

test.describe('shell header (lists), 375 px', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await page.goto('/all');
    await expect(firstRow(page)).toBeVisible();
  });

  test('AC1: no bar: no header background or bottom border, a blur layer that fades out downward', async ({
    page,
  }) => {
    const header = await page
      .locator('header')
      .first()
      .evaluate((e) => {
        const s = getComputedStyle(e);
        return { bg: s.backgroundColor, bgImage: s.backgroundImage, border: s.borderBottomWidth };
      });
    expect(header.bg).toBe('rgba(0, 0, 0, 0)');
    expect(header.bgImage).toBe('none');
    expect(header.border).toBe('0px');

    const css = await style(layer(page));
    expect(css.backdrop).toContain('blur(28px)');
    expect(css.backdrop).toContain('saturate(1.5)');
    expect(css.borderBottom).toBe('0px');
    // The fade: a mask that runs from opaque to transparent, top to bottom.
    expect(css.mask).toMatch(/linear-gradient\(/);
    expect(css.mask).toMatch(/rgb\(0, 0, 0\).*rgba\(0, 0, 0, 0\)/);
    // Solid canvas through the safe area (the status-bar strip runs on from it), then the wash.
    expect(rgba(css.bgImage.match(/rgba?\([^)]*\)/)![0]).a).toBe(1);
    expect(css.bgImage).toMatch(/rgba\(\d+, \d+, \d+, 0\.45\)/);

    // The layer is behind the controls and does not catch taps .
    await expect(layer(page)).toHaveCSS('pointer-events', 'none');
    await expect(layer(page)).toHaveCSS('z-index', '-1');
    const lb = (await layer(page).boundingBox())!;
    const hb = (await page.locator('header').first().boundingBox())!;
    // Owner, 2026-12-06: only a short fade under the status bar. It is 2 rem tall (no safe area in
    // the test browser) and ends well above the header's bottom: nothing behind or below the controls.
    expect(Math.round(lb.height)).toBe(32);
    expect(lb.y + lb.height).toBeLessThan(hb.y + hb.height - 8);
    expect(Math.abs(lb.y - hb.y)).toBeLessThanOrEqual(1);
  });

  test('AC1: --header-h is the header height, so the content padding is unchanged', async ({
    page,
  }) => {
    const m = await page.evaluate(() => {
      const root = document.querySelector<HTMLElement>('[data-testid="list-underlay"]')!;
      const frame = document.querySelector('header')!.parentElement!;
      return {
        css: parseFloat(root.style.getPropertyValue('--header-h')),
        frame: frame.offsetHeight,
        padTop: parseFloat(getComputedStyle(root).paddingTop),
      };
    });
    expect(m.css).toBe(m.frame);
    expect(m.padTop).toBe(m.frame);
    // A 60 px row (44 px controls and 8 px above and below; the safe area is 0 here). It was 61 px
    // before TID-084 (the bottom border), and the padding follows the measurement either way.
    expect(m.frame).toBe(60);
  });

  test('AC2: the Menu button is a 44 px round glass disc with a rim and a shadow', async ({
    page,
  }) => {
    const b = await size(menu(page));
    expect(b.w).toBeGreaterThanOrEqual(43.5);
    expect(b.h).toBeGreaterThanOrEqual(43.5);
    const css = await style(menu(page));
    expect(css.radius).toBe('9999px');
    expect(css.backdrop).toContain('blur');
    expect(css.bg).toMatch(GLASS_ALPHA);
    expect(css.shadow).not.toBe('none');
    expect(css.shadow).toContain('inset'); // the rim
    // On the 16 px gutter (it had a -8 px margin when it was a bare icon).
    expect(Math.round((await menu(page).boundingBox())!.x)).toBe(16);
  });

  test('AC3: the actions are grouped in one glass pill, each at least 44 px, none with glass of its own', async ({
    page,
  }) => {
    const p = pill(page);
    const css = await style(p);
    expect(css.radius).toBe('9999px');
    expect(css.backdrop).toContain('blur');
    expect(css.bg).toMatch(GLASS_ALPHA);
    expect(css.shadow).toContain('inset');
    const box = await size(p);
    expect(box.h).toBeGreaterThanOrEqual(43.5);
    const names = ['Mark all as read', 'Search all articles', 'Filters'];
    const buttons = p.getByRole('button');
    await expect(buttons).toHaveCount(3);
    let total = 0;
    for (const name of names) {
      const b = page.getByRole('button', { name, exact: true });
      const s = await size(b);
      expect(s.w).toBeGreaterThanOrEqual(43.5);
      expect(s.h).toBeGreaterThanOrEqual(43.5);
      total += s.w;
      await expect(b).toHaveCSS('backdrop-filter', 'none');
    }
    // The pill hugs its buttons (no extra padding), and sits on the right gutter.
    expect(Math.abs(box.w - total)).toBeLessThanOrEqual(2);
    const pb = (await p.boundingBox())!;
    expect(Math.round(375 - (pb.x + pb.width))).toBe(16);
  });

  test('AC1: the title is a glass pill, centred between the Menu disc and the actions pill, and nothing overlaps', async ({
    page,
  }) => {
    await page.goto('/folders/f85');
    const h1 = page.locator('header h1');
    await expect(h1).toContainText('F1');
    const titlePill = h1.locator('..');
    const css = await style(titlePill);
    expect(css.radius).toBe('9999px');
    expect(css.backdrop).toContain('blur(28px)');
    expect(css.bg).toMatch(GLASS_ALPHA);
    expect(css.shadow).toContain('inset');
    await expect(h1).toHaveCSS('font-weight', '700');
    await expect(h1).toHaveCSS('text-align', 'center');
    const d = (await menu(page).boundingBox())!;
    const t = (await titlePill.boundingBox())!;
    const p = (await pill(page).boundingBox())!;
    // One row, 8 px between the shapes, the pill takes the free width, at least about 120 px.
    expect(Math.abs(t.y + t.height / 2 - (d.y + d.height / 2))).toBeLessThanOrEqual(1);
    expect(Math.round(t.x - (d.x + d.width))).toBe(8);
    expect(Math.round(p.x - (t.x + t.width))).toBe(8);
    expect(t.width).toBeGreaterThanOrEqual(120);
    expect(t.height).toBeGreaterThanOrEqual(43.5);
    // The text is centred in the pill.
    const text = await h1.evaluate((e) => {
      const r = document.createRange();
      r.selectNodeContents(e);
      const b = r.getBoundingClientRect();
      return { mid: b.x + b.width / 2 };
    });
    expect(Math.abs(text.mid - (t.x + t.width / 2))).toBeLessThanOrEqual(2);
    // The emoji stays with the title.
    await expect(h1).toHaveText('\u{1F3CE}️ F1');
    await shot(page, test.info().project.name, 'list-f1-title');
  });

  test('AC1: the second line is the unread count, centred beneath the title (no new request)', async ({
    page,
  }) => {
    const counts: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/api/counts')) counts.push(r.url());
    });
    await page.goto('/folders/f85');
    const unread = page.getByTestId('header-unread');
    await expect(unread).toHaveText('22 unread');
    expect(counts.length).toBeLessThanOrEqual(1); // the shell's own, nothing extra
    const u = (await unread.boundingBox())!;
    const h = (await page.locator('header h1').boundingBox())!;
    expect(u.y).toBeGreaterThanOrEqual(h.y + h.height - 2); // beneath
    const pillBox = (await unread.locator('..').boundingBox())!;
    expect(Math.abs(u.x + u.width / 2 - (pillBox.x + pillBox.width / 2))).toBeLessThanOrEqual(2);
    // It fits inside the pill and the header stays one 60 px row.
    expect(u.y + u.height).toBeLessThanOrEqual(pillBox.y + pillBox.height);
    expect((await page.locator('header').first().boundingBox())!.height).toBe(60);
    // Muted text on the pill over the wash: 4.5:1 at the worst backdrop.
    const m = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="header-unread"]')!;
      const pillEl = el.parentElement!;
      const layerEl = document.querySelector('header .glass-header')!;
      const wash = getComputedStyle(layerEl)
        .backgroundImage.match(/rgba\([^)]*\)/g)!
        .at(-1)!;
      return {
        fg: getComputedStyle(el).color,
        ctl: getComputedStyle(pillEl).backgroundColor,
        wash,
      };
    });
    for (const backdrop of [
      [0, 0, 0],
      [255, 255, 255],
    ]) {
      const over = (top: string, under: number[]) => {
        const c = rgba(top);
        return c.c.map((v, i) => v * c.a + under[i]! * (1 - c.a));
      };
      const bg = over(m.ctl, over(m.wash, backdrop));
      const [hi, lo] = [lum(bg), lum(rgba(m.fg).c)].sort((a, b) => b - a);
      expect((hi! + 0.05) / (lo! + 0.05), JSON.stringify(m)).toBeGreaterThanOrEqual(4.5);
    }
  });

  test('AC1: a long title truncates to one line inside the pill at 100% (up to two at 200% text) and never runs under the actions', async ({
    page,
  }) => {
    const feedTitle =
      'A very long feed name that goes on and on and on, well past two lines of title';
    clearListData();
    seedListData({
      folders: [],
      subs: [{ id: 's84', feedId: FEED, title: feedTitle }],
      entries: [
        {
          id: 9861,
          feedId: FEED,
          title: 'Row',
          summary: 'S',
          contentHtml: '<p>x</p>',
          publishedAt: NOW,
        },
      ],
    });
    await page.goto('/feeds/s84');
    const h1 = page.locator('header h1');
    await expect(h1).toContainText('A very long feed name');
    await expect(h1).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    for (const scale of ['100%', '200%']) {
      await page.evaluate((s) => {
        document.documentElement.style.fontSize = s;
      }, scale);
      const m = await h1.evaluate((e) => {
        const lh = parseFloat(getComputedStyle(e).lineHeight);
        return {
          lines: Math.round(e.getBoundingClientRect().height / lh),
          truncated: e.scrollWidth > e.clientWidth,
          overflow: getComputedStyle(e).textOverflow,
        };
      });
      if (scale === '200%') await shot(page, test.info().project.name, 'text-200');
      expect(m.overflow, scale).toBe('ellipsis');
      if (scale === '100%') {
        // One line, cut with an ellipsis.
        expect(m.lines).toBe(1);
        expect(m.truncated).toBe(true);
      } else {
        // 200% text: the pill is narrower than 5.5rem, so up to two lines (TID-006 M1).
        expect(m.lines).toBeLessThanOrEqual(2);
      }
      const d = (await menu(page).boundingBox())!;
      const t = (await h1.locator('..').boundingBox())!;
      const p = (await pill(page).boundingBox())!;
      const text = (await h1.boundingBox())!;
      expect(t.x, scale).toBeGreaterThanOrEqual(d.x + d.width);
      expect(t.x + t.width, scale).toBeLessThanOrEqual(p.x);
      expect(text.x + text.width, scale).toBeLessThanOrEqual(t.x + t.width);
      expect(t.width, scale).toBeGreaterThanOrEqual(100);
      // The controls stay 44 px and inside the viewport; nothing scrolls sideways.
      expect(p.x + p.width, scale).toBeLessThanOrEqual(375);
      expect((await size(menu(page))).w, scale).toBeGreaterThanOrEqual(43.5);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        ),
        scale,
      ).toBe(true);
    }
  });

  test('AC4: the Menu icon is the two-line one: round caps, the lower line about 65% of the upper, same stroke as the rest', async ({
    page,
  }) => {
    const svg = menu(page).locator('svg');
    await expect(svg).toHaveAttribute('data-icon', 'menu-two-line');
    await expect(menu(page)).toHaveAttribute('aria-label', 'Open navigation');
    const lines = svg.locator('path');
    await expect(lines).toHaveCount(2);
    const m = await svg.evaluate((e) => {
      const paths = [...e.querySelectorAll('path')];
      const len = paths.map((p) => p.getTotalLength());
      return {
        len,
        cap: getComputedStyle(e).strokeLinecap,
        width: getComputedStyle(e).strokeWidth,
        ys: paths.map((p) => p.getBBox().y),
        xs: paths.map((p) => p.getBBox().x),
        box: e.getBoundingClientRect().width,
      };
    });
    expect(m.cap).toBe('round');
    expect(m.width).toBe('1.75px');
    expect(m.len[1]! / m.len[0]!).toBeGreaterThanOrEqual(0.6);
    expect(m.len[1]! / m.len[0]!).toBeLessThanOrEqual(0.68);
    expect(m.xs[0]).toBe(m.xs[1]); // both start on the left
    expect(m.ys[1]).toBeGreaterThan(m.ys[0]!);
    expect(m.box).toBe(24);
    // Same stroke weight as a lucide icon beside it (the actions pill's search icon).
    const lucide = await page
      .getByRole('button', { name: 'Search all articles', exact: true })
      .locator('svg')
      .evaluate((e) => getComputedStyle(e).strokeWidth);
    expect(lucide).toBe(m.width);
    await expect(menu(page).locator('[style]')).toHaveCount(0);
  });

  test('AC1: the list scrolls up under the header and the first row clears it at rest', async ({
    page,
  }) => {
    const hb = (await page.locator('header').first().boundingBox())!;
    expect((await firstRow(page).boundingBox())!.y).toBeGreaterThanOrEqual(hb.y + hb.height - 1);
    await shot(page, test.info().project.name, 'list-top');
    await scrollTo(page, 330);
    const under = await page.evaluate(() => {
      const h = document.querySelector('header')!.getBoundingClientRect();
      return [...document.querySelectorAll('li[data-entry-id]')].some((li) => {
        const r = li.getBoundingClientRect();
        return r.top < h.bottom && r.bottom > h.top;
      });
    });
    expect(under).toBe(true);
    await shot(page, test.info().project.name, 'list-scrolled');
  });

  test('AC7: the icons read at 3:1 on the glass over a black and a white backdrop', async ({
    page,
  }) => {
    for (const el of [menu(page), pill(page)]) {
      const m = await el.evaluate((e) => ({
        bg: getComputedStyle(e).backgroundColor,
        fg: getComputedStyle(e.querySelector('svg')!).color,
      }));
      for (const ratio of contrastsOver(m.bg, m.fg))
        expect(ratio, JSON.stringify(m)).toBeGreaterThanOrEqual(3);
    }
  });

  test('AC7: keyboard focus shows a round ring inside the control, on the disc and in the pill', async ({
    page,
  }) => {
    await page.keyboard.press('Tab'); // the keyboard modality
    for (const loc of [menu(page), markAll(page)]) {
      await loc.focus();
      await expect(loc).toBeFocused();
      await expect(loc).toHaveCSS('outline-style', 'solid');
      await expect(loc).toHaveCSS('outline-width', '2px');
      await expect(loc).toHaveCSS('outline-offset', '-4px');
      await expect(loc).toHaveCSS('border-top-left-radius', '9999px');
    }
    await shot(page, test.info().project.name, 'focus');
  });

  test('AC8: with reduced transparency the layer and the controls are opaque canvas, with a hairline', async ({
    page,
  }) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }],
    });
    expect(
      await page.evaluate(() => matchMedia('(prefers-reduced-transparency: reduce)').matches),
    ).toBe(true);
    const canvas = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const l = await style(layer(page));
    expect(l.backdrop).toBe('none');
    expect(l.mask).toBe('none');
    expect(l.bgImage).toBe('none');
    expect(l.bg).toBe(canvas);
    expect(l.borderBottom).toBe('1px');
    await expect(layer(page)).toHaveCSS('bottom', '0px');
    for (const el of [menu(page), pill(page)]) {
      const c = await style(el);
      expect(c.backdrop).toBe('none');
      expect(c.bg).toBe(canvas);
      expect(c.shadow).toContain('inset'); // the rim stays
    }
    // Still readable and still 44 px.
    expect((await size(menu(page))).w).toBeGreaterThanOrEqual(43.5);
    for (const ratio of contrastsOver(
      (await style(menu(page))).bg,
      await menu(page).evaluate((e) => getComputedStyle(e.querySelector('svg')!).color),
    ))
      expect(ratio).toBeGreaterThanOrEqual(3);
  });

  test('AC10: the page carries no style attribute in the header markup and the glass layers are aria-hidden', async ({
    page,
  }) => {
    await expect(page.locator('header [style]')).toHaveCount(0);
    await expect(layer(page)).toHaveAttribute('aria-hidden', 'true');
  });

  test('the drawer: the header moves with the page card and the menu shows its glass', async ({
    page,
  }) => {
    await menu(page).click();
    await expect(page.getByRole('dialog', { name: 'Navigation' })).toBeVisible();
    await page.waitForTimeout(500);
    const dx = (await layer(page).boundingBox())!.x;
    expect(dx).toBeGreaterThan(100); // the header is on the moving page card
    await shot(page, test.info().project.name, 'menu-open');
  });
});

test.describe('settings and manage', () => {
  test('AC2/AC3: Back is a glass disc, New folder sits in a glass pill, and a screen without actions has no pill', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await page.goto('/manage');
    const folder = page.getByRole('button', { name: 'New folder' });
    await expect(folder).toBeVisible();
    expect((await style(menu(page))).backdrop).toContain('blur');
    const pillBox = await size(folder.locator('..'));
    expect(pillBox.h).toBeGreaterThanOrEqual(43.5);
    expect((await style(folder.locator('..'))).backdrop).toContain('blur');
    expect((await size(folder)).h).toBeGreaterThanOrEqual(43.5);

    // A sub-page: Back is the disc, and with no actions there is no pill at all.
    await page.goto('/manage/add');
    const back = page.getByRole('button', { name: /^(Back|Close article)$/ });
    await expect(back).toBeVisible();
    const css = await style(back);
    expect(css.radius).toBe('9999px');
    expect(css.backdrop).toContain('blur');
    expect((await size(back)).w).toBeGreaterThanOrEqual(43.5);
    const pills = page.locator('header div.glass-ctl:empty');
    await expect(pills).toHaveCount(1);
    await expect(pills).toBeHidden();
    // The title pill takes the free width up to the right gutter.
    const t = (await page.locator('header h1').locator('..').boundingBox())!;
    expect(Math.round(375 - (t.x + t.width))).toBe(16);
    await expect(page.locator('header h1')).toHaveText('Add a feed');
  });
});

test.describe('article header', () => {
  test('AC5: with no image the header uses the same blur layer, disc and pill', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await page.goto('/all/a/9862?state=all');
    await expect(page.getByRole('article')).toBeVisible();
    const frame = page.locator('[data-testid="article-sheet"] > div').first();
    const glass = frame.locator('.glass-header');
    await expect(glass).toHaveCSS('opacity', '1');
    const g = await style(glass);
    expect(g.backdrop).toContain('blur(28px)');
    expect(g.borderBottom).toBe('0px');
    expect(g.mask).toMatch(/linear-gradient/);
    await expect(frame.locator('header')).toHaveCSS('border-bottom-width', '0px');
    const back = frame.getByRole('button', { name: /^(Back|Close article)$/ });
    expect((await size(back)).w).toBeGreaterThanOrEqual(43.5);
    expect((await style(back)).backdrop).toContain('blur');
    const open = frame.getByRole('link', { name: 'Open original' });
    const p = open.locator('..');
    expect((await size(p)).h).toBeGreaterThanOrEqual(43.5);
    expect((await style(p)).backdrop).toContain('blur');
    for (const el of [back, p]) {
      const m = await el.evaluate((e) => ({
        bg: getComputedStyle(e).backgroundColor,
        fg: getComputedStyle(e.querySelector('svg')!).color,
      }));
      for (const ratio of contrastsOver(m.bg, m.fg)) expect(ratio).toBeGreaterThanOrEqual(3);
    }
    // The centre pill names the list, between the Back disc and Open original, with no overlap.
    const title = frame.locator('.hero-title');
    await expect(title).toHaveCSS('opacity', '1');
    await expect(title.locator('h1')).toHaveText('All articles');
    expect((await style(title)).backdrop).toContain('blur(28px)');
    const bb = (await back.boundingBox())!;
    const tb = (await title.boundingBox())!;
    const pb = (await p.boundingBox())!;
    expect(Math.round(tb.x - (bb.x + bb.width))).toBe(8);
    expect(Math.round(pb.x - (tb.x + tb.width))).toBe(8);
    expect(tb.width).toBeGreaterThanOrEqual(120);
    await shot(page, testInfo.project.name, 'article-no-image');
  });

  test('AC5: with a hero, expanded is the photo with glass buttons and no blur layer; collapsed is the new glass header', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await page.goto('/all/a/9861?state=all');
    await expect(page.getByTestId('article-hero')).toHaveAttribute('data-state', 'shown');
    const frame = page.locator('[data-testid="article-sheet"] > div').first();
    await expect(frame).toHaveAttribute('data-hero', 'expanded');
    await expect(frame.locator('.glass-header')).toHaveCSS('opacity', '0');
    await expect(frame.locator('.hero-title')).toHaveCSS('opacity', '0'); // nothing in the centre
    for (const el of [
      frame.getByRole('button', { name: /^(Back|Close article)$/ }),
      frame.getByRole('link', { name: 'Open original' }).locator('..'),
    ]) {
      expect((await style(el)).backdrop).toContain('blur');
      expect((await style(el)).bg).toMatch(GLASS_ALPHA);
    }
    // TID-088: the sheet's own scroller scrolls.
    await page.getByTestId('article-layer').evaluate((el) => (el.scrollTop = 420));
    await expect(frame).toHaveAttribute('data-hero', 'collapsed');
    await expect(frame.locator('.glass-header')).toHaveCSS('opacity', '1');
    await expect(frame.locator('.hero-title')).toHaveCSS('opacity', '1');
    await expect(frame.locator('header')).toHaveCSS('border-bottom-width', '0px');
    await shot(page, testInfo.project.name, 'article-collapsed');
  });
});

test.describe('search header', () => {
  test('AC6: the search header has the blur layer and a glass Back disc, above the results', async ({
    page,
  }, testInfo) => {
    mobileOnly(testInfo.project.name);
    await page.goto('/all');
    await expect(firstRow(page)).toBeVisible();
    await page.getByRole('button', { name: 'Search all articles', exact: true }).click();
    const sh = page.getByTestId('search-header');
    await expect(sh).toBeVisible();
    await page.getByRole('searchbox').fill('glass');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('search-scroll')).toBeVisible();
    const glass = sh.locator('.glass-header');
    const g = await style(glass);
    expect(g.backdrop).toContain('blur(28px)');
    expect(g.borderBottom).toBe('0px');
    await expect(sh.locator('header')).toHaveCSS('border-bottom-width', '0px');
    const back = sh.getByRole('button', { name: /^(Back|Close article)$/ });
    expect((await size(back)).w).toBeGreaterThanOrEqual(43.5);
    expect((await size(back)).h).toBeGreaterThanOrEqual(43.5);
    const b = await style(back);
    expect(b.radius).toBe('9999px');
    expect(b.backdrop).toContain('blur');
    // The field is the centre glass pill, between the Back disc and the right gutter.
    const field = sh.getByRole('searchbox');
    const fp = field.locator('..');
    const f = await style(fp);
    expect(f.radius).toBe('9999px');
    expect(f.backdrop).toContain('blur(28px)');
    expect((await size(fp)).h).toBeGreaterThanOrEqual(43.5);
    const bb = (await back.boundingBox())!;
    const fb = (await fp.boundingBox())!;
    expect(Math.round(fb.x - (bb.x + bb.width))).toBe(8);
    expect(Math.round(375 - (fb.x + fb.width))).toBe(16);
    await expect(field).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    // TID-080/082 layering: the header frame stays above the results.
    const z = await page.evaluate(() => ({
      header: Number(
        getComputedStyle(document.querySelector('[data-testid="search-header"]')!).zIndex,
      ),
      scroll: Number(
        getComputedStyle(document.querySelector('[data-testid="search-scroll"]')!).zIndex,
      ),
    }));
    expect(z.header).toBeGreaterThan(z.scroll);
    await shot(page, testInfo.project.name, 'search');
  });
});

test.describe('desktop (lg and up)', () => {
  test('AC9: keeps the in-flow bar with a hairline and its blur; the discs and pill are the same', async ({
    page,
  }, testInfo) => {
    desktopOnly(testInfo.project.name);
    await page.goto('/all');
    await expect(firstRow(page)).toBeVisible();
    const g = await style(layer(page));
    expect(g.backdrop).toContain('blur(28px)');
    expect(g.borderBottom).toBe('1px');
    expect(g.mask).toBe('none');
    const hb = (await page.locator('header').first().boundingBox())!;
    const lb = (await layer(page).boundingBox())!;
    expect(Math.abs(lb.height - hb.height)).toBeLessThanOrEqual(1);
    const disc = page.getByRole('button', { name: /sidebar/ });
    expect((await size(disc)).w).toBeGreaterThanOrEqual(43.5);
    expect((await style(disc)).radius).toBe('9999px');
    expect((await style(disc)).backdrop).toContain('blur');
    expect((await style(pill(page))).backdrop).toContain('blur');
    expect((await size(pill(page))).h).toBeGreaterThanOrEqual(43.5);
  });
});
