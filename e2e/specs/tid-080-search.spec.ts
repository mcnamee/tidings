import type { APIRequestContext, Page } from '@playwright/test';
import { axeViolations } from '../support/axe.ts';
import { clearListData, packTopics, seedListData } from '../support/list-data.ts';
import { expect, signedInTest as test } from '../support/test.ts';

// TID-080 AC14 and AC15: search within the current list, through the real Worker and a seeded D1
// (FTS5 index included). The scenario is the owner's: "Hamilton" in the Formula 1 folder finds Lewis
// Hamilton, and in All articles it also finds Hamilton the musical. Runs at 375 px and 1280 px, light
// and dark (the four projects).
//
// TID-082 (owner, 2026-12-01): no scope strip and no widening. Search covers the list it was opened
// from, and the search layer sits below an open article.

const ORIGIN = `http://localhost:${process.env.E2E_APP_PORT ?? 8788}`;
const NOW = Math.floor(Date.now() / 1000);
const F1 = 21;

const WIN = 'Lewis Hamilton wins in Brazil';
const POLE = 'Russell on pole in Qatar';
const MUSICAL = 'Hamilton the musical returns to the West End';
const FERRARI = 'Ferrari unveil their new car';
const PADDOCK_COUNT = 24; // enough rows that the results scroll at 375 px (TID-082 regression)
const paddock = (n: number) => `Paddock notes ${String(n).padStart(2, '0')}`;

test.beforeEach(async ({ page }) => {
  clearListData();
  seedListData({
    folders: [{ id: 'f1', name: 'Formula 1' }],
    subs: [
      { id: 'sa', feedId: 9801, title: 'Autosport', folderId: 'f1' },
      { id: 'sw', feedId: 9802, title: 'Guardian World' },
    ],
    entries: [
      {
        id: 9801,
        feedId: 9801,
        title: WIN,
        summary: 'A dominant drive from pole.',
        contentHtml: '<p>Body of the win report</p>',
        publishedAt: NOW - 3_600,
        topics: packTopics(F1),
      },
      {
        id: 9802,
        feedId: 9801,
        title: POLE,
        summary: 'Lewis Hamilton qualified second, a tenth behind.',
        contentHtml: '<p>Body of the pole report</p>',
        publishedAt: NOW - 7_200,
        isRead: true,
        topics: packTopics(F1),
      },
      {
        id: 9803,
        feedId: 9801,
        title: FERRARI,
        summary: 'Red and loud.',
        contentHtml: '<p>Body of the Ferrari report</p>',
        publishedAt: NOW - 9_000,
        topics: packTopics(F1),
      },
      {
        id: 9804,
        feedId: 9802,
        title: MUSICAL,
        summary: 'Tickets on sale now.',
        contentHtml: '<p>Body of the musical review</p>',
        publishedAt: NOW - 1_800,
      },
      ...Array.from({ length: PADDOCK_COUNT }, (_, i) => ({
        id: 9810 + i,
        feedId: 9801,
        title: paddock(i + 1),
        summary: 'Garage gossip.',
        contentHtml: `<p>Body of paddock notes ${i + 1}</p>`,
        publishedAt: NOW - 20_000 - i * 60,
        topics: packTopics(F1),
      })),
    ],
  });
  await setChips(page.request, ['formula-1']);
});
test.afterEach(async ({ page }) => {
  await setChips(page.request, []);
});
test.afterAll(() => clearListData());

async function setChips(request: APIRequestContext, topicChips: string[]) {
  const res = await request.patch('/api/me', {
    data: { settings: { topicChips } },
    headers: { Origin: ORIGIN },
  });
  expect(res.status()).toBe(200);
}
const searchButton = (page: Page, name: string) =>
  page.getByRole('button', { name: `Search ${name}`, exact: true });
const field = (page: Page, name: string) =>
  page.getByRole('searchbox', { name: `Search ${name}`, exact: true });
const resultTitles = (page: Page) =>
  page.getByTestId('search-results').getByRole('heading', { level: 2 }).allTextContents();
const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const mobile = (page: Page) => page.viewportSize()!.width < 500;
const mark = (page: Page, text: string) => page.locator('mark', { hasText: text }).first();

