import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { createFixedClock } from '@tidings/test-utils';
import importSource from '../src/db/import.ts?raw';
import subscriptionsSource from '../src/db/subscriptions.ts?raw';
import migration15m from '../migrations/0017_fetch_interval_15m.sql?raw';
import migration5m from '../migrations/0018_fetch_interval_5m.sql?raw';
import { sql } from '../src/db';
import {
  FETCH_INTERVAL_S,
  REFRESH_BATCH_SIZE,
  runDispatcher,
  type RefreshJob,
  type RefreshOutcome,
} from '../src/refresh';
import { db, feedRow, resetData, seedFeed } from './support/refresh-harness';

// TID-090 (ADR 0027): the 5-minute interval, in workerd against local D1. Also keeps TID-087's (ADR 0025)
// migration, insert, lease and lag checks.

const clock = createFixedClock();
const nowS = () => Math.floor(clock.now() / 1000);

const done = (job: RefreshJob): RefreshOutcome => ({
  feedId: job.feedId,
  result: 'unchanged',
  newEntries: 0,
  errorCode: null,
  usage: { rowsRead: 0, rowsWritten: 0, statements: 0 },
});

const tick = (refresh: (job: RefreshJob) => Promise<RefreshOutcome>) =>
  runDispatcher({ db, clock: () => clock.now(), random: () => 0.5, refresh });

beforeEach(async () => {
  await resetData();
  clock.set('2026-11-10T12:00:00Z');
});

describe('TID-087 AC1: migration 0017_fetch_interval_15m.sql', () => {
  it('moves 1800 to 900, leaves other values and next_fetch_at alone, and writes one row per changed feed', async () => {
    const a = await seedFeed({ fetchIntervalS: 1800, nextFetchAt: 5_000 });
    const b = await seedFeed({ fetchIntervalS: 3600, nextFetchAt: 6_000 });
    const c = await seedFeed({ fetchIntervalS: 1800, nextFetchAt: 7_000, state: 'failing' });
    const d = await seedFeed({ fetchIntervalS: 900, nextFetchAt: 8_000 });

    const result = await env.DB.prepare(migration15m).run();

    expect(result.meta.rows_written).toBe(2); // no index on fetch_interval_s
    const rows = await Promise.all([a, b, c, d].map((id) => feedRow(id)));
    expect(rows.map((r) => r.fetch_interval_s)).toEqual([900, 3600, 900, 900]);
    expect(rows.map((r) => r.next_fetch_at)).toEqual([5_000, 6_000, 7_000, 8_000]);
    expect(rows[2]?.state).toBe('failing');
  });

  it('a second run changes nothing and writes nothing', async () => {
    await seedFeed({ fetchIntervalS: 1800 });
    await env.DB.prepare(migration15m).run();
    const again = await env.DB.prepare(migration15m).run();
    expect(again.meta.rows_written).toBe(0);
  });
});

describe('TID-090 AC2: migration 0018_fetch_interval_5m.sql', () => {
  it('moves 900 to 300, leaves other values and next_fetch_at alone, and writes one row per changed feed', async () => {
    const a = await seedFeed({ fetchIntervalS: 900, nextFetchAt: 5_000 });
    const b = await seedFeed({ fetchIntervalS: 3600, nextFetchAt: 6_000 });
    const c = await seedFeed({ fetchIntervalS: 900, nextFetchAt: 7_000, state: 'failing' });
    const d = await seedFeed({ fetchIntervalS: 1800, nextFetchAt: 8_000 });

    const result = await env.DB.prepare(migration5m).run();

    expect(result.meta.rows_written).toBe(2);
    const rows = await Promise.all([a, b, c, d].map((id) => feedRow(id)));
    expect(rows.map((r) => r.fetch_interval_s)).toEqual([300, 3600, 300, 1800]);
    expect(rows.map((r) => r.next_fetch_at)).toEqual([5_000, 6_000, 7_000, 8_000]);
    const again = await env.DB.prepare(migration5m).run();
    expect(again.meta.rows_written).toBe(0);
  });

  it('after 0017 and then 0018, a feed still at the old 1,800 s default ends at 300', async () => {
    const id = await seedFeed({ fetchIntervalS: 1800 });
    await env.DB.prepare(migration15m).run();
    await env.DB.prepare(migration5m).run();
    expect((await feedRow(id)).fetch_interval_s).toBe(300);
  });
});

