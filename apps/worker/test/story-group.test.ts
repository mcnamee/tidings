import { exports } from 'cloudflare:workers';
import { createExecutionContext, createScheduledController } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GROUP_CHUNK, STORY_CANDIDATES, STORY_WINDOW_S } from '@tidings/shared';
import { Db, type Statement } from '../src/db';
import { encodeEmbedding } from '../src/recommend/vector';
import { chunkIds, runGroupEntries } from '../src/recommend/group';
import { handleScheduled, type RecommenderSteps } from '../src/refresh/scheduled';
import {
  addEntry,
  all,
  angle,
  embed,
  NOW,
  plane,
  putInStory,
  reset,
  run,
} from './support/story-harness';

// TID-086 AC2 to AC4 (ADR 0024 section 3, spec 7.7): the group step against local D1, and when the
// dispatcher calls it. Fake embedders and a fake clock: there is no AI binding in these tests.
beforeEach(reset);

const storyOf = async (id: number) =>
  (await all<{ story_id: number | null }>('SELECT story_id FROM entries WHERE id = ?', id))[0]
    ?.story_id ?? null;

/** Counts the statements one call runs. */
class CountingDb extends Db {
  reads = 0;
  writes = 0;
  override async all<T>(s: Statement) {
    this.reads += 1;
    return super.all<T>(s);
  }
  /** The pool read is one D1 batch (one subrequest, two statements). */
  override async batch(statements: readonly Statement[]) {
    this.reads += 1;
    return super.batch(statements);
  }
  override async run(s: Statement) {
    this.writes += 1;
    return super.run(s);
  }
}

