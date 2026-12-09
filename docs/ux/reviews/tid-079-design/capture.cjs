// Renders mock.html (three phones per sheet, 375x812 each) in light and dark.
// Run: NODE_PATH=/opt/node22/lib/node_modules node docs/ux/reviews/tid-079-design/capture.cjs
// (or NODE_PATH=node_modules in a checkout with dependencies). Needs a Chrome binary (CHROME env var, default /usr/bin/google-chrome).
const { chromium } = require('playwright');
const path = require('node:path');

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  for (const theme of ['light', 'dark']) {
    const p = await b.newPage({ viewport: { width: 375 * 6 + 24 * 7, height: 860 } });
    await p.goto('file://' + path.join(__dirname, 'mock.html'));
    await p.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
    const phones = await p.$$('.phone');
    const sheets = Math.ceil(phones.length / 3);
    for (let g = 0; g < sheets; g++) {
      // The strip is 6 phones wide; scroll the page so each trio is inside the viewport clip.
      const box = await phones[g * 3].boundingBox();
      const w = 375 * 3 + 24 * 4;
      await p.setViewportSize({ width: Math.max(1700, Math.ceil(box.x + w)), height: 860 });
      await p.screenshot({
        path: path.join(__dirname, `375-${theme}-sheet${g + 1}.png`),
        clip: { x: box.x - 24, y: box.y - 24, width: w, height: 812 + 34 + 48 },
      });
    }
    await p.close();
  }
  await b.close();
})();
