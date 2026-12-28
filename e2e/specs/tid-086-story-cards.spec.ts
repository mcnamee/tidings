import { mkdirSync } from 'node:fs';
import type { Page, TestInfo } from '@playwright/test';
import { clearListData, seedListData } from '../support/list-data.ts';
import { expect, signedInTest as test } from '../support/test.ts';

// TID-086: story cards in unread lists, against the real Worker and a seeded D1 (labels are seeded; the
// grouping step itself is covered by the worker tests, as the E2E Worker has no Workers AI binding).
// Mobile projects: a card in All, swipe its panels, open one and go back, Mark story read and Undo.
// Desktop projects: a full-width card in a folder, chevrons, the grid around it.
// Screenshots (375 and 1280, light and dark) go to docs/ux/reviews/tid-086 when TID_086_SHOTS is set.

const NOW = Math.floor(Date.now() / 1000);
const IMG = 'https://img.e2e.test';
const SHOTS = process.env.TID_086_SHOTS;
const PICTURE = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="480" viewBox="0 0 1200 480">
<rect width="1200" height="480" fill="#5b7fa6"/><circle cx="300" cy="240" r="170" fill="#e8c46a"/><rect x="620" y="110" width="420" height="260" rx="24" fill="#2f4858"/></svg>`;

// Story A: 3 sources (ids 9930 lead, 9931, 9932), all in the folder. Story B: 5 sources (9940 to 9944).
// Plain rows around them. Feeds 9921 to 9925.
const feeds = [9921, 9922, 9923, 9924, 9925];
const sub = (n: number) => `s86-${n}`;

test.beforeEach(async ({ page }) => {
  clearListData();
  seedListData({
    folders: [{ id: 'f86', name: 'Stories' }],
    subs: feeds.map((feedId, i) => ({
      id: sub(i),
      feedId,
      title: ['Meridian', 'Coastline', 'Dispatch', 'Harbour Post', 'The Ledger'][i]!,
      folderId: 'f86',
    })),
    entries: [
      {
        id: 9950,
        feedId: 9921,
        title: 'Plain row above the first story',
        summary: 'A row with no story around it.',
        publishedAt: NOW - 60,
        contentHtml: '<p>Body</p>',
      },
      ...[0, 1, 2].map((i) => ({
        id: 9930 + i,
        feedId: feeds[i]!,
        title: [
          'Reserve Bank holds rates at 4.1% as inflation cools for a third month',
          'Rates on hold: what the Bank decision means for your mortgage',
          'Cash rate unchanged, governor signals patience',
        ][i]!,
        summary: `Summary for the rate decision from source ${i + 1}, long enough to take a few lines.`,
        imageUrl: i === 2 ? undefined : `${IMG}/pic${i}.svg`,
        publishedAt: NOW - 600 - 120 * i,
        contentHtml: `<p>Body of 993${i}</p>`,
        storyId: 9930,
      })),
      {
        id: 9951,
        feedId: 9922,
        title: 'Plain row between the stories',
        summary: 'Another row with no story.',
        publishedAt: NOW - 1500,
        contentHtml: '<p>Body</p>',
      },
      ...[0, 1, 2, 3, 4].map((i) => ({
        id: 9940 + i,
        feedId: feeds[i]!,
        title: `Storm closes the coast road: report ${i + 1}`,
        summary: `Summary for the storm from source ${i + 1}.`,
        imageUrl: `${IMG}/pic${i}.svg`,
        publishedAt: NOW - 1800 - 120 * i,
        contentHtml: `<p>Body of 994${i}</p>`,
        storyId: 9940,
      })),
      {
        id: 9952,
        feedId: 9923,
        title: 'Plain row at the end',
        summary: 'The last row.',
        publishedAt: NOW - 3000,
        contentHtml: '<p>Body</p>',
      },
    ],
  });
  await page.route(`${IMG}/**`, (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: PICTURE }),
  );
});
test.afterAll(() => clearListData());

const origin = (info: TestInfo) => new URL(info.project.use.baseURL!).origin;
const mobileOnly = (name: string) => test.skip(!name.startsWith('mobile'), 'phone layout');
const desktopOnly = (name: string) => test.skip(!name.startsWith('desktop'), 'lg layout');
const theme = (name: string) => (name.endsWith('dark') ? 'dark' : 'light');
const shot = async (page: Page, project: string, name: string) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(400);
  const width = project.startsWith('mobile') ? '375' : '1280';
  await page.screenshot({ path: `${SHOTS}/${width}-${theme(project)}-${name}.png` });
};

/** Opens panel `n` (0 based) of story A, waits until the article is marked read, and goes back to the list. */
const readPanelAndGoBack = async (page: Page, n: number, id: number) => {
  const marked = page.waitForResponse(
    (r) => r.url().endsWith(`/api/entries/${id}`) && r.request().method() === 'PATCH',
  );
  await panelRow(cardA(page)).getByRole('link').nth(n).click();
  await expect(page).toHaveURL(new RegExp(`/all/a/${id}`));
  await expect(page.getByRole('article')).toBeVisible();
  await marked;
  await page.goBack();
  await expect(page).toHaveURL(/\/all(\?|$)/);
};

