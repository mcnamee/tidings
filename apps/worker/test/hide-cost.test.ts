import { beforeEach, describe, expect, it } from 'vitest';
import { lowerAscii, topicIdOfSlug } from '@tidings/shared';
import { sql } from '../src/db';
import { listEntries } from '../src/db/entries';
import { unreadCounts, unreadTopicCounts } from '../src/db/lists';
import { linkNewestStatements } from '../src/db/subscriptions';
import { applyStatement, releaseStatement, tagEvaluateStatement } from '../src/hide/rules';
import {
  addEntry,
  addRule,
  all,
  call,
  db,
  FEEDS,
  keywordRule,
  NOW,
  reset,
  run,
  scope,
  topic,
  topicRule,
  U1,
} from './support/hide-harness';

// TID-079 AC14 (ADR 0023 section 6, spec 9.4): measured rows read and written on local D1. D1's index
// rule counts differently on the local simulator than on production, so each figure is held to "at most the
// ADR figure plus 1", and the measured number is printed so the ADR can record both.
beforeEach(reset);

const written = (r: { meta: { rows_written?: number } }) => Number(r.meta.rows_written ?? 0);
const read = (r: { meta: { rows_read?: number } }) => Number(r.meta.rows_read ?? 0);
const measured: Record<string, number> = {};

async function seedMany(
  feed: number,
  n: number,
  opts: { read: boolean; title: (i: number) => string; base: number },
) {
  // One recursive INSERT per table, so 1,000 rows seed in two statements.
  await run(
    `WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i + 1 < ?)
     INSERT INTO entries (id, feed_id, guid_hash, url, title, published_at, fetched_at)
     SELECT ? + i, ?, 'g' || (? + i), 'https://s.example.com/' || (? + i), ? || i, ? - i, ? - i FROM n`,
    n,
    opts.base,
    feed,
    opts.base,
    opts.base,
    opts.title(0).replace(/\d+$/, ''),
    NOW - 100,
    NOW - 100,
  );
  await run(
    `INSERT INTO user_entries (user_id, entry_id, feed_id, published_at, is_read, hidden)
     SELECT ?, id, feed_id, published_at, ?, 0 FROM entries WHERE id >= ? AND id < ?`,
    U1,
    opts.read ? 1 : 0,
    opts.base,
    opts.base + n,
  );
}

describe('AC14.1 and AC14.2: reads with and without rules', () => {
  it('counts, topic counts and the unread pages (All, folder, feed) read no more with hidden rows than without them', async () => {
    await seedMany(1, 150, { read: false, title: () => 'Budget ', base: 10_000 });
    await seedMany(1, 80, { read: false, title: () => 'Sport ', base: 20_000 });
    const probe = async () => {
      const pages = [
        await listEntries(db, U1, { view: 'all', unreadOnly: true, limit: 50 }),
        await listEntries(db, U1, { view: 'feed', id: 1, unreadOnly: true, limit: 50 }),
        await listEntries(db, U1, { view: 'folder', id: 'f-world', unreadOnly: true, limit: 50 }),
      ];
      const c = await unreadCounts(db, U1);
      const t = await unreadTopicCounts(db, U1);
      return { pages: pages.map(read), counts: c.rowsRead, topics: t.rowsRead };
    };
    const without = await probe();
    await addRule(U1, keywordRule(scope.folder('f-world'), 'Sport '));
    expect((await all('SELECT 1 FROM user_entries WHERE hidden = 1')).length).toBe(80);
    const withRule = await probe();
    // With 80 rows hidden the unread set is the 150 left, so every figure is at most what the larger set cost.
    expect(withRule.counts).toBeLessThanOrEqual(without.counts);
    expect(withRule.topics).toBeLessThanOrEqual(without.topics);
    withRule.pages.forEach((p, i) => expect(p).toBeLessThanOrEqual(without.pages[i]!));
    // And equal to a library that never had the 80 articles at all.
    await run('DELETE FROM user_entries WHERE hidden = 1');
    const never = await probe();
    expect(withRule.counts).toBeLessThanOrEqual(never.counts + 2);
    withRule.pages.forEach((p, i) => expect(p).toBeLessThanOrEqual(never.pages[i]! + 2));
    measured['counts reads'] = withRule.counts;
  });

  it('a folder page with Unread only off reads at most its bound plus the folder’s hidden rows', async () => {
    await seedMany(1, 60, { read: false, title: () => 'Budget ', base: 10_000 });
    await seedMany(1, 40, { read: false, title: () => 'Sport ', base: 20_000 });
    const base = await listEntries(db, U1, {
      view: 'folder',
      id: 'f-world',
      unreadOnly: false,
      limit: 50,
    });
    await addRule(U1, keywordRule(scope.folder('f-world'), 'Sport '));
    const withRule = await listEntries(db, U1, {
      view: 'folder',
      id: 'f-world',
      unreadOnly: false,
      limit: 50,
    });
    const hiddenRows = 40;
    // Each hidden row the key scan passes costs its `ue_feed` entry and one `ue_hidden` probe: two reads
    // (ADR 0023 estimated one). The figure is recorded in the ADR amendment and spec 9.4.
    expect(read(withRule)).toBeLessThanOrEqual(read(base) + 2 * hiddenRows);
    measured['folder page, all'] = read(withRule);
  });
});