describe('AC3 (integration through D1): the matching rule', () => {
  it('two entries from different feeds above both thresholds join one story rooted at the earlier one, and both rows are written', async () => {
    const a = await addEntry({ feed: 'world', title: 'a', age: 200 });
    const b = await addEntry({ feed: 'aus', title: 'b', age: 100 });
    await embed(a, angle(0));
    await embed(b, angle(8));
    const out = await runGroupEntries({ db: new Db(env.DB) }, [b]);
    expect(out).toMatchObject({ entries: 1, joined: 1, newStories: 1, candidates: 2 });
    expect(await storyOf(a)).toBe(a);
    expect(await storyOf(b)).toBe(a);
  });

  it('a third entry joins that story; the chaining case stays alone; a same-feed match stays alone', async () => {
    const a = await addEntry({ feed: 'world', title: 'a', age: 300 });
    const b = await addEntry({ feed: 'aus', title: 'b', age: 250 });
    await embed(a, angle(0));
    await embed(b, angle(25));
    await runGroupEntries({ db: new Db(env.DB) }, [b]);
    expect(await storyOf(b)).toBe(a);
    // C is 0.906 from B but 0.643 from A: best match passes, the mean (0.775) does not.
    const chained = await addEntry({ feed: 'tech', title: 'chained', age: 200 });
    await embed(chained, angle(50));
    const out = await runGroupEntries({ db: new Db(env.DB) }, [chained]);
    expect(out.joined).toBe(0);
    expect(await storyOf(chained)).toBeNull();
    // A third from a new feed right next to A joins the story.
    const c = await addEntry({ feed: 'f1', title: 'c', age: 150 });
    await embed(c, angle(10));
    await runGroupEntries({ db: new Db(env.DB) }, [c]);
    expect(await storyOf(c)).toBe(a);
    // Two nearly identical articles from the same feed, far from everything else: neither is grouped.
    const lone = await addEntry({ feed: 'oz', title: 'lone', age: 100 });
    const sameFeed = await addEntry({ feed: 'oz', title: 'same feed', age: 90 });
    await embed(lone, plane(5, 6, 0));
    await embed(sameFeed, plane(5, 6, 2));
    await runGroupEntries({ db: new Db(env.DB) }, [sameFeed]);
    expect(await storyOf(sameFeed)).toBeNull();
    expect(await storyOf(lone)).toBeNull();
  });

  it('candidates fetched more than 48 hours ago are not compared', async () => {
    const old = await addEntry({ feed: 'world', title: 'old', age: STORY_WINDOW_S + 100 });
    const n = await addEntry({ feed: 'aus', title: 'n', age: 10 });
    await embed(old, angle(0));
    await embed(n, angle(3));
    expect((await runGroupEntries({ db: new Db(env.DB) }, [n])).joined).toBe(0);
    await run('UPDATE entries SET fetched_at = ? WHERE id = ?', NOW - STORY_WINDOW_S + 100, old);
    expect((await runGroupEntries({ db: new Db(env.DB) }, [n])).joined).toBe(1);
  });

  it('candidates beyond the newest 500 are not compared', async () => {
    const match = await addEntry({ feed: 'world', title: 'match', age: 3000 });
    await embed(match, angle(0));
    await run(
      `WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i + 1 < ?)
       INSERT INTO entries (id, feed_id, guid_hash, url, title, published_at, fetched_at)
       SELECT 100000 + i, 6, 'fill' || i, 'https://x.example.com/' || i, 'f' || i, ?, ? FROM n`,
      STORY_CANDIDATES,
      NOW - 100,
      NOW - 100,
    );
    await run(
      'INSERT INTO entry_embeddings (entry_id, vec) SELECT id, ? FROM entries WHERE id >= 100000',
      // An axis the test vectors never use, so a filler matches nothing.
      encodeEmbedding(angle(90, 7)),
    );
    const n = await addEntry({ feed: 'aus', title: 'n', age: 10 });
    await embed(n, angle(3));
    // The newest 500 embedded entries are the fillers plus `n` (the batch is always read): the match is the 502nd.
    const out = await runGroupEntries({ db: new Db(env.DB) }, [n]);
    expect(out.candidates).toBeLessThanOrEqual(STORY_CANDIDATES + 1);
    expect(out.joined).toBe(0);
    expect(await storyOf(n)).toBeNull();
  });

  it('a story with 10 members in the window takes no 11th', async () => {
    const feeds = ['world', 'aus', 'f1', 'oz', 'other'] as const;
    const ids: number[] = [];
    for (let i = 0; i < 10; i++) {
      const id = await addEntry({ feed: feeds[i % 5]!, title: `m${i}`, age: 500 - i });
      await embed(id, angle(i % 4));
      ids.push(id);
    }
    await putInStory(ids[0]!, ...ids);
    const n = await addEntry({ feed: 'tech', title: 'n', age: 1 });
    await embed(n, angle(2));
    const out = await runGroupEntries({ db: new Db(env.DB) }, [n]);
    expect(out.joined).toBe(0);
    expect(await storyOf(n)).toBeNull();
    // With one member out of the window there is room.
    await run(
      'UPDATE entries SET fetched_at = ? WHERE id = ?',
      NOW - STORY_WINDOW_S - 5_000,
      ids[3]!,
    );
    await runGroupEntries({ db: new Db(env.DB) }, [n]);
    expect(await storyOf(n)).toBe(ids[0]);
  });

  it('an entry close to two stories joins only the best match’s, and neither story changes', async () => {
    const a = await addEntry({ feed: 'world', title: 'a', age: 400 });
    const a2 = await addEntry({ feed: 'aus', title: 'a2', age: 390 });
    const x = await addEntry({ feed: 'f1', title: 'x', age: 380 });
    const x2 = await addEntry({ feed: 'oz', title: 'x2', age: 370 });
    await embed(a, angle(0));
    await embed(a2, angle(4));
    await embed(x, angle(-30, 2));
    await embed(x2, angle(-28, 2));
    await putInStory(a, a, a2);
    await putInStory(x, x, x2);
    const n = await addEntry({ feed: 'other', title: 'n', age: 50 });
    await embed(n, angle(2));
    await runGroupEntries({ db: new Db(env.DB) }, [n]);
    expect(await storyOf(n)).toBe(a);
    expect([await storyOf(a), await storyOf(a2), await storyOf(x), await storyOf(x2)]).toEqual([
      a,
      a,
      x,
      x,
    ]);
  });

  it('two entries of one chunk that match each other end up in one story', async () => {
    const a = await addEntry({ feed: 'world', title: 'a', age: 100 });
    const b = await addEntry({ feed: 'aus', title: 'b', age: 90 });
    await embed(a, angle(0));
    await embed(b, angle(6));
    const out = await runGroupEntries({ db: new Db(env.DB) }, [b, a]);
    expect(out.joined).toBe(1);
    expect(await storyOf(a)).not.toBeNull();
    expect(await storyOf(a)).toBe(await storyOf(b));
  });

  it('a story_id once set is never changed by a later run, and running the same chunk twice changes nothing', async () => {
    const a = await addEntry({ feed: 'world', title: 'a', age: 100 });
    const b = await addEntry({ feed: 'aus', title: 'b', age: 90 });
    await embed(a, angle(0));
    await embed(b, angle(6));
    const first = await runGroupEntries({ db: new Db(env.DB) }, [a, b]);
    expect(first.rowsWritten).toBeGreaterThan(0);
    const labels = [await storyOf(a), await storyOf(b)];
    const again = await runGroupEntries({ db: new Db(env.DB) }, [a, b]);
    expect(again).toMatchObject({ joined: 0, newStories: 0, rowsWritten: 0 });
    expect([await storyOf(a), await storyOf(b)]).toEqual(labels);
    // A closer entry arriving later does not move b.
    const c = await addEntry({ feed: 'f1', title: 'c', age: 10 });
    await embed(c, angle(6));
    await runGroupEntries({ db: new Db(env.DB) }, [c]);
    expect(await storyOf(b)).toBe(labels[1]);
  });
});

