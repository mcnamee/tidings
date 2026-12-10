import { env } from 'cloudflare:workers';
import { createExecutionContext, createScheduledController } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleScheduled, type RecommenderSteps } from '../src/refresh/scheduled';
import { sql } from '../src/db';
import { Recommender } from '../src/recommend/entrypoint';
import {
  TAG_BATCH,
  TAG_GATE_IDS,
  TAG_MAX_WAIT_S,
  TAG_MIN_AGE_S,
  TAG_MORE_KEY,
  TAG_SEEN_KEY,
  TAG_SPEND_KEY,
  runTagPending,
  tagTrigger,
  type TagResult,
  type TagSummary,
  type TagTrigger,
  type Tagger,
} from '../src/recommend/tag';
import { packTopics, SOURCE_EMBEDDING } from '../src/recommend/topics';
import type { Embedder } from '../src/recommend/embed';
import { DIMS, encodeEmbedding } from '../src/recommend/vector';
import { db, resetData, seedFeed } from './support/refresh-harness';

// TID-087 AC8 to AC12 (ADR 0025, spec 7.9): when a prompt run is due, what it reads and writes, the
// marker, and the log line. Time is a fake clock (epoch seconds below); the tagger is a fake that
// reports `usage`. Rows read and written are D1's own meta.

/** 2026-12-09 05:10:00 UTC: minute 10, so no test here crosses the minute-41 sweep by accident. */
const T0 = Date.UTC(2026, 11, 9, 5, 10, 0) / 1000;
const ms = (s: number) => s * 1000;

const all = async <T>(s: string, ...p: (string | number | null)[]) =>
  (await db.all<T>(sql(s, ...p))).rows;
const run = (s: string, ...p: (string | number | null)[]) => db.run(sql(s, ...p));
const counter = async (key: string) =>
  (await all<{ count: number }>('SELECT count FROM rate_limits WHERE key = ?', key))[0]?.count ?? 0;
const maxId = async () => (await all<{ m: number }>('SELECT MAX(id) AS m FROM entries'))[0]?.m ?? 0;
const topicsOf = async (id: number) =>
  (await all<{ topics: number | null }>('SELECT topics FROM entries WHERE id = ?', id))[0]
    ?.topics ?? null;
const untagged = async () =>
  (await all<{ id: number }>('SELECT id FROM entries WHERE topics IS NULL ORDER BY id')).map(
    (r) => r.id,
  );

/** Inserts `n` entries fetched at `fetchedAt`, each linked to u1. Returns their IDs. */
async function addArticles(n: number, fetchedAt: number, tag = 'a'): Promise<number[]> {
  const before = await maxId();
  await db.run(
    sql(
      `INSERT INTO entries (feed_id, guid_hash, title, summary, published_at, fetched_at)
       SELECT 1, ?1 || '-' || ?2 || '-' || j.value, 'Article ' || j.value, 'About article ' || j.value, ?2, ?2
         FROM json_each(?3) j`,
      tag,
      fetchedAt,
      JSON.stringify(Array.from({ length: n }, (_, i) => i)),
    ),
  );
  await db.run(
    sql(
      `INSERT INTO user_entries (user_id, entry_id, feed_id, published_at)
       SELECT 'u1', e.id, e.feed_id, e.published_at FROM entries e WHERE e.id > ?`,
      before,
    ),
  );
  return Array.from({ length: n }, (_, i) => before + 1 + i);
}

interface Seen {
  sizes: number[];
}
/** A tagger that tags every article `13` and charges 830 + 48n input and 8n output tokens. */
function fakeTagger(seen: Seen = { sizes: [] }, during?: () => Promise<void>): Tagger {
  return async (p): Promise<TagResult> => {
    const n = p.user.split('\n').length;
    seen.sizes.push(n);
    await during?.();
    return {
      text: Array.from({ length: n }, (_, i) => `${i + 1}: 13`).join('\n'),
      usage: { prompt_tokens: 830 + 48 * n, completion_tokens: 8 * n },
    };
  };
}

