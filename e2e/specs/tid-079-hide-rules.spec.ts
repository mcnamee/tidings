import type { Page } from '@playwright/test';
import { axeViolations } from '../support/axe.ts';
import { openFilters } from '../support/filters.ts';
import { clearListData, packTopics, seedListData, type SeedEntry } from '../support/list-data.ts';
import { runSql } from '../support/auth-state.ts';
import { expect, signedInTest as test } from '../support/test.ts';

// TID-079: hide rules ("Filters") through the real Worker and a seeded D1. The two owner cases: Sport hidden
// in the World news folder (a topic rule on a folder, added from Manage) and "[QLD]" in the OzBargain title
// (a keyword rule on a feed, added from Settings). Runs at 375 px in both themes and on desktop in both.
// TID_079_SHOTS=<dir> also writes the review screenshots (docs/ux/reviews/tid-079).

const NOW = Math.floor(Date.now() / 1000);
const WORLD = 1;
const SPORT = 22;
const SHOTS = process.env.TID_079_SHOTS;

test.beforeEach(() => {
  clearListData();
  let t = 600;
  const entries: SeedEntry[] = [];
  const add = (feedId: number, title: string, topics?: number) =>
    entries.push({
      id: 7900 + entries.length,
      feedId,
      title,
      summary: `Summary of ${title}.`,
      contentHtml: `<p>Body of ${title}</p>`,
      publishedAt: NOW - (t += 120),
      ...(topics === undefined ? {} : { topics }),
    });
  add(9801, 'Lewis wins the sprint', packTopics(WORLD, SPORT));
  add(9801, 'Budget night preview', packTopics(WORLD));
  add(9802, 'Wallabies name unchanged side', packTopics(SPORT));
  add(9803, 'Pizza deal [QLD]');
  add(9803, 'Pizza deal [NSW]');
  add(9804, 'Grand Prix preview', packTopics(SPORT));
  seedListData({
    folders: [
      { id: 'f-world', name: 'World news' },
      { id: 'f-aus', name: 'News / Aus' },
      { id: 'f-f1', name: 'Formula 1' },
    ],
    subs: [
      { id: 's-world', feedId: 9801, title: 'BBC World', folderId: 'f-world' },
      { id: 's-aus', feedId: 9802, title: 'ABC Australia', folderId: 'f-aus' },
      { id: 's-oz', feedId: 9803, title: 'OzBargain' },
      { id: 's-f1', feedId: 9804, title: 'F1 Feed', folderId: 'f-f1' },
    ],
    entries,
  });
});
test.afterEach(() => {
  runSql('DELETE FROM hide_rules; DELETE FROM rate_limits;');
  clearListData();
});
test.afterAll(() => clearListData());

const story = (page: Page, title: string) =>
  page.getByRole('heading', { level: 2, name: title, exact: true });
const shot = async (page: Page, name: string, testInfo: { project: { name: string } }) => {
  if (!SHOTS) return;
  await page.screenshot({ path: `${SHOTS}/${testInfo.project.name}-${name}.png` });
};
const isMobile = (name: string) => name.startsWith('mobile');

/** Adds a filter in the open editor: waits for the preview, saves, and waits for the sheet to go. */
async function save(page: Page, preview: RegExp) {
  const dialog = page.getByRole('dialog', { name: 'Add filter' });
  await expect(dialog.getByTestId('rule-preview')).toHaveText(preview, { timeout: 8_000 });
  await dialog.getByRole('button', { name: 'Save filter' }).click();
  await expect(dialog).toHaveCount(0);
}

