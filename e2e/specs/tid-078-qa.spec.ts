import type { APIRequestContext, CDPSession, Page } from '@playwright/test';
import { axeViolations } from '../support/axe.ts';
import { closeFilters, openFilters } from '../support/filters.ts';
import { clearListData, packTopics, seedListData, type SeedEntry } from '../support/list-data.ts';
import { expect, signedInTest as test } from '../support/test.ts';

// QA round 3, TID-078 (tester): the parts of AC1, AC6, AC8 and AC9 the engineer's spec leaves to unit
// tests: 200% text, CSP violations while using the screens, a real touch drag of the grip, the
// offline-with-no-names row, and the Filters panel over a chosen topic. Runs in all four projects
// (375 and 1280 wide, light and dark); the touch drag runs only where there is touch.

const ORIGIN = `http://localhost:${process.env.E2E_APP_PORT ?? 8788}`;
const NOW = Math.floor(Date.now() / 1000);
const AI = 13;
const F1 = 21;
const UK = 28;
const ALL_SLUGS = [
  'ai',
  'formula-1',
  'uk-politics',
  'technology',
  'world-news',
  'middle-east',
  'ukraine-russia',
  'us-politics',
  'economy',
  'science',
  'space',
  'health',
  'sport',
  'gaming',
];

test.beforeEach(() => {
  clearListData();
  const entries: SeedEntry[] = [];
  const add = (title: string, topics: number | undefined) =>
    entries.push({
      id: 9700 + entries.length,
      feedId: 9791,
      title,
      summary: `Summary of ${title}, long enough to take a line or two on a phone.`,
      contentHtml: `<p>Body of ${title}</p>`.repeat(20),
      publishedAt: NOW - 600 - entries.length * 120,
      topics,
    });
  for (let i = 1; i <= 12; i++) {
    add(`F1 item ${i}`, packTopics(F1));
    if (i % 3 === 0) add(`AI item ${i / 3}`, packTopics(AI));
    if (i % 4 === 0) add(`UK item ${i / 4}`, packTopics(UK));
  }
  seedListData({ folders: [], subs: [{ id: 'q1', feedId: 9791, title: 'QA Feed' }], entries });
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
const chipsOnServer = async (request: APIRequestContext) =>
  ((await (await request.get('/api/me')).json()) as { settings: { topicChips?: string[] } })
    .settings.topicChips;
const row = (page: Page) => page.getByRole('group', { name: 'Topics' });
const chip = (page: Page, name: string) => row(page).getByRole('button', { name, exact: true });
const story = (page: Page, title: string) =>
  page.getByRole('heading', { level: 2, name: title, exact: true });
const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

async function everyTopicUnread(page: Page) {
  await page.route('**/api/counts/topics', (route) =>
    route.fulfill({ json: { topics: Object.fromEntries(ALL_SLUGS.map((s) => [s, 3])) } }),
  );
}
/** Records every CSP violation and uncaught error from the first script on. */
async function watchCsp(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __csp: string[]; __errs: string[] };
    w.__csp = [];
    w.__errs = [];
    document.addEventListener('securitypolicyviolation', (e) =>
      w.__csp.push(`${e.violatedDirective} ${e.blockedURI}`),
    );
    window.addEventListener('error', (e) => w.__errs.push(String(e.message)));
    window.addEventListener('unhandledrejection', (e) => w.__errs.push(String(e.reason)));
  });
}
const cspProblems = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __csp: string[]; __errs: string[] };
    return { csp: w.__csp, errs: w.__errs };
  });