const tag = (trigger: TagTrigger, tagger: Tagger, nowS: number, extra = {}) =>
  runTagPending({
    db,
    tagger,
    embedder: null,
    clock: () => ms(nowS),
    sleep: () => new Promise<void>(() => undefined),
    trigger,
    ...extra,
  });

beforeEach(async () => {
  await resetData();
  await env.DB.exec('DELETE FROM rate_limits');
  await env.DB.exec('DELETE FROM entry_embeddings');
  await seedFeed({ id: 1 });
});
afterEach(() => vi.restoreAllMocks());

describe('AC8: the gate decides when a prompt run is due', () => {
  it('one article: no run at 9 min 59 s, a run at 10 min 0 s, and the run tags it', async () => {
    const [id] = await addArticles(1, T0);
    expect(await tagTrigger(db, ms(T0 + TAG_MAX_WAIT_S - 1))).toBeNull();
    expect(await tagTrigger(db, ms(T0 + TAG_MAX_WAIT_S))).toBe('prompt');
    const seen: Seen = { sizes: [] };
    const summary = await tag('prompt', fakeTagger(seen), T0 + TAG_MAX_WAIT_S);
    expect(summary).toMatchObject({ trigger: 'prompt', entries: 1, calls: 1, tagModel: 1 });
    expect(await topicsOf(id as number)).not.toBeNull();
    // Nothing is left for the gate.
    expect(await tagTrigger(db, ms(T0 + TAG_MAX_WAIT_S + 60))).toBeNull();
  });

  it('20 articles: no run when the oldest is 1 min 59 s old, one run with one call of 20 at 2 min 0 s', async () => {
    expect(TAG_MIN_AGE_S).toBe(120);
    await addArticles(TAG_BATCH, T0);
    expect(await tagTrigger(db, ms(T0 + 119))).toBeNull();
    expect(await tagTrigger(db, ms(T0 + 120))).toBe('prompt');
    const seen: Seen = { sizes: [] };
    const summary = await tag('prompt', fakeTagger(seen), T0 + 120);
    expect(seen.sizes).toEqual([20]);
    expect(summary).toMatchObject({ entries: 20, calls: 1, tagModel: 20 });
  });

  it('19 articles with the oldest 3 minutes old: no run until the oldest reaches 10 minutes', async () => {
    await addArticles(1, T0, 'old');
    await addArticles(18, T0 + 100, 'new');
    expect(await tagTrigger(db, ms(T0 + 180))).toBeNull();
    expect(await tagTrigger(db, ms(T0 + 599))).toBeNull();
    expect(await tagTrigger(db, ms(T0 + 600))).toBe('prompt');
  });

  it('nothing untagged above the marker: no run, and the gate reads at most 6 rows and writes none', async () => {
    await addArticles(30, T0);
    await run(
      'INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, ?)',
      TAG_SEEN_KEY,
      T0,
      await maxId(),
    );
    await run(
      'INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 0)',
      TAG_MORE_KEY,
      T0,
    );
    const meter = { rowsRead: 0, rowsWritten: 0 };
    expect(await tagTrigger(db, ms(T0 + 3600 + 600), meter)).toBeNull();
    console.log(
      `TID-087 AC8: idle gate minute rows_read ${meter.rowsRead}, rows_written ${meter.rowsWritten}`,
    );
    expect(meter.rowsRead).toBeLessThanOrEqual(6);
    expect(meter.rowsWritten).toBe(0);
  });

  it('an unlinked, purged or empty untagged entry does not count towards n or the oldest age', async () => {
    // Old (an hour) but not eligible: unlinked, purged, and with no title or summary.
    await run(
      `INSERT INTO entries (feed_id, guid_hash, title, summary, published_at, fetched_at)
       VALUES (1, 'unlinked', 'Unlinked', 'x', ?1, ?1)`,
      T0 - 3600,
    );
    const [purged] = await addArticles(1, T0 - 3600, 'purged');
    await run('UPDATE entries SET purged_at = ? WHERE id = ?', T0, purged as number);
    const [empty] = await addArticles(1, T0 - 3600, 'empty');
    await run("UPDATE entries SET title = '', summary = NULL WHERE id = ?", empty as number);
    expect(await tagTrigger(db, ms(T0))).toBeNull();
    // One eligible young article: the age that counts is its own.
    await addArticles(1, T0, 'young');
    expect(await tagTrigger(db, ms(T0 + 119))).toBeNull();
    expect(await tagTrigger(db, ms(T0 + 599))).toBeNull();
    expect(await tagTrigger(db, ms(T0 + 600))).toBe('prompt');
    // Twenty eligible ones would be due at 2 minutes, which the ineligible ones never bring forward.
    const meter = { rowsRead: 0, rowsWritten: 0 };
    expect(await tagTrigger(db, ms(T0 + 120), meter)).toBeNull();
  });

  it('with no AI binding the dispatcher tick does not read the gate and runs no tag step', async () => {
    await addArticles(25, T0);
    const statements: string[] = [];
    const watching = new Proxy(env.DB, {
      get(target, prop) {
        if (prop === 'prepare') {
          return (text: string) => {
            statements.push(text);
            return target.prepare(text);
          };
        }
        const value = Reflect.get(target, prop, target) as unknown;
        return typeof value === 'function' ? (value as () => unknown).bind(target) : value;
      },
    });
    const calls: TagTrigger[] = [];
    const steps: RecommenderSteps = {
      embedPending: async () => null,
      buildProfiles: async () => null,
      tagPending: async (t) => (calls.push(t ?? 'sweep'), null),
    };
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const tick = (withAi: boolean) =>
      handleScheduled(
        createScheduledController({ cron: '* * * * *', scheduledTime: ms(T0 + 700) }),
        { ...env, DB: watching, AI: withAi ? { run: async () => ({}) } : undefined } as never,
        createExecutionContext(),
        { clock: () => ms(T0 + 700), refresh: async () => ({}) as never },
        steps,
      );
    await tick(false);
    expect(calls).toEqual([]);
    expect(statements.filter((t) => t.includes('rate_limits'))).toEqual([]);
    await tick(true);
    expect(calls).toEqual(['prompt']);
    expect(statements.some((t) => t.includes('rate_limits'))).toBe(true);
  });

  it('minute 41 runs the hourly sweep whatever the gate says, and a backlog flag runs every minute', async () => {
    await addArticles(3, T0);
    await run(
      'INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, ?)',
      TAG_SEEN_KEY,
      T0,
      await maxId(),
    );
    // Nothing waits above the marker, yet minute 41 still sweeps.
    const minute41 = Date.UTC(2026, 11, 9, 6, 41, 0);
    expect(await tagTrigger(db, minute41)).toBe('sweep');
    expect(await tagTrigger(db, minute41 + 60_000)).toBeNull();
    await run(
      'INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1)',
      TAG_MORE_KEY,
      T0,
    );
    expect(await tagTrigger(db, minute41 + 60_000)).toBe('backlog');
    expect(await tagTrigger(db, minute41)).toBe('sweep');
    // The sweep reads the 5,000-ID range and finds entries the marker has passed.
    const summary = await tag('sweep', fakeTagger(), T0 + 4000);
    expect(summary).toMatchObject({ trigger: 'sweep', entries: 3, tagModel: 3 });
  });

  it('the dispatcher passes the trigger to the tag step after embed, group and image', async () => {
    await addArticles(25, T0);
    const order: string[] = [];
    const steps: RecommenderSteps = {
      embedPending: async () => (order.push('embed'), { embedded: 2, ids: [1, 2] } as never),
      groupEntries: async () => (order.push('group'), null),
      buildProfiles: async () => null,
      tagPending: async (t) => (order.push(`tag:${t}`), null),
    };
    await run('INSERT INTO embed_queue (entry_id) VALUES (1)');
    await run('INSERT INTO image_queue (entry_id) VALUES (1)');
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await handleScheduled(
      createScheduledController({ cron: '* * * * *', scheduledTime: ms(T0 + 200) }),
      { ...env, AI: { run: async () => ({}) } } as never,
      createExecutionContext(),
      { clock: () => ms(T0 + 200), refresh: async () => ({}) as never },
      steps,
      { enrichPending: async () => (order.push('image'), null as never) },
    );
    expect(order.slice(0, 2)).toEqual(['embed', 'group']);
    expect(order.at(-1)).toBe('tag:prompt');
    expect(order.indexOf('tag:prompt')).toBeGreaterThan(order.indexOf('group'));
  });
});