test('Sport in the World news folder: added from Manage, gone from the folder and All, count drops, Show hidden, delete and Undo', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === 'desktop-dark', 'the keyword flow runs on desktop-dark');
  await page.goto('/all');
  await expect(story(page, 'Lewis wins the sprint')).toBeVisible();
  const total = async () =>
    ((await (await page.request.get('/api/counts')).json()) as { total: number }).total;
  expect(await total()).toBe(6);

  await page.goto('/manage');
  await page.getByRole('button', { name: 'Filters for World news, none' }).click();
  const sheet = page.getByRole('dialog', { name: 'Filters for World news' });
  await expect(sheet.getByText('No filters on this folder yet.')).toBeVisible();
  await shot(page, 'filters-for-folder-empty', testInfo);
  await sheet.getByRole('button', { name: 'Add filter' }).click();

  const editor = page.getByRole('dialog', { name: 'Add filter' });
  await expect(editor.getByRole('radio', { name: 'A folder' })).toBeChecked();
  await expect(editor.locator('select[data-field="folder"]')).toHaveValue('f-world');
  await editor.locator('select[data-field="topic"]').selectOption({ label: 'Sport' });
  await expect(
    editor.getByText(
      'New articles in World news show up to 15 minutes late, while Tidings works out their topic.',
    ),
  ).toBeVisible();
  await expect(editor.getByTestId('rule-preview')).toHaveText(
    /Would hide 1 article now \(1 unread\)\./,
    { timeout: 8_000 },
  );
  // The foot stays on screen at 375 px.
  const foot = editor.getByRole('button', { name: 'Save filter' });
  await expect(foot).toBeInViewport();
  // The Manage feed rows behind the sheet are pre-existing (aria-label vs visible text), not TID-079.
  expect(await axeViolations(page, { exclude: ['button[aria-label$=", options"]'] })).toEqual([]);
  await shot(page, 'editor-topic', testInfo);
  await save(page, /Would hide 1 article now/);
  await expect(page.getByText('Filter added. 1 article hidden.')).toBeVisible();

  // The folder, All articles and the counts no longer have it; the other Sport stories (other folders) stay.
  await page.goto('/folders/f-world?state=unread');
  await expect(story(page, 'Budget night preview')).toBeVisible();
  await expect(story(page, 'Lewis wins the sprint')).toHaveCount(0);
  await page.goto('/all');
  await expect(story(page, 'Budget night preview')).toBeVisible();
  await expect(story(page, 'Lewis wins the sprint')).toHaveCount(0);
  await expect(story(page, 'Wallabies name unchanged side')).toBeVisible();
  expect(await total()).toBe(5);

  // Show hidden: the hidden list, with the reason.
  const panel = await openFilters(page);
  await expect(panel.getByText('1 article', { exact: true })).toBeVisible();
  await shot(page, 'panel-show-hidden-off', testInfo);
  await panel.getByRole('switch', { name: 'Show hidden' }).click();
  await expect(page).toHaveURL(/hidden=1/);
  await page.keyboard.press('Escape');
  await expect(story(page, 'Lewis wins the sprint')).toBeVisible();
  await expect(page.getByText('Hidden by Sport · World news folder')).toBeVisible();
  await expect(page.getByTestId('hidden-card')).toBeVisible();
  await expect(page.getByTestId('header-hidden')).toHaveText('Hidden articles');
  await expect(page.getByRole('button', { name: 'Mark all as read' })).toHaveCount(0);
  expect(await axeViolations(page)).toEqual([]);
  await shot(page, 'hidden-list', testInfo);

  // Opening a hidden article does not move a count.
  await story(page, 'Lewis wins the sprint').click();
  await expect(page).toHaveURL(/\/all\/a\//);
  expect(await total()).toBe(5);
  await page.goBack();
  await page
    .getByTestId('hidden-card')
    .getByRole('button', { name: 'Back to normal list' })
    .click();
  await expect(page).not.toHaveURL(/hidden=1/);

  // Delete from Settings, then Undo.
  await page.goto('/settings/filters');
  await expect(page.getByRole('heading', { level: 2, name: 'World news' })).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
  await shot(page, 'settings-filters', testInfo);
  await page.getByRole('button', { name: 'Delete filter: hide Sport in World news' }).click();
  await expect(page.getByText('Filter deleted. 1 article is back.')).toBeVisible();
  await expect(page.getByText('No filters yet')).toBeVisible();
  await shot(page, 'delete-undo-toast', testInfo);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('Filter restored.')).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'World news' })).toBeVisible();
  expect(await total()).toBe(5);
});