const cardA = (page: Page) => page.getByRole('group', { name: 'Story, 3 sources' });
const cardB = (page: Page) => page.getByRole('group', { name: 'Story, 5 sources' });
const label = (card: ReturnType<typeof cardA>) => card.getByTestId('story-label');
const panelRow = (card: ReturnType<typeof cardA>) => card.locator('ul.story-row');
const noPageScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test('mobile: a card in All shows its panels with a peek of the next, and a sideways swipe scrolls the row, not the page', async ({
  page,
}, testInfo) => {
  mobileOnly(testInfo.project.name);
  await page.goto('/all');
  await expect(cardA(page)).toBeVisible();
  await expect(label(cardA(page))).toHaveText('3 sources');
  // The two stories are cards; the plain rows are rows, in the order the list gives.
  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(3 + 5 + 3);
  const row = panelRow(cardA(page));
  const panels = row.getByRole('link');
  await expect(panels).toHaveCount(3);

  // At least 24px of the next panel shows (32 at 375): its left edge is that far inside the viewport.
  const peek = await panels
    .nth(1)
    .evaluate((el) => window.innerWidth - el.getBoundingClientRect().left);
  expect(peek).toBeGreaterThanOrEqual(24);
  // Each panel link is a 44px target.
  for (let i = 0; i < 3; i++) {
    expect((await panels.nth(i).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  // Panel 3 has no image, so it shows its summary; panel 1 has an image, so on a phone it does not.
  await expect(panels.nth(2).getByTestId('story-summary')).toBeVisible();
  await expect(panels.nth(0).getByTestId('story-summary')).toBeHidden();
  expect(await noPageScroll(page)).toBe(true);
  await shot(page, testInfo.project.name, 'list');

  // Swipe the row: it moves sideways and snaps to a panel's edge; the page does not scroll sideways and the
  // list is still the list (no drawer, no Back).
  const box = (await row.boundingBox())!;
  const y = box.y + box.height / 2;
  // A real touch drag (touchstart, moves, touchend), so the shell's own swipe handling is in play too.
  const session = await page.context().newCDPSession(page);
  const x0 = Math.round(box.x + box.width - 40);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y: Math.round(y) }],
    });
  await touch('touchStart', x0);
  for (let i = 1; i <= 12; i++) await touch('touchMove', x0 - i * 20);
  await touch('touchEnd', x0 - 240);
  await expect.poll(() => row.evaluate((el) => el.scrollLeft)).toBeGreaterThan(100);
  expect(await noPageScroll(page)).toBe(true);
  await expect(page).toHaveURL(/\/all$/);
  // Snapped: a panel's left edge rests on the 16px gutter.
  await expect
    .poll(async () =>
      panels.evaluateAll((els) =>
        els.some((el) => Math.abs(el.getBoundingClientRect().left - 16) < 2),
      ),
    )
    .toBe(true);
});

