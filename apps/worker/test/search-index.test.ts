import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { changeSubscriptionFeed, createSubscription, sql } from '../src/db';
import { indexLinkedEntries } from '../src/search/index-sql';
import { runMaintenance } from '../src/maintenance';
import { refreshFeed } from '../src/refresh';
import migration from '../migrations/0014_search.sql?raw';
import {
  count,
  createFixture,
  db,
  FEED_URL,
  jobFor,
  resetData,
  rss,
  seedFeed,
  type Fixture,
} from './support/refresh-harness';

// TID-080 AC1 to AC3 and AC12 (indexing, removal and their metered cost), ADR 0022 sections 1 and
// "Free-tier cost", against the real local D1 in workerd.

const DAY = 86_400;
const NOW = Date.UTC(2026, 10, 20, 12, 0, 0) / 1000;
const ago = (days: number) => NOW - days * DAY;

/** The rowids in the index that match `word` (a prefix match), or all of them with no word. */
async function indexed(word?: string): Promise<number[]> {
  const q = word
    ? sql(
        'SELECT rowid AS id FROM entry_search WHERE entry_search MATCH ? ORDER BY rowid',
        `"${word}"*`,
      )
    : sql('SELECT rowid AS id FROM entry_search_docsize ORDER BY rowid');
  return (await db.all<{ id: number }>(q)).rows.map((r) => r.id);
}