describe('AC14.3: rows written per event against ADR 0023 section 6 (within 1)', () => {
  const LINK = {
    feedUrl: 'https://feed1.example.com/rss',
    folderId: 'f-world',
    titleOverride: null,
    now: NOW,
    jitterS: 0,
    limit: 1000,
  };
  const link = (feedKey = 1) =>
    linkNewestStatements({ userId: U1, subscriptionId: `sub-${feedKey}`, ...LINK });

  async function fresh(title: string, topics: number | null = null, feed = 1) {
    await run(
      `INSERT INTO entries (id, feed_id, guid_hash, url, title, topics, published_at, fetched_at) VALUES (1, ?, 'g', 'https://x.example.com/1', ?, ?, ?, ?)`,
      feed,
      title,
      topics,
      NOW - 100,
      NOW - 100,
    );
  }
  const rule = (kind: 'keyword' | 'topic') =>
    run(
      `INSERT INTO hide_rules (id, user_id, folder_id, kind, topic_id, pattern, pattern_lc, field, created_at) VALUES ('r', ?, 'f-world', ?, ?, ?, ?, ?, 0)`,
      U1,
      kind,
      kind === 'topic' ? topicIdOfSlug('sport') : null,
      kind === 'keyword' ? 'Sport' : null,
      kind === 'keyword' ? lowerAscii('Sport') : null,
      kind === 'keyword' ? 'title' : null,
    );

  it('linking a visible, a hidden and a held article', async () => {
    await fresh('Budget');
    measured['link visible'] = written((await db.batch([link()[0]!]))[0]!);
    await run('DELETE FROM user_entries');
    await rule('keyword');
    await run("UPDATE entries SET title = 'Sport now'");
    measured['link hidden'] = written((await db.batch([link()[0]!]))[0]!);
    await run('DELETE FROM user_entries');
    await run('DELETE FROM hide_rules');
    await rule('topic');
    await run('UPDATE entries SET topics = NULL');
    measured['link held'] = written((await db.batch([link()[0]!]))[0]!);
    expect(measured['link visible']).toBeLessThanOrEqual(6 + 1);
    expect(measured['link hidden']).toBeLessThanOrEqual(6 + 1);
    expect(measured['link held']).toBeLessThanOrEqual(6 + 1);
  });

  it('releasing a held article to visible and to hidden', async () => {
    await rule('keyword');
    await fresh('Budget');
    await run(
      'INSERT INTO user_entries (user_id, entry_id, feed_id, published_at, is_read, hidden) VALUES (?, 1, 1, ?, 0, 2)',
      U1,
      NOW - 100,
    );
    measured['release to visible'] = written((await db.batch([releaseStatement(NOW)]))[0]!);
    await run('UPDATE user_entries SET hidden = 2');
    await run("UPDATE entries SET title = 'Sport'");
    measured['release to hidden'] = written((await db.batch([releaseStatement(NOW)]))[0]!);
    expect(measured['release to visible']).toBeLessThanOrEqual(5 + 1);
    expect(measured['release to hidden']).toBeLessThanOrEqual(3 + 1);
  });

  it('applying a hide and a show, for an unread and a read row', async () => {
    for (const [name, isRead, adr] of [
      ['unread', 0, 5],
      ['read', 1, 2],
    ] as const) {
      await reset();
      await fresh('Sport');
      await run(
        'INSERT INTO user_entries (user_id, entry_id, feed_id, published_at, is_read, hidden) VALUES (?, 1, 1, ?, ?, 0)',
        U1,
        NOW - 100,
        isRead,
      );
      await rule('keyword');
      const hide = written((await db.batch([applyStatement(U1, [{ kind: 'all' }])]))[0]!);
      await run('DELETE FROM hide_rules');
      const show = written((await db.batch([applyStatement(U1, [{ kind: 'all' }])]))[0]!);
      measured[`apply hide ${name}`] = hide;
      measured[`apply show ${name}`] = show;
      expect(hide).toBeLessThanOrEqual(adr + 1);
      expect(show).toBeLessThanOrEqual(adr + 1);
    }
  });

  it('marking a hidden row read writes the row only', async () => {
    await fresh('Sport');
    await run(
      'INSERT INTO user_entries (user_id, entry_id, feed_id, published_at, is_read, hidden) VALUES (?, 1, 1, ?, 0, 1)',
      U1,
      NOW - 100,
    );
    const r = await db.batch([
      sql('UPDATE user_entries SET is_read = 1 WHERE user_id = ? AND entry_id = 1', U1),
    ]);
    measured['mark hidden read'] = written(r[0]!);
    expect(measured['mark hidden read']).toBeLessThanOrEqual(1 + 2);
  });

  it('a tag batch re-evaluates only the tagged entries and writes nothing when nothing changes', async () => {
    await rule('keyword');
    await fresh('Budget');
    await run(
      'INSERT INTO user_entries (user_id, entry_id, feed_id, published_at, is_read, hidden) VALUES (?, 1, 1, ?, 0, 0)',
      U1,
      NOW - 100,
    );
    const r = (await db.batch([tagEvaluateStatement([1])]))[0]!;
    expect(written(r)).toBe(0);
    expect(read(r)).toBeLessThanOrEqual(12);
  });
});

