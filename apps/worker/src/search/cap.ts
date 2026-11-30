/**
 * The daily ceiling on D1 rows read by search (ADR 0022 section 6, spec 8.9). One search can read up to
 * the size of the index, so a global counter bounds the worst case. It lives in `rate_limits` under
 * {@link SEARCH_READS_KEY}, one fixed UTC-day window: a new day's first write replaces the old count, so
 * the counter resets itself at 00:00 UTC.
 */
import { SEARCH_DAILY_READS } from '@tidings/shared';
import { Db, sql } from '../db';

export const SEARCH_READS_KEY = 'search:reads';
const DAY = 86_400;

export const dayStart = (now: number): number => now - (now % DAY);

/** Seconds until 00:00 UTC (at least 1). */
export const secondsToMidnightUtc = (now: number): number => DAY - (now % DAY);

/** The rows read by search so far today (1 row read). */
export async function searchReadsToday(db: Db, now: number): Promise<number> {
  const row = await db.first<{ count: number }>(
    sql(
      'SELECT count FROM rate_limits WHERE key = ? AND window_start = ?',
      SEARCH_READS_KEY,
      dayStart(now),
    ),
  );
  return row?.count ?? 0;
}

export const overCap = (used: number): boolean => used >= SEARCH_DAILY_READS;

/** Adds `rows` to today's count (1 to 2 rows written). */
export async function addSearchReads(db: Db, now: number, rows: number): Promise<void> {
  if (rows <= 0) return;
  await db.run(
    sql(
      `INSERT INTO rate_limits (key, window_start, count) VALUES (?1, ?2, ?3)
       ON CONFLICT (key) DO UPDATE SET
         count = CASE WHEN rate_limits.window_start = excluded.window_start
                      THEN rate_limits.count + excluded.count ELSE excluded.count END,
         window_start = excluded.window_start`,
      SEARCH_READS_KEY,
      dayStart(now),
      rows,
    ),
  );
}