test('"[QLD]" in the OzBargain title: added from Settings, hidden in the feed and All, other states stay', async ({
  page,
}, testInfo) => {
  test.skip(
    !['desktop-dark', 'mobile-light'].includes(testInfo.project.name),
    'desktop-dark and mobile-light',
  );
  await page.goto('/settings');
  const row = page.getByRole('link', { name: /Filters/ });
  await expect(row).toContainText('None yet');
  await row.click();
  await expect(page).toHaveURL(/\/settings\/filters$/);
  await expect(page.getByText('No filters yet')).toBeVisible();
  await shot(page, 'settings-filters-empty', testInfo);
  await page.getByRole('button', { name: 'Add filter' }).click();

  const editor = page.getByRole('dialog', { name: 'Add filter' });
  // Nothing is chosen for the scope from Settings: Save asks for one.
  await editor.getByRole('radio', { name: 'Keyword' }).click();
  await editor.getByRole('textbox', { name: 'Keyword' }).fill('[QLD]');
  await editor.getByRole('button', { name: 'Save filter' }).click();
  await expect(editor.getByText('Choose where this applies.').first()).toBeVisible();
  await editor.getByRole('radio', { name: 'A feed' }).click();
  await editor.locator('select[data-field="feed"]').selectOption({ label: 'OzBargain' });
  await expect(editor.getByTestId('rule-preview')).toHaveText(
    /Would hide 1 article now \(1 unread\)\./,
    { timeout: 8_000 },
  );
  expect(await axeViolations(page)).toEqual([]);
  await shot(page, 'editor-keyword', testInfo);
  await save(page, /Would hide 1 article now/);
  await expect(page.getByText('Filter added. 1 article hidden.')).toBeVisible();
  await expect(page.getByText('“[QLD]”')).toBeVisible();
  await expect(page.getByText('Keyword in title')).toBeVisible();

  await page.goto('/feeds/s-oz?state=unread');
  await expect(story(page, 'Pizza deal [NSW]')).toBeVisible();
  await expect(story(page, 'Pizza deal [QLD]')).toHaveCount(0);
  await page.goto('/all');
  await expect(story(page, 'Pizza deal [NSW]')).toBeVisible();
  await expect(story(page, 'Pizza deal [QLD]')).toHaveCount(0);
  // Search still finds it, marked hidden.
  await page.goto('/all/search?q=pizza');
  await expect(story(page, 'Pizza deal [QLD]')).toBeVisible();
  await expect(page.getByText('Hidden by “[QLD]” · this feed')).toBeVisible();
  await shot(page, 'search-hidden-result', testInfo);

  // The Manage feed sheet counts it.
  if (isMobile(testInfo.project.name)) {
    await page.goto('/manage');
    await page.getByRole('button', { name: 'OzBargain, options' }).click();
    await expect(page.getByRole('button', { name: /^Filters\s*1$/ })).toBeVisible();
  }
});

test('the daily cap shows its banner in the editor and Save stays blocked until a control changes', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile-dark', 'mobile-dark only');
  runSql(
    `INSERT OR REPLACE INTO rate_limits (key, window_start, count) VALUES ('hide:writes:' || (SELECT id FROM users LIMIT 1), ${NOW - (NOW % 86_400)}, 9999);`,
  );
  await page.goto('/settings/filters');
  await page.getByRole('button', { name: 'Add filter' }).click();
  const editor = page.getByRole('dialog', { name: 'Add filter' });
  await editor.getByRole('radio', { name: 'Keyword' }).click();
  await editor.getByRole('textbox', { name: 'Keyword' }).fill('Pizza');
  await editor.getByRole('radio', { name: 'All feeds' }).click();
  await expect(editor.getByTestId('rule-preview')).toHaveText(/Would hide/, { timeout: 8_000 });
  await editor.getByRole('button', { name: 'Save filter' }).click();
  await expect(editor.getByText('Too many changes today.')).toBeVisible();
  await expect(editor.getByRole('button', { name: 'Save filter' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  await shot(page, 'editor-daily-cap', testInfo);
});
