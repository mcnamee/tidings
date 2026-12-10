import { describe, expect, it } from 'vitest';
import { BACKOFF_BASE_S, FETCH_INTERVAL_S, parseRetryAfter, planFailure } from './backoff';

const base = { fetchIntervalS: 1800, now: 1_000_000, retryAfterS: null, random: () => 0.5 };

describe('planFailure (spec 7.4)', () => {
  it('doubles the interval per failure, capped at 24 hours', () => {
    const delays = [0, 1, 2, 3, 4, 5, 6, 10].map(
      (errorCount) => planFailure({ ...base, errorCount }).nextFetchAt - base.now,
    );
    expect(delays).toEqual([3600, 7200, 14_400, 28_800, 57_600, 86_400, 86_400, 86_400]);
  });

  it('applies jitter of exactly -10% to +10%', () => {
    const lo = planFailure({ ...base, errorCount: 2, random: () => 0 }).nextFetchAt - base.now;
    const hi =
      planFailure({ ...base, errorCount: 2, random: () => 0.999999 }).nextFetchAt - base.now;
    expect(lo).toBe(Math.round(14_400 * 0.9));
    expect(hi).toBeLessThanOrEqual(Math.round(14_400 * 1.1));
    expect(hi).toBeGreaterThan(14_400 * 1.09);
  });

  it('uses Retry-After clamped to [1800, 86400], with no jitter', () => {
    const at = (retryAfterS: number) =>
      planFailure({ ...base, errorCount: 0, retryAfterS }).nextFetchAt - base.now;
    expect(at(7200)).toBe(7200);
    expect(at(10)).toBe(1800);
    expect(at(10_000_000)).toBe(86_400);
  });

  it('turns dead on the 20th consecutive failure and then retries daily', () => {
    expect(planFailure({ ...base, errorCount: 18 }).state).toBe('failing');
    const dead = planFailure({ ...base, errorCount: 19 });
    expect(dead).toMatchObject({ state: 'dead', errorCount: 20, nextFetchAt: base.now + 86_400 });
    expect(planFailure({ ...base, errorCount: 40, retryAfterS: 1800 }).nextFetchAt).toBe(
      base.now + 86_400,
    );
  });
});

describe('15-minute interval, backoff no faster (TID-087 AC5, ADR 0025)', () => {
  const fast = { ...base, fetchIntervalS: FETCH_INTERVAL_S };
  const delay = (errorCount: number, random = 0.5) =>
    planFailure({ ...fast, errorCount, random: () => random }).nextFetchAt - fast.now;

  it('checks every 15 minutes and bases backoff on at least 30', () => {
    expect(FETCH_INTERVAL_S).toBe(900);
    expect(BACKOFF_BASE_S).toBe(1800);
  });

  it('the 1st, 2nd and 5th failure wait 3,600, 7,200 and 57,600 s, as for a 1,800 s feed', () => {
    expect([0, 1, 4].map((n) => delay(n))).toEqual([3600, 7200, 57_600]);
    for (const [n, want] of [
      [0, 3600],
      [1, 7200],
      [4, 57_600],
    ] as const) {
      expect(delay(n, 0)).toBe(Math.round(want * 0.9));
      expect(delay(n, 0.999999)).toBeLessThanOrEqual(Math.round(want * 1.1));
      expect(delay(n, 0.999999)).toBeGreaterThan(want * 1.09);
      expect(delay(n)).toBe(planFailure({ ...base, errorCount: n }).nextFetchAt - base.now);
    }
  });

  it('a Retry-After of 60 on a 429 still waits 1,800 s', () => {
    expect(planFailure({ ...fast, errorCount: 0, retryAfterS: 60 }).nextFetchAt - fast.now).toBe(
      1800,
    );
  });

  it('turns dead on the 20th failure and retries every 86,400 s', () => {
    expect(planFailure({ ...fast, errorCount: 18 }).state).toBe('failing');
    expect(planFailure({ ...fast, errorCount: 19 })).toMatchObject({
      state: 'dead',
      nextFetchAt: fast.now + 86_400,
    });
  });

  it('a feed with a slower interval keeps its own base', () => {
    expect(
      planFailure({ ...base, fetchIntervalS: 3600, errorCount: 0 }).nextFetchAt - base.now,
    ).toBe(7200);
  });
});

describe('parseRetryAfter', () => {
  it('reads delta-seconds and HTTP dates, and rejects junk', () => {
    expect(parseRetryAfter('120', 0)).toBe(120);
    expect(parseRetryAfter(' 7200 ', 0)).toBe(7200);
    expect(
      parseRetryAfter('Tue, 10 Nov 2026 13:00:00 GMT', Date.UTC(2026, 10, 10, 12) / 1000),
    ).toBe(3600);
    expect(
      parseRetryAfter('Tue, 10 Nov 2026 11:00:00 GMT', Date.UTC(2026, 10, 10, 12) / 1000),
    ).toBe(0);
    expect(parseRetryAfter('soon', 0)).toBeNull();
    expect(parseRetryAfter('-5', 0)).toBeNull();
    expect(parseRetryAfter(null, 0)).toBeNull();
  });
});
