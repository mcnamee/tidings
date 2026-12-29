import { mkdirSync } from 'node:fs';
import type { CDPSession, Page, TestInfo } from '@playwright/test';
import { querySql } from '../support/auth-state.ts';
import { axeViolations } from '../support/axe.ts';
import { clearListData, seedListData, type SeedEntry } from '../support/list-data.ts';
import { expect, signedInTest as test } from '../support/test.ts';

// TID-089: the Breaking News section, the developing-story card and screen, against the real Worker and a
// seeded D1 (developing stories are seeded; the grouping step is covered by the worker tests, as the E2E
// Worker has no Workers AI binding). Screenshots (375) go to the folder named by TID_089_SHOTS.

const NOW = Math.floor(Date.now() / 1000);
const SHOTS = process.env.TID_089_SHOTS;
const IMG = 'https://img.e2e.test';
const PICTURE = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400">
<rect width="600" height="400" fill="#5b7fa6"/><circle cx="200" cy="200" r="120" fill="#e8c46a"/></svg>`;

const FEEDS = ['The Guardian', 'Al Jazeera', 'BBC News', 'ABC', 'The Ledger'];
const feedId = (i: number) => 9891 + i;
const CUBA = 889_001;
const BANGLADESH = 889_002;
const RATES = 889_003;

const cuba = [
  'Kremlin condemns US strike on Cuba, calling it unprovoked',
  "'Treacherous attack': Cuba severs ties with Washington",
  'Cuba cuts ties with Washington after overnight strikes',
  'Havana residents describe a night of explosions',
  'What we know so far about the strikes',
  'UN Security Council to meet on Cuba',
  'Oil prices jump as markets react to the strikes',
  'Protesters gather outside US embassies',
];
const bangladesh = [
  'Army deployed in Dhaka after overnight clashes',
  'Hasina returns to Bangladesh under heavy guard',
  'Unrest spreads to Chittagong',
  'Curfew declared across the capital',
  'India urges calm as protests grow',
  'What Hasina’s return means for the interim government',
];
const rates = [
  'Reserve Bank holds rates as inflation cools',
  'Rates on hold: what it means for your mortgage',
  'Cash rate unchanged, governor signals patience',
  'Banks keep mortgage rates steady',
  'Markets expect the first cut in May',
];

let next = 9800;
function story(
  eventId: number,
  titles: string[],
  age: number,
  feeds = 5,
  extra: (i: number) => Partial<SeedEntry> = () => ({}),
): SeedEntry[] {
  return titles.map((title, i) => ({
    id: next++,
    feedId: feedId(i % feeds),
    title,
    publishedAt: NOW - age - i * 420,
    contentHtml: `<p>Body of ${title}</p>`,
    ...(i % 3 === 0 ? { imageUrl: `${IMG}/pic${i}.svg` } : {}),
    eventId,
    ...extra(i),
  }));
}

function seed(withStories: boolean): void {
  next = 9800;
  const plain: SeedEntry[] = [
    'Apple’s foldable iPhone is reportedly on track',
    'A quiet week for the ASX as trading thins',
    'Formula 1 confirms the 2027 calendar',
  ].map((title, i) => ({
    id: 9870 + i,
    feedId: feedId(i),
    title,
    summary: 'An ordinary article.',
    publishedAt: NOW - 1200 - i * 900,
    contentHtml: '<p>Body</p>',
  }));
  const entries = withStories
    ? [
        // Two reports of one thing (TID-086) inside the Cuba story: entries 1 to 3 share a story label.
        ...story(CUBA, cuba, 480, 5, (i) => (i >= 1 && i <= 3 ? { storyId: 9801 } : {})),
        ...story(BANGLADESH, bangladesh, 2040, 4),
        ...story(RATES, rates, 4000, 3),
        ...plain,
      ]
    : plain;
  seedListData({
    folders: [{ id: 'f89', name: 'World' }],
    subs: FEEDS.map((title, i) => ({ id: `s89-${i}`, feedId: feedId(i), title, folderId: 'f89' })),
    entries,
    events: withStories
      ? [
          { id: CUBA, heading: 'US strikes on Cuba' },
          { id: BANGLADESH, heading: 'Unrest in Bangladesh as Hasina returns' },
          { id: RATES, heading: 'Reserve Bank holds rates' },
        ]
      : [],
  });
}

test.beforeEach(async ({ page }) => {
  clearListData();
  seed(true);
  await page.route(`${IMG}/**`, (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: PICTURE }),
  );
});
test.afterAll(() => clearListData());

const theme = (info: TestInfo) => (info.project.name.endsWith('dark') ? 'dark' : 'light');
const only = (info: TestInfo, project: string) =>
  test.skip(info.project.name !== project, `${project} only`);
const shot = async (page: Page, info: TestInfo, name: string) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/375-${theme(info)}-${name}.png` });
};
const section = (page: Page) => page.getByRole('region', { name: 'Breaking news' });
const unreadIn = (eventId: number) =>
  querySql<{ n: number }>(
    `SELECT COUNT(*) AS n FROM user_entries ue JOIN entries e ON e.id = ue.entry_id WHERE e.event_id = ${eventId} AND ue.is_read = 0`,
  )[0]!.n;
const noSidewaysScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test('mobile: the section on All articles, a story, a headline and back, mark all and Undo', async ({
  page,
}, info) => {
  only(info, 'mobile-light');
  await page.goto('/all');
  await expect(section(page)).toBeVisible();
  await expect(section(page).getByRole('listitem')).toHaveCount(3);
  await expect(section(page).getByRole('heading', { level: 3 }).first()).toHaveText(
    'US strikes on Cuba',
  );
  await expect(section(page).getByText('8 unread')).toBeVisible();
  // AC11: three stories take at most half of an 812px screen; the list below has none of their articles.
  expect((await section(page).boundingBox())!.height).toBeLessThanOrEqual(406);
  await expect(page.getByTestId('article-grid').getByRole('heading', { level: 2 })).toHaveCount(3);
  expect(await noSidewaysScroll(page)).toBe(true);
  expect(await axeViolations(page)).toEqual([]);

  const link = section(page).getByRole('link', { name: /US strikes on Cuba/ });
  await link.click();
  await expect(page).toHaveURL(new RegExp(`/all/d/${CUBA}`));
  const title = page.getByRole('heading', { level: 1, name: 'US strikes on Cuba' });
  await expect(title).toBeVisible();
  await expect(title).toBeFocused();
  await expect(page.getByText('8 articles from 5 sources')).toBeVisible();
  await expect(page.getByText('3 sources, same report')).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);

  // A headline opens the article; only it is read, and Back keeps the place with the row shown read.
  const scroller = page.getByTestId('story-scroll');
  await scroller.evaluate((el) => el.scrollTo(0, 200));
  const before = await scroller.evaluate((el) => el.scrollTop);
  await page.getByRole('link', { name: /Oil prices jump/ }).click();
  await expect(page).toHaveURL(new RegExp(`/all/d/${CUBA}/a/\\d+`));
  await expect(page.getByRole('article')).toBeVisible();
  await expect.poll(() => unreadIn(CUBA)).toBe(7);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/all/d/${CUBA}$|/all/d/${CUBA}\\?`));
  expect(Math.abs((await scroller.evaluate((el) => el.scrollTop)) - before)).toBeLessThan(2);
  await expect(page.getByRole('link', { name: /Oil prices jump/ })).toContainText('Read.');

  await page.getByRole('button', { name: 'Mark all 7 as read' }).click();
  await expect(page.getByText('Marked 7 as read')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Done' })).toBeVisible();
  await expect.poll(() => unreadIn(CUBA)).toBe(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => unreadIn(CUBA)).toBe(7);
  await expect(page.getByRole('button', { name: 'Mark all 7 as read' })).toBeVisible();

  // Back to the list: the section counts what is left, and focus is on the row that opened the story.
  await page.getByRole('button', { name: 'Close story' }).click();
  await expect(page).toHaveURL(/\/all(\?|$)/);
  await expect(section(page).getByText('7 unread')).toBeVisible();
  await expect(link).toBeFocused();
});

test('mobile: scrolling past the section marks every article of its stories read (Q34)', async ({
  page,
}, info) => {
  only(info, 'mobile-light');
  await page.goto('/all');
  await expect(section(page)).toBeVisible();
  await page.mouse.wheel(0, 2000);
  await expect.poll(() => unreadIn(CUBA) + unreadIn(BANGLADESH) + unreadIn(RATES)).toBe(0);
});

test('mobile: nothing breaking, no section', async ({ page }, info) => {
  only(info, 'mobile-light');
  clearListData();
  seed(false);
  await page.goto('/all');
  await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
  await expect(page.getByText('Breaking news')).toHaveCount(0);
});

test('mobile: a card in a folder, See all, and the screen offline', async ({
  page,
  context,
}, info) => {
  only(info, 'mobile-dark');
  await page.goto('/folders/f89');
  const card = page.getByRole('group', { name: 'Developing story, 8 articles' });
  await expect(card).toBeVisible();
  await expect(card.getByText('8 unread here · 5 sources')).toBeVisible();
  await expect(card.getByText('Scrolling past marks all 8 read')).toBeVisible();
  await expect(card.getByRole('heading', { level: 3 })).toHaveCount(3);
  await expect(section(page)).toHaveCount(0);
  for (const link of await card.getByRole('link').all()) {
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  expect(await noSidewaysScroll(page)).toBe(true);
  expect(await axeViolations(page)).toEqual([]);

  await card.getByRole('link', { name: 'See all 8 articles' }).click();
  await expect(page).toHaveURL(new RegExp(`/folders/f89/d/${CUBA}`));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('US strikes on Cuba');
  await page.getByRole('button', { name: 'Close story' }).click();
  await expect(page).toHaveURL(/\/folders\/f89(\?|$)/);

  await context.setOffline(true);
  await page
    .getByRole('group', { name: 'Developing story, 6 articles' })
    .getByRole('link', { name: 'See all 6 articles' })
    .click();
  await expect(page.getByText("This story isn't saved on this device")).toBeVisible();
  await expect(page.getByText('Reconnect to see its headlines.')).toBeVisible();
  await context.setOffline(false);
});

// ---- the story screen as a bottom sheet (owner request 2026-12-29) --------------------------------

const sheet = (page: Page) => page.getByTestId('story-sheet');
const articleSheet = (page: Page) => page.getByTestId('article-sheet');
const storyScroll = (page: Page) => page.getByTestId('story-scroll');
const storyLink = (page: Page) => section(page).getByRole('link', { name: /US strikes on Cuba/ });
const sheetY = (page: Page) =>
  sheet(page).evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m42);
/** At rest: no inline style on the sheet and no moving marker. */
const atRest = (page: Page, id = 'story-sheet') =>
  expect
    .poll(() =>
      page
        .getByTestId(id)
        .evaluate((el) => `${el.getAttribute('style')}|${el.hasAttribute('data-moving')}`),
    )
    .toBe('null|false');
