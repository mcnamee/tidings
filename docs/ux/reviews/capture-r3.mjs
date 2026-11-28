// UX review capture for round 3 (TID-067 sort switch, TID-078 chips and Topics, TID-061 has no UI).
// Needs the real stack, as the e2e suite runs it: SPA + Worker + a throwaway local D1, seeded here.
//   E2E_APP_PORT=8861 CHROME_PATH=/usr/bin/google-chrome node docs/ux/reviews/capture-r3.mjs
// (start `wrangler dev` the way e2e/playwright.config.ts does, with --persist-to e2e/.wrangler-state).
// Writes docs/ux/reviews/r3-2026-11-28/375-<scheme>-<name>.png and measurements.json.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clearListData, packTopics, seedListData } from '../../../e2e/support/list-data.ts';
import { runSql, SEED_SESSION_TOKEN, SESSION_COOKIE } from '../../../e2e/support/auth-state.ts';

const PORT = process.env.E2E_APP_PORT ?? '8861';
const BASE = `http://localhost:${PORT}`;
const OUT = join(dirname(fileURLToPath(import.meta.url)), 'r3-2026-11-28');
mkdirSync(OUT, { recursive: true });
const NOW = Math.floor(Date.now() / 1000);

const ID = {
  tech: 12, ai: 13, f1: 21, uk: 28, osint: 27, climate: 20, biz: 11, cars: 26, sport: 22, world: 1,
  me: 2, ukr: 3, us: 4, econ: 10, sci: 17, space: 18, health: 19, game: 24, ent: 25,
};

function seed() {
  clearListData();
  const entries = [];
  let t = 600;
  const add = (title, feedId, topics, isRead = false, extra = {}) =>
    entries.push({
      id: 9900 + entries.length,
      feedId,
      title,
      summary: `Summary of ${title}, long enough to take a line or two on a phone screen.`,
      contentHtml: `<p>Body of ${title}</p>`.repeat(20),
      publishedAt: NOW - (t += 900),
      isRead,
      author: 'A. Writer',
      ...(topics === undefined ? {} : { topics }),
      ...extra,
    });
  for (let i = 1; i <= 8; i++) {
    add(`F1 story ${i}: practice pace, tyre choices and the upgrade race`, 9781, packTopics(ID.f1));
    if (i % 2 === 0) add(`AI story ${i / 2}: a new model and what it means for developers`, 9782, packTopics(ID.ai, ID.tech));
    if (i % 3 === 0) add(`UK story ${i / 3}: the Chancellor, the gilt market and the Budget`, 9781, packTopics(ID.uk, ID.econ));
    if (i % 3 === 1) add(`Plain story ${i}: something with no topic yet`, 9782, undefined);
    if (i === 2) add(`OSINT story: satellite imagery shows the new facility`, 9782, packTopics(ID.osint, ID.world, ID.sci));
    if (i === 3) add(`Climate story: the long-range outlook for the wet season across the region`, 9781, packTopics(ID.climate, ID.biz, ID.cars));
    if (i === 4) add(`A very long headline that goes on and on to see how the row and the header cope when a title is far longer than a phone line, with a colon: and more words after it`, 9782, packTopics(ID.f1));
  }
  // every topic once, so a 14-chip row has something behind each chip
  for (const [name, id] of Object.entries({ me: ID.me, ukr: ID.ukr, us: ID.us, space: ID.space, health: ID.health, game: ID.game, ent: ID.ent })) {
    add(`${name} story: one unread`, 9781, packTopics(id));
  }
  // sport: only read articles (its chip must hide while Unread only is on)
  add('Sport story already read', 9781, packTopics(ID.sport), true);
  add('Sport story also read', 9781, packTopics(ID.sport), true);
  seedListData({
    folders: [],
    subs: [
      { id: 's1', feedId: 9781, title: 'Topic Feed' },
      { id: 's2', feedId: 9782, title: 'The Long Read Weekly Review of Everything' },
    ],
    entries,
  });
  return entries;
}