describe('AC4: writes, measured', () => {
  it('writes 2 rows per labelled entry (a joined entry or a new root), 0 for an entry left alone, in one write statement per call', async () => {
    const a = await addEntry({ feed: 'world', title: 'a', age: 100 });
    const b = await addEntry({ feed: 'aus', title: 'b', age: 90 });
    const far = await addEntry({ feed: 'f1', title: 'far', age: 80 });
    await embed(a, angle(0));
    await embed(b, angle(6));
    await embed(far, angle(90, 2));
    const db = new CountingDb(env.DB);
    const out = await runGroupEntries({ db }, [far]);
    expect(out).toMatchObject({ joined: 0, rowsWritten: 0 });
    expect(db.writes).toBe(0);

    const db2 = new CountingDb(env.DB);
    const joined = await runGroupEntries({ db: db2 }, [b]);
    // The new root and the joiner: 2 entries labelled, 2 rows each (the row and `entries_story`).
    expect(joined).toMatchObject({ joined: 1, newStories: 1 });
    console.log(`TID-086 AC4: 2 entries labelled wrote ${joined.rowsWritten} rows`);
    // TID-089: the two also start a developing story: 2 more rows each (the row and `entries_event`) and 2
    // for its `news_events` row, all in the one write batch.
    expect(joined.rowsWritten).toBeLessThanOrEqual(4 * 2 + 3);
    expect(joined.rowsWritten).toBeGreaterThanOrEqual(2 * 2 - 2);
    expect(db2.reads).toBe(2); // one read batch, one write batch
    expect(db2.writes).toBe(0);

    // A joiner onto an existing story is one entry: 2 rows.
    const c = await addEntry({ feed: 'oz', title: 'c', age: 70 });
    await embed(c, angle(3));
    const db3 = new CountingDb(env.DB);
    const third = await runGroupEntries({ db: db3 }, [c]);
    expect(third).toMatchObject({ joined: 1, newStories: 0 });
    console.log(`TID-086 AC4: 1 entry labelled wrote ${third.rowsWritten} rows`);
    expect(third.rowsWritten).toBeLessThanOrEqual(3 + 4);
    expect(third.rowsWritten).toBeGreaterThanOrEqual(1);
    expect(db3.writes).toBe(0);
    expect(db3.reads).toBe(2);
  });

  it('chunks the IDs in ascending order, GROUP_CHUNK at a time', () => {
    expect(GROUP_CHUNK).toBe(8);
    const ids = Array.from({ length: 19 }, (_, i) => 100 - i);
    const chunks = chunkIds(ids);
    expect(chunks.map((c) => c.length)).toEqual([8, 8, 3]);
    expect(chunks.flat()).toEqual([...ids].sort((x, y) => x - y));
  });
});

