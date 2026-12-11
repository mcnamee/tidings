import { describe, expect, it } from 'vitest';
import { revealShadow } from './reveal';

/** Parses "x y blur spread" from the shadow string. */
const parts = (s: string) => s.match(/-?\d+(\.\d+)?px/g)!.map((p) => parseFloat(p));

describe('revealShadow', () => {
  it('is empty when the page is closed', () => {
    expect(revealShadow(1, 0)).toBe('');
  });

  it('never shows above the page top: blur + spread does not exceed the downward offset', () => {
    const [, y = 0, blur = 0, spread = 0] = parts(revealShadow(1, 1));
    expect(blur + spread - y).toBeLessThanOrEqual(0);
  });

  it('falls toward the uncovered panel on either side', () => {
    expect(parts(revealShadow(1, 1))[0]).toBeLessThan(0); // drawer on the left
    expect(parts(revealShadow(-1, 1))[0]).toBeGreaterThan(0); // filters on the right
  });

  it('scales with openness through the theme token', () => {
    expect(revealShadow(1, 0.5)).toContain('calc(var(--reveal-shadow-a) * 0.2)');
    expect(revealShadow(1, 1)).toContain('calc(var(--reveal-shadow-a) * 0.4)');
  });
});