describe('AC2: no INSERT INTO feeds relies on the column default', () => {
  it('every INSERT INTO feeds in src/db names fetch_interval_s and sets FETCH_INTERVAL_S', () => {
    const inserts: string[] = [];
    for (const source of [importSource, subscriptionsSource]) {
      for (const m of source.matchAll(
        /INSERT (?:OR \w+ )?INTO feeds \(([^)]*)\)([\s\S]{0,260})/g,
      )) {
        inserts.push(`${m[1]}${m[2]}`);
      }
    }
    expect(inserts.length).toBe(3); // subscribe, change of feed URL, OPML import
    for (const insert of inserts) {
      expect(insert).toContain('fetch_interval_s');
      // The value is the constant (as a bound parameter or interpolated), never a literal or a default.
      expect(insert).toMatch(/FETCH_INTERVAL_S|\?\)\s*ON CONFLICT/);
    }
    expect(importSource).toContain('${FETCH_INTERVAL_S}');
    expect(subscriptionsSource.match(/^\s+FETCH_INTERVAL_S,$/gm)?.length).toBe(2);
  });

  it('the column default is still 1800 (SQLite cannot change it without a rebuild), so the explicit value matters', async () => {
    await db.run(
      sql(
        "INSERT INTO feeds (url, next_fetch_at, state, created_at) VALUES ('https://d.example/f', 0, 'pending', 0)",
      ),
    );
    const row = await db.first<{ fetch_interval_s: number }>(
      sql("SELECT fetch_interval_s FROM feeds WHERE url = 'https://d.example/f'"),
    );
    expect(row?.fetch_interval_s).toBe(1800);
    expect(FETCH_INTERVAL_S).toBe(300);
  });
});

describe('TID-090 AC3: every feed is leased every 5 minutes', () => {
  it('20 staggered ok feeds over 61 one-minute ticks: each is leased 12 or 13 times, 300 s apart', async () => {
    const start = nowS();
    const ids: number[] = [];
    for (let i = 0; i < 20; i++) ids.push(await seedFeed({ nextFetchAt: start + i * 15 }));
    const leasedAt = new Map<number, number[]>(ids.map((id) => [id, []]));

    for (let t = 0; t <= 60; t++) {
      const now = nowS();
      const seen: number[] = [];
      const summary = await tick(async (job) => {
        seen.push(job.feedId);
        return done(job);
      });
      expect(summary.leased).toBe(seen.length);
      for (const id of seen) {
        leasedAt.get(id)?.push(now);
        // Every lease sets next_fetch_at = now + 300.
        expect((await feedRow(id)).next_fetch_at).toBe(now + 300);
      }
      clock.advance(60_000);
    }

    for (const times of leasedAt.values()) {
      expect([12, 13]).toContain(times.length);
      for (let i = 1; i < times.length; i++) {
        expect((times[i] as number) - (times[i - 1] as number)).toBeGreaterThanOrEqual(300);
      }
    }
  });

  it('a feed leased at t is not leased again before t + 300', async () => {
    const id = await seedFeed({ nextFetchAt: 0 });
    let leases = 0;
    const count = async (job: RefreshJob) => (leases++, done(job));
    await tick(count);
    expect(leases).toBe(1);
    for (let minute = 1; minute < 5; minute++) {
      clock.advance(60_000);
      await tick(count);
    }
    expect(leases).toBe(1);
    clock.advance(60_000);
    await tick(count);
    expect(leases).toBe(2);
    expect((await feedRow(id)).last_attempt_at).toBe(nowS());
  });
});

describe('TID-090 AC4: capacity and lag', () => {
  const seedMany = async (n: number) => {
    const ids: number[] = [];
    for (let i = 0; i < n; i++) ids.push(await seedFeed({ nextFetchAt: 100 + i }));
    return ids;
  };

  it('100 feeds, the capacity at 5 minutes, are each leased exactly every 5 ticks', async () => {
    const ids = await seedMany(100);
    const ticks = new Map<number, number[]>(ids.map((id) => [id, []]));
    for (let t = 0; t < 15; t++) {
      const summary = await tick(async (job) => (ticks.get(job.feedId)?.push(t), done(job)));
      expect(summary.leased).toBe(REFRESH_BATCH_SIZE);
      clock.advance(60_000);
    }
    for (const at of ticks.values()) {
      expect(at).toHaveLength(3);
      expect([
        (at[1] as number) - (at[0] as number),
        (at[2] as number) - (at[1] as number),
      ]).toEqual([5, 5]);
    }
  });

  it('120 due feeds: none is skipped, every feed is leased within 6 ticks, in next_fetch_at order', async () => {
    const ids = await seedMany(120);
    const order: number[] = [];
    for (let t = 0; t < 6; t++) {
      const batch: number[] = [];
      await tick(async (job) => (batch.push(job.feedId), done(job)));
      // Within a tick the batch is the 20 oldest due feeds.
      order.push(...batch.sort((x, y) => x - y));
      clock.advance(60_000);
    }
    expect(order).toEqual(ids);
  });

  it('lagS is now minus the oldest leased next_fetch_at, and 0 when nothing is leased', async () => {
    await seedMany(45);
    const first = await tick(async (job) => done(job));
    expect(first.lagS).toBe(nowS() - 100);
    clock.advance(60_000);
    const second = await tick(async (job) => done(job));
    expect(second.lagS).toBe(nowS() - (100 + 20));
    clock.advance(60_000);
    await tick(async (job) => done(job)); // the last 5
    clock.advance(60_000);
    const idle = await tick(async (job) => done(job));
    expect(idle).toMatchObject({ leased: 0, lagS: 0 });
  });
});
