import { expect, signedInTest as test } from '../support/test.ts';

// TID-052: a page opened directly (a bookmark, a reload, a link from elsewhere) starts at the
// shell's title. The unit tests cover the logic; this checks it in a real browser, including that
// no focus ring shows when the person has not used the keyboard.

const DEEP_LINKS = [
  { path: '/manage/import', title: 'Import from OPML', step: 'Choose your file' },
  { path: '/manage/add', title: 'Add a feed', step: null },
];

test.describe('TID-052 deep link focus', () => {
  for (const { path, title, step } of DEEP_LINKS) {
    test(`${path} loads with focus on the shell h1 and no focus ring`, async ({ page }) => {
      await page.goto(path);
      const h1 = page.getByRole('heading', { level: 1, name: title });
      await expect(h1).toBeVisible();
      if (step) await expect(page.getByRole('heading', { level: 2, name: step })).toBeVisible();

      await expect(h1).toBeFocused();
      // The in-page heading must not have taken it.
      if (step) await expect(page.getByRole('heading', { level: 2, name: step })).not.toBeFocused();

      // A pointer or script load shows no ring: the outline of the focused h1 is none.
      const outline = await h1.evaluate((el) => {
        const s = getComputedStyle(el);
        return { style: s.outlineStyle, width: s.outlineWidth };
      });
      expect(outline.style === 'none' || outline.width === '0px').toBe(true);
      expect(await page.evaluate(() => document.documentElement.dataset.input)).not.toBe(
        'keyboard',
      );
    });
  }

  test('on the import page, choosing a file still moves focus to the next step heading', async ({
    page,
  }) => {
    await page.goto('/manage/import');
    await expect(page.getByRole('heading', { level: 1, name: 'Import from OPML' })).toBeFocused();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'one.opml',
      mimeType: 'text/x-opml',
      buffer: Buffer.from(
        '<?xml version="1.0"?><opml version="2.0"><body><outline type="rss" text="One" xmlUrl="https://feeds.example.com/one.xml"/></body></opml>',
      ),
    });
    await expect(page.getByRole('heading', { level: 2, name: /^Found 1 feed/ })).toBeFocused();
  });
});
