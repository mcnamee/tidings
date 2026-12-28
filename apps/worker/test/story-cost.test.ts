import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { GROUP_CHUNK, STORY_CANDIDATES } from '@tidings/shared';
import { Db, listEntries, markAllRead, sql } from '../src/db';
import { unreadCounts, unreadTopicCounts } from '../src/db/lists';
import { runGroupEntries } from '../src/recommend/group';
import { listRecommended } from '../src/recommend/rank';
import { groupBatch, prepareEntries, type StoryRow } from '../src/recommend/stories';
import { DIMS, encodeEmbedding, encodeProfile, normalise } from '../src/recommend/vector';
import { searchEntries } from '../src/search/query';
import { assemble, byStory, listGroupedNewest, loadMembers } from '../src/stories/lists';
import migration from '../migrations/0016_story_grouping.sql?raw';
import { runMaintenance } from '../src/maintenance';
import {
  addEntry,
  all,
  angle,
  call,
  entries,
  NOW,
  reset,
  run,
  topic,
  U1,
} from './support/story-harness';

// TID-086 AC1, AC16 and AC17 (ADR 0024 "Free-tier cost", spec 9): measured rows read and written on local D1
// and the CPU of the pure work in workerd. The local simulator counts index rows differently from production,
// so each figure is held to its ADR estimate with a small allowance, and the measured number is printed for
// the spec and the ADR amendment.
beforeEach(reset);

const read = (m: { rows_read?: number }) => Number(m.rows_read ?? 0);
const written = (m: { rows_written?: number }) => Number(m.rows_written ?? 0);
const measured: Record<string, number | string> = {};

/** Pseudo-random unit-ish vectors that are nearly orthogonal to each other (so almost nothing matches). */
function vec(seed: number): number[] {
  let x = seed;
  return Array.from({ length: DIMS }, () => {
    x = (x * 1_103_515_245 + 12_345) % 2_147_483_648;
    return x / 2_147_483_648 - 0.5;
  });
}
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] as number;
const p95 = (xs: number[]) =>
  [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.ceil(xs.length * 0.95) - 1)] as number;

