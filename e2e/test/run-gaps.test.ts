import { describe, expect, it } from 'vitest';
import { detectGaps, formatGap } from '../support/run-gaps.ts';
import { fullRunCommand } from '../support/run-full.ts';

// TID-038 AC2: the host-sleep detector, fed synthetic timestamps. The end-to-end proof (a deliberate
// sleep in a Playwright test, run once and removed) is recorded in docs/testing/TEST_STRATEGY.md.
const T0 = 1_700_000_000_000;
const TIMEOUT = 30_000;
const at = (s: number, test: string) => ({ at: T0 + s * 1000, test });

describe('TID-038 AC2: host sleep detector', () => {
  it('reports nothing for a normal run', () => {
    const events = [at(0, 'a'), at(2, 'a'), at(2, 'b'), at(40, 'b'), at(41, 'c')];
    expect(detectGaps(events, TIMEOUT)).toEqual([]);
  });

  it('does not flag a gap of exactly the timeout plus the 30 s margin, but flags one second more', () => {
    expect(detectGaps([at(0, 'a'), at(60, 'b')], TIMEOUT)).toEqual([]);
    expect(detectGaps([at(0, 'a'), at(61, 'b')], TIMEOUT)).toEqual([{ seconds: 61, before: 'b' }]);
  });

  it('names the test whose event came after a sleep, and formats the note', () => {
    // A 16-minute sleep in the middle of test b (DEF-019, test 147).
    const events = [at(0, 'a'), at(3, 'a'), at(3, 'b'), at(1005, 'b'), at(1006, 'c')];
    const gaps = detectGaps(events, TIMEOUT);
    expect(gaps).toEqual([{ seconds: 1002, before: 'b' }]);
    expect(gaps.map(formatGap)).toEqual(['host slept or stalled: 1002 s gap before b']);
  });

  it('reports every gap in a run, in order', () => {
    const events = [at(0, 'a'), at(200, 'b'), at(201, 'b'), at(900, 'c')];
    expect(detectGaps(events, TIMEOUT).map((g) => g.before)).toEqual(['b', 'c']);
  });

  it('honours a longer per-test timeout', () => {
    expect(detectGaps([at(0, 'a'), at(100, 'b')], 120_000)).toEqual([]);
    expect(detectGaps([at(0, 'a'), at(151, 'b')], 120_000)).toHaveLength(1);
  });

  it('copes with no events and one event', () => {
    expect(detectGaps([], TIMEOUT)).toEqual([]);
    expect(detectGaps([at(0, 'a')], TIMEOUT)).toEqual([]);
  });
});

describe('TID-038 AC1: test:e2e:full command', () => {
  it('wraps the suite in caffeinate -ims on macOS, passing arguments on', () => {
    const c = fullRunCommand('darwin', ['--project=mobile-dark']);
    expect(c.command).toBe('caffeinate');
    expect(c.args.slice(0, 2)).toEqual(['-ims', 'npm']);
    expect(c.args.at(-1)).toBe('--project=mobile-dark');
  });

  it('runs the suite directly on other platforms', () => {
    for (const platform of ['linux', 'win32']) {
      const c = fullRunCommand(platform, []);
      expect(c.command).toBe('npm');
      expect(c.args).toEqual(['run', 'test:e2e', '--workspace', 'e2e', '--']);
    }
  });
});
