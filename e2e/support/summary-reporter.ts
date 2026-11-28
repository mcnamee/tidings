import type { FullConfig, Reporter, Suite, TestCase } from '@playwright/test/reporter';
import { detectGaps, formatGap, type RunEvent } from './run-gaps.ts';

/**
 * Adds two notes to the end of the run summary (TID-038):
 *  - AC2: "host slept or stalled: N s gap before <test>" for each long silence between test events
 *    (a Mac going to sleep mid-run, DEF-019), so a timeout that follows one is not read as a product bug.
 *  - AC6: every test that failed and then passed on a retry, listed as flaky.
 * Used next to the `list` reporter, never instead of it.
 */
export default class SummaryReporter implements Reporter {
  private events: RunEvent[] = [];
  private testTimeout = 30_000;
  private suite: Suite | undefined;

  printsToStdio(): boolean {
    return false;
  }

  onBegin(config: FullConfig, suite: Suite): void {
    this.suite = suite;
    this.testTimeout = Math.max(config.projects[0]?.timeout ?? 0, this.testTimeout);
    this.events.push({ at: Date.now(), test: '(start of run)' });
  }

  onTestBegin(test: TestCase): void {
    this.events.push({ at: Date.now(), test: test.titlePath().slice(1).join(' > ') });
  }

  onTestEnd(test: TestCase): void {
    this.events.push({ at: Date.now(), test: test.titlePath().slice(1).join(' > ') });
  }

  onEnd(): void {
    // The gap after the last test is not a gap "before" anything, so only the events in between count.
    for (const g of detectGaps(this.events, this.testTimeout)) console.log(formatGap(g));
    const flaky = (this.suite?.allTests() ?? []).filter((t) => t.outcome() === 'flaky');
    for (const t of flaky) {
      console.log(`flaky (failed, then passed on retry): ${t.titlePath().slice(1).join(' > ')}`);
    }
  }
}