// Profile that prefers "F1 story" entries: unit vector on dimension 0 for profile and for F1 entries,
// dimension 1 for all others. Stored formats are in apps/worker/src/recommend/vector.ts.
function embSql(entries, withProfile) {
  const b64 = (u8) => Buffer.from(u8).toString('base64');
  const enc = (dim) => {
    const bytes = new Uint8Array(388);
    new DataView(bytes.buffer).setFloat32(0, 1, true);
    new Int8Array(bytes.buffer, 4, 384)[dim] = 127;
    return b64(bytes);
  };
  const stmts = [];
  for (const e of entries) {
    stmts.push(`INSERT OR REPLACE INTO entry_embeddings (entry_id, vec) VALUES (${e.id}, '${enc(e.title.startsWith('F1') ? 0 : 1)}');`);
  }
  if (withProfile) {
    const prof = new Uint8Array(1536);
    new DataView(prof.buffer).setFloat32(0, 1, true);
    stmts.push(
      `INSERT OR REPLACE INTO user_profiles (user_id, vec, signals, computed_at) VALUES ('e2e-seed-owner', '${b64(prof)}', 25, ${NOW});`,
    );
  }
  return stmts.join(' ');
}

const results = { shots: [], measure: {}, console: [], errors: [] };
const lum = (rgb) => {
  const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return +(((x + 0.05) / (y + 0.05)).toFixed(2)); };
const parse = (s) => (s.match(/[\d.]+/g) ?? []).slice(0, 4).map(Number);

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });

async function newPage(scheme, opts = {}) {
  const ctx = await browser.newContext({
    viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2,
    colorScheme: scheme, reducedMotion: opts.reduced ? 'reduce' : 'no-preference',
  });
  await ctx.addCookies([{ name: SESSION_COOKIE, value: SEED_SESSION_TOKEN, domain: 'localhost', path: '/', httpOnly: true, secure: true, sameSite: 'Lax' }]);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => results.errors.push(`${scheme} pageerror ${e.message}`));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) results.console.push(`${scheme} ${m.type()} ${m.text().slice(0, 200)}`); });
  return { ctx, page };
}
const setSettings = (page, settings) =>
  page.request.patch(`${BASE}/api/me`, { data: { settings: { markReadOnScroll: false, markReadOnOpen: true, ...settings } }, headers: { Origin: BASE } }).then((r) => r.status());
