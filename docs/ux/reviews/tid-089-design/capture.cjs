// Renders mock.html to 375 x 812 PNGs at deviceScaleFactor 2, light and dark, and writes measurements.json.
// Run from the repo root: NODE_PATH=/opt/node22/lib/node_modules node docs/ux/reviews/tid-089-design/capture.cjs
const { chromium } = require('playwright');
const path = require('node:path');
const NAMES = {
  all: '1-all-breaking', one: '1b-one-story', fallback: '1c-fallback-headings', allread: '1d-one-all-read', z2: '1e-text-200',
  story: '2-story', storyend: '2b-story-already-read', marked: '2c-story-marked', folder: '3-folder-card',
  sk: '4a-loading', empty: '4b-empty', notfound: '4c-not-found', offline: '4d-offline', error: '4e-error',
};
(async () => {
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const out = {};
  for (const theme of ['light', 'dark']) {
    const ctx = await b.newContext({ viewport: { width: 600, height: 900 }, deviceScaleFactor: 2, colorScheme: theme });
    for (const [key, name] of Object.entries(NAMES)) {
      const p = await ctx.newPage();
      await p.goto('file://' + path.join(__dirname, 'mock.html') + '?phone=' + key);
      await p.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
      await p.evaluate(() => Promise.all([...document.images].map((i) => (i.complete ? 0 : new Promise((r) => (i.onload = i.onerror = r))))));
      await p.waitForTimeout(150);
      if (theme === 'light') {
        out[key] = await p.evaluate(() => {
          const h = (s) => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect().height) : undefined; };
          return { section: h('.brk'), inlineCard: h('.ev'), sideways: document.querySelector('.pg').scrollWidth - document.querySelector('.pg').clientWidth };
        });
      }
      await p.locator('.phone').screenshot({ path: path.join(__dirname, `375-${theme}-${name}.png`) });
      await p.close();
    }
    await ctx.close();
  }
  require('node:fs').writeFileSync(path.join(__dirname, 'measurements.json'), JSON.stringify(out, null, 1) + '\n');
  await b.close();
})();