describe('AC9: a prompt run covers only what is above the marker', () => {
  it('writes ai:tagseen = MAX(id) before its first model call', async () => {
    await addArticles(5, T0);
    let atCall = -1;
    const tagger = fakeTagger({ sizes: [] }, async () => {
      atCall = await counter(TAG_SEEN_KEY);
    });
    await tag('prompt', tagger, T0 + 600);
    expect(atCall).toBe(await maxId());
    expect(await counter(TAG_SEEN_KEY)).toBe(await maxId());
  });

  it('reads only entries above the previous marker, at most TAG_GATE_IDS, and never upgrades', async () => {
    const old = await addArticles(10, T0 - 7200, 'old');
    // The marker has passed the old ones (a run left them: say no valid answer and no embedding).
    await run(
      'INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, ?)',
      TAG_SEEN_KEY,
      T0,
      await maxId(),
    );
    const fresh = await addArticles(6, T0, 'fresh');
    // A fallback-tagged old article with a day's budget to spare: an upgrade pass would pick it up.
    await run(
      'UPDATE entries SET topics = ? WHERE id = ?',
      packTopics([5], SOURCE_EMBEDDING),
      old[0] as number,
    );
    await run(
      'UPDATE entries SET topics = ? WHERE id IN (SELECT value FROM json_each(?))',
      packTopics([1], 1),
      JSON.stringify(old.slice(1)),
    );

    const seen: Seen = { sizes: [] };
    const summary = await tag('prompt', fakeTagger(seen), T0 + 600);

    expect(seen.sizes).toEqual([6]);
    expect(summary).toMatchObject({ entries: 6, tagModel: 6, upgraded: 0 });
    expect(await topicsOf(old[0] as number)).toBe(packTopics([5], SOURCE_EMBEDDING));
    for (const id of fresh) expect(await topicsOf(id)).not.toBeNull();
    // Reads: 12 + 4 per entry in range at most (measured, never the 5,000-ID range).
    console.log(
      `TID-087 AC9: prompt run of 6, rows_read ${summary.rowsRead}, rows_written ${summary.rowsWritten}`,
    );
    expect(summary.rowsRead).toBeLessThanOrEqual(12 + 4 * summary.entries);
  });

  it('a run is bounded by TAG_GATE_IDS: older entries above the marker are left for the sweep, and it flags a backlog', async () => {
    await addArticles(TAG_GATE_IDS + 50, T0);
    const summary = await tag('prompt', fakeTagger(), T0 + 600);
    expect(summary.entries).toBe(TAG_GATE_IDS);
    expect(summary.more).toBe(true);
    expect(await counter(TAG_MORE_KEY)).toBe(1);
    expect(await untagged()).toHaveLength(50);
  });

  it('rows read stay small however many articles exist outside the range', async () => {
    await addArticles(1_200, T0 - 86_400, 'history');
    await run(
      'INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, ?)',
      TAG_SEEN_KEY,
      T0,
      await maxId(),
    );
    await addArticles(7, T0);
    const meter = { rowsRead: 0, rowsWritten: 0 };
    expect(await tagTrigger(db, ms(T0 + 600), meter)).toBe('prompt');
    const summary = await tag('prompt', fakeTagger(), T0 + 600);
    console.log(
      `TID-087 AC9: gate rows_read ${meter.rowsRead}; prompt run of 7 rows_read ${summary.rowsRead} with 1,200 older entries`,
    );
    expect(meter.rowsRead).toBeLessThanOrEqual(6 + 7 * 2);
    expect(summary.rowsRead).toBeLessThanOrEqual(12 + 4 * 7);
  });

  it('two overlapping ticks that are both due make one model call for the same articles', async () => {
    await addArticles(8, T0);
    const seen: Seen = { sizes: [] };
    let release: () => void = () => undefined;
    const held = new Promise<void>((r) => (release = r));
    const slow = fakeTagger(seen, () => held);
    // Both ticks saw the gate say "due" before either started.
    expect(await tagTrigger(db, ms(T0 + 600))).toBe('prompt');
    expect(await tagTrigger(db, ms(T0 + 600))).toBe('prompt');
    const first = tag('prompt', slow, T0 + 600);
    await new Promise((r) => setTimeout(r, 30));
    const second = await tag('prompt', fakeTagger(seen), T0 + 600);
    release();
    await first;
    expect(seen.sizes).toEqual([8]);
    expect(second).toMatchObject({ entries: 0, calls: 0 });
  });

  it('two prompt runs started at once cannot both claim the marker', async () => {
    await addArticles(8, T0);
    const seen: Seen = { sizes: [] };
    await Promise.all([
      tag('prompt', fakeTagger(seen), T0 + 600),
      tag('prompt', fakeTagger(seen), T0 + 600),
    ]);
    expect(seen.sizes).toEqual([8]);
  });

  it('an article the run could not tag does not fire the gate again, and the next sweep retries it', async () => {
    const [id] = await addArticles(1, T0);
    const silent: Tagger = async () => ({
      text: 'nothing useful',
      usage: { prompt_tokens: 900, completion_tokens: 5 },
    });
    const summary = await tag('prompt', silent, T0 + 600);
    expect(summary).toMatchObject({
      entries: 1,
      calls: 1,
      tagModel: 0,
      tagFallback: 0,
      untagged: 1,
    });
    expect(await topicsOf(id as number)).toBeNull();
    // An hour later the gate has nothing to say about it.
    expect(await tagTrigger(db, ms(T0 + 5_000))).toBeNull();
    expect(await tagTrigger(db, ms(T0 + 20_000))).toBeNull();
    // The sweep reads the full range and tries again; this time the model answers.
    const seen: Seen = { sizes: [] };
    const sweep = await tag('sweep', fakeTagger(seen), T0 + 3600);
    expect(seen.sizes).toEqual([1]);
    expect(sweep).toMatchObject({ trigger: 'sweep', entries: 1, tagModel: 1 });
    expect(await topicsOf(id as number)).not.toBeNull();
    // The sweep also moves the marker.
    expect(await counter(TAG_SEEN_KEY)).toBe(await maxId());
  });

  it('a sweep run with the marker already in place writes nothing for it', async () => {
    await addArticles(2, T0);
    await tag('sweep', fakeTagger(), T0 + 600);
    const again = await tag('sweep', fakeTagger(), T0 + 4200);
    expect(again).toMatchObject({ entries: 0, rowsWritten: 0 });
  });
});

