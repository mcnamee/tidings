// Regenerates the PNG app icons from apps/web/public/logo.svg (docs/ux/brand.md section 5).
//   CHROME_PATH=/usr/bin/google-chrome node scripts/render-icons.mjs [--preview]
// --preview also writes docs/ux/brand-preview.png (mark and wordmark in both themes, plus the home-screen icon).
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pub = resolve(root, 'apps/web/public');
const logo = readFileSync(resolve(pub, 'logo.svg'), 'utf8');
const markInner = logo.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>[\s\S]*$/, '');

// Home-screen icon: the mark painted on white in the caught-up illustrations' texture (owner request
// 2026-12-11): the same paint filter as apps/web/art/caught-up/lib.mjs (warped edge, wash, darker rim,
// grain), with its light palette. Drawn in a 512-unit box so the texture scales with the icon.
import { PALETTES } from '../apps/web/art/caught-up/lib.mjs';
const BG = '#ffffff';
// Deeper than the illustrations' light palette so the icon stays close to the brand blue (#2750c4).
const P = {
  ...PALETTES.light,
  paint: '#3358cc',
  washR: 0.1,
  washG: 0.2,
  washB: 0.62,
  rimR: 0.07,
  rimG: 0.15,
  rimB: 0.5,
};
const U = 512;
const paintFilter = `<filter id="paint" filterUnits="userSpaceOnUse" x="0" y="0" width="${U}" height="${U}" color-interpolation-filters="sRGB">
<feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves="3" seed="7" result="warp"/>
<feDisplacementMap in="SourceGraphic" in2="warp" scale="10" xChannelSelector="R" yChannelSelector="G" result="shape"/>
<feTurbulence type="fractalNoise" baseFrequency="0.011 0.016" numOctaves="3" seed="10" result="wash"/>
<feColorMatrix in="wash" type="matrix" values="0 0 0 0 ${P.washR} 0 0 0 0 ${P.washG} 0 0 0 0 ${P.washB} 0 0 0 2 -0.78" result="washTint"/>
<feComposite in="washTint" in2="shape" operator="in" result="washIn"/>
<feMorphology in="shape" operator="erode" radius="7" result="core"/>
<feGaussianBlur in="core" stdDeviation="5" result="coreSoft"/>
<feComposite in="shape" in2="coreSoft" operator="out" result="rim"/>
<feColorMatrix in="rim" type="matrix" values="0 0 0 0 ${P.rimR} 0 0 0 0 ${P.rimG} 0 0 0 0 ${P.rimB} 0 0 0 0.75 0" result="rimTint"/>
<feMerge result="painted"><feMergeNode in="shape"/><feMergeNode in="washIn"/><feMergeNode in="rimTint"/></feMerge>
<feTurbulence type="fractalNoise" baseFrequency="0.4" numOctaves="1" seed="16" result="grain"/>
<feColorMatrix in="grain" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 10 -2.9" result="grainA"/>
<feComposite in="painted" in2="grainA" operator="in"/>
</filter>`;

/** An icon SVG. `scale` is the mark's box as a share of the canvas; `radius` is the corner share. */
function iconSvg(size, { scale, radius }) {
  const k = (U * scale) / 56; // the mark's own viewBox is 56 units
  const s = U / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${U} ${U}">
<defs>${paintFilter}</defs>
<rect width="${U}" height="${U}" rx="${U * radius}" fill="${BG}"/>
<g filter="url(#paint)" fill="${P.paint}" stroke="${P.paint}"><g transform="translate(${s} ${s}) scale(${k}) translate(-32 -32)">${markInner}</g></g></svg>`;
}

export const ICONS = [
  { file: 'icons/icon-192.png', size: 192, scale: 0.74, radius: 0.22 },
  { file: 'icons/icon-512.png', size: 512, scale: 0.74, radius: 0.22 },
  // Maskable: full bleed, the mark's box is 64% of the canvas, inside the 80% safe zone.
  { file: 'icons/icon-maskable-512.png', size: 512, scale: 0.64, radius: 0 },
  // iOS rounds the corners itself, so this one is full bleed too.
  { file: 'apple-touch-icon.png', size: 180, scale: 0.7, radius: 0 },
];

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
try {
  for (const icon of ICONS) {
    const page = await browser.newPage({ viewport: { width: icon.size, height: icon.size } });
    await page.setContent(
      `<body style="margin:0;background:transparent">${iconSvg(icon.size, icon)}</body>`,
    );
    const out = resolve(pub, icon.file);
    mkdirSync(dirname(out), { recursive: true });
    await page.screenshot({ path: out, omitBackground: true });
    await page.close();
    console.log('wrote', icon.file);
  }

  if (process.argv.includes('--preview')) {
    const mark = logo.replace('<svg ', '<svg width="100%" height="100%" ');
    const cell = (bg, fg, accent) => `
      <div style="background:${bg};color:${fg};padding:32px;display:flex;flex-direction:column;gap:24px;align-items:flex-start">
        <div style="display:flex;align-items:center;gap:14px;font:600 44px/1 ui-sans-serif,system-ui,sans-serif;letter-spacing:-0.02em">
          <span style="width:52px;height:52px;color:${accent}">${mark}</span>Tidings</div>
        <div style="display:flex;align-items:center;gap:10px;font:600 20px/1 ui-sans-serif,system-ui,sans-serif">
          <span style="width:26px;height:26px;color:${accent}">${mark}</span>Tidings
          <span style="width:16px;height:16px;margin-left:16px;color:${accent}">${mark}</span></div>
      </div>`;
    const html = `<body style="margin:0;display:flex;flex-wrap:wrap;width:960px;font-family:ui-sans-serif,system-ui,sans-serif">
      <div style="width:480px">${cell('#ffffff', '#1d1c1a', '#2750c4')}</div>
      <div style="width:480px">${cell('#1b1c20', '#dddcd7', '#8eaeff')}</div>
      <div style="width:960px;background:#f6f5f1;padding:24px 32px;display:flex;gap:24px;align-items:center;color:#5b574f;font-size:16px">
        <span style="width:120px;height:120px;border-radius:27px;overflow:hidden;display:block">${iconSvg(120, { scale: 0.7, radius: 0 })}</span>
        Home-screen icon: accent mark on white.</div></body>`;
    const page = await browser.newPage({ viewport: { width: 960, height: 400 } });
    await page.setContent(html);
    await page.screenshot({ path: resolve(root, 'docs/ux/brand-preview.png'), fullPage: true });
    console.log('wrote docs/ux/brand-preview.png');
  }
} finally {
  await browser.close();
}