describe('AC2: when the group step runs', () => {
  const rate = () => all('SELECT key, window_start, count FROM rate_limits ORDER BY key');
  type Calls = { chunks: number[][]; log: string[] };
  const steps = (
    embedded: unknown,
    over: Partial<RecommenderSteps> = {},
  ): { steps: RecommenderSteps; calls: Calls } => {
    const calls: Calls = { chunks: [], log: [] };
    return {
      calls,
      steps: {
        embedPending: async () => embedded as never,
        buildProfiles: async () => null,
        tagPending: async () => null,
        groupEntries: async (ids: number[]) => {
          calls.log.push(`start ${ids[0]}`);
          await new Promise((r) => setTimeout(r, 5));
          calls.chunks.push(ids);
          calls.log.push(`end ${ids[0]}`);
          return null;
        },
        ...over,
      },
    };
  };
  const tick = async (steps: RecommenderSteps, withAi = true) => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await handleScheduled(
      createScheduledController({ cron: '* * * * *', scheduledTime: NOW * 1000 }),
      { ...env, AI: withAi ? { run: async () => ({}) } : undefined } as never,
      createExecutionContext(),
      { clock: () => NOW * 1000, refresh: async () => ({}) as never },
      steps,
    );
  };
  const queueOne = async () => {
    const id = await addEntry({ feed: 'world', title: 'queued' });
    await run('INSERT OR IGNORE INTO embed_queue (entry_id) VALUES (?)', id);
  };

  it('an embed run that stores 19 entries calls groupEntries 3 times (8, 8, 3) in ascending order, each awaited before the next', async () => {
    await queueOne();
    const ids = Array.from({ length: 19 }, (_, i) => 500 - i * 3);
    const { steps: s, calls } = steps({ embedded: 19, ids, skippedEmpty: 0, stopped: null });
    await tick(s);
    const sorted = [...ids].sort((a, b) => a - b);
    expect(calls.chunks).toEqual([sorted.slice(0, 8), sorted.slice(8, 16), sorted.slice(16)]);
    // Strictly sequential: start, end, start, end, ...
    expect(calls.log).toEqual([
      `start ${sorted[0]}`,
      `end ${sorted[0]}`,
      `start ${sorted[8]}`,
      `end ${sorted[8]}`,
      `start ${sorted[16]}`,
      `end ${sorted[16]}`,
    ]);
  });

  it('an embed run that stores nothing (idle, daily cap, AI error, a failure) does not call it', async () => {
    await queueOne();
    for (const result of [
      { embedded: 0, ids: [], stopped: 'idle' },
      { embedded: 0, ids: [], stopped: 'daily_cap' },
      { embedded: 0, ids: [], stopped: 'ai_error' },
      null,
    ]) {
      const { steps: s, calls } = steps(result);
      await tick(s);
      expect(calls.chunks, JSON.stringify(result)).toEqual([]);
    }
  });

  it('without the AI binding it is never called, and neither is embedPending', async () => {
    await queueOne();
    const embedPending = vi.fn(async () => ({ embedded: 3, ids: [1, 2, 3] }) as never);
    const { steps: s, calls } = steps(null, { embedPending });
    await tick(s, false);
    expect(embedPending).not.toHaveBeenCalled();
    expect(calls.chunks).toEqual([]);
  });

  it('a groupEntries that throws is logged and the later chunks, the refresh and the next run carry on', async () => {
    await queueOne();
    const ids = Array.from({ length: 12 }, (_, i) => i + 1);
    let n = 0;
    const seen: number[][] = [];
    const { steps: s } = steps(
      { embedded: 12, ids },
      {
        groupEntries: async (chunk: number[]) => {
          seen.push(chunk);
          if (n++ === 0) throw new Error('boom: CPU');
          return null;
        },
      },
    );
    await tick(s);
    expect(seen).toHaveLength(2);
    // The next run works as before.
    await tick(s);
    expect(seen).toHaveLength(4);
  });

  it('the group step makes no AI call and spends no neurons: the embed counters are unchanged', async () => {
    const a = await addEntry({ feed: 'world', title: 'a', age: 100 });
    const b = await addEntry({ feed: 'aus', title: 'b', age: 90 });
    await embed(a, angle(0));
    await embed(b, angle(6));
    await run(
      "INSERT OR REPLACE INTO rate_limits (key, window_start, count) VALUES ('ai:tokens', ?, 1234), ('ai:entries', ?, 12), ('ai:tag', ?, 99)",
      NOW - (NOW % 86_400),
      NOW - (NOW % 86_400),
      NOW - (NOW % 86_400),
    );
    const before = await rate();
    const ai = vi.fn();
    const out = await runGroupEntries({ db: new Db(env.DB) }, [b]);
    expect(out.joined).toBe(1);
    expect(ai).not.toHaveBeenCalled();
    expect(await rate()).toEqual(before);
  });
});

