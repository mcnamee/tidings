// Renders mock.html to PNGs at deviceScaleFactor 2: each 375 x 812 phone in light and dark, and the 1280 x 800 desktop view.
// Run from the repo root: NODE_PATH=/opt/node22/lib/node_modules node docs/ux/reviews/tid-086-design/capture.cjs
// (or NODE_PATH=node_modules in a checkout with dependencies). Needs a Chrome binary (CHROME env var, default /usr/bin/google-chrome).
const { chromium } = require('playwright');
const path = require('node:path');

const loaded = () =>
  Promise.all([...document.images].map((i) => (i.complete ? 0 : new Promise((r) => (i.onload = i.onerror = r)))));
const PHONES = ['list', 'oneread', 'marked', 'mixed', 'z2', 'error'];
const NAMES = {
  list: '1-list',
  oneread: '2-one-read',
  marked: '3-marked-toast',
  mixed: '4-mixed',
  z2: '5-text-200',
  error: '6-error-toast',
};

(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/google-chrome',
    args: ['--no-sandbox'],
  });
  const url = (qs) => 'file://' + path.join(__dirname, 'mock.html') + qs;
  for (const theme of ['light', 'dark']) {
    const ctx = await b.newContext({
      viewport: { width: 1400, height: 900 },
      deviceScaleFactor: 2,
      colorScheme: theme,
    });
    for (const ph of PHONES) {
      const p = await ctx.newPage();
      await p.goto(url('?phone=' + ph));
      await p.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
      await p.evaluate(loaded);
      await p.waitForTimeout(250);
      await p.locator('.phone').screenshot({ path: path.join(__dirname, `375-${theme}-${NAMES[ph]}.png`) });
      await p.close();
    }
    const d = await ctx.newPage();
    await d.goto(url('?view=desktop'));
    await d.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
    await d.evaluate(loaded);
    await d.waitForTimeout(250);
    await d.locator('.desk').screenshot({ path: path.join(__dirname, `1280-${theme}-desktop.png`) });
    await ctx.close();
  }
  await b.close();
})();