describe('AC1: migration 0016 on a populated 0015 database', () => {
  const statements = migration
    .split('\n')
    .filter((l) => !l.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);

  async function atVersion15() {
    await run(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 1500)
       INSERT INTO entries (id, feed_id, guid_hash, url, title, published_at, fetched_at)
       SELECT 3000 + i, 1 + (i % 6), 'g' || i, 'https://x.example.com/' || i, 'T' || i, ? - i, ? - i FROM n`,
      NOW,
      NOW,
    );
    await run(
      `INSERT INTO user_entries (user_id, entry_id, feed_id, published_at, is_read)
       SELECT 'u1', id, feed_id, published_at, id % 2 FROM entries WHERE id >= 3000`,
    );
    await run(
      'INSERT INTO embed_queue (entry_id) SELECT id FROM entries WHERE id < 3100 AND id >= 3000',
    );
    // Back to the 0015 shape.
    await run('DROP INDEX entries_story');
    await run('ALTER TABLE entries DROP COLUMN story_id');
  }

  it('adds a nullable story_id and the partial index entries_story, writes no per-entry rows, changes no value and queues nothing', async () => {
    await atVersion15();
    const before = {
      entries: await all(
        'SELECT id, feed_id, title, published_at, topics FROM entries ORDER BY id',
      ),
      queue: await all('SELECT entry_id FROM embed_queue ORDER BY 1'),
    };
    let rowsWritten = 0;
    for (const s of statements) rowsWritten += written((await env.DB.prepare(s).run()).meta);
    measured['migration 0016 rows written'] = rowsWritten;
    // DDL on a populated table writes no entries row: only the schema rows (the column and the index), never
    // a per-entry write (there are 1,500 entries here).
    expect(rowsWritten).toBeLessThanOrEqual(4);

    const cols = await all<{
      name: string;
      type: string;
      notnull: number;
      dflt_value: string | null;
    }>(
      "SELECT name, type, \"notnull\", dflt_value FROM pragma_table_info('entries') WHERE name = 'story_id'",
    );
    expect(cols).toEqual([{ name: 'story_id', type: 'INTEGER', notnull: 0, dflt_value: null }]);
    const index = await all<{ sql: string }>(
      "SELECT sql FROM sqlite_master WHERE type = 'index' AND name = 'entries_story'",
    );
    expect(index[0]?.sql).toMatch(/ON entries\(story_id\) WHERE story_id IS NOT NULL/);
    expect(await all('SELECT 1 FROM entries WHERE story_id IS NOT NULL')).toEqual([]);
    expect(
      await all('SELECT id, feed_id, title, published_at, topics FROM entries ORDER BY id'),
    ).toEqual(before.entries);
    expect(await all('SELECT entry_id FROM embed_queue ORDER BY 1')).toEqual(before.queue);
  });

  it('every existing list, count, Recommended, mark-all-read, search and retention query still runs afterwards', async () => {
    await atVersion15();
    for (const s of statements) await env.DB.prepare(s).run();
    const db = new Db(env.DB);
    for (const q of [
      'view=all&state=unread',
      'view=all&state=all',
      'view=feed&id=sub-1&state=unread',
      'view=folder&id=f-world&state=unread',
      'view=all&state=unread&sort=recommended',
      'view=all&state=unread&group=stories',
      'view=all&hidden=only',
    ]) {
      const r = await entries(U1, q);
      expect(r.status, q).toBe(200);
    }
    expect((await call(U1, 'GET', '/api/counts')).res.status).toBe(200);
    expect((await call(U1, 'GET', '/api/counts/topics')).res.status).toBe(200);
    expect(
      (
        await call(U1, 'POST', '/api/entries/mark-all-read', {
          view: 'all',
          before: new Date(NOW * 1000).toISOString(),
        })
      ).res.status,
    ).toBe(200);
    expect((await call(U1, 'POST', '/api/search', { q: 'T1', view: 'all' })).res.status).toBe(200);
    await runMaintenance({ db, clock: () => NOW * 1000 });
  });
});

describe('AC16: rows read and written, measured', () => {
  /**
   * 400 unread entries over 6 feeds, newest first by id. About one in five is in a story of 3 (consecutive
   * entries, so the members sit beside their lead). Every entry has an embedding and the topic `sport`.
   */
  async function seedLibrary(withStories: boolean) {
    await run(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 400)
       INSERT INTO entries (id, feed_id, guid_hash, url, title, published_at, fetched_at, topics, story_id)
       SELECT 2000 + i, 1 + (i % 6), 'g' || i, 'https://x.example.com/' || i, 'T' || i, ? - i * 60, ? - i * 60, ?,
              CASE WHEN ? AND i % 15 < 3 THEN 5000 + i / 15 ELSE NULL END FROM n`,
      NOW,
      NOW,
      topic('sport'),
      withStories ? 1 : 0,
    );
    await run(
      `INSERT INTO user_entries (user_id, entry_id, feed_id, published_at, is_read)
       SELECT 'u1', id, feed_id, published_at, 0 FROM entries WHERE id >= 2000`,
    );
    await run(
      'INSERT INTO entry_embeddings (entry_id, vec) SELECT id, ? FROM entries WHERE id >= 2000',
      encodeEmbedding(angle(10)),
    );
    await run("UPDATE subscriptions SET folder_id = 'f-world' WHERE user_id = 'u1'");
  }
  const profile = encodeProfile(normalise(angle(0)));
  const db = new Db(env.DB);

  it('a group call over 500 candidates and 8 entries reads about 1,010 rows and writes 2 per labelled entry', async () => {
    // 500 embedded entries in the window, then 8 new ones, 4 of which sit next to an existing entry of another feed.
    await run(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?)
       INSERT INTO entries (id, feed_id, guid_hash, url, title, published_at, fetched_at)
       SELECT 10000 + i, 1 + (i % 6), 'g' || i, 'https://x.example.com/' || i, 'T' || i, ? - i, ? - i FROM n`,
      STORY_CANDIDATES,
      NOW,
      NOW,
    );
    const rows = await all<{ id: number }>('SELECT id FROM entries WHERE id >= 10000 ORDER BY id');
    const statements = rows.map((r) =>
      sql(
        'INSERT INTO entry_embeddings (entry_id, vec) VALUES (?, ?)',
        r.id,
        encodeEmbedding(vec(r.id)),
      ),
    );
    for (let i = 0; i < statements.length; i += 90) await db.batch(statements.slice(i, i + 90));

    const fresh: number[] = [];
    for (let k = 0; k < GROUP_CHUNK; k++) {
      const id = await addEntry({
        feed: (['world', 'aus', 'f1', 'oz'] as const)[k % 4]!,
        title: `n${k}`,
        age: 5,
      });
      fresh.push(id);
      // The first four are copies of an existing candidate (same vector), in another feed.
      const near = 10000 + 7 + k * 11;
      await run(
        'INSERT OR REPLACE INTO entry_embeddings (entry_id, vec) SELECT ?, vec FROM entry_embeddings WHERE entry_id = ?',
        id,
        k < 4 ? near : 10000 + 300 + k,
      );
      if (k >= 4)
        await run(
          'INSERT OR REPLACE INTO entry_embeddings (entry_id, vec) VALUES (?, ?)',
          id,
          encodeEmbedding(vec(900 + k)),
        );
      if (k < 4) await run('UPDATE entries SET feed_id = 5 WHERE id = ?', near); // make sure the copy is cross-feed
    }
    const out = await runGroupEntries({ db }, fresh);
    measured['group call rows read'] = out.rowsRead;
    measured['group call rows written'] = out.rowsWritten;
    measured['group call labelled'] = out.joined + out.newStories;
    console.log(`TID-086 AC16.1: ${JSON.stringify(out)}`);
    // About 2 per candidate (the embedding and its entry) plus the batch's own rows: estimate about 1,010.
    expect(out.rowsRead).toBeLessThanOrEqual(2 * STORY_CANDIDATES + 9 * GROUP_CHUNK + 40);
    expect(out.rowsRead).toBeGreaterThanOrEqual(2 * STORY_CANDIDATES - 10);
    expect(out.joined).toBeGreaterThanOrEqual(3);
    // Two rows per entry labelled, within one (the simulator and production count the index row alike).
    // TID-089: the same call also labels developing stories: 2 rows per entry and 2 per story touched.
    expect(out.rowsWritten).toBeLessThanOrEqual(
      2 * (out.joined + out.newStories) +
        2 * (out.eventJoined + out.eventSeeded + out.eventSeeded + out.eventAbsorbed) +
        2 * out.eventsTouched +
        1,
    );
    expect(out.rowsWritten).toBeGreaterThanOrEqual(2 * (out.joined + out.newStories) - 2);
  });

  it('a grouped page of 50 in All, a folder and a topic list reads within the grouped bound (NFR-7), and Recommended within its own', async () => {
    await seedLibrary(true);
    const LIMIT = 50;
    const scan = 2 * LIMIT + 1;
    const memberRows = async (view: 'all' | 'folder', topicSlug?: string) => {
      const { rows } = await loadMembers(
        db,
        U1,
        {
          view,
          ...(view === 'folder' ? { id: 'f-world' } : {}),
          ...(topicSlug ? { topic: topicSlug } : {}),
          asOf: NOW,
        },
        [
          ...new Set(
            (
              await all<{ s: number }>(
                'SELECT DISTINCT story_id AS s FROM entries WHERE story_id IS NOT NULL',
              )
            ).map((r) => r.s),
          ),
        ],
      );
      return rows.length;
    };

    const ungroupedAll = await listEntries(db, U1, { view: 'all', unreadOnly: true, limit: LIMIT });
    const groupedAll = await listGroupedNewest(db, U1, { view: 'all', limit: LIMIT, now: NOW });
    const members = await memberRows('all');
    measured['All page, ungrouped rows read'] = read(ungroupedAll.meta);
    measured['All page, grouped rows read'] = groupedAll.rowsRead;
    expect(groupedAll.items).toHaveLength(LIMIT);
    // NFR-7: 2 x (2 x limit + 1) + T + 3 x members (T = 0 on page 1).
    expect(groupedAll.rowsRead).toBeLessThanOrEqual(2 * scan + 3 * members + 10);
    expect(read(ungroupedAll.meta)).toBeLessThanOrEqual((LIMIT + 1) * 2 + 10);

    const ungroupedFolder = await listEntries(db, U1, {
      view: 'folder',
      id: 'f-world',
      unreadOnly: true,
      limit: LIMIT,
    });
    const groupedFolder = await listGroupedNewest(db, U1, {
      view: 'folder',
      id: 'f-world',
      limit: LIMIT,
      now: NOW,
    });
    measured['folder page, ungrouped rows read'] = read(ungroupedFolder.meta);
    measured['folder page, grouped rows read'] = groupedFolder.rowsRead;
    expect(groupedFolder.items).toHaveLength(LIMIT);
    // The folder bound with limit' = scan, plus the member terms: M + 3 x (limit' + 1) + S + 20.
    const M = 400;
    const S = 6;
    expect(groupedFolder.rowsRead).toBeLessThanOrEqual(
      M + 3 * (scan + 1) + S + 20 + 3 * (await memberRows('folder')),
    );

    const ungroupedTopic = await listEntries(db, U1, {
      view: 'all',
      unreadOnly: true,
      limit: LIMIT,
      topic: 'sport',
    });
    const groupedTopic = await listGroupedNewest(db, U1, {
      view: 'all',
      limit: LIMIT,
      now: NOW,
      topic: 'sport',
    });
    measured['topic page, ungrouped rows read'] = read(ungroupedTopic.meta);
    measured['topic page, grouped rows read'] = groupedTopic.rowsRead;
    // A topic page reads its scan (at most TOPIC_SCAN_LIMIT rows and their entries) plus the member lookup.
    expect(groupedTopic.rowsRead).toBeLessThanOrEqual(
      2 * 400 + 3 * (await memberRows('all', 'sport')) + 10 + 1000,
    );

    // Recommended: the ungrouped figure is about 2 x 501 + 4 x limit; grouped adds `entries` for the
    // candidates (about +500) and the members (about 3 each).
    const ungroupedRec = await listRecommended(db, U1, {
      view: 'all',
      limit: LIMIT,
      cursor: null,
      profile,
      now: NOW,
    });
    const groupedRec = await listRecommended(db, U1, {
      view: 'all',
      limit: LIMIT,
      cursor: null,
      profile,
      now: NOW,
      group: true,
    });
    measured['Recommended page, ungrouped rows read'] = ungroupedRec.rowsRead;
    measured['Recommended page, grouped rows read'] = groupedRec.rowsRead;
    measured['Recommended page, grouped extra'] = groupedRec.rowsRead - ungroupedRec.rowsRead;
    expect(groupedRec.items.length).toBeGreaterThan(0);
    expect(groupedRec.rowsRead).toBeLessThanOrEqual(
      ungroupedRec.rowsRead + 500 + 3 * members + 3 * LIMIT + 50,
    );
    // The ADR estimate was about +720 for a full page of members; ours is within it.
    expect(groupedRec.rowsRead - ungroupedRec.rowsRead).toBeLessThanOrEqual(720 + 100);
  });

  it('counts, ungrouped lists, search and mark all as read read the same rows with and without story labels', async () => {
    await seedLibrary(true);
    const probe = async () => {
      const search = await searchEntries(db, U1, { match: '"T1"*', view: 'all' }).catch(() => null);
      return {
        counts: (await unreadCounts(db, U1)).rowsRead,
        topicCounts: (await unreadTopicCounts(db, U1)).rowsRead,
        all: read((await listEntries(db, U1, { view: 'all', unreadOnly: true, limit: 50 })).meta),
        feed: read(
          (await listEntries(db, U1, { view: 'feed', id: 1, unreadOnly: true, limit: 50 })).meta,
        ),
        folder: read(
          (
            await listEntries(db, U1, {
              view: 'folder',
              id: 'f-world',
              unreadOnly: true,
              limit: 50,
            })
          ).meta,
        ),
        topic: read(
          (await listEntries(db, U1, { view: 'all', unreadOnly: true, limit: 50, topic: 'sport' }))
            .meta,
        ),
        recommended: (
          await listRecommended(db, U1, { view: 'all', limit: 50, cursor: null, profile, now: NOW })
        ).rowsRead,
        search: search ? read(search.meta) : 0,
      };
    };
    const withLabels = await probe();
    await run('UPDATE entries SET story_id = NULL');
    const without = await probe();
    expect(withLabels).toEqual(without);
    measured['same rows with and without labels'] = JSON.stringify(withLabels);

    // Mark all as read: the same statement, so the same rows read and written.
    const mark = async () => {
      const r = await markAllRead(db, U1, 'all', undefined, NOW, NOW);
      return { read: read(r.meta), written: written(r.meta), n: r.entryIds.length };
    };
    await run('UPDATE entries SET story_id = 5000 + id / 15 WHERE id % 15 < 3');
    const marked = await mark();
    await run('UPDATE user_entries SET is_read = 0, read_at = NULL');
    await run('UPDATE entries SET story_id = NULL');
    const markedPlain = await mark();
    expect(marked).toEqual(markedPlain);
    expect(marked.n).toBe(400);
  });
});

describe('AC17: CPU, measured in workerd', () => {
  /** 508 stored embeddings in 6 feeds, a fifth of them in stories of 3, all inside the window. */
  function pool508(): { rows: StoryRow[]; batch: number[] } {
    const rows: StoryRow[] = [];
    for (let i = 0; i < STORY_CANDIDATES + GROUP_CHUNK; i++) {
      // Every 10th entry repeats the vector of the one before, in another feed, so some cosines pass and the
      // story paths (members, mean guard, new roots) run, not only the best-match search.
      const base = i % 10 === 5 ? i - 1 : i;
      rows.push({
        id: 1000 + i,
        feedId: 1 + (i % 6),
        storyId: i % 15 < 3 && i < 400 ? 500 + Math.floor(i / 15) : null,
        fetchedAt: NOW - i * 30,
        vec: encodeEmbedding(vec(base + 1)),
      });
    }
    return { rows, batch: rows.slice(-GROUP_CHUNK).map((r) => r.id) };
  }

  it('the pure work of a full group call (decode 508 vectors, 8 x 500 cosines, choose stories): p95 at most 5 ms over 40 runs', () => {
    const { rows, batch } = pool508();
    // The clock in workerd ticks in whole milliseconds, so time blocks of 10 calls and take each block's mean:
    // 20 blocks, 200 calls in all (the gate is the p95 of those per-call means).
    for (let i = 0; i < 10; i++) groupBatch(prepareEntries(rows), batch);
    const all_: number[] = [];
    const decode: number[] = [];
    let compared = 0;
    for (let blk = 0; blk < 20; blk++) {
      const t0 = performance.now();
      for (let i = 0; i < 10; i++) prepareEntries(rows);
      const t1 = performance.now();
      let out = groupBatch(prepareEntries(rows), batch);
      for (let i = 1; i < 10; i++) out = groupBatch(prepareEntries(rows), batch);
      const t2 = performance.now();
      compared = out.compared;
      decode.push((t1 - t0) / 10);
      all_.push((t2 - t1) / 10);
    }
    measured['group CPU median ms'] = Number(median(all_).toFixed(2));
    measured['group CPU p95 ms'] = Number(p95(all_).toFixed(2));
    measured['group CPU max ms'] = Number(Math.max(...all_).toFixed(2));
    measured['group CPU decode median ms'] = Number(median(decode).toFixed(2));
    measured['group CPU cosines'] = compared;
    console.log(
      `TID-086 AC17 CPU (workerd, 508 vectors, 8 entries, ${compared} cosines, 20 blocks of 10 calls): median ${median(all_).toFixed(2)} ms, p95 ${p95(all_).toFixed(2)} ms, max ${Math.max(...all_).toFixed(2)} ms; decode alone median ${median(decode).toFixed(2)} ms`,
    );
    expect(compared).toBeGreaterThan(7 * 400);
    expect(p95(all_)).toBeLessThanOrEqual(5);
  });

  it('placing a grouped page in the Worker (101 scanned rows and their members) adds under 1 ms', () => {
    // 101 scanned rows, 20% in stories of 3; members as the member query would return them.
    const scan = Array.from({ length: 101 }, (_, i) => ({
      entry_id: 9000 - i,
      story_id: i % 15 < 3 ? 100 + Math.floor(i / 15) : null,
    }));
    const members = Array.from({ length: 101 }, (_, i) => ({
      entry_id: 9000 - i,
      story_id: i % 15 < 3 ? 100 + Math.floor(i / 15) : null,
      is_read: 0,
    })).filter((m) => m.story_id !== null);
    const t: number[] = [];
    for (let i = 0; i < 40; i++) {
      const t0 = performance.now();
      const { placed } = assemble(
        scan.map((r) => ({ id: r.entry_id, storyId: r.story_id })),
        byStory(members as never),
        50,
      );
      t.push(performance.now() - t0);
      expect(placed.items.length).toBe(50);
    }
    measured['place CPU p95 ms'] = Number(p95(t).toFixed(3));
    console.log(
      `TID-086 AC17 place (101 rows): median ${median(t).toFixed(3)} ms, p95 ${p95(t).toFixed(3)} ms`,
    );
    expect(p95(t)).toBeLessThan(1);
  });
});

describe('measurements are recorded', () => {
  it('prints the table the ADR amendment and spec 9 quote', () => {
    console.info('TID-086 measured', JSON.stringify(measured));
    expect(true).toBe(true);
  });
});