test('AC9: at 200% text the chip row stays one row, every chip is whole and a 44 px target, and the page does not scroll sideways', async ({
  page,
}) => {
  await setChips(page.request, ['ai', 'formula-1', 'uk-politics', 'technology', 'world-news']);
  await everyTopicUnread(page);
  await page.addInitScript(() => {
    document.documentElement.style.fontSize = '200%';
  });
  await page.goto('/all');
  await expect(row(page)).toBeVisible();
  await expect(story(page, 'F1 item 1')).toBeVisible();
  const buttons = await row(page).getByRole('button').all();
  expect(buttons).toHaveLength(6);
  const boxes = await Promise.all(buttons.map((b) => b.boundingBox()));
  const tops = boxes.map((b) => Math.round(b!.y));
  // One row: every chip starts at the same height (a wrap would stack some lower).
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(1);
  for (const b of boxes) {
    expect(b!.height).toBeGreaterThanOrEqual(44);
    expect(b!.width).toBeGreaterThanOrEqual(44);
  }
  // No chip's text is cut inside its pill.
  const clipped = await row(page)
    .getByRole('button')
    .evaluateAll((els) =>
      els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent),
    );
  expect(clipped).toEqual([]);
  // The row scrolls (it is wider than the screen at 200%) but the page does not.
  expect(await noHorizontalScroll(page)).toBe(true);
  // The header still shows the Filters and tick buttons and the title does not push them off screen.
  const filters = await page.getByRole('button', { name: 'Filters' }).boundingBox();
  const vw = page.viewportSize()!.width;
  expect(filters!.x + filters!.width).toBeLessThanOrEqual(vw + 1);
  // Selecting a chip at 200% keeps everything usable.
  await chip(page, 'Formula 1').click();
  await expect(page).toHaveURL('/all?topic=formula-1');
  await expect(chip(page, 'Formula 1')).toHaveAttribute('aria-pressed', 'true');
  expect(await noHorizontalScroll(page)).toBe(true);
  expect(await axeViolations(page)).toEqual([]);
});

test('AC9: at 200% text the Topics screen wraps long names, keeps every control 44 px, and does not scroll sideways', async ({
  page,
}) => {
  await setChips(page.request, ['ai', 'formula-1', 'uk-politics']);
  await page.addInitScript(() => {
    document.documentElement.style.fontSize = '200%';
  });
  await page.goto('/settings/topics');
  const chosen = page.getByRole('list', { name: 'On the chips' });
  await expect(chosen.getByRole('listitem')).toHaveCount(3);
  expect(await noHorizontalScroll(page)).toBe(true);
  // M1: every name has room to read: wider than a few letters and not one letter per line.
  for (const li of await chosen.getByRole('listitem').all()) {
    const name = li.locator('span.break-words').first();
    const box = (await name.boundingBox())!;
    expect(box.width, await li.innerText()).toBeGreaterThanOrEqual(100);
    const lineHeight = await name.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight));
    expect(box.height).toBeLessThan(lineHeight * 3 + 16);
  }
  for (const li of await page.getByRole('listitem').all()) {
    const clip = await li.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
    expect(clip, await li.innerText()).toBe(false);
    for (const b of await li.getByRole('button').all()) {
      const box = (await b.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
  }
  // A long name wraps, it is not truncated: "Climate and environment" is read whole.
  await expect(
    page.getByRole('button', { name: 'Add Climate and environment to chips' }),
  ).toBeVisible();
  const name = page
    .getByRole('listitem')
    .filter({ hasText: 'Climate and environment' })
    .getByText('Climate and environment', { exact: true });
  const wrapped = await name.evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
  expect(wrapped).toBe(true);
  expect(await axeViolations(page)).toEqual([]);
});