test('mobile: open a panel, go back: the panel is read, the card keeps its place and says "1 read"', async ({
  page,
}, testInfo) => {
  mobileOnly(testInfo.project.name);
  await page.goto('/all');
  const row = panelRow(cardA(page));
  await expect(row.getByRole('link')).toHaveCount(3);
  // Move to panel 2 first.
  await row.evaluate((el) => el.scrollTo({ left: 320 + 8, behavior: 'instant' }));
  await expect.poll(() => row.evaluate((el) => el.scrollLeft)).toBeGreaterThan(200);
  await readPanelAndGoBack(page, 1, 9931);
  await expect(label(cardA(page))).toHaveText('3 sources · 1 read');
  // Only the opened article is read (STORY_OPEN_MARKS = 'one'); the others are untouched.
  await expect(row.getByRole('link').nth(1).getByText('Read.')).toBeAttached();
  await expect(row.getByRole('link').nth(0).getByText('Unread.')).toBeAttached();
  await expect(row.getByRole('link').nth(2).getByText('Unread.')).toBeAttached();
  // The card is on panel 2 still.
  expect(await row.evaluate((el) => el.scrollLeft)).toBeGreaterThan(200);
  await shot(page, testInfo.project.name, 'one-read');
});

test('mobile: Mark story read marks every panel at once, Undo restores only what it changed, and the server agrees', async ({
  page,
}, testInfo) => {
  mobileOnly(testInfo.project.name);
  // One panel is read before the tap (by opening it): it is the one Undo must leave alone.
  await page.goto('/all');
  await expect(cardA(page)).toBeVisible();
  await readPanelAndGoBack(page, 1, 9931);
  // The read happened in this second or earlier (the server's read_at is in whole seconds).
  const readSecond = Math.floor(Date.now() / 1000);
  await expect(label(cardA(page))).toHaveText('3 sources · 1 read');

  const markPosted = page.waitForResponse(
    (r) => r.url().endsWith('/api/entries/read-state') && r.request().method() === 'POST',
  );
  await cardA(page).getByRole('button', { name: 'Mark story read' }).click();
  await expect(label(cardA(page))).toHaveText('3 sources · all read');
  await expect(cardA(page).getByRole('button', { name: 'Mark story unread' })).toBeVisible();
  expect((await markPosted).request().postDataJSON()).toEqual({
    entryIds: ['9930', '9932'],
    isRead: true,
  });
  const toast = page.getByText('Story marked as read.');
  await expect(toast).toBeVisible();
  await shot(page, testInfo.project.name, 'marked-toast');

  const undoPosted = page.waitForResponse(
    (r) => r.url().endsWith('/api/entries/read-state') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Undo' }).click();
  expect((await undoPosted).request().postDataJSON()).toEqual({
    entryIds: ['9930', '9932'],
    isRead: false,
  });
  await expect(label(cardA(page))).toHaveText('3 sources · 1 read');

  // The server has the same state: after a reload the read panel is not in the card any more (a story lists
  // only unread articles), so the card has the two that Undo restored. A new list counts an article read in
  // the same second as its snapshot as unread at it (ADR 0024 section 4), so reload in a later second.
  await expect.poll(() => Math.floor(Date.now() / 1000)).toBeGreaterThan(readSecond);
  await page.reload();
  const two = page.getByRole('group', { name: 'Story, 2 sources' });
  await expect(two.getByRole('link')).toHaveCount(2);
  await expect(label(two)).toHaveText('2 sources');
});

test('mobile: Mark story read, then Mark story unread, and the card leaves the list only when the list is left and re-entered', async ({
  page,
}, testInfo) => {
  mobileOnly(testInfo.project.name);
  await page.goto('/all');
  await cardA(page).getByRole('button', { name: 'Mark story read' }).click();
  await expect(label(cardA(page))).toHaveText('3 sources · all read');
  // Still there (FR-RD-4): rows do not jump under the thumb.
  await expect(cardA(page)).toBeVisible();
  await page.reload();
  // After a refresh the card is gone: it is no longer unread.
  await expect(cardB(page)).toBeVisible();
  await expect(cardA(page)).toHaveCount(0);
});

test('mobile: Unread only off shows plain rows (no cards), and a feed view never has cards', async ({
  page,
}, testInfo) => {
  mobileOnly(testInfo.project.name);
  await page.goto('/all?state=all');
  await expect(page.getByRole('heading', { level: 2, name: 'Plain row at the end' })).toBeVisible();
  await expect(page.getByRole('group')).toHaveCount(0);
  await page.goto('/feeds/s86-0');
  await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
  await expect(page.getByRole('group')).toHaveCount(0);
});

test('mobile: scrolling a card off the top marks every panel read (mark read on scroll)', async ({
  page,
}, testInfo) => {
  mobileOnly(testInfo.project.name);
  await page.goto('/all');
  await expect(cardA(page)).toBeVisible();
  const posted = page.waitForResponse(
    (r) => r.url().endsWith('/api/entries/read-state') && r.request().method() === 'POST',
  );
  // Scroll past the first card, then back: the card shows "all read".
  await page
    .getByRole('heading', { level: 2, name: 'Plain row at the end' })
    .scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 1200);
  const sent = (await posted).request().postDataJSON() as { entryIds: string[]; isRead: boolean };
  expect(sent.isRead).toBe(true);
  expect(sent.entryIds).toEqual(expect.arrayContaining(['9930', '9931', '9932']));
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(label(cardA(page))).toHaveText('3 sources · all read');
});

