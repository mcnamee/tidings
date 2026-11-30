import type { APIRequestContext, Page } from '@playwright/test';
import { axeViolations } from '../support/axe.ts';
import { clearListData, packTopics, seedListData } from '../support/list-data.ts';
import { expect, signedInTest as test } from '../support/test.ts';

// TID-080 AC14 and AC15: search within the current list, through the real Worker and a seeded D1
// (FTS5 index included). The scenario is the owner's: "Hamilton" in the Formula 1 folder finds Lewis
// Hamilton, and in All articles it also finds Hamilton the musical. Runs at 375 px and 1280 px, light
// and dark (the four projects).

const ORIGIN = `http://localhost:${process.env.E2E_APP_PORT ?? 8788}`;
const NOW = Math.floor(Date.now() / 1000);
const F1 = 21;

const WIN = 'Lewis Hamilton wins in Brazil';
const POLE = 'Russell on pole in Qatar';
const MUSICAL = 'Hamilton the musical returns to the West End';
const FERRARI = 'Ferrari unveil their new car';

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
        contentHtml: '<p>Body</p>',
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

test('the owner scenario: Hamilton in the Formula 1 folder, widen to All, open a result, Back', async ({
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
  await expect(page.getByTestId('search-scope')).toHaveText('Searching Formula 1');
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

  // Widen to All articles: the path stays, the musical appears.
  await page.getByRole('button', { name: 'Search all articles' }).first().click();
  await expect(page).toHaveURL('/folders/f1/search?q=hamilton&scope=all');
  await expect(page.getByTestId('search-scope')).toHaveText('Searching All articles');
  await expect.poll(() => resultTitles(page)).toContain(MUSICAL);
  expect((await resultTitles(page)).sort()).toEqual([MUSICAL, WIN, POLE].sort());

  // Open the musical: an article above the search layer. Back returns to the same results.
  await page.getByRole('link', { name: new RegExp(MUSICAL) }).click();
  await expect(page).toHaveURL(/\/folders\/f1\/search\/a\/9804\?q=hamilton&scope=all/);
  await expect(page.getByText('Body of the musical review')).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).last().click();
  await expect(page).toHaveURL('/folders/f1/search?q=hamilton&scope=all');
  await expect.poll(async () => (await resultTitles(page)).length).toBe(3);
  await expect(field(page, 'Formula 1')).toHaveValue('hamilton');

  // Back from the search layer returns to the F1 folder list, not to All articles.
  await page.getByRole('button', { name: 'Back' }).first().click();
  await expect(page).toHaveURL('/folders/f1');
  await expect(searchButton(page, 'Formula 1')).toBeFocused();
  await expect(page.getByRole('heading', { level: 2, name: WIN })).toBeVisible();
});

test('no matches in a narrow scope offers All articles; a one-character query waits', async ({
  page,
}) => {
  await page.goto('/folders/f1');
  await searchButton(page, 'Formula 1').click();
  await field(page, 'Formula 1').fill('m');
  await expect(page.getByText('Type at least 2 characters.')).toBeVisible();
  await field(page, 'Formula 1').fill('musical');
  const empty = page.getByTestId('search-empty');
  await expect(empty).toContainText('No matches for “musical”');
  await expect(empty).toContainText(
    'Nothing in Formula 1 matches. Try different words, or search all articles.',
  );
  expect(await axeViolations(page)).toEqual([]);
  await empty.getByRole('button', { name: 'Search all articles' }).click();
  await expect.poll(() => resultTitles(page)).toEqual([MUSICAL]);
  // Recent: the query is saved when a result is opened, shown the next time the field is empty.
  await page.getByRole('link', { name: new RegExp(MUSICAL) }).click();
  await expect(page.getByText('Body of the musical review')).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).last().click();
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(page.getByRole('heading', { name: 'Recent' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'musical', exact: true })).toBeVisible();
});

test('from All with a topic chip: the topic carries into the scope, and widening drops it', async ({
  page,
}) => {
  await page.goto('/all?topic=formula-1');
  await expect(page.getByRole('heading', { level: 2, name: WIN })).toBeVisible();
  await searchButton(page, 'Formula 1').click();
  await expect(page).toHaveURL('/all/search?topic=formula-1');
  await expect(page.getByTestId('search-scope')).toHaveText('Searching Formula 1');
  await field(page, 'Formula 1').fill('hamilton');
  await expect.poll(() => resultTitles(page)).toEqual([WIN, POLE]);
  await page.getByRole('button', { name: 'Search all articles' }).first().click();
  await expect.poll(() => resultTitles(page)).toContain(MUSICAL);
  await page.getByRole('button', { name: 'Search Formula 1 only' }).click();
  await expect.poll(() => resultTitles(page)).toEqual([WIN, POLE]);
  expect(await axeViolations(page)).toEqual([]);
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
  const width100 = (await title.boundingBox())!.width;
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
  const width200 = (await title.boundingBox())!.width;
  expect(width200).toBeGreaterThan(30);
  for (const name of ['Mark all as read', 'Search Formula 1', 'Filters']) {
    const b = await page.getByRole('button', { name, exact: true }).boundingBox();
    expect(b!.x + b!.width).toBeLessThanOrEqual(375 + 1);
    expect(b!.width).toBeGreaterThanOrEqual(43.5);
  }
  expect(await noHorizontalScroll(page)).toBe(true);
  // Search at 200%: the strip wraps, the field and rows stay whole.
  await searchButton(page, 'Formula 1').click();
  await field(page, 'Formula 1').fill('hamilton');
  await expect.poll(() => resultTitles(page)).toEqual([WIN, POLE]);
  expect(await noHorizontalScroll(page)).toBe(true);
  const strip = (await page.getByTestId('search-scope').boundingBox())!;
  expect(strip.x + strip.width).toBeLessThanOrEqual(376);
  console.log(
    `title width at 375 px: ${Math.round(width100)} px at 100%, ${Math.round(width200)} px at 200% (header ${Math.round(row.height)} px)`,
  );
});

test('in the installed app search leaves no history: enter, type, widen, open, Back, Back', async ({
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
  await page.getByRole('button', { name: 'Search all articles' }).first().click();
  await expect.poll(() => resultTitles(page)).toContain(MUSICAL);
  await page.getByRole('link', { name: new RegExp(MUSICAL) }).click();
  await expect(page.getByText('Body of the musical review')).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).last().click();
  await expect(page).toHaveURL('/folders/f1/search?q=hamilton&scope=all');
  await page.getByRole('button', { name: 'Back' }).first().click();
  await expect(page).toHaveURL('/folders/f1');
  expect(await page.evaluate(() => window.history.length)).toBe(before);
});