test('AC9: choosing, filtering, reordering by keyboard and by drag, and the Filters panel raise no CSP violation and no error', async ({
  page,
}) => {
  await watchCsp(page);
  await page.goto('/settings/topics');
  for (const name of ['AI', 'Formula 1', 'UK politics']) {
    await page.getByRole('button', { name: `Add ${name} to chips`, exact: true }).click();
  }
  await page.getByRole('button', { name: 'Move AI down', exact: true }).click();
  const chosen = page.getByRole('list', { name: 'On the chips' });
  const grip = page.getByTestId('grip-uk-politics');
  const from = (await grip.boundingBox())!;
  const top = (await chosen.getByRole('listitem').first().boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2, top.y + 8, { steps: 8 });
  await page.mouse.up();
  await expect(chosen.getByRole('listitem').first()).toContainText('UK politics');
  await expect.poll(() => chipsOnServer(page.request)).toEqual(['uk-politics', 'formula-1', 'ai']);

  await everyTopicUnread(page);
  await page.goto('/all');
  await chip(page, 'AI').click();
  await expect(story(page, 'AI item 1')).toBeVisible();
  const panel = await openFilters(page);
  await expect(panel).toBeVisible();
  await closeFilters(page);
  await chip(page, 'All topics').click();
  await expect(story(page, 'F1 item 1')).toBeVisible();
  expect(await cspProblems(page)).toEqual({ csp: [], errs: [] });
  const html = await (await page.request.get('/all')).text();
  expect(html).not.toMatch(/\sstyle=/i);
});

test('AC6: a real touch drag of the grip reorders the list, the page does not scroll under the finger, and the new order is saved', async ({
  page,
  browserName,
}, testInfo) => {
  test.skip(
    !testInfo.project.name.startsWith('mobile'),
    'touch drag: the mobile projects have touch',
  );
  void browserName;
  await setChips(page.request, ['ai', 'formula-1', 'uk-politics']);
  await page.goto('/settings/topics');
  const chosen = page.getByRole('list', { name: 'On the chips' });
  await expect(chosen.getByRole('listitem')).toHaveCount(3);
  const cdp: CDPSession = await page.context().newCDPSession(page);
  const g = (await page.getByTestId('grip-uk-politics').boundingBox())!;
  const first = (await chosen.getByRole('listitem').first().boundingBox())!;
  const x = g.x + g.width / 2;
  const y0 = g.y + g.height / 2;
  const y1 = first.y + 6;
  const scrollBefore = await page.evaluate(() => window.scrollY);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
  const steps = 14;
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: y0 + ((y1 - y0) * i) / steps }],
    });
    await new Promise((r) => setTimeout(r, 16));
  }
  await new Promise((r) => setTimeout(r, 120));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(chosen.getByRole('listitem').first()).toContainText('UK politics');
  await expect(page.getByTestId('topics-status')).toHaveText(
    'UK politics moved to position 1 of 3.',
  );
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
  await expect.poll(() => chipsOnServer(page.request)).toEqual(['uk-politics', 'ai', 'formula-1']);
});

test('AC8: with no topic names (the request fails) and nothing cached there is no chip row and no broken chips, and the list works', async ({
  page,
}) => {
  await setChips(page.request, ['ai', 'formula-1']);
  await page.route('**/api/topics', (route) => route.abort());
  await page.goto('/all');
  await expect(story(page, 'F1 item 1')).toBeVisible();
  await expect(row(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'All topics' })).toHaveCount(0);
  expect(await noHorizontalScroll(page)).toBe(true);
});

test('AC2: a hostile ?topic= (other case, repeated, encoded markup, a topic that is not chosen) falls back to All with no error and does not run script', async ({
  page,
}) => {
  await setChips(page.request, ['ai', 'formula-1']);
  await everyTopicUnread(page);
  const dialogs: string[] = [];
  page.on('dialog', (d) => {
    dialogs.push(d.message());
    void d.dismiss();
  });
  // Every one of these must show "All" (the one chosen chip it could mean is not unambiguous or not valid),
  // except a repeated parameter, where the first value is a valid chosen topic and is taken.
  const cases: [string, string][] = [
    ['topic=AI', 'All topics'],
    ['topic=ai&topic=formula-1', 'AI'],
    ['topic=%3Cscript%3Ealert(1)%3C%2Fscript%3E', 'All topics'],
    ['topic=uk-politics', 'All topics'], // a real topic, but not one of the chosen chips
    ['topic=', 'All topics'],
    ['topic=ai%00', 'All topics'],
  ];
  for (const [qs, want] of cases) {
    await page.goto(`/all?${qs}`);
    await expect(row(page)).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Something went wrong on our side.' }),
    ).toHaveCount(0);
    await expect(row(page).getByRole('button', { pressed: true }), qs).toHaveCount(1);
    await expect(chip(page, want), qs).toHaveAttribute('aria-pressed', 'true');
    // The list under it is the list of that chip.
    await expect(story(page, want === 'AI' ? 'AI item 1' : 'F1 item 1')).toBeVisible();
  }
  expect(dialogs).toEqual([]);
});