/** Stops every running transition at `ms`, for a mid-motion screenshot or measurement. */
const holdAt = (page: Page, ms: number) =>
  page.evaluate((t) => {
    document.getAnimations().forEach((a) => {
      a.pause();
      a.currentTime = t;
    });
  }, ms);
const resume = (page: Page) =>
  page.evaluate(() => document.getAnimations().forEach((a) => a.play()));
const still = async (page: Page, info: TestInfo, name: string) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/375-${theme(info)}-${name}.png` });
};
const touch = (cdp: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) =>
  cdp.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: y === undefined ? [] : [{ x: 250, y }],
  });
/** Finger down at `y0`, then down the screen to `y1` in 8 steps of `gap` ms. Leaves it down. */
async function pull(cdp: CDPSession, y0: number, y1: number, gap = 60) {
  await touch(cdp, 'touchStart', y0);
  for (let i = 1; i <= 8; i++) {
    await touch(cdp, 'touchMove', y0 + ((y1 - y0) * i) / 8);
    await new Promise((r) => setTimeout(r, gap));
  }
}
/** A pause first, so the release has no speed: only the distance decides. */
async function lift(cdp: CDPSession) {
  await new Promise((r) => setTimeout(r, 200));
  await touch(cdp, 'touchEnd');
}
async function openSheet(page: Page) {
  await page.goto('/all');
  await storyLink(page).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await atRest(page);
}

test('phone: the story rises from the bottom as a sheet, and X, Escape and Back close it', async ({
  page,
}, info) => {
  test.skip(!info.project.name.startsWith('mobile'), 'phone layout');
  await page.goto('/all');
  await expect(section(page)).toBeVisible();
  // Not far enough to take a row past the top (which would mark its story read).
  await page.evaluate(() => window.scrollTo(0, 60));
  await storyLink(page).click();
  await expect(sheet(page)).toBeVisible();
  await holdAt(page, 100);
  const mid = await sheetY(page);
  expect(mid).toBeGreaterThan(20);
  expect(mid).toBeLessThan(700);
  await resume(page);
  await atRest(page);

  await expect(page.getByRole('dialog', { name: 'US strikes on Cuba' })).toHaveAttribute(
    'aria-modal',
    'true',
  );
  const box = (await sheet(page).boundingBox())!;
  expect(box.y).toBe(12); // safe-area-inset-top (0 here) + 12
  expect(box.width).toBe(375);
  await expect(sheet(page)).toHaveCSS('border-top-left-radius', '28px');
  expect(await sheet(page).evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe('none');
  await expect(page.getByTestId('story-grabber')).toBeVisible();
  await expect(page.getByTestId('list-underlay')).toHaveCSS('transform', 'none');
  const x = page.getByRole('button', { name: 'Close story' });
  const xBox = (await x.boundingBox())!;
  expect(xBox.x).toBeLessThan(24);
  expect(Math.min(xBox.width, xBox.height)).toBeGreaterThanOrEqual(44);
  await expect(sheet(page).getByText('Breaking news')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mark all 8 as read' })).toBeVisible();
  expect(await noSidewaysScroll(page)).toBe(true);
  expect(await axeViolations(page)).toEqual([]);
  await still(page, info, 'story-sheet');

  for (const how of ['X', 'Escape', 'Back']) {
    if (how === 'X') await x.click();
    else if (how === 'Escape') await page.keyboard.press('Escape');
    else await page.goBack();
    await expect(sheet(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/all(\?|$)/);
    expect(await page.evaluate(() => window.scrollY)).toBe(60);
    if (how !== 'Back') await expect(storyLink(page)).toBeFocused();
    await storyLink(page).click();
    await atRest(page);
  }
});

test('phone: swipe the story sheet down, spring back, and only from the top of the list', async ({
  page,
}, info) => {
  only(info, 'mobile-light');
  await openSheet(page);
  const cdp = await page.context().newCDPSession(page);

  // A short, slow pull follows the finger and springs back.
  await pull(cdp, 40, 150);
  expect(await sheetY(page)).toBeGreaterThan(80);
  await still(page, info, 'story-sheet-mid-drag');
  await lift(cdp);
  await atRest(page);
  expect(await sheetY(page)).toBe(0);
  await expect(page).toHaveURL(new RegExp(`/all/d/${CUBA}`));

  // Scrolled: a drag in the list is the list's, not the sheet's.
  await storyScroll(page).evaluate((el) => el.scrollTo(0, 200));
  await pull(cdp, 250, 650, 20);
  expect(await sheetY(page)).toBe(0);
  await touch(cdp, 'touchEnd');
  await expect(sheet(page)).toBeVisible();

  // At the top again: the list drags the sheet, and a long pull closes it.
  await storyScroll(page).evaluate((el) => el.scrollTo(0, 0));
  await page.waitForTimeout(300);
  await pull(cdp, 300, 620);
  expect(await sheetY(page)).toBeGreaterThan(200);
  await lift(cdp);
  await expect(sheet(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/all(\?|$)/);

  // The header drags it at any scroll position.
  await storyLink(page).click();
  await atRest(page);
  await storyScroll(page).evaluate((el) => el.scrollTo(0, 200));
  await pull(cdp, 40, 360);
  await lift(cdp);
  await expect(sheet(page)).toHaveCount(0);
});

test('phone: an article sheet stacks over the story sheet, and each closes back to what was there', async ({
  page,
}, info) => {
  test.skip(!info.project.name.startsWith('mobile'), 'phone layout');
  await openSheet(page);
  await storyScroll(page).evaluate((el) => el.scrollTo(0, 200));
  const before = await storyScroll(page).evaluate((el) => el.scrollTop);
  const headline = page.getByRole('link', { name: /Oil prices jump/ });

  await headline.click();
  await expect(articleSheet(page)).toBeVisible();
  await holdAt(page, 90);
  await still(page, info, 'story-article-stack');
  await resume(page);
  await atRest(page, 'article-sheet');
  await expect(sheet(page)).toHaveAttribute('inert', '');
  await atRest(page); // the sheet underneath does not move or scale
  // The article is on top, at the same place.
  expect(
    await page.evaluate(() =>
      document.elementFromPoint(200, 400)?.closest('[data-sheet]')?.getAttribute('data-sheet'),
    ),
  ).toBe('article');

  for (const how of ['X', 'swipe', 'Escape']) {
    if (how === 'X') await page.getByRole('button', { name: 'Close article' }).click();
    else if (how === 'Escape') await page.keyboard.press('Escape');
    else {
      const cdp = await page.context().newCDPSession(page);
      await pull(cdp, 40, 400);
      await lift(cdp);
    }
    await expect(articleSheet(page)).toHaveCount(0);
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page)).not.toHaveAttribute('inert', '');
    await atRest(page);
    expect(await storyScroll(page).evaluate((el) => el.scrollTop)).toBe(before);
    await expect(headline).toBeFocused();
    if (how !== 'Escape') {
      await headline.click();
      await atRest(page, 'article-sheet');
    }
  }
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/all(\?|$)/);
});

test('screenshots: All articles, the story screen and a folder card', async ({ page }, info) => {
  test.skip(!SHOTS || !info.project.name.startsWith('mobile'), 'screenshots on request');
  await page.goto('/all');
  await expect(section(page)).toBeVisible();
  await shot(page, info, 'all-breaking');
  await section(page)
    .getByRole('link', { name: /US strikes on Cuba/ })
    .click();
  await expect(page.getByRole('button', { name: 'Mark all 8 as read' })).toBeVisible();
  await shot(page, info, 'story');
  await page.goto('/folders/f89');
  await expect(page.getByRole('group', { name: 'Developing story, 8 articles' })).toBeVisible();
  await shot(page, info, 'folder-card');
});

test('desktop: the section side by side, and the story screen with its button under the counts', async ({
  page,
}, info) => {
  only(info, 'desktop-dark');
  await page.goto('/all');
  await expect(section(page)).toBeVisible();
  const rows = section(page).getByRole('listitem');
  await expect(rows).toHaveCount(3);
  const boxes = await Promise.all([0, 1, 2].map(async (i) => (await rows.nth(i).boundingBox())!));
  expect(new Set(boxes.map((b) => Math.round(b.y))).size).toBe(1);
  expect(await axeViolations(page)).toEqual([]);
  await section(page)
    .getByRole('link', { name: /US strikes on Cuba/ })
    .click();
  const button = page.getByRole('button', { name: 'Mark all 8 as read' });
  await expect(button).toBeVisible();
  const meta = (await page.getByText('8 articles from 5 sources').boundingBox())!;
  expect((await button.boundingBox())!.y).toBeGreaterThan(meta.y);
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/all(\?|$)/);
});
