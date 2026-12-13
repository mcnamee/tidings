// Renders mock.html to PNGs at deviceScaleFactor 2: each frame at 375 x 812, light and dark.
// Run from the repo root: NODE_PATH=/opt/node22/lib/node_modules node docs/ux/reviews/tid-088-design/capture.cjs
// Needs a Chrome binary (CHROME env var, default /usr/bin/google-chrome).
const { chromium } = require('playwright');
const path = require('node:path');

const loaded = () =>
  Promise.all([...document.images].map((i) => (i.complete ? 0 : new Promise((r) => (i.onload = i.onerror = r)))));
const FRAMES = { list: '1-list', open: '2-open', midopen: '3-mid-open', middrag: '4-mid-drag', nohero: '5-no-image', scrolled: '6-scrolled' };

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const url = (qs) => 'file://' + path.join(__dirname, 'mock.html') + qs;
  const m = {};
  for (const theme of ['light', 'dark']) {
    const ctx = await b.newContext({ viewport: { width: 600, height: 1000 }, deviceScaleFactor: 2, colorScheme: theme });
    for (const [fr, name] of Object.entries(FRAMES)) {
      const p = await ctx.newPage();
      await p.goto(url('?frame=' + fr));
      await p.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
      await p.evaluate(loaded);
      await p.waitForTimeout(200);
      if (theme === 'light') {
        m[fr] = await p.evaluate(() => {
          const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); const ph = document.querySelector('.phone').getBoundingClientRect(); return { x: Math.round(b.x - ph.x), y: Math.round((b.y - ph.y) * 10) / 10, w: Math.round(b.width), h: Math.round(b.height * 10) / 10 }; };
          return { sheet: r('.sheet'), grabber: r('.grabber'), close: r('.hdr .btn'), hero: r('.hero'), card: r('.card'), kicker: r('.kicker'), bar: r('.bar') };
        });
      }
      await p.locator('.col').screenshot({ path: path.join(__dirname, `375-${theme}-${name}.png`) });
      await p.close();
    }
    await ctx.close();
  }
  require('node:fs').writeFileSync(path.join(__dirname, 'measurements.json'), JSON.stringify(m, null, 1));
  await b.close();
})();