test('the owner scenario: Hamilton in the Formula 1 folder, open a result, Back', async ({
  page,
}) => {
  await page.goto('/folders/f1');
  await expect(page.getByRole('heading', { level: 2, name: WIN })).toBeVisible();
  // The header button sits between the tick and Filters, named for the list, 44 px.
  const names = await page
    .locator('header')
    .first()
    .getByRole('button')
    .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  expect(names.slice(-3)).toEqual(['Mark all as read', 'Search Formula 1', 'Filters']);
  const box = await searchButton(page, 'Formula 1').boundingBox();
  expect(box!.width).toBeGreaterThanOrEqual(43.5);
  expect(box!.height).toBeGreaterThanOrEqual(43.5);

  await searchButton(page, 'Formula 1').click();
  await expect(page).toHaveURL('/folders/f1/search');
  await expect(field(page, 'Formula 1')).toBeFocused();
  // No scope strip, no widening (TID-082).
  await expect(page.getByTestId('search-scope')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Search all articles' })).toHaveCount(0);
  await expect(
    page.getByText('Searches titles and summaries of articles from the last 30 days.'),
  ).toBeVisible();

  // Type: the request waits for the debounce, then the F1 folder's two Hamilton stories come back,
  // ranked: the title match before the summary-only match, read row dimmed, the musical absent.
  await field(page, 'Formula 1').fill('hamilton');
  await expect(page.getByTestId('search-results')).toBeVisible();
  expect(await resultTitles(page)).toEqual([WIN, POLE]);
  await expect(page).toHaveURL('/folders/f1/search?q=hamilton');
  await expect(mark(page, 'Hamilton')).toBeVisible();
  // The match in POLE is only in the summary: a snippet explains it, with the word marked.
  await expect(page.getByTestId('entry-snippet')).toContainText('Lewis Hamilton qualified second');
  const poleTitle = page.getByRole('heading', { level: 2, name: POLE });
  await expect(poleTitle).toHaveClass(/text-fg-muted/);
  await expect(page.getByTestId('search-status')).toHaveText(
    '2 matches for hamilton in Formula 1',
    { useInnerText: false },
  );
  expect(await noHorizontalScroll(page)).toBe(true);
  expect(await axeViolations(page)).toEqual([]);

  // Open the win: an article above the search layer. Back returns to the same results.
  await page.getByRole('link', { name: new RegExp(WIN) }).click();
  await expect(page).toHaveURL(/\/folders\/f1\/search\/a\/9801\?q=hamilton$/);
  await expect(page.getByText('Body of the win report')).toBeVisible();
  await page
    .getByRole('button', { name: /^(Back|Close article)$/ })
    .last()
    .click();
  await expect(page).toHaveURL('/folders/f1/search?q=hamilton');
  await expect.poll(async () => (await resultTitles(page)).length).toBe(2);
  await expect(field(page, 'Formula 1')).toHaveValue('hamilton');

  // Back from the search layer returns to the F1 folder list, not to All articles.
  await page
    .getByRole('button', { name: /^(Back|Close article)$/ })
    .first()
    .click();
  await expect(page).toHaveURL('/folders/f1');
  await expect(searchButton(page, 'Formula 1')).toBeFocused();
  await expect(page.getByRole('heading', { level: 2, name: WIN })).toBeVisible();
});

test('no matches says to try other words, with no way to widen; a one-character query waits', async ({
  page,
}) => {
  await page.goto('/folders/f1');
  await searchButton(page, 'Formula 1').click();
  await field(page, 'Formula 1').fill('m');
  await expect(page.getByText('Type at least 2 characters.')).toBeVisible();
  await field(page, 'Formula 1').fill('musical'); // the musical is not in the F1 folder
  const empty = page.getByTestId('search-empty');
  await expect(empty).toContainText('No matches for “musical”');
  await expect(empty).toContainText('Try fewer or different words.');
  await expect(empty.getByRole('button')).toHaveCount(0);
  expect(await axeViolations(page)).toEqual([]);
  // Recent: the query is saved when a result is opened, shown the next time the field is empty.
  await field(page, 'Formula 1').fill('ferrari');
  await expect.poll(() => resultTitles(page)).toEqual([FERRARI]);
  await page.getByRole('link', { name: new RegExp(FERRARI) }).click();
  await expect(page.getByText('Body of the Ferrari report')).toBeVisible();
  await page
    .getByRole('button', { name: /^(Back|Close article)$/ })
    .last()
    .click();
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(page.getByRole('heading', { name: 'Recent' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'ferrari', exact: true })).toBeVisible();
});

test('from All with a topic chip the topic carries into the search; All without one finds the musical too', async ({
  page,
}) => {
  await page.goto('/all?topic=formula-1');
  await expect(page.getByRole('heading', { level: 2, name: WIN })).toBeVisible();
  await searchButton(page, 'Formula 1').click();
  await expect(page).toHaveURL('/all/search?topic=formula-1');
  await expect(page.getByTestId('search-scope')).toHaveCount(0);
  await field(page, 'Formula 1').fill('hamilton');
  await expect.poll(() => resultTitles(page)).toEqual([WIN, POLE]);
  expect(await axeViolations(page)).toEqual([]);
  // Without the chip, All articles is the scope and the musical is found.
  await page.goto('/all/search?q=hamilton');
  await expect.poll(() => resultTitles(page)).toContain(MUSICAL);
  expect((await resultTitles(page)).sort()).toEqual([MUSICAL, WIN, POLE].sort());
});

test('a stale ?scope=all URL is ignored: the search stays on the list it was opened from', async ({
  page,
}) => {
  await page.goto('/folders/f1/search?q=hamilton&scope=all');
  await expect.poll(() => resultTitles(page)).toEqual([WIN, POLE]);
  await expect(page.getByTestId('search-scope')).toHaveCount(0);
});

test('regression (TID-082): an article opened from results has no search layer over it, and Back keeps the query and scroll', async ({
  page,
}) => {
  test.skip(!mobile(page), '375 px, light and dark (the two mobile projects)');
  expect(page.viewportSize()!.width).toBe(375);
  await page.goto('/folders/f1');
  await searchButton(page, 'Formula 1').click();
  await field(page, 'Formula 1').fill('paddock');
  await expect.poll(async () => (await resultTitles(page)).length).toBe(PADDOCK_COUNT);

  // Scroll the results, then open a row that is on screen without moving the scroller.
  const scroller = page.getByTestId('search-scroll');
  await scroller.evaluate((el) => {
    el.scrollTop = 400;
  });
  const scrolled = await scroller.evaluate((el) => el.scrollTop);
  expect(scrolled).toBeGreaterThan(100);
  await page.getByTestId('search-results').getByRole('link').nth(8).click();
  await expect(page).toHaveURL(/\/folders\/f1\/search\/a\/\d+\?q=paddock$/);
  await expect(page.getByTestId('article-layer')).toBeVisible();
  await expect(page.getByText(/^Body of paddock notes/)).toBeVisible();

  // Let the article's slide-in finish: elementFromPoint during it sees the layer mid-flight.
  await page.evaluate(() =>
    Promise.allSettled(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished),
    ),
  );
  await expect
    .poll(() => page.getByTestId('article-layer').evaluate((el) => el.getBoundingClientRect().x))
    .toBe(0);
  // Nothing of the search layer is on top of the article: probe a grid from the top edge to the body.
  // The article's own header is the last Back button's header.
  const headerBottom = await page
    .getByRole('button', { name: /^(Back|Close article)$/ })
    .last()
    .evaluate((el) => el.closest('header')!.getBoundingClientRect().bottom);
  expect(headerBottom).toBeGreaterThan(40);
  const ys = [4, headerBottom - 4, headerBottom + 2, headerBottom + 8, headerBottom + 40, 300, 450];
  const hits = await page.evaluate(
    (ys) =>
      ys.flatMap((y) =>
        [8, 100, 187, 280, 367].map((x) => {
          const el = document.elementFromPoint(x, y);
          return {
            x,
            y,
            search: !!el?.closest('[data-testid="search-header"], [data-testid="search-scroll"]'),
          };
        }),
      ),
    ys,
  );
  expect(hits.filter((h) => h.search)).toEqual([]);
  // Just under the header and in the body, the topmost element is the article layer's.
  for (const y of [headerBottom + 8, 400]) {
    const inArticle = await page.evaluate(
      (y) => !!document.elementFromPoint(187, y)?.closest('[data-testid="article-layer"]'),
      y,
    );
    expect(inArticle, `x=187 y=${y}`).toBe(true);
  }

  // The search layer is stacked strictly below the article's scrim and body, whatever it draws below the
  // field (the offline banner is in its header): this is what let the old scope strip show over the body.
  const z = await page.evaluate(() => {
    const level = (id: string) =>
      Number(getComputedStyle(document.querySelector(`[data-testid="${id}"]`)!).zIndex);
    return {
      searchHeader: level('search-header'),
      searchScroll: level('search-scroll'),
      articleScrim: level('article-scrim'),
      articleLayer: level('article-sheet'), // TID-088: the sheet carries the layer's stacking
    };
  });
  expect(Math.max(z.searchHeader, z.searchScroll)).toBeLessThan(
    Math.min(z.articleScrim, z.articleLayer),
  );
  expect(Math.min(z.searchHeader, z.searchScroll)).toBeGreaterThan(20); // above the shell

  // Back: the same results, the same query, the same scroll.
  await page
    .getByRole('button', { name: /^(Back|Close article)$/ })
    .last()
    .click();
  await expect(page).toHaveURL('/folders/f1/search?q=paddock');
  await expect(field(page, 'Formula 1')).toHaveValue('paddock');
  await expect.poll(async () => (await resultTitles(page)).length).toBe(PADDOCK_COUNT);
  await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBe(scrolled);
  const top = await page.evaluate(
    () => !!document.elementFromPoint(187, 400)?.closest('[data-testid="search-scroll"]'),
  );
  expect(top).toBe(true);
});

