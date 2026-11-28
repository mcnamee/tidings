/**
 * Host sleep and stall detection for the E2E run (TID-038 AC2, DEF-019).
 *
 * A laptop that sleeps mid-run makes whichever test is in flight fail on wake, because the wall
 * clock has jumped past its timeout. The failure reads like a product bug. This finds those jumps
 * from the timestamps of consecutive test events so the run summary can say what happened.
 *
 * Pure functions, so a unit test can feed synthetic timestamps (e2e/test/run-gaps.test.ts).
 */

/** One test event (a test starting or ending), in the order Playwright reported it. */
export interface RunEvent {
  /** Wall-clock time in milliseconds. */
  at: number;
  /** Full title of the test the event belongs to. */
  test: string;
}

export interface RunGap {
  seconds: number;
  /** The test whose event came after the gap. */
  before: string;
}

/** A gap is flagged when it exceeds the per-test timeout by more than this. */
export const GAP_MARGIN_MS = 30_000;

export function detectGaps(
  events: readonly RunEvent[],
  testTimeoutMs: number,
  marginMs: number = GAP_MARGIN_MS,
): RunGap[] {
  const gaps: RunGap[] = [];
  for (let i = 1; i < events.length; i++) {
    const prev = events[i - 1];
    const next = events[i];
    if (!prev || !next) continue;
    const gap = next.at - prev.at;
    if (gap > testTimeoutMs + marginMs) {
      gaps.push({ seconds: Math.round(gap / 1000), before: next.test });
    }
  }
  return gaps;
}

export function formatGap(g: RunGap): string {
  return `host slept or stalled: ${g.seconds} s gap before ${g.before}`;
}