test('AC9: with a topic chosen the Filters panel opens and closes over it, the chip stays pressed, and the page behind is inert while it is open', async ({
  page,
}) => {
  await setChips(page.request, ['ai', 'formula-1']);
  await everyTopicUnread(page);
  await page.goto('/all?topic=ai');
  await expect(chip(page, 'AI')).toHaveAttribute('aria-pressed', 'true');
  const panel = await openFilters(page);
  await expect(panel).toBeVisible();
  // The open panel (with its Recommended order switch) has no serious accessibility violations, in every project.
  expect(await axeViolations(page)).toEqual([]);
  await expect(panel.getByRole('switch', { name: 'Recommended order' })).toBeVisible();
  // While the panel is open nothing behind it can take focus or a tap.
  const inert = await chip(page, 'Formula 1').evaluate(
    (el) => !!el.closest('[inert]') || !!el.closest('[aria-hidden="true"]'),
  );
  expect(inert).toBe(true);
  await closeFilters(page);
  await expect(page).toHaveURL('/all?topic=ai');
  await expect(chip(page, 'AI')).toHaveAttribute('aria-pressed', 'true');
  await expect(story(page, 'AI item 1')).toBeVisible();
  await expect(story(page, 'F1 item 1')).toHaveCount(0);
  await chip(page, 'Formula 1').click();
  await expect(page).toHaveURL('/all?topic=formula-1');
});