test('"/" opens search on a keyboard, Escape clears then leaves, and the list is where it was', async ({
  page,
}) => {
  test.skip(mobile(page), 'a physical keyboard: desktop widths');
  await page.goto('/all');
  await expect(page.getByRole('heading', { level: 2, name: WIN })).toBeVisible();
  await page.keyboard.press('/');
  await expect(page).toHaveURL('/all/search');
  await expect(field(page, 'all articles')).toBeFocused();
  await page.keyboard.type('ferrari');
  await expect.poll(() => resultTitles(page)).toEqual([FERRARI]);
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('link', { name: new RegExp(FERRARI) })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(field(page, 'all articles')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(field(page, 'all articles')).toHaveValue('');
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL('/all');
  await expect(searchButton(page, 'all articles')).toBeFocused();
});

test('the header keeps a usable title at 375 px, at 100% and at 200% text, and nothing scrolls sideways', async ({
  page,
}) => {
  test.skip(!mobile(page), 'phone width only');
  await page.goto('/folders/f1');
  const title = page.getByRole('heading', { level: 1, name: 'Formula 1' }).first();
  await expect(title).toBeVisible();
  const width100 = (await title.locator('..').boundingBox())!.width;
  const row = (await page.locator('header').first().boundingBox())!;
  expect(width100).toBeGreaterThan(80);
  // Every header control is inside the viewport.
  for (const name of ['Mark all as read', 'Search Formula 1', 'Filters']) {
    const b = await page.getByRole('button', { name, exact: true }).boundingBox();
    expect(b!.x + b!.width).toBeLessThanOrEqual(375 + 1);
  }
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  const width200 = (await title.locator('..').boundingBox())!.width;
  expect(width200).toBeGreaterThan(30);
  for (const name of ['Mark all as read', 'Search Formula 1', 'Filters']) {
    const b = await page.getByRole('button', { name, exact: true }).boundingBox();
    expect(b!.x + b!.width).toBeLessThanOrEqual(375 + 1);
    expect(b!.width).toBeGreaterThanOrEqual(43.5);
  }
  expect(await noHorizontalScroll(page)).toBe(true);
  // Search at 200%: the field and rows stay whole.
  await searchButton(page, 'Formula 1').click();
  await field(page, 'Formula 1').fill('hamilton');
  await expect.poll(() => resultTitles(page)).toEqual([WIN, POLE]);
  expect(await noHorizontalScroll(page)).toBe(true);
  const box = (await field(page, 'Formula 1').boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(376);
  console.log(
    `title width at 375 px: ${Math.round(width100)} px at 100%, ${Math.round(width200)} px at 200% (header ${Math.round(row.height)} px)`,
  );
});

test('in the installed app search leaves no history: enter, type, open, Back, Back', async ({
  page,
}) => {
  test.skip(!mobile(page), 'the installed app is a phone');
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
  });
  await page.goto('/folders/f1');
  await expect(page.getByRole('heading', { level: 2, name: WIN })).toBeVisible();
  const before = await page.evaluate(() => window.history.length);
  await searchButton(page, 'Formula 1').click();
  await field(page, 'Formula 1').fill('hamilton');
  await expect.poll(() => resultTitles(page)).toEqual([WIN, POLE]);
  await page.getByRole('link', { name: new RegExp(WIN) }).click();
  await expect(page.getByText('Body of the win report')).toBeVisible();
  await page
    .getByRole('button', { name: /^(Back|Close article)$/ })
    .last()
    .click();
  await expect(page).toHaveURL('/folders/f1/search?q=hamilton');
  await page
    .getByRole('button', { name: /^(Back|Close article)$/ })
    .first()
    .click();
  await expect(page).toHaveURL('/folders/f1');
  expect(await page.evaluate(() => window.history.length)).toBe(before);
});