interface Put {
  id: number;
  feedId?: number;
  title?: string | null;
  summary?: string | null;
  purgedAt?: number | null;
  holders?: string[];
}
async function put(p: Put): Promise<void> {
  const feedId = p.feedId ?? 1;
  await db.run(
    sql(
      `INSERT OR IGNORE INTO feeds (id, url, next_fetch_at, created_at)
       VALUES (?, ?, 0, 0)`,
      feedId,
      `https://f${feedId}.example.com/rss`,
    ),
  );
  await db.run(
    sql(
      `INSERT INTO entries (id, feed_id, guid_hash, title, summary, content_html, published_at, fetched_at, purged_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      p.id,
      feedId,
      `g${p.id}`,
      p.title === undefined ? `Title ${p.id}` : p.title,
      p.summary === undefined ? `Summary ${p.id}` : p.summary,
      p.purgedAt ? null : '<p>x</p>',
      ago(1),
      ago(1),
      p.purgedAt ?? null,
    ),
  );
  for (const u of p.holders ?? []) {
    await db.run(
      sql('INSERT OR IGNORE INTO users (id, display_name, created_at) VALUES (?, ?, 0)', u, u),
    );
    await db.run(
      sql(
        'INSERT INTO user_entries (user_id, entry_id, feed_id, published_at, is_read) VALUES (?, ?, ?, ?, 0)',
        u,
        p.id,
        feedId,
        ago(1),
      ),
    );
  }
}

/** Runs the migration's statements (D1 `exec` wants one per line, so they go through prepare). */
async function applyMigration(): Promise<void> {
  const text = migration
    .split('\n')
    .filter((l) => !l.trim().startsWith('--'))
    .join('\n');
  for (const stmt of text.split(';').map((s) => s.trim())) {
    if (stmt) await env.DB.prepare(stmt).run();
  }
}

beforeEach(async () => {
  await resetData();
  for (const t of ['rate_limits']) await env.DB.exec(`DELETE FROM ${t}`);
});

describe('AC1: migration 0014', () => {
  it('creates entry_search with the ADR 0022 definition', async () => {
    const row = await db.first<{ sql: string }>(
      sql("SELECT sql FROM sqlite_master WHERE name = 'entry_search'"),
    );
    const ddl = (row?.sql ?? '').replace(/\s+/g, ' ');
    expect(ddl).toContain('fts5(');
    expect(ddl).toContain('title, summary');
    expect(ddl).toContain("content = ''");
    expect(ddl).toContain('contentless_delete = 1');
    expect(ddl).toContain("tokenize = 'unicode61 remove_diacritics 2'");
  });

  it('backfills each held entry with content exactly once, and nothing else; no other table changes', async () => {
    await put({ id: 1, title: 'Held once', holders: ['a'] });
    await put({ id: 2, title: 'Held by two', holders: ['a', 'b'] });
    await put({ id: 3, title: 'Held by nobody' });
    await put({ id: 4, title: null, summary: null, holders: ['a'] }); // no text: still indexed, as ''
    await put({ id: 5, title: 'Purged tombstone', purgedAt: ago(5), holders: [] });
    await put({ id: 6, title: 'Purged but still referenced', purgedAt: ago(5), holders: ['a'] });
    const before = {
      entries: await count('entries'),
      user_entries: await count('user_entries'),
    };

    await env.DB.exec('DROP TABLE entry_search');
    await applyMigration();

    expect(await indexed()).toEqual([1, 2, 4]);
    // exactly once: a match returns each rowid a single time
    expect(await indexed('held')).toEqual([1, 2]);
    expect({ entries: await count('entries'), user_entries: await count('user_entries') }).toEqual(
      before,
    );
  });
});

describe('AC2: every link path indexes, once', () => {
  let fx: Fixture;
  beforeEach(() => {
    fx = createFixture();
  });

  it('a refresh indexes the new entries linked to a subscriber, read or unread', async () => {
    const id = await seedFeed({ url: FEED_URL, subscribers: ['u1'], lastSuccessAt: null });
    fx.fake.serveFeed(
      FEED_URL,
      rss([
        { guid: 'a', title: 'Zebra stampede', ageH: 2 },
        { guid: 'b', title: 'Zebra crossing', ageH: 24 * 20 }, // old: linked already read on a first fetch
      ]),
    );
    const out = await refreshFeed(await jobFor(id), { ...fx.deps });
    expect(out.newEntries).toBe(2);
    expect(await indexed('zebra')).toHaveLength(2);
    const read = await count('user_entries', 'is_read = 1');
    expect(read).toBeGreaterThanOrEqual(1);
  });

  it('a second subscriber, or a repeated refresh, does not index an entry twice', async () => {
    const id = await seedFeed({ url: FEED_URL, subscribers: ['u1', 'u2'] });
    const feed = fx.fake.serveFeed(FEED_URL, rss([{ guid: 'a', title: 'Zebra stampede' }]));
    await refreshFeed(await jobFor(id), { ...fx.deps });
    expect(await indexed('zebra')).toHaveLength(1);
    feed.update(
      rss([
        { guid: 'a', title: 'Zebra stampede' },
        { guid: 'b', title: 'Other' },
      ]),
      '"v2"',
    );
    await refreshFeed(await jobFor(id), { ...fx.deps });
    expect(await indexed('zebra')).toHaveLength(1);
    expect(await indexed()).toHaveLength(2);
  });

  it('a new subscription indexes the entries it links; one that already had them adds no posting', async () => {
    await put({ id: 10, feedId: 7, title: 'Giraffe news', holders: [] });
    await put({ id: 11, feedId: 7, title: 'Giraffe sightings', holders: [] });
    await db.run(sql('UPDATE feeds SET url = ? WHERE id = 7', FEED_URL));
    await db.run(sql("INSERT INTO users (id, display_name, created_at) VALUES ('n1', 'n1', 0)"));
    await db.run(sql("INSERT INTO users (id, display_name, created_at) VALUES ('n2', 'n2', 0)"));
    const base = { feedUrl: FEED_URL, folderId: null, titleOverride: null, now: NOW, jitterS: 0 };
    expect(await indexed()).toEqual([]); // nobody held them, so the unit starts unindexed

    await createSubscription(db, { ...base, userId: 'n1', subscriptionId: 's1', limit: 100 });
    expect(await indexed('giraffe')).toEqual([10, 11]);
    await createSubscription(db, { ...base, userId: 'n2', subscriptionId: 's2', limit: 100 });
    expect(await indexed('giraffe')).toEqual([10, 11]);
    expect(await indexed()).toHaveLength(2);
  });

  it('a change of feed URL indexes the new feed’s entries it links', async () => {
    await seedFeed({ id: 20, url: 'https://old.example.com/rss', subscribers: ['u1'] });
    await put({ id: 30, feedId: 21, title: 'Okapi found', holders: [] });
    await db.run(sql("UPDATE feeds SET url = 'https://new.example.com/rss' WHERE id = 21"));
    const moved = await changeSubscriptionFeed(db, {
      userId: 'u1',
      subscriptionId: 'u1-20',
      feedUrl: 'https://new.example.com/rss',
      now: NOW,
      jitterS: 0,
      fromFeedId: 20,
    });
    expect(moved).toBe(true);
    expect(await indexed('okapi')).toEqual([30]);
  });

  it('does not index an entry that is held by no one, or whose content is purged', async () => {
    await put({ id: 40, holders: [] });
    await put({ id: 41, purgedAt: ago(1), holders: ['a'] });
    await db.batch([indexLinkedEntries('e.id IN (40, 41)')]);
    expect(await indexed()).toEqual([]);
  });
});

describe('AC3: removal', () => {
  async function seedIndexed(id: number, o: Partial<Put> = {}): Promise<void> {
    await put({ id, holders: ['a'], ...o });
    await db.batch([indexLinkedEntries('e.id = ?', id)]);
  }

  it('maintenance removes a purged entry from the index in the same run, and removing an unindexed ID is harmless', async () => {
    // 100 and 101 are old, read and held; retention deletes the rows and the purge empties the entries.
    await seedIndexed(100, { holders: ['a'] });
    await seedIndexed(101, { holders: ['a'] });
    await db.run(sql('UPDATE user_entries SET is_read = 1, published_at = ?', ago(40)));
    await db.run(sql('UPDATE entries SET published_at = ?', ago(40)));
    await put({ id: 102, holders: [] }); // never indexed
    await db.run(sql('UPDATE entries SET published_at = ? WHERE id = 102', ago(40)));
    await seedIndexed(103, { holders: ['a'] }); // recent: stays

    const summary = await runMaintenance({ db, clock: () => NOW * 1000, log: () => undefined });
    expect(summary.entriesPurged).toBeGreaterThanOrEqual(3);
    expect(summary.errors).toBe(0);
    expect(await indexed()).toEqual([103]);
    expect(await indexed('title')).toEqual([103]);
  });

  it('the daily sweep removes purged orphans too', async () => {
    await seedIndexed(110);
    await db.run(sql('DELETE FROM user_entries WHERE entry_id = 110'));
    await db.run(sql('UPDATE entries SET published_at = ? WHERE id = 110', ago(45)));
    const at = Date.UTC(2026, 10, 20, 3, 17, 0);
    await runMaintenance({ db, clock: () => at, log: () => undefined });
    expect(await indexed()).toEqual([]);
  });

  it('deleting a dead feed’s entries removes them from the index in the same batch', async () => {
    const dead = await seedFeed({ subscribers: [] });
    await db.run(sql('UPDATE feeds SET last_attempt_at = ? WHERE id = ?', ago(8), dead));
    await put({ id: 120, feedId: dead, holders: ['a'] });
    await db.batch([indexLinkedEntries('e.id = 120')]);
    await db.run(sql('DELETE FROM user_entries WHERE entry_id = 120'));
    expect(await indexed()).toEqual([120]);
    const summary = await runMaintenance({ db, clock: () => NOW * 1000, log: () => undefined });
    expect(summary.deadFeedEntriesDeleted).toBe(1);
    expect(await indexed()).toEqual([]);
  });

  it('a feed whose entries a user still holds keeps them indexed', async () => {
    const dead = await seedFeed({ subscribers: [] });
    await db.run(sql('UPDATE feeds SET last_attempt_at = ? WHERE id = ?', ago(8), dead));
    await put({ id: 130, feedId: dead, holders: ['a'] });
    await db.batch([indexLinkedEntries('e.id = 130')]);
    await runMaintenance({ db, clock: () => NOW * 1000, log: () => undefined });
    expect(await indexed()).toEqual([130]);
  });
});

describe('AC12: metered cost of indexing and removal', () => {
  it('indexing writes 1 metered row per entry and the duplicate guard adds at most 1 read per entry', async () => {
    for (let i = 1; i <= 20; i++) await put({ id: 200 + i, holders: ['a'] });
    const [res] = await db.batch([indexLinkedEntries('e.id BETWEEN 201 AND 220')]);
    expect(res?.meta.rows_written).toBe(20);

    // The same statement again: nothing is written. Reads are the entry row, the holder probe and the
    // duplicate guard (the FTS probe's own shadow-table reads are not metered locally): at most 4 per entry.
    const [again] = await db.batch([indexLinkedEntries('e.id BETWEEN 201 AND 220')]);
    expect(again?.meta.rows_written).toBe(0);
    expect(Number(again?.meta.rows_read)).toBeLessThanOrEqual(4 * 20);
    expect(Number(res?.meta.rows_read)).toBeLessThanOrEqual(4 * 20);
    expect(await indexed()).toHaveLength(20);
  });

  it('removal writes 1 metered row per entry', async () => {
    for (let i = 1; i <= 30; i++) await put({ id: 300 + i, holders: ['a'] });
    await db.batch([indexLinkedEntries('e.id BETWEEN 301 AND 330')]);
    const meta = await db.run(
      sql(
        'DELETE FROM entry_search WHERE rowid IN (SELECT value FROM json_each(?))',
        JSON.stringify(Array.from({ length: 30 }, (_, i) => 301 + i)),
      ),
    );
    expect(meta.rows_written).toBe(30);
    expect(await indexed()).toEqual([]);
    // an ID that is not indexed
    const none = await db.run(sql('DELETE FROM entry_search WHERE rowid = 999999'));
    expect(none.rows_written).toBe(0);
  });
});

describe('AC2 guard: every statement that inserts into user_entries indexes', () => {
  const files = import.meta.glob('../src/**/*.ts', {
    query: '?raw',
    import: 'default',
    eager: true,
  }) as Record<string, string>;

  it('every source file that inserts into user_entries calls indexLinkedEntries at least as often', () => {
    const insert = /(?:INSERT\s+(?:OR\s+\w+\s+)?|REPLACE\s+)INTO\s+user_entries/gi;
    const offenders: string[] = [];
    let sites = 0;
    for (const [file, text] of Object.entries(files)) {
      if (file.includes('.test.')) continue;
      const inserts = text.match(insert)?.length ?? 0;
      sites += inserts;
      const indexes = text.match(/indexLinkedEntries\(/g)?.length ?? 0;
      // The definition itself is not a call.
      const calls = file.endsWith('search/index-sql.ts') ? 0 : indexes;
      if (inserts > calls) offenders.push(`${file}: ${inserts} insert(s), ${calls} index call(s)`);
    }
    expect(sites).toBeGreaterThanOrEqual(2); // the refresh fan-out and linkNewestStatements
    expect(offenders).toEqual([]);
  });
});
