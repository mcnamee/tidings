// Renders mock.html (three phones per sheet, 375x812 each) in light and dark.
// Run from the repo root: NODE_PATH=node_modules node docs/ux/reviews/tid-080-design/capture.cjs
// Needs playwright and a Chrome binary (CHROME env var, default /usr/bin/google-chrome).
const { chromium } = require('playwright');
const path = require('node:path');

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  for (const theme of ['light', 'dark']) {
    const p = await b.newPage({ viewport: { width: 375 * 6 + 24 * 7, height: 860 } });
    await p.goto('file://' + path.join(__dirname, 'mock.html'));
    await p.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
    const phones = await p.$$('.phone');
    for (let g = 0; g < 2; g++) {
      const box = await phones[g * 3].boundingBox();
      await p.screenshot({
        path: path.join(__dirname, `375-${theme}-sheet${g + 1}.png`),
        clip: { x: box.x - 24, y: box.y - 24, width: 375 * 3 + 24 * 4, height: 812 + 48 },
      });
    }
  }
  await b.close();
})();
