import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MenuIcon } from './MenuIcon';

// TID-085: the Menu icon is two lines with round caps, the lower about 65% of the upper, both
// starting on the left, drawn with the same stroke weight as the lucide icons.
describe('MenuIcon', () => {
  it('is two round-capped lines, the lower 60 to 68% of the upper, on the same left edge', () => {
    const { container } = render(<MenuIcon />);
    const svg = container.querySelector('svg')!;
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('stroke-linecap', 'round');
    expect(svg).toHaveAttribute('stroke-width', '1.75');
    expect(svg).not.toHaveAttribute('style');
    const paths = [...svg.querySelectorAll('path')].map((p) => p.getAttribute('d')!);
    expect(paths).toHaveLength(2);
    const [top, bottom] = paths.map((d) => {
      const m = /^M([\d.]+) ([\d.]+)H([\d.]+)$/.exec(d)!;
      return { x1: Number(m[1]), y: Number(m[2]), x2: Number(m[3]) };
    });
    expect(bottom!.x1).toBe(top!.x1);
    expect(bottom!.y).toBeGreaterThan(top!.y);
    const ratio = (bottom!.x2 - bottom!.x1) / (top!.x2 - top!.x1);
    expect(ratio).toBeGreaterThanOrEqual(0.6);
    expect(ratio).toBeLessThanOrEqual(0.68);
  });
});
