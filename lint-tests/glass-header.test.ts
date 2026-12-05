import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// TID-084: the glass header and controls (docs/ux/DESIGN_SYSTEM.md section 15). The browser cannot be
// made to lack backdrop-filter in e2e, so the "unsupported" fallback is checked on the stylesheet:
// outside an @supports block the glass rules must be opaque, every blur and mask must carry its
// -webkit- twin for Safari, and reduced transparency must put the opaque rules back.

const root = path.join(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
const CSS = read('apps/web/src/index.css');

/** The text of the first block whose prelude matches, found by brace counting. */
function blockOf(src: string, prelude: RegExp, from = 0): { text: string; start: number } | null {
  const m = prelude.exec(src.slice(from));
  if (!m) return null;
  const open = src.indexOf('{', from + m.index);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) {
      return { text: src.slice(open + 1, i), start: from + m.index };
    }
  }
  return null;
}

/** The stylesheet with every top-level @supports and @media block removed (what an old browser sees). */
function withoutConditionals(src: string): string {
  let out = src;
  for (;;) {
    const b = blockOf(out, /@(supports|media)[^{]*\{/);
    if (!b) return out;
    const open = out.indexOf('{', b.start);
    out = out.slice(0, b.start) + out.slice(open + b.text.length + 2);
  }
}

const rule = (src: string, selector: string) =>
  blockOf(src, new RegExp(`(^|\\n)${selector.replace('.', '\\.')}\\s*\\{`))?.text ?? '';

describe('TID-084 and TID-085 glass header stylesheet', () => {
  const base = withoutConditionals(CSS);

  it('is opaque, with a hairline, where backdrop-filter is not supported', () => {
    const layer = rule(base, '.glass-header');
    expect(layer).toContain('background-color: var(--c-bg)');
    expect(layer).toContain('border-bottom: 1px solid var(--c-border)');
    expect(layer).not.toMatch(/backdrop-filter|mask-image|gradient/);
    const ctl = rule(base, '.glass-ctl');
    expect(ctl).toContain('background-color: var(--c-bg)');
    expect(ctl).not.toMatch(/backdrop-filter/);
  });

  it('puts the blur only inside @supports, with the -webkit- twin of every blur and mask', () => {
    expect(base).not.toMatch(/backdrop-filter\s*:\s*blur/);
    const supports = blockOf(CSS, /@supports \(\(-webkit-backdrop-filter: blur\(1px\)\)/)!.text;
    expect(supports).toMatch(/\.glass-header/);
    const count = (re: RegExp) => (CSS.match(re) ?? []).length;
    expect(count(/(?<!-webkit-)backdrop-filter:\s*blur/g)).toBe(
      count(/-webkit-backdrop-filter:\s*blur/g),
    );
    expect(count(/(?<!-webkit-)mask-image:\s*linear-gradient/g)).toBe(
      count(/-webkit-mask-image:\s*linear-gradient/g),
    );
    expect(count(/mask-image:\s*linear-gradient/g)).toBeGreaterThan(0);
  });

  it('puts the opaque rules back under reduced transparency, after the glass', () => {
    const at = CSS.indexOf('@media (prefers-reduced-transparency: reduce)');
    expect(at).toBeGreaterThan(CSS.lastIndexOf('-webkit-backdrop-filter: blur(28px)', at) - 1);
    let block = '';
    for (let from = 0; ;) {
      const b = blockOf(CSS, /@media \(prefers-reduced-transparency: reduce\)\s*\{/, from);
      if (!b) break;
      block += b.text;
      from = b.start + b.text.length + 1;
    }
    expect(block).toMatch(/\.glass-header[^}]*background-image: none/);
    expect(block).toMatch(/\.glass-header[^}]*backdrop-filter: none/);
    expect(block).toMatch(/\.glass-header[^}]*mask-image: none/);
    expect(block).toMatch(/\.glass-ctl[^}]*background-color: var\(--c-bg\)/);
    // Unknown media features are false, so wrapping the glass in no-preference would drop it in Safari.
    expect(CSS).not.toMatch(/prefers-reduced-transparency:\s*no-preference/);
  });

  it('leaves the old bar class and the hero button styles gone', () => {
    expect(CSS).not.toMatch(/\.glass-bar|\.hero-btn|\.hero-back/);
  });

  it('uses theme tokens only: no colour literals in the glass rules', () => {
    const from = CSS.indexOf('/* Glass header and controls');
    const to = CSS.indexOf('/* No pinch or double-tap zoom');
    const glass = CSS.slice(from, to).replace(/\/\*[\s\S]*?\*\//g, '');
    // #000 is the mask's alpha channel (it is never painted); no other colour literal.
    expect(glass.replace(/#000\b/g, '')).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
  });
});