const zoom = (page, pct) => page.evaluate((p) => { document.documentElement.style.fontSize = p; }, pct);
async function settle(page, ms = 700) {
  await page.waitForSelector('#splash', { state: 'detached', timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(ms);
}
async function shot(page, scheme, name, full = false) {
  const file = `375-${scheme}-${name}.png`;
  await page.screenshot({ path: join(OUT, file), fullPage: full });
  results.shots.push(file);
}
const step = async (label, fn) => { try { await fn(); } catch (e) { results.errors.push(`${label}: ${String(e.message).split('\n')[0]}`); } };

let entries = seed();
runSql(embSql(entries, false));

for (const scheme of ['light', 'dark']) {
  if (scheme === 'dark') { entries = seed(); runSql(embSql(entries, false)); }
  const m = (results.measure[scheme] = {});
  // ---------------------------------------------------------------- TID-067
  await step(`${scheme} 067`, async () => {
    const { ctx, page } = await newPage(scheme);
    await setSettings(page, { topicChips: [], listSort: 'newest', unreadOnly: true });
    await page.goto(`${BASE}/all`); await settle(page);
    await shot(page, scheme, '067-list-newest');
    await page.getByRole('button', { name: 'Filters' }).click(); await page.waitForTimeout(700);
    await shot(page, scheme, '067-filters-recommended-off');
    const sw = page.getByRole('switch', { name: 'Recommended order' });
    m.recSwitch = await sw.evaluate((el) => {
      const r = el.getBoundingClientRect(); const row = el.closest('li') ?? el.parentElement;
      const rr = row.getBoundingClientRect();
      return { role: el.getAttribute('role'), checked: el.getAttribute('aria-checked'), w: Math.round(r.width), h: Math.round(r.height), rowH: Math.round(rr.height), rowW: Math.round(rr.width), text: row.innerText };
    });
    await sw.click(); await page.waitForTimeout(500);
    await shot(page, scheme, '067-filters-recommended-on-fallback');
    // keyboard: focus ring on the switch
    await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
    m.focusAfterTabs = await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent?.trim());
    await shot(page, scheme, '067-filters-keyboard-focus');
    await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Shift+Tab');
    m.switchFocus = await page.evaluate(() => { const a = document.activeElement; const c = getComputedStyle(a); return { label: a.getAttribute('aria-label') ?? a.closest('label')?.innerText, outline: c.outline, w: a.getBoundingClientRect().width }; });
    await shot(page, scheme, '067-filters-switch-focus');
    // unread only off hides the switch
    await page.getByRole('switch', { name: 'Unread only' }).click(); await page.waitForTimeout(500);
    m.recSwitchHiddenWhenUnreadOff = (await page.getByRole('switch', { name: 'Recommended order' }).count()) === 0;
    await shot(page, scheme, '067-filters-unread-off');
    await ctx.close();
  });
  await step(`${scheme} 067 ranked`, async () => {
    runSql(embSql(entries, true));
    const { ctx, page } = await newPage(scheme);
    await setSettings(page, { topicChips: [], listSort: 'recommended', unreadOnly: true });
    await page.goto(`${BASE}/all`); await settle(page, 1000);
    await shot(page, scheme, '067-list-recommended');
    m.recommendedTitles = (await page.getByRole('heading', { level: 2 }).allTextContents()).slice(0, 8);
    await page.getByRole('button', { name: 'Filters' }).click(); await page.waitForTimeout(700);
    await shot(page, scheme, '067-filters-recommended-on-ranked');
    m.filtersDot = await page.getByRole('button', { name: /Filters/ }).evaluate((el) => el.innerHTML.includes('rounded-full'));
    await page.getByRole('button', { name: 'Close filters' }).click(); await page.waitForTimeout(500);
    await zoom(page, '200%'); await page.waitForTimeout(300);
    await page.getByRole('button', { name: /Filters/ }).click(); await page.waitForTimeout(700);
    await shot(page, scheme, '067-filters-200pct');
    await ctx.close();
    runSql('DELETE FROM user_profiles;');
  });
  await step(`${scheme} 067 settings`, async () => {
    const { ctx, page } = await newPage(scheme);
    await setSettings(page, { topicChips: [], listSort: 'newest' });
    await page.goto(`${BASE}/settings`); await settle(page);
    await page.getByText('Sort unread lists by recommended').scrollIntoViewIfNeeded();
    await shot(page, scheme, '067-settings-toggle');
    await ctx.close();
  });

  // ---------------------------------------------------------------- TID-078 chips
  await step(`${scheme} chips`, async () => {
    const { ctx, page } = await newPage(scheme);
    await setSettings(page, { listSort: 'newest', unreadOnly: true, topicChips: ['ai', 'formula-1', 'sport', 'uk-politics'] });
    await page.goto(`${BASE}/all`); await settle(page);
    await page.getByRole('group', { name: 'Topics' }).waitFor();
    await shot(page, scheme, '078-chips-none-selected');
    m.chips = await page.getByRole('group', { name: 'Topics' }).evaluate((g) => {
      const row = g.getBoundingClientRect();
      return {
        top: Math.round(row.top), h: Math.round(row.height), names: [...g.querySelectorAll('button')].map((b) => b.textContent.trim()),
        hits: [...g.querySelectorAll('button')].map((b) => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }),
        pills: [...g.querySelectorAll('.topic-chip')].map((p) => { const r = p.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }),
        fontPx: getComputedStyle(g.querySelector('.topic-chip')).fontSize,
        pageBg: getComputedStyle(document.body).backgroundColor,
        off: (() => { const p = g.querySelectorAll('.topic-chip')[1]; const c = getComputedStyle(p); return { text: c.color, bg: c.backgroundColor, border: c.borderTopColor }; })(),
      };
    });
    m.sportChipHiddenWhileUnreadOnly = (await page.getByRole('button', { name: 'Sport', exact: true }).count()) === 0;
    await page.getByRole('button', { name: 'Formula 1', exact: true }).click(); await page.waitForTimeout(900);
    await shot(page, scheme, '078-chips-one-selected');
    m.selected = await page.getByRole('button', { name: 'Formula 1', exact: true }).evaluate((b) => {
      const c = getComputedStyle(b.querySelector('.topic-chip')); return { text: c.color, bg: c.backgroundColor, border: c.borderTopColor, pressed: b.getAttribute('aria-pressed') };
    });
    m.url = page.url();
    m.h1 = await page.getByRole('heading', { level: 1 }).innerText();
    m.docTitle = await page.title();
    m.kicker = await page.getByRole('heading', { level: 1 }).evaluate((h) => { const k = h.firstElementChild; const c = getComputedStyle(k); return { text: c.color, size: c.fontSize, content: k.textContent }; });
    m.headerBg = await page.evaluate(() => getComputedStyle(document.querySelector('header')).backgroundColor);
    m.liveStatus = await page.locator('[role=status]').allInnerTexts();
    await page.evaluate(() => window.scrollTo(0, 420)); await page.waitForTimeout(500);
    await shot(page, scheme, '078-chips-scrolled-header');
    await page.evaluate(() => window.scrollTo(0, 0));
    // keyboard focus ring on a chip
    await page.keyboard.press('Tab');
    m.firstTabStop = await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent?.trim());
    await page.getByRole('button', { name: 'Formula 1', exact: true }).focus();
    await page.keyboard.press('ArrowRight'); await page.waitForTimeout(200);
    m.arrowRightFocus = await page.evaluate(() => document.activeElement?.textContent?.trim());
    m.focusOutline = await page.evaluate(() => { const c = getComputedStyle(document.activeElement); const p = document.activeElement.querySelector('.topic-chip'); return { outline: c.outline, offset: c.outlineOffset, pill: p ? getComputedStyle(p).outline : null }; });
    await shot(page, scheme, '078-chips-keyboard-focus');
    // mark all read confirm copy: with Unread only, more than 20? Use the tick
    await page.getByRole('button', { name: 'All topics' }).click(); await page.waitForTimeout(600);
    await ctx.close();
  });
  await step(`${scheme} chips many + long`, async () => {
    let { ctx, page } = await newPage(scheme);
    await setSettings(page, { unreadOnly: true, topicChips: ['ai', 'formula-1', 'uk-politics', 'technology', 'world-news', 'middle-east', 'ukraine-russia', 'us-politics', 'economy', 'science', 'space', 'health', 'gaming', 'entertainment'] });
    await page.goto(`${BASE}/all`); await settle(page);
    await page.getByRole('group', { name: 'Topics' }).waitFor();
    await shot(page, scheme, '078-chips-many-fade');
    m.manyFade = await page.evaluate(() => [...document.querySelectorAll('[data-testid*=fade],[class*=fade]')].map((e) => e.className).slice(0, 4));
    await page.evaluate(() => { const g = document.querySelector('[role=group]'); g.scrollLeft = 400; });
    await page.waitForTimeout(300);
    await shot(page, scheme, '078-chips-many-scrolled');
    await setSettings(page, { topicChips: ['osint', 'climate-environment', 'business-markets', 'cars-transport', 'ai'] });
    await page.goto(`${BASE}/all`); await settle(page);
    await shot(page, scheme, '078-chips-long-names');
    await page.getByRole('button', { name: 'Climate and environment', exact: true }).click(); await page.waitForTimeout(900);
    await shot(page, scheme, '078-chips-long-selected-header');
    m.longH1 = await page.getByRole('heading', { level: 1 }).innerText();
    m.longHeaderH = await page.evaluate(() => Math.round(document.querySelector('header').getBoundingClientRect().height));
    await ctx.close();
    ({ ctx, page } = await newPage(scheme));
    await page.addInitScript(() => { addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = '200%'; }); });
    await page.goto(`${BASE}/all?topic=climate-environment`); await settle(page, 1000);
    await shot(page, scheme, '078-chips-200pct');
    m.h1at200 = await page.getByRole('heading', { level: 1 }).evaluate((h) => ({ text: h.innerText, w: Math.round(h.getBoundingClientRect().width), h: Math.round(h.getBoundingClientRect().height) }));
    m.headerTitleW375 = null;
    m.chips200 = await page.getByRole('group', { name: 'Topics' }).evaluate((g) => ({ h: Math.round(g.getBoundingClientRect().height), hMin: Math.min(...[...g.querySelectorAll('button')].map((b) => Math.round(b.getBoundingClientRect().height))), pageScroll: document.documentElement.scrollWidth > document.documentElement.clientWidth }));
    m.h200 = await page.evaluate(() => Math.round(document.querySelector('header').getBoundingClientRect().height));
    await ctx.close();
  });
  await step(`${scheme} chip states`, async () => {
    // loading skeleton
    let { ctx, page } = await newPage(scheme);
    await setSettings(page, { unreadOnly: true, topicChips: ['ai', 'formula-1', 'uk-politics'] });
    await page.route('**/api/topics', async (r) => { await new Promise((x) => setTimeout(x, 4000)); await r.continue(); });
    await page.goto(`${BASE}/all`); await page.waitForSelector('#splash', { state: 'detached' }); await page.waitForTimeout(600);
    await shot(page, scheme, '078-chips-loading');
    m.skeleton = await page.evaluate(() => [...document.querySelectorAll('[aria-hidden=true].animate-skeleton, .animate-skeleton')].map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), Math.round(r.top)]; }).slice(0, 8));
    await ctx.close();
    // names unavailable
    ({ ctx, page } = await newPage(scheme));
    await page.route('**/api/topics', (r) => r.abort());
    await page.goto(`${BASE}/all`); await settle(page);
    m.noNamesRowCount = await page.getByRole('group', { name: 'Topics' }).count();
    await shot(page, scheme, '078-chips-names-unavailable');
    await ctx.close();
    // empty topic (Unread only): sport has only read articles; deep link selects (chip is chosen)
    ({ ctx, page } = await newPage(scheme));
    await setSettings(page, { unreadOnly: true, topicChips: ['ai', 'formula-1', 'sport'] });
    await page.goto(`${BASE}/all?topic=sport`); await settle(page, 1000);
    await shot(page, scheme, '078-empty-unread');
    m.emptyUnread = await page.getByRole('main').innerText();
    m.emptyButtons = await page.getByRole('main').getByRole('button').evaluateAll((bs) => bs.map((b) => [b.textContent.trim(), Math.round(b.getBoundingClientRect().height)]));
    await page.getByRole('button', { name: 'Show read articles too' }).click().catch(() => {}); await page.waitForTimeout(800);
    await shot(page, scheme, '078-empty-after-show-read');
    await ctx.close();
    // empty topic, Unread off: a chosen topic with no articles at all
    ({ ctx, page } = await newPage(scheme));
    await setSettings(page, { unreadOnly: false, topicChips: ['ai', 'deals'] });
    await page.goto(`${BASE}/all?topic=deals`); await settle(page, 1000);
    await shot(page, scheme, '078-empty-all-read');
    m.emptyAll = await page.getByRole('main').innerText();
    await ctx.close();
    // error on topic list
    ({ ctx, page } = await newPage(scheme));
    await setSettings(page, { unreadOnly: true, topicChips: ['ai', 'formula-1'] });
    await page.goto(`${BASE}/all`); await settle(page);
    await page.route('**/api/entries?*topic=*', (r) => r.fulfill({ status: 500, json: { error: { code: 'internal', message: 'x' } } }));
    await page.getByRole('button', { name: 'AI', exact: true }).click(); await page.getByText(/went wrong/i).waitFor({ timeout: 20000 }).catch(() => {}); await page.waitForTimeout(500);
    await shot(page, scheme, '078-topic-error');
    m.errorText = await page.getByRole('main').innerText();
    await ctx.close();
    // offline, topic never opened
    ({ ctx, page } = await newPage(scheme));
    await setSettings(page, { unreadOnly: true, topicChips: ['ai', 'formula-1'] });
    await page.goto(`${BASE}/all`); await settle(page);
    await ctx.setOffline(true); await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'AI', exact: true }).click(); await page.waitForTimeout(1500);
    await shot(page, scheme, '078-topic-offline');
    m.offlineText = await page.locator('body').innerText().then((t) => t.slice(0, 400));
    await ctx.close();
  });
  await step(`${scheme} mark all topic`, async () => {
    const { ctx, page } = await newPage(scheme);
    await setSettings(page, { unreadOnly: true, topicChips: ['ai', 'formula-1'] });
    await page.goto(`${BASE}/all`); await settle(page);
    await page.getByRole('button', { name: 'AI', exact: true }).click(); await page.waitForTimeout(900);
    const tick = page.getByRole('button', { name: /Mark all as read/ });
    m.tickBox = await tick.evaluate((b) => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
    // F1 has > 8 entries but fewer than 20: toast not confirm; verify toast copy only (then undo)
    await page.getByRole('button', { name: 'All topics' }).click(); await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'Formula 1', exact: true }).click(); await page.waitForTimeout(900);
    await page.getByRole('button', { name: /Mark all as read/ }).click(); await page.waitForTimeout(700);
    await shot(page, scheme, '078-mark-topic-toast');
    m.toast = await page.locator('[role=status], [role=alert]').allInnerTexts();
    await page.getByRole('button', { name: 'Undo' }).click().catch(() => {}); await page.waitForTimeout(500);
    await ctx.close();
  });
  // ---------------------------------------------------------------- Topics screen
  await step(`${scheme} topics screen`, async () => {
    let { ctx, page } = await newPage(scheme);
    await setSettings(page, { topicChips: ['ai', 'formula-1', 'uk-politics'] });
    await page.goto(`${BASE}/settings`); await settle(page);
    await page.getByRole('link', { name: /Topics/ }).scrollIntoViewIfNeeded();
    await shot(page, scheme, '078-settings-row');
    m.settingsRow = await page.getByRole('link', { name: /Topics/ }).evaluate((a) => ({ name: a.getAttribute('aria-label'), text: a.innerText, h: Math.round(a.getBoundingClientRect().height) }));
    await page.getByRole('link', { name: /Topics/ }).click(); await settle(page, 900);
    await shot(page, scheme, '078-topics');
    await shot(page, scheme, '078-topics-full', true);
    m.topics = await page.evaluate(() => {
      const rect = (el) => { const r = el.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; };
      const chosen = [...document.querySelectorAll('ol > li')];
      return {
        h1: document.querySelector('h1')?.textContent, title: document.title,
        chosenRows: chosen.map((li) => ({ row: rect(li), btns: [...li.querySelectorAll('button')].map((b) => [b.getAttribute('aria-label'), ...rect(b), b.getAttribute('aria-disabled'), b.tabIndex]), grip: [...li.querySelectorAll('[aria-hidden=true]')].map(rect).slice(0, 4) })),
        addBtns: [...document.querySelectorAll('ul button')].slice(0, 3).map((b) => [b.getAttribute('aria-label'), ...rect(b)]),
        h2: [...document.querySelectorAll('h2')].map((h) => h.textContent), intro: document.querySelector('main p')?.textContent,
        sectionFont: getComputedStyle(document.querySelector('h2')).fontSize,
      };
    });
    // focus order within the first row
    await page.keyboard.press('Tab');
    const order = [];
    for (let i = 0; i < 9; i++) { order.push(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent?.trim())); await page.keyboard.press('Tab'); }
    m.topicsTabOrder = order;
    await page.getByRole('button', { name: 'Move AI down' }).focus();
    await shot(page, scheme, '078-topics-focus-move');
    await page.keyboard.press('Enter'); await page.waitForTimeout(400);
    m.afterMoveFocus = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
    m.afterMoveStatus = await page.getByTestId('topics-status').innerText();
    await page.getByRole('button', { name: 'Move AI up' }).click(); await page.waitForTimeout(800); // put back
    // Add a topic
    await page.getByRole('button', { name: 'Add Gaming to chips' }).click(); await page.waitForTimeout(500);
    m.afterAddFocus = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
    m.afterAddStatus = await page.getByTestId('topics-status').innerText();
    await page.getByRole('button', { name: 'Remove Gaming from chips' }).click(); await page.waitForTimeout(500);
    m.afterRemoveStatus = await page.getByTestId('topics-status').innerText();
    // drag state with touch-sim via mouse on the grip
    const grip = page.locator('ol > li').nth(1).locator('[aria-hidden=true]').last();
    const gb = await grip.boundingBox();
    if (gb) {
      await page.mouse.move(gb.x + gb.width / 2, gb.y + gb.height / 2);
      await page.mouse.down(); await page.mouse.move(gb.x + gb.width / 2, gb.y + gb.height / 2 + 30, { steps: 6 }); await page.waitForTimeout(300);
      await shot(page, scheme, '078-topics-drag-lift');
      await page.keyboard.press('Escape'); await page.mouse.up(); await page.waitForTimeout(400);
      m.afterEscStatus = await page.getByTestId('topics-status').innerText();
    }
    await ctx.close();
    // 200%
    ({ ctx, page } = await newPage(scheme));
    await page.goto(`${BASE}/settings/topics`); await settle(page);
    await zoom(page, '200%'); await page.waitForTimeout(500);
    await shot(page, scheme, '078-topics-200pct');
    m.topics200 = await page.evaluate(() => ({ pageScrollX: document.documentElement.scrollWidth > document.documentElement.clientWidth, btnMin: Math.min(...[...document.querySelectorAll('main button')].map((b) => Math.round(b.getBoundingClientRect().height))) , rowH: Math.round(document.querySelector('ol > li').getBoundingClientRect().height), nameW: Math.round(document.querySelector('ol > li')?.firstElementChild?.nextElementSibling?.getBoundingClientRect().width ?? 0) }));
    await ctx.close();
    // none chosen, all chosen
    ({ ctx, page } = await newPage(scheme));
    await setSettings(page, { topicChips: [] });
    await page.goto(`${BASE}/settings/topics`); await settle(page);
    await shot(page, scheme, '078-topics-none-chosen');
    m.noneText = await page.locator('ol').innerText().catch(() => '');
    await setSettings(page, { topicChips: ['osint', 'climate-environment', 'business-markets', 'cars-transport', 'ai', 'formula-1'] });
    await page.reload(); await settle(page);
    await shot(page, scheme, '078-topics-long-names');
    await ctx.close();
    // loading, error, offline
    ({ ctx, page } = await newPage(scheme));
    await page.route('**/api/topics', async (r) => { await new Promise((x) => setTimeout(x, 4000)); await r.continue(); });
    await page.goto(`${BASE}/settings/topics`); await page.waitForSelector('#splash', { state: 'detached' }); await page.waitForTimeout(700);
    await shot(page, scheme, '078-topics-loading');
    m.loadingLabel = await page.locator('[aria-busy=true]').first().getAttribute('aria-label').catch(() => null);
    await ctx.close();
    ({ ctx, page } = await newPage(scheme));
    await page.route('**/api/topics', (r) => r.abort());
    await page.goto(`${BASE}/settings/topics`); await settle(page, 1500);
    await shot(page, scheme, '078-topics-error');
    m.topicsErrorText = await page.getByRole('main').innerText();
    await ctx.close();
    ({ ctx, page } = await newPage(scheme));
    await page.route('**/api/topics', (r) => r.fulfill({ status: 500, json: { error: { code: 'internal', message: 'x' } } }));
    await page.goto(`${BASE}/settings/topics`); await page.getByText(/Couldn.t load topics/).waitFor({ timeout: 20000 }).catch(() => {}); await page.waitForTimeout(500);
    await shot(page, scheme, '078-topics-error-500');
    m.topics500 = await page.getByRole('main').innerText();
    await ctx.close();
    ({ ctx, page } = await newPage(scheme));
    await setSettings(page, { topicChips: ['ai', 'formula-1', 'uk-politics'] });
    await page.goto(`${BASE}/settings/topics`); await settle(page);
    await ctx.setOffline(true); await page.waitForTimeout(800);
    await page.getByRole('button', { name: 'Move AI down' }).click({ force: true }); await page.waitForTimeout(600);
    await shot(page, scheme, '078-topics-offline');
    m.offlineToast = await page.locator('[role=status], [role=alert]').allInnerTexts();
    m.offlineDisabled = await page.getByRole('button', { name: 'Move AI down' }).getAttribute('aria-disabled');
    await ctx.close();
  });
  // ---------------------------------------------------------------- Article topics
  await step(`${scheme} article`, async () => {
    const { ctx, page } = await newPage(scheme);
    await setSettings(page, { topicChips: [], unreadOnly: false, markReadOnOpen: false });
    const osint = entries.find((e) => e.title.startsWith('OSINT'));
    const plain = entries.find((e) => e.title.startsWith('Plain'));
    for (const [name, e] of [['article-topics', osint], ['article-no-topics', plain]]) {
      await page.goto(`${BASE}/all`); await settle(page);
      await page.getByRole('heading', { level: 2, name: e.title }).click(); await page.waitForTimeout(900);
      await shot(page, scheme, `078-${name}`);
      if (e === osint) {
        m.articleTopics = await page.evaluate(() => { const ul = document.querySelector('ul[aria-label=Topics]'); if (!ul) return null; const li = [...ul.children]; const c = getComputedStyle(li[0]); return { n: li.length, text: ul.innerText, font: c.fontSize, color: c.color, border: c.borderTopColor, bg: c.backgroundColor, pageBg: getComputedStyle(document.body).backgroundColor, tag: li[0].tagName, h: Math.round(li[0].getBoundingClientRect().height), parentBg: getComputedStyle(ul.parentElement).backgroundColor }; });
        await zoom(page, '200%'); await page.waitForTimeout(400);
        await shot(page, scheme, '078-article-topics-200pct');
      }
    }
    await ctx.close();
  });
  // ---------------------------------------------------------------- reduced motion
  await step(`${scheme} reduced`, async () => {
    const { ctx, page } = await newPage(scheme, { reduced: true });
    await setSettings(page, { topicChips: ['ai', 'formula-1'], unreadOnly: true });
    await page.goto(`${BASE}/all`); await settle(page);
    m.reducedChip = await page.evaluate(() => { const c = getComputedStyle(document.querySelector('.topic-chip')); return { transition: c.transitionDuration, anim: c.animationName }; });
    await page.getByRole('button', { name: 'Filters' }).click(); await page.waitForTimeout(100);
    m.reducedPanel = await page.evaluate(() => [...document.querySelectorAll('[role=dialog]')].map((d) => getComputedStyle(d).transitionDuration));
    await ctx.close();
  });
}

await browser.close();
clearListData();
runSql('DELETE FROM user_profiles;');
writeFileSync(join(OUT, 'measurements.json'), JSON.stringify(results, null, 1));
console.log(JSON.stringify({ shots: results.shots.length, errors: results.errors, console: results.console.slice(0, 10) }, null, 1));
