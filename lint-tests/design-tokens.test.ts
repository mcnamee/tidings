import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs script without type declarations
import * as contrast from '../docs/ux/check-contrast.mjs';

// TID-037: the colour tokens the app ships must equal the ones documented in
// docs/ux/DESIGN_SYSTEM.md, and every audited foreground/background pair must meet WCAG 2.2 AA
// against the SHIPPED values (not just the documented ones).

type Theme = Record<string, string>;
type Themes = { light: Theme; dark: Theme };
interface Cell {
  ratio: number;
  ok: boolean;
}
interface PairResult {
  fg: string;
  bg: string;
  min: number;
  light: Cell;
  dark: Cell;
}
const { parseTokens, evaluatePairs, pairs } = contrast as {
  parseTokens: (src: string) => Themes;
  evaluatePairs: (themes: Themes) => PairResult[];
  pairs: unknown[][];
};

const root = path.join(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
const SHIPPED_CSS = read('apps/web/src/index.css');
const DESIGN_SYSTEM = read('docs/ux/DESIGN_SYSTEM.md');
const THEME_INIT = read('apps/web/public/theme-init.js');
const INDEX_HTML = read('apps/web/index.html');
const MANIFEST = read('apps/web/public/manifest.webmanifest');

const THEMES = ['light', 'dark'] as const;

/** Every difference between the shipped and the documented tokens, each naming the token. */
function tokenDrift(shipped: Themes, documented: Themes): string[] {
  const out: string[] = [];
  for (const t of THEMES) {
    const names = new Set([...Object.keys(shipped[t]), ...Object.keys(documented[t])]);
    for (const name of [...names].sort()) {
      const a = shipped[t][name];
      const d = documented[t][name];
      if (a === undefined) out.push(`--c-${name} (${t}): documented as ${d} but not shipped`);
      else if (d === undefined) out.push(`--c-${name} (${t}): shipped as ${a} but not documented`);
      else if (a !== d) out.push(`--c-${name} (${t}): shipped ${a}, documented ${d}`);
    }
  }
  return out;
}

/** Every pair below its AA threshold, as readable text naming the tokens. */
function contrastFailures(themes: Themes): string[] {
  const out: string[] = [];
  for (const r of evaluatePairs(themes)) {
    for (const t of THEMES) {
      const c = r[t];
      if (!c.ok) {
        out.push(`${r.fg} on ${r.bg} (${t}): ${c.ratio.toFixed(2)}:1, needs ${r.min}:1`);
      }
    }
  }
  return out;
}

/** Rewrites one token's value in a CSS or markdown source, failing loudly if it was not found. */
function withToken(src: string, theme: 'light' | 'dark', name: string, value: string): string {
  const lines = src.split('\n');
  let cur: string | null = null;
  let changed = 0;
  const out = lines.map((line) => {
    if (/^\s*(:root|\[data-theme=['"]?light)/.test(line)) cur = 'light';
    else if (/^\s*\[data-theme=['"]?dark/.test(line)) cur = 'dark';
    else if (/^\s*\}/.test(line)) cur = null;
    if (cur === theme && new RegExp(`^(\\s*--c-${name}:\\s*)[^;]+;`).test(line)) {
      changed++;
      return line.replace(new RegExp(`^(\\s*--c-${name}:\\s*)[^;]+;`), `$1${value};`);
    }
    return line;
  });
  if (changed !== 1)
    throw new Error(`fixture: expected one --c-${name} in ${theme}, got ${changed}`);
  return out.join('\n');
}

const shipped = parseTokens(SHIPPED_CSS);
const documented = parseTokens(DESIGN_SYSTEM);

describe('the parser reads what it should', () => {
  it('finds the full token set in both themes of both files', () => {
    for (const t of THEMES) {
      expect(Object.keys(shipped[t]).length, `shipped ${t}`).toBeGreaterThanOrEqual(25);
      expect(Object.keys(documented[t]).length, `documented ${t}`).toBeGreaterThanOrEqual(25);
    }
    // Spot checks, including the owner-approved canvas colours and the rgb() tokens.
    expect(shipped.light.bg).toBe('#f6f5f1');
    expect(shipped.dark.bg).toBe('#131417');
    expect(shipped.light.glass).toBe('rgb(246 245 241 / 0.75)');
    expect(shipped.dark.glass).toBe('rgb(19 20 23 / 0.75)');
  });

  it('normalises case and whitespace in values', () => {
    const t = parseTokens(
      ":root {\n  --c-scrim: RGB(0  0 0 / 0.5);\n  --c-bg: #ABCDEF;\n}\n[data-theme='dark'] {\n}",
    );
    expect(t.light).toEqual({ scrim: 'rgb(0 0 0 / 0.5)', bg: '#abcdef' });
  });

  it('refuses a token declared twice in one theme', () => {
    expect(() => parseTokens(':root {\n  --c-bg: #ffffff;\n  --c-bg: #000000;\n}')).toThrow(
      /--c-bg is declared twice in light/,
    );
  });
});

describe('shipped tokens equal the documented tokens (AC1)', () => {
  it('has no drift in either theme', () => {
    expect(tokenDrift(shipped, documented)).toEqual([]);
  });
});

describe('every audited pair meets AA against the shipped CSS (AC2)', () => {
  it('evaluates the whole pair list of check-contrast.mjs', () => {
    expect(evaluatePairs(shipped)).toHaveLength(pairs.length);
    expect(pairs.length).toBeGreaterThanOrEqual(37);
  });

  it('passes in light and dark', () => {
    expect(contrastFailures(shipped)).toEqual([]);
  });
});

const BAR = /var BAR = \{ light: '(#[0-9a-fA-F]{6})', dark: '(#[0-9a-fA-F]{6})' \}/;
const META = /<meta name="theme-color" content="(#[0-9a-fA-F]{6})"/;

/** Differences between the status-bar colours and `--c-bg`, as readable text. */
function chromeDrift(initJs: string, html: string, tokens: Themes): string[] {
  const out: string[] = [];
  const bar = BAR.exec(initJs);
  if (!bar) return ['BAR line not found in theme-init.js'];
  if (bar[1]?.toLowerCase() !== tokens.light.bg) {
    out.push(`theme-init.js BAR.light ${bar[1]} is not --c-bg (light) ${tokens.light.bg}`);
  }
  if (bar[2]?.toLowerCase() !== tokens.dark.bg) {
    out.push(`theme-init.js BAR.dark ${bar[2]} is not --c-bg (dark) ${tokens.dark.bg}`);
  }
  const meta = META.exec(html);
  if (!meta) return [...out, 'theme-color meta not found'];
  if (meta[1]?.toLowerCase() !== tokens.light.bg) {
    out.push(`theme-color meta ${meta[1]} is not --c-bg (light) ${tokens.light.bg}`);
  }
  return out;
}

describe('browser chrome colours follow --c-bg (owner-approved canvas colour)', () => {
  it('theme-init.js BAR and the index.html theme-color equal --c-bg', () => {
    expect(chromeDrift(THEME_INIT, INDEX_HTML, shipped)).toEqual([]);
  });

  it('the web manifest theme_color and background_color equal --c-bg (light)', () => {
    const m = JSON.parse(MANIFEST) as { theme_color?: string; background_color?: string };
    expect(m.theme_color?.toLowerCase()).toBe(shipped.light.bg);
    expect(m.background_color?.toLowerCase()).toBe(shipped.light.bg);
  });

  it('DESIGN_SYSTEM.md section 9 documents the same values', () => {
    expect(chromeDrift(DESIGN_SYSTEM, DESIGN_SYSTEM, documented)).toEqual([]);
  });

  it('is checked against the shipped tokens, so a token change without the bar is caught', () => {
    const moved = parseTokens(withToken(SHIPPED_CSS, 'dark', 'bg', '#141518'));
    expect(chromeDrift(THEME_INIT, INDEX_HTML, moved)).toEqual([
      'theme-init.js BAR.dark #131417 is not --c-bg (dark) #141518',
    ]);
  });

  it('catches an edited BAR colour or meta default', () => {
    const edited = THEME_INIT.replace("light: '#f6f5f1'", "light: '#ffffff'");
    expect(edited).not.toBe(THEME_INIT);
    expect(chromeDrift(edited, INDEX_HTML, shipped)).toEqual([
      'theme-init.js BAR.light #ffffff is not --c-bg (light) #f6f5f1',
    ]);
    const html = INDEX_HTML.replace('content="#f6f5f1"', 'content="#ffffff"');
    expect(html).not.toBe(INDEX_HTML);
    expect(chromeDrift(THEME_INIT, html, shipped)).toEqual([
      'theme-color meta #ffffff is not --c-bg (light) #f6f5f1',
    ]);
  });
});

// AC3: the mutation check. Each fixture is the real shipped (or documented) source with one token
// deliberately changed; the checks must fail and name it.
describe('mutation check: a deliberately lowered token fails both checks (AC3)', () => {
  it('lowering a shipped text token trips the drift check and the contrast check', () => {
    // #a09b90 on the page is about 2.5:1, under the 4.5:1 that muted text needs.
    const mutated = parseTokens(withToken(SHIPPED_CSS, 'light', 'text-muted', '#a09b90'));
    const drift = tokenDrift(mutated, documented);
    expect(drift).toEqual([expect.stringContaining('--c-text-muted (light)')]);
    const failures = contrastFailures(mutated);
    expect(failures.length).toBeGreaterThan(0);
    expect(failures.some((f) => f.startsWith('text-muted on bg (light)'))).toBe(true);
  });

  it('lowering a dark-theme token is caught in the dark theme only', () => {
    // The dark focus ring pushed down to the page colour is invisible.
    const mutated = parseTokens(withToken(SHIPPED_CSS, 'dark', 'focus', '#2a2c33'));
    expect(tokenDrift(mutated, documented)).toEqual([expect.stringContaining('--c-focus (dark)')]);
    const failures = contrastFailures(mutated);
    expect(failures.length).toBeGreaterThan(0);
    expect(failures.every((f) => f.includes('(dark)'))).toBe(true);
    expect(failures.some((f) => f.startsWith('focus on bg (dark)'))).toBe(true);
  });

  it('a change that keeps contrast still fails the drift check, naming the token', () => {
    const mutated = parseTokens(withToken(SHIPPED_CSS, 'light', 'accent', '#2549b8'));
    expect(contrastFailures(mutated)).toEqual([]);
    expect(tokenDrift(mutated, documented)).toEqual([
      '--c-accent (light): shipped #2549b8, documented #2750c4',
    ]);
  });

  it('a changed rgb() token is drift too (scrim, glass)', () => {
    const mutated = parseTokens(
      withToken(SHIPPED_CSS, 'light', 'glass', 'rgb(255 255 255 / 0.75)'),
    );
    expect(tokenDrift(mutated, documented)).toEqual([
      expect.stringContaining('--c-glass (light): shipped rgb(255 255 255 / 0.75)'),
    ]);
  });

  it('the same mutation in the documentation (not the CSS) fails the drift check', () => {
    const mutated = parseTokens(withToken(DESIGN_SYSTEM, 'dark', 'text', '#ffffff'));
    expect(tokenDrift(shipped, mutated)).toEqual([
      '--c-text (dark): shipped #dddcd7, documented #ffffff',
    ]);
  });

  it('a missing or extra token fails the drift check, naming the token', () => {
    const missing = parseTokens(SHIPPED_CSS.replace(/^\s*--c-success: [^;]+;\n/gm, ''));
    expect(tokenDrift(missing, documented)).toEqual([
      '--c-success (light): documented as #1b6b3a but not shipped',
      '--c-success (dark): documented as #6fcb92 but not shipped',
    ]);
    expect(() => evaluatePairs(missing)).toThrow(/Missing token --c-success/);

    const extra = parseTokens(
      SHIPPED_CSS.replace("[data-theme='dark'] {", "[data-theme='dark'] {\n  --c-new: #000000;"),
    );
    expect(tokenDrift(extra, documented)).toEqual([
      '--c-new (dark): shipped as #000000 but not documented',
    ]);
  });

  it('a pair token that is not #rrggbb is an error, not a silent pass', () => {
    const mutated = parseTokens(withToken(SHIPPED_CSS, 'light', 'bg', 'rgb(246 245 241)'));
    expect(() => evaluatePairs(mutated)).toThrow(/--c-bg in light is not #rrggbb/);
  });
});