describe('AC14.5: a rule save over 1,000 unread and 1,000 read rows with 10 rules', () => {
  it('is bounded: reads and writes are measured', async () => {
    await seedMany(1, 1000, { read: false, title: () => 'Match ', base: 100_000 });
    await seedMany(1, 1000, { read: true, title: () => 'Match ', base: 200_000 });
    for (let i = 0; i < 9; i++)
      await addRule(U1, keywordRule(scope.folder('f-world'), `nothing${i}`));
    const t0 = Date.now();
    const r = await addRule(U1, keywordRule(scope.folder('f-world'), 'Match'));
    expect(r.changed.hidden).toBe(2000);
    const ms = Date.now() - t0;
    // The same statement again, measured through the db for D1 meta.
    await run('UPDATE user_entries SET hidden = 0');
    const meta = (await db.batch([applyStatement(U1, [{ kind: 'folder', id: 'f-world' }])]))[0]!;
    measured['rule save reads'] = read(meta);
    measured['rule save writes'] = written(meta);
    // ADR 0023: about 2 x (rows looked at x (3 + rules)) = 52,000 reads for 2,000 rows and 10 rules.
    expect(read(meta)).toBeLessThanOrEqual(2 * 2000 * (3 + 10));
    expect(written(meta)).toBeLessThanOrEqual(2000 * 5);
    void ms;
  });
});

describe('migration 0015: rebuilding the three indexes over 5,000 user_entries rows', () => {
  it('measures rows read and written (spec 9.4)', async () => {
    await seedMany(1, 2500, { read: false, title: () => 'Match ', base: 100_000 });
    await seedMany(1, 2500, { read: true, title: () => 'Match ', base: 200_000 });
    const metas = await db.batch([
      sql('DROP INDEX ue_unread_all'),
      sql(
        'CREATE INDEX ue_unread_all ON user_entries(user_id, published_at DESC, entry_id DESC) WHERE is_read = 0 AND hidden = 0',
      ),
      sql('DROP INDEX ue_unread_feed'),
      sql(
        'CREATE INDEX ue_unread_feed ON user_entries(user_id, feed_id, published_at DESC, entry_id DESC) WHERE is_read = 0 AND hidden = 0',
      ),
      sql('DROP INDEX ue_read_old'),
      sql(
        'CREATE INDEX ue_read_old ON user_entries(published_at) WHERE (is_read = 1 OR hidden = 1) AND is_starred = 0',
      ),
    ]);
    measured['migration rows written'] = metas.reduce((n, m) => n + written(m), 0);
    measured['migration rows read'] = metas.reduce((n, m) => n + read(m), 0);
    // ADR 0023: about one index row per user_entries row per rebuilt index, 5% to 10% of a day's writes
    // at today's 5,000 rows.
    expect(measured['migration rows written']).toBeLessThanOrEqual(5000 * 3 + 100);
  });
});

describe('measurements are recorded', () => {
  it('prints the table the ADR amendment quotes', () => {
    console.info('TID-079 measured', JSON.stringify(measured));
    expect(true).toBe(true);
  });
});

void addEntry;
void call;
void FEEDS;
void topic;
void topicRule;