test('AC1: the row is not in folder or feed views, the keyboard roving works at every width, and Tab leaves the row after one stop', async ({
  page,
}) => {
  await setChips(page.request, ['ai', 'formula-1', 'uk-politics']);
  await everyTopicUnread(page);
  await page.goto('/all');
  await expect(row(page)).toBeVisible();
  await chip(page, 'All topics').focus();
  await page.keyboard.press('ArrowRight');
  await expect(chip(page, 'AI')).toBeFocused();
  await page.keyboard.press('End');
  await expect(chip(page, 'UK politics')).toBeFocused();
  await page.keyboard.press('Home');
  await expect(chip(page, 'All topics')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/all?topic=ai');
  await expect(chip(page, 'AI')).toHaveAttribute('aria-pressed', 'true');
  // Roving tabindex: exactly one chip is in the tab order.
  const tabbable = await row(page)
    .getByRole('button')
    .evaluateAll((els) => els.filter((el) => (el as HTMLElement).tabIndex >= 0).length);
  expect(tabbable).toBe(1);
  await page.goto('/feeds/q1');
  await expect(row(page)).toHaveCount(0);
});

// DEF-112 (fixed): with a topic chosen the server marks every unread article of the topic up to the
// watermark, so the confirmation takes its number from the topic's unread count (`/api/counts/topics`)
// rather than the rows loaded so far (one page).
test('DEF-112, AC5: the number in the Mark all as read confirmation is the number of articles that get marked, when the topic has more unread than one page', async ({
  page,
}) => {
  seedListData({
    entries: Array.from({ length: 70 }, (_, i) => ({
      id: 9800 + i,
      feedId: 9791,
      title: `Bulk AI ${i + 1}`,
      summary: 'Bulk summary',
      contentHtml: '<p>Bulk</p>',
      publishedAt: NOW - 100_000 - i * 60,
      topics: packTopics(AI),
    })),
  });
  await setChips(page.request, ['ai']);
  const unreadAi = async () => {
    let n = 0;
    let cursor: string | null = null;
    do {
      const r = (await (
        await page.request.get(
          `/api/entries?view=all&state=unread&topic=ai&limit=100${cursor ? `&cursor=${cursor}` : ''}`,
        )
      ).json()) as { items: unknown[]; nextCursor: string | null };
      n += r.items.length;
      cursor = r.nextCursor;
    } while (cursor);
    return n;
  };
  const before = await unreadAi();
  expect(before).toBe(74);
  await page.goto('/all?topic=ai');
  await expect(story(page, 'AI item 1')).toBeVisible();
  await page.getByRole('button', { name: 'Mark all as read' }).click();
  const sheet = page.getByRole('dialog', { name: /^Mark [\d,]+ AI articles as read\?$/ });
  await expect(sheet).toBeVisible();
  const confirm = sheet.getByRole('button', { name: /^Mark [\d,]+ as read$/ });
  const said = Number(
    ((await confirm.innerText()).match(/Mark ([\d,]+)/) ?? [])[1]?.replace(',', ''),
  );
  expect(said).toBeGreaterThan(20);
  await confirm.click();
  await expect(page.getByRole('status').filter({ hasText: /AI articles as read/ })).toBeVisible();
  const after = await unreadAi();
  expect(before - after).toBe(said);
});

// M1 / M2 (UX round 3): at 375 px with 200% text the Topics rows keep a readable name and the header
// keeps naming a long topic, in light and dark (the projects run both).
test('M1: the Topics screen at 375 px and 200% text keeps each name readable and the page still', async ({
  page,
}) => {
  test.skip(page.viewportSize()!.width > 500, 'phone width only');
  await setChips(page.request, ['ai', 'formula-1', 'climate-environment']);
  await page.addInitScript(() => {
    document.documentElement.style.fontSize = '200%';
  });
  await page.goto('/settings/topics');
  const chosen = page.getByRole('list', { name: 'On the chips' });
  await expect(chosen.getByRole('listitem')).toHaveCount(3);
  expect(await noHorizontalScroll(page)).toBe(true);
  for (const label of ['AI', 'Formula 1']) {
    const box = (await chosen.getByText(label, { exact: true }).boundingBox())!;
    expect(box.height, label).toBeLessThan(60); // one line, not "A / I"
  }
  const grip = (await page.getByTestId('grip-ai').boundingBox())!;
  expect(grip.x + grip.width).toBeLessThanOrEqual(375 + 1);
});

// TID-085: the title is one line with an ellipsis in a glass pill (the whole name stays in the DOM and
// in the document title), and at 200% text, when the pill is narrow, it may take two lines.
test('M2: with a long topic chosen the header keeps the whole name, one line at 100% and at most two at 200% text, inside its pill', async ({
  page,
}) => {
  test.skip(page.viewportSize()!.width > 500, 'phone width only');
  await setChips(page.request, ['climate-environment']);
  await page.goto('/all?topic=climate-environment');
  const topic = page.getByTestId('header-topic');
  await expect(topic).toHaveText('Climate and environment');
  const lines = () =>
    topic.evaluate((el) => {
      const lh = parseFloat(getComputedStyle(el).lineHeight);
      return Math.round(el.getBoundingClientRect().height / lh);
    });
  const insidePill = async () => {
    const t = (await topic.boundingBox())!;
    const p = (await topic
      .locator('xpath=ancestor::div[contains(@class,"glass-title")]')
      .boundingBox())!;
    expect(t.x).toBeGreaterThanOrEqual(p.x);
    expect(t.x + t.width).toBeLessThanOrEqual(p.x + p.width);
    const actions = (await page
      .getByRole('button', { name: 'Filters', exact: true })
      .boundingBox())!;
    expect(p.x + p.width).toBeLessThanOrEqual(actions.x);
  };
  expect(await lines()).toBe(1);
  await insidePill();
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  const box = (await topic.boundingBox())!;
  expect(box.width).toBeGreaterThan(60);
  expect(await lines()).toBeLessThanOrEqual(2);
  await insidePill();
  expect(await noHorizontalScroll(page)).toBe(true);
});
