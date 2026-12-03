// Renders mock.html to PNGs: 375 x 812 phones in light and dark (two sheets) and the 1280 x 800 desktop view.
// Run from the repo root: NODE_PATH=node_modules node docs/ux/reviews/tid-083-design/capture.cjs
// Needs playwright and a Chrome binary (CHROME env var, default /usr/bin/google-chrome).
const { chromium } = require('playwright');
const path = require('node:path');

const loaded = () =>
  Promise.all([...document.images].map((i) => (i.complete ? 0 : new Promise((r) => (i.onload = i.onerror = r)))));

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const url = (qs) => 'file://' + path.join(__dirname, 'mock.html') + qs;
  for (const theme of ['light', 'dark']) {
    for (const sheet of ['1', '2']) {
      const n = sheet === '1' ? 4 : 3;
      const p = await b.newPage({ viewport: { width: 375 * n + 24 * (n + 1), height: 920 } });
      await p.goto(url('?sheet=' + sheet));
      await p.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
      await p.evaluate(loaded);
      await p.waitForTimeout(400);
      await p.screenshot({ path: path.join(__dirname, `375-${theme}-sheet${sheet}.png`) });
      await p.close();
    }
    const d = await b.newPage({ viewport: { width: 1280, height: 800 } });
    await d.goto(url('?view=desktop'));
    await d.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
    await d.evaluate(loaded);
    await d.waitForTimeout(300);
    await d.screenshot({ path: path.join(__dirname, `1280-${theme}-desktop.png`) });
    await d.close();
  }
  await b.close();
})();
