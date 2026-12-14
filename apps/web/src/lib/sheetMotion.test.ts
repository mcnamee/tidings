import { describe, expect, it } from 'vitest';
import {
  CANCEL_CARD_DELAY_MS,
  cardOffset,
  CLOSE_CARD,
  clearMotion,
  commitDuration,
  OPEN_CARD,
  OPEN_TOTAL_MS,
  placeAt,
  releaseDecision,
  releaseSpeed,
  rubberBand,
  sheetOffset,
  transitionTo,
} from './sheetMotion';

// TID-088: the numbers of docs/ux/screens/article-sheet.md sections 7 and 8.

describe('constants (owner decision 2026-12-14)', () => {
  it('the open settles by 370 ms, under the 400 ms ceiling: the card arrives just after the image', () => {
    expect(OPEN_CARD).toEqual({ from: 40, delay: 70, ms: 300 });
    expect(OPEN_CARD.delay + OPEN_CARD.ms).toBe(370);
    expect(OPEN_TOTAL_MS).toBe(370);
    expect(OPEN_TOTAL_MS).toBeLessThan(400);
  });

  it('the close and the cancel hold the card back by about 60 ms', () => {
    expect(CLOSE_CARD).toEqual({ to: -40, delay: 60 });
    expect(CANCEL_CARD_DELAY_MS).toBe(60);
  });

  it('the card lags in the same direction as the sheet leaves it: lower while it rises, higher while it falls', () => {
    expect(OPEN_CARD.from).toBeGreaterThan(0);
    expect(CLOSE_CARD.to).toBeLessThan(0);
    expect(cardOffset(300)).toBeLessThan(0);
  });
});

describe('following the finger (spec 7.2, 7.3)', () => {
  it('the sheet is 1:1 going down', () => {
    expect(sheetOffset(0)).toBe(0);
    expect(sheetOffset(37)).toBe(37);
    expect(sheetOffset(700)).toBe(700);
  });

  it('up from rest it resists with a 12 px ceiling: -12 * (1 - 1 / (1 + |d| / 12))', () => {
    expect(rubberBand(0)).toBe(0);
    expect(rubberBand(-12)).toBeCloseTo(-6, 10);
    expect(rubberBand(-36)).toBeCloseTo(-9, 10);
    expect(sheetOffset(-12)).toBeCloseTo(-6, 10);
    expect(rubberBand(-10_000)).toBeGreaterThan(-12);
    expect(rubberBand(-10_000)).toBeLessThan(-11.98);
  });

  it('the slope at rest is 1: it feels attached', () => {
    expect(rubberBand(-0.01)).toBeCloseTo(-0.01, 4);
  });

  it('the card sits higher than the sheet by 15% of the travel, at most 40 px, and not going up', () => {
    expect(cardOffset(0)).toBe(0);
    expect(cardOffset(100)).toBeCloseTo(-15, 10);
    expect(cardOffset(266)).toBeCloseTo(-39.9, 10);
    expect(cardOffset(600)).toBe(-40);
    expect(cardOffset(-80)).toBe(0);
  });
});

describe('release (spec 7.4)', () => {
  const H = 753;
  it('commits at 25% of the height, cancels just short of it', () => {
    expect(releaseDecision(0.25 * H, 0, H)).toBe('commit');
    expect(releaseDecision(0.25 * H - 1, 0, H)).toBe('cancel');
    expect(releaseDecision(188, 0, H)).toBe('cancel'); // 188 of 753 is just under a quarter
    expect(releaseDecision(189, 0, H)).toBe('commit');
  });

  it('a downward flick of 0.5 px/ms commits when it has moved at least 20 px', () => {
    expect(releaseDecision(20, 0.5, H)).toBe('commit');
    expect(releaseDecision(20, 0.49, H)).toBe('cancel');
    expect(releaseDecision(19, 2, H)).toBe('cancel');
  });

  it('a flick back up cancels even past the threshold', () => {
    expect(releaseDecision(400, -0.3, H)).toBe('cancel');
    expect(releaseDecision(400, -0.29, H)).toBe('commit');
    expect(releaseDecision(400, -2, H)).toBe('cancel');
  });

  it('the commit slide takes remaining / max(speed, 1) ms, clamped to 160..300', () => {
    expect(commitDuration(600, 0)).toBe(300); // slow: 600 ms, capped
    expect(commitDuration(250, 1)).toBe(250);
    expect(commitDuration(250, 0.2)).toBe(250); // the floor on the speed is 1 px/ms
    expect(commitDuration(600, 4)).toBe(160); // 150 ms, floored
    expect(commitDuration(1000, 4)).toBe(250);
    expect(commitDuration(10, 3)).toBe(160);
  });

  it('speed is the average over the samples, 0 without a span', () => {
    expect(releaseSpeed([])).toBe(0);
    expect(releaseSpeed([{ t: 10, y: 5 }])).toBe(0);
    expect(
      releaseSpeed([
        { t: 100, y: 200 },
        { t: 150, y: 260 },
        { t: 200, y: 300 },
      ]),
    ).toBe(1);
    expect(
      releaseSpeed([
        { t: 100, y: 300 },
        { t: 200, y: 250 },
      ]),
    ).toBe(-0.5);
  });
});

describe('CSSOM helpers', () => {
  it('transitionTo writes only the properties it is given, with the delay', () => {
    const el = document.createElement('div');
    transitionTo(el, { transform: 'translateY(0)' }, 300, 'var(--ease-ios)', 40);
    expect(el.style.transform).toBe('translateY(0px)');
    expect(el.style.transition).toBe('transform 300ms var(--ease-ios) 40ms');
    expect(el.style.opacity).toBe('');
    transitionTo(el, { transform: 'translateY(0)', opacity: '1' }, 280, 'var(--ease-ios)', 60);
    expect(el.style.transition).toContain('opacity 280ms var(--ease-ios) 60ms');
  });

  it('placeAt drops any transition, and clearMotion leaves nothing inline', () => {
    const el = document.createElement('div');
    transitionTo(el, { transform: 'translateY(9px)', opacity: '0.5' }, 300, 'ease');
    el.style.willChange = 'transform';
    placeAt(el, { transform: 'translateY(4px)' });
    expect(el.style.transition).toBe('');
    expect(el.style.transform).toBe('translateY(4px)');
    clearMotion(el);
    expect(el.hasAttribute('style')).toBe(false); // not even an empty attribute
    expect(() => clearMotion(null)).not.toThrow();
  });
});