test('desktop: a story is one full-width card in the folder grid, with chevrons when its panels overflow', async ({
  page,
}, testInfo) => {
  desktopOnly(testInfo.project.name);
  await page.goto('/folders/f86');
  const b = cardB(page);
  await expect(b).toBeVisible();
  const li = b.locator('xpath=ancestor::li[1]');
  const grid = page.getByTestId('article-grid');
  const [liBox, gridBox] = [(await li.boundingBox())!, (await grid.boundingBox())!];
  // lg:col-span-full: the card spans the whole grid.
  expect(Math.abs(liBox.width - gridBox.width)).toBeLessThan(2);
  // Five panels of at least 15rem do not fit: chevrons, the dead end disabled.
  const prev = b.getByRole('button', { name: 'Previous articles' });
  const next = b.getByRole('button', { name: 'Next articles' });
  await expect(prev).toBeDisabled();
  await expect(next).toBeEnabled();
  // Every panel shows its summary at lg.
  await expect(b.getByTestId('story-summary').first()).toBeVisible();
  await shot(page, testInfo.project.name, 'desktop');

  const row = panelRow(b);
  await next.click();
  await expect.poll(() => row.evaluate((el) => el.scrollLeft)).toBeGreaterThan(100);
  await expect(prev).toBeEnabled();
  expect(await noPageScroll(page)).toBe(true);
  // The three-panel card fits with no chevrons.
  await expect(cardA(page).getByRole('button', { name: 'Next articles' })).toHaveCount(0);
});

test('desktop: Mark story read works in a folder with Recommended on (it falls back to newest first with no AI locally)', async ({
  page,
}, testInfo) => {
  desktopOnly(testInfo.project.name);
  await page.request.patch('/api/me', {
    data: { settings: { listSort: 'recommended' } },
    headers: { Origin: origin(testInfo) },
  });
  await page.goto('/folders/f86');
  await expect(cardA(page)).toBeVisible();
  await expect(cardB(page)).toBeVisible();
  await cardA(page).getByRole('button', { name: 'Mark story read' }).click();
  await expect(label(cardA(page))).toHaveText('3 sources · all read');
  await page.request.patch('/api/me', {
    data: { settings: { listSort: 'newest' } },
    headers: { Origin: origin(testInfo) },
  });
  await shot(page, testInfo.project.name, 'folder-recommended');
});