describe('AC11: rows written per tag run, measured', () => {
  it('a prompt run of k articles writes k rows plus at most 4 for ai:tag and ai:tagseen; an idle gate minute writes 0', async () => {
    await addArticles(7, T0);
    const first = await tag('prompt', fakeTagger(), T0 + 600);
    // First use that day: 2 rows each (table and key) for ai:tag and ai:tagseen.
    expect(first.rowsWritten).toBe(7 + 4);
    await addArticles(5, T0 + 900);
    const second = await tag('prompt', fakeTagger(), T0 + 1500);
    // Both counters exist now: 1 row each.
    expect(second.rowsWritten).toBe(5 + 2);
    console.log(
      `TID-087 AC11: prompt run k=7 first of the day rows_written ${first.rowsWritten}; k=5 next ${second.rowsWritten}`,
    );
    expect(await counter(TAG_SPEND_KEY)).toBeGreaterThan(0);

    const meter = { rowsRead: 0, rowsWritten: 0 };
    expect(await tagTrigger(db, ms(T0 + 1560), meter)).toBeNull();
    expect(meter.rowsWritten).toBe(0);
  });

  it('a prompt run with nothing above the marker writes nothing and makes no call', async () => {
    await addArticles(3, T0);
    await tag('prompt', fakeTagger(), T0 + 600);
    const seen: Seen = { sizes: [] };
    const idle = await tag('prompt', fakeTagger(seen), T0 + 1200);
    expect(idle).toMatchObject({ entries: 0, calls: 0, rowsWritten: 0 });
    expect(seen.sizes).toEqual([]);
  });
});

