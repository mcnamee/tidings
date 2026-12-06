import { describe, expect, it } from 'vitest';
import { viewportGap } from './viewportGap';

describe('viewportGap', () => {
  it('is 0 in a browser tab', () => {
    expect(viewportGap(false, 393, 852, 393, 793)).toBe(0);
  });
  it('is the status bar shortfall in the installed app, portrait', () => {
    expect(viewportGap(true, 393, 852, 393, 793)).toBe(59);
  });
  it('is 0 when the viewport is the full screen', () => {
    expect(viewportGap(true, 393, 852, 393, 852)).toBe(0);
  });
  it('uses the short screen side in landscape', () => {
    expect(viewportGap(true, 393, 852, 852, 393)).toBe(0);
  });
  it('ignores large shortfalls such as the keyboard', () => {
    expect(viewportGap(true, 393, 852, 393, 500)).toBe(0);
  });
});