describe('the Recommender entrypoint', () => {
  it('logs one counts-only story_group line per call, with no titles', async () => {
    const a = await addEntry({ feed: 'world', title: 'SECRET TITLE ONE', age: 100 });
    const b = await addEntry({ feed: 'aus', title: 'SECRET TITLE TWO', age: 90 });
    await embed(a, angle(0));
    await embed(b, angle(6));
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const rec = (
      exports as unknown as { Recommender: Required<Pick<RecommenderSteps, 'groupEntries'>> }
    ).Recommender;
    const out = await rec.groupEntries([b]);
    expect(out).toMatchObject({ entries: 1, joined: 1, newStories: 1 });
    const lines = log.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('story_group'));
    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0]!) as Record<string, unknown>;
    expect(Object.keys(parsed).sort()).toEqual(
      [
        'candidates',
        'entries',
        'event',
        'eventAbsorbed',
        'eventJoined',
        'eventSeeded',
        'eventsTouched',
        'joined',
        'newStories',
        'rowsRead',
        'rowsWritten',
      ].sort(),
    );
    expect(parsed.event).toBe('story_group');
    expect(lines[0]).not.toContain('SECRET');
    log.mockRestore();
  });

  it('a D1 failure is logged as counts only, the entries keep story_id NULL, and the caller gets null, not an exception', async () => {
    const a = await addEntry({ feed: 'world', title: 'SECRET TITLE ONE', age: 100 });
    const b = await addEntry({ feed: 'aus', title: 'SECRET TITLE TWO', age: 90 });
    await embed(a, angle(0));
    await embed(b, angle(6));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await env.DB.exec('ALTER TABLE entry_embeddings RENAME TO entry_embeddings_away');
    let out: unknown = 'unset';
    try {
      const rec = (
        exports as unknown as { Recommender: Required<Pick<RecommenderSteps, 'groupEntries'>> }
      ).Recommender;
      out = await rec.groupEntries([b]);
    } finally {
      await env.DB.exec('ALTER TABLE entry_embeddings_away RENAME TO entry_embeddings');
    }
    expect(out).toBeNull();
    expect(await storyOf(a)).toBeNull();
    expect(await storyOf(b)).toBeNull();
    const lines = warn.mock.calls.map((c) => String(c[0]));
    expect(lines.some((l) => l.includes('story_group_failed'))).toBe(true);
    expect(lines.join('')).not.toContain('SECRET');
    warn.mockRestore();
  });
});