describe('AC12: the embed_tag log line gains trigger and oldestWaitS, and stays counts only', () => {
  const lineOf = (log: { mock: { calls: unknown[][] } }) =>
    JSON.parse(
      log.mock.calls.map((c) => String(c[0])).find((l) => l.includes('"embed_tag"')) as string,
    ) as Record<string, unknown>;

  it('a prompt run logs trigger "prompt" and the wait of the oldest tagged entry', async () => {
    const nowS = Math.floor(Date.now() / 1000);
    await addArticles(2, nowS - 700, 'wait');
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const ai = {
      run: async () => ({
        response: '1: 13\n2: 21',
        usage: { prompt_tokens: 900, completion_tokens: 12 },
      }),
    };
    const rec = new Recommender(createExecutionContext(), { ...env, AI: ai } as never);
    const summary = await rec.tagPending('prompt');
    expect(summary).toMatchObject({ trigger: 'prompt', entries: 2 });
    const logged = lineOf(log);
    expect(logged.trigger).toBe('prompt');
    expect(logged.oldestWaitS).toBeGreaterThanOrEqual(700);
    expect(logged.oldestWaitS).toBeLessThanOrEqual(705);
    const text = JSON.stringify(logged);
    expect(text).not.toContain('Article');
    expect(text).not.toContain('13');
  });

  it('defaults to "sweep", and oldestWaitS is null when nothing was tagged', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const ai = {
      run: async () => ({ response: '', usage: { prompt_tokens: 1, completion_tokens: 1 } }),
    };
    const rec = new Recommender(createExecutionContext(), { ...env, AI: ai } as never);
    const summary: TagSummary | null = await rec.tagPending();
    expect(summary).toMatchObject({ trigger: 'sweep', entries: 0, oldestWaitS: null });
    expect(lineOf(log)).toMatchObject({ trigger: 'sweep', oldestWaitS: null });
  });

  it('a fallback-tagged entry counts towards oldestWaitS too', async () => {
    const [id] = await addArticles(1, T0);
    const unit = Array.from({ length: DIMS }, () => 1 / Math.sqrt(DIMS));
    await run(
      'INSERT INTO entry_embeddings (entry_id, vec) VALUES (?, ?)',
      id as number,
      encodeEmbedding(unit),
    );
    const down: Tagger = async () => {
      throw new Error('AI down');
    };
    const embedder: Embedder = async (texts) => texts.map(() => unit);
    const summary = await tag('prompt', down, T0 + 650, { embedder });
    expect(summary).toMatchObject({ tagModel: 0, tagFallback: 1, untagged: 0, oldestWaitS: 650 });
  });
});
