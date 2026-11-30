import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SEARCH_DAILY_READS, type ApiError, type SearchResponse } from '@tidings/shared';
import { createApp } from '../src/api/app';
import { SESSION_COOKIE } from '../src/auth/session';
import { Db, sql } from '../src/db';
import { searchEntries, searchStatement } from '../src/search/query';
import { SEARCH_READS_KEY } from '../src/search/cap';
import { resetData } from './support/refresh-harness';
import { seedSession, seedUser } from './support/seed';

// TID-080 AC4 to AC12 (spec 8.9, ADR 0022): POST /api/search against the real local D1.

const BASE = 1_760_000_000;
const NOW = BASE + 10_000;
const F1_TOPIC = 21;
const packed = (id: number) => (1 << 24) | id;
const db = new Db(env.DB);
const run = (s: string, ...p: (string | number | null)[]) => db.run(sql(s, ...p));
const tokens: Record<string, string> = {};
let nowMs = NOW * 1000;
const app = createApp({ clock: () => nowMs });

interface Req {
  user?: string;
  body?: unknown;
  headers?: Record<string, string | null>;
  withSession?: boolean;
  environment?: typeof env;
}
async function post(body: unknown, o: Req = {}) {
  const headers = new Headers({ Origin: env.APP_ORIGIN, 'Content-Type': 'application/json' });
  if (o.withSession !== false) headers.set('Cookie', `${SESSION_COOKIE}=${tokens[o.user ?? 'A']}`);
  for (const [k, v] of Object.entries(o.headers ?? {})) {
    if (v === null) headers.delete(k);
    else headers.set(k, v);
  }
  const res = await app.fetch(
    new Request(`${env.APP_ORIGIN}/api/search`, {
      method: 'POST',
      headers,
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    o.environment ?? env,
  );
  const text = await res.text();
  return { res, text, json: (text ? JSON.parse(text) : null) as SearchResponse & ApiError };
}
const search = (q: string, extra: Record<string, unknown> = {}, o: Req = {}) =>
  post({ q, view: 'all', ...extra }, o);
const ids = (r: { json: SearchResponse }) => r.json.items.map((i) => Number(i.id));

interface E {
  id: number;
  feed: number;
  title: string;
  summary?: string;
  read?: boolean;
  topics?: number;
  at?: number;
  holders?: string[];
}
/** A, B, feeds 1 to 4 and the entries given. Feeds 1 and 2 are A's folder "Formula 1", 3 is world news. */
async function world(entries: E[]): Promise<void> {
  await seedUser('A');
  await seedUser('B');
  await run(
    "INSERT INTO folders (id, user_id, name, position, created_at) VALUES ('f1', 'A', 'Formula 1', 0, ?)",
    BASE,
  );
  for (const f of [1, 2, 3, 4]) {
    await run(
      "INSERT INTO feeds (id, url, title, next_fetch_at, state, created_at) VALUES (?, ?, ?, ?, 'ok', ?)",
      f,
      `https://feed${f}.example.com/rss`,
      `Feed ${f}`,
      BASE,
      BASE,
    );
  }
  for (const [f, folder] of [
    [1, 'f1'],
    [2, 'f1'],
    [3, null],
    [4, null],
  ] as const) {
    await run(
      'INSERT INTO subscriptions (id, user_id, feed_id, folder_id, created_at) VALUES (?, ?, ?, ?, ?)',
      `a-sub-${f}`,
      'A',
      f,
      folder,
      BASE,
    );
  }
  await run(
    "INSERT INTO subscriptions (id, user_id, feed_id, created_at) VALUES ('b-sub-4', 'B', 4, ?)",
    BASE,
  );
  await addEntries(entries);
  tokens.A = await seedSession('A', { now: BASE });
  tokens.B = await seedSession('B', { now: BASE });
}
async function addEntries(entries: E[]): Promise<void> {
  for (const e of entries) {
    const at = e.at ?? BASE - e.id * 10;
    await run(
      `INSERT INTO entries (id, feed_id, guid_hash, title, summary, content_html, published_at, fetched_at, topics)
       VALUES (?, ?, ?, ?, ?, '<p>x</p>', ?, ?, ?)`,
      e.id,
      e.feed,
      `g${e.id}`,
      e.title,
      e.summary ?? null,
      at,
      at,
      e.topics ?? null,
    );
    for (const u of e.holders ?? ['A']) {
      await run(
        'INSERT INTO user_entries (user_id, entry_id, feed_id, published_at, is_read) VALUES (?, ?, ?, ?, ?)',
        u,
        e.id,
        e.feed,
        at,
        e.read ? 1 : 0,
      );
    }
    await run(
      'INSERT INTO entry_search (rowid, title, summary) VALUES (?, ?, ?)',
      e.id,
      e.title,
      e.summary ?? '',
    );
  }
}

beforeEach(async () => {
  await resetData();
  await env.DB.exec('DELETE FROM rate_limits');
  nowMs = NOW * 1000;
});
afterEach(() => vi.restoreAllMocks());

describe('AC4: scope', () => {
  beforeEach(() =>
    world([
      { id: 1, feed: 1, title: 'Lewis Hamilton wins in Brazil', topics: packed(F1_TOPIC) },
      { id: 2, feed: 3, title: 'Hamilton the musical returns' },
    ]),
  );

  it('a folder returns only its feeds’ articles, All returns both, a feed returns only that feed', async () => {
    const folder = await search('hamilton', { view: 'folder', id: 'f1' });
    expect(folder.res.status).toBe(200);
    expect(ids(folder)).toEqual([1]);
    expect(ids(await search('hamilton')).sort()).toEqual([1, 2]);
    expect(ids(await search('hamilton', { view: 'feed', id: 'a-sub-3' }))).toEqual([2]);
  });

  it('a topic with All returns only articles tagged with it; the item carries the topic slug', async () => {
    const r = await search('hamilton', { topic: 'formula-1' });
    expect(ids(r)).toEqual([1]);
    expect(r.json.items[0]?.topics).toEqual(['formula-1']);
  });

  it('a topic with a folder or feed, or an unknown or retired topic, is 400 validation_failed', async () => {
    for (const body of [
      { view: 'folder', id: 'f1', topic: 'formula-1' },
      { view: 'feed', id: 'a-sub-3', topic: 'formula-1' },
      { view: 'all', topic: 'not-a-topic' },
      { view: 'all', topic: '' },
    ]) {
      const r = await post({ q: 'hamilton', ...body });
      expect(r.res.status, JSON.stringify(body)).toBe(400);
      expect(r.json.error.code).toBe('validation_failed');
    }
  });

  it('view=folder or feed needs an id', async () => {
    expect((await post({ q: 'hamilton', view: 'folder' })).res.status).toBe(400);
    expect((await post({ q: 'hamilton', view: 'feed' })).res.status).toBe(400);
  });
});

describe('AC5: read and unread, and the window', () => {
  it('returns read and unread articles with isRead set', async () => {
    await world([
      { id: 1, feed: 1, title: 'Hamilton unread' },
      { id: 2, feed: 1, title: 'Hamilton read', read: true },
    ]);
    const r = await search('hamilton');
    expect(r.json.items.map((i) => [Number(i.id), i.isRead]).sort()).toEqual([
      [1, false],
      [2, true],
    ]);
  });

  it('an article whose user_entries row retention deleted is not returned, even when another user holds it', async () => {
    await world([
      { id: 1, feed: 4, title: 'Hamilton kept', holders: ['A', 'B'] },
      { id: 2, feed: 4, title: 'Hamilton retained away', holders: ['A', 'B'] },
    ]);
    await run('DELETE FROM user_entries WHERE user_id = ? AND entry_id = 2', 'A');
    expect(ids(await search('hamilton'))).toEqual([1]);
    expect(ids(await search('hamilton', {}, { user: 'B' })).sort()).toEqual([1, 2]);
  });
});

describe('AC6: fuzzy rules', () => {
  beforeEach(() =>
    world([
      { id: 1, feed: 1, title: 'Lewis Hamilton wins in Brazil', summary: 'Race report' },
      { id: 2, feed: 1, title: 'Sergio Pérez signs for Cadillac', summary: 'Team news' },
      { id: 3, feed: 1, title: 'Perez returns to the paddock', summary: 'Team news' },
      { id: 4, feed: 3, title: 'The airline said it would cut flights', summary: 'Said airline' },
      { id: 5, feed: 3, title: 'AI chips boom', summary: 'Demand' },
      { id: 6, feed: 2, title: 'Russell and Hamilton’s team plan', summary: 'Plan' },
      { id: 7, feed: 3, title: 'Hamilton visits Lewis in Ontario', summary: 'Trip' },
      { id: 8, feed: 2, title: 'Qatar sprint report', summary: 'A sprintwinner emerged late' },
      { id: 9, feed: 2, title: 'F1 returns', summary: 'Calendar' },
      { id: 10, feed: 3, title: 'F1 and other', summary: 'x' },
    ]),
  );
  const sorted = (r: { json: SearchResponse }) => ids(r).sort((a, b) => a - b);

  it('"HAMILTON" and "hamilton" return the same results', async () => {
    expect(sorted(await search('HAMILTON'))).toEqual(sorted(await search('hamilton')));
    expect(sorted(await search('hamilton'))).toEqual([1, 6, 7]);
  });
  it('"perez" finds "Pérez", and "Pérez" finds "Perez"', async () => {
    expect(sorted(await search('perez'))).toEqual([2, 3]);
    expect(sorted(await search('Pérez'))).toEqual([2, 3]);
  });
  it('"hamil" finds "Hamilton"', async () => {
    expect(sorted(await search('hamil'))).toEqual([1, 6, 7]);
  });
  it('"f1" and "ai" match only those tokens', async () => {
    expect(sorted(await search('f1'))).toEqual([9, 10]);
    const ai = await search('ai');
    expect(sorted(ai)).toEqual([5]); // not "said" or "airline"
  });
  it('"hamilton" finds "Hamilton\'s"', async () => {
    expect(ids(await search('hamilton')).includes(6)).toBe(true);
  });
  it('"lewis hamilton" needs both words in any order; the quoted phrase needs them adjacent', async () => {
    expect(sorted(await search('lewis hamilton'))).toEqual([1, 7]);
    expect(sorted(await search('"lewis hamilton"'))).toEqual([1]);
  });
  it('"hamiltn" finds nothing', async () => {
    const r = await search('hamiltn');
    expect(r.res.status).toBe(200);
    expect(r.json).toEqual({ items: [], more: false });
  });
  it('a match in the summary only is found', async () => {
    expect(sorted(await search('sprintwinner'))).toEqual([8]);
  });
});

describe('AC7: ranking and the cap of 50', () => {
  it('a title match comes before a summary match; ties are newest first, then entry ID', async () => {
    await world([
      { id: 1, feed: 1, title: 'Quiet day', summary: 'Hamilton mentioned', at: BASE - 10 },
      { id: 2, feed: 1, title: 'Hamilton speaks', summary: 'Quiet', at: BASE - 500 },
      // Two otherwise identical articles: the newer one first.
      { id: 3, feed: 1, title: 'Zebra', summary: 'plain', at: BASE - 100 },
      { id: 4, feed: 1, title: 'Zebra', summary: 'plain', at: BASE - 50 },
      // Same time too: higher ID first.
      { id: 5, feed: 1, title: 'Zebra', summary: 'plain', at: BASE - 50 },
    ]);
    expect(ids(await search('hamilton'))).toEqual([2, 1]);
    expect(ids(await search('zebra'))).toEqual([5, 4, 3]);
  });

  it('returns at most 50; more is true only when a 51st exists', async () => {
    const rows = (n: number): E[] =>
      Array.from({ length: n }, (_, i) => ({ id: 100 + i, feed: 1, title: `Marmot item ${i}` }));
    await world(rows(50));
    let r = await search('marmot');
    expect(r.json.items).toHaveLength(50);
    expect(r.json.more).toBe(false);
    await addEntries([{ id: 200, feed: 1, title: 'Marmot item 50' }]);
    r = await search('marmot');
    expect(r.json.items).toHaveLength(50);
    expect(r.json.more).toBe(true);
  });
});

describe('AC8: input handling and safety', () => {
  beforeEach(() =>
    world([{ id: 1, feed: 1, title: 'Hamilton wins x title', summary: 'say a b c' }]),
  );

  it('q must be 2 to 100 characters after NFKC, trim and whitespace collapse', async () => {
    for (const q of ['', ' ', 'a', '  a  ', 'x'.repeat(101), ' '.repeat(5), 'ﬁ'.repeat(0)]) {
      const r = await search(q);
      expect(r.res.status, JSON.stringify(q)).toBe(400);
      expect(r.json.error.code).toBe('validation_failed');
    }
    expect((await search('ab')).res.status).toBe(200);
    expect((await search('x'.repeat(100))).res.status).toBe(200);
    // Wide and compatibility characters count after NFKC: "ＡＢ" is two characters.
    expect((await search('ＡＢ')).res.status).toBe(200);
    // Inner whitespace collapses: 100 characters including collapsed runs of spaces.
    expect((await search(`a${' '.repeat(300)}b`)).res.status).toBe(200);
  });

  it('the body is strict: unknown keys are 400', async () => {
    const r = await post({ q: 'hamilton', view: 'all', extra: 1 });
    expect(r.res.status).toBe(400);
    expect((await post({ q: 'hamilton', view: 'all', state: 'unread' })).res.status).toBe(400);
    expect((await post('not json')).res.status).toBe(400);
    expect((await post({ q: 5, view: 'all' })).res.status).toBe(400);
  });

  it('uses at most 8 terms', async () => {
    const spy = vi.spyOn(Db.prototype, 'all');
    await search('aa bb cc dd ee ff gg hh ii jj');
    const call = spy.mock.calls.map(([s]) => s).find((s) => s.sql.includes('entry_search MATCH'));
    expect(call?.params[0]).toBe('"aa" "bb" "cc" "dd" "ee" "ff" "gg" "hh"');
  });

  it.each([
    'title:x',
    'NEAR(a b)',
    'a OR b',
    '-x',
    '^x',
    '""',
    'a"',
    '**',
    'a*',
    '))',
    'a)',
    '"'.repeat(100),
    'title:hamilton OR summary:say',
    '"unbalanced phrase',
    '(a AND b) NOT c',
    'hamilton*',
    '\\\\',
    "x' OR '1'='1",
  ])('%s is just words: 200, never 500, and the expression is built by us', async (q) => {
    const spy = vi.spyOn(Db.prototype, 'all');
    const r = await search(q);
    expect(r.res.status, q).toBe(200);
    expect(Array.isArray(r.json.items)).toBe(true);
    const expr = spy.mock.calls.map(([s]) => s).find((s) => s.sql.includes('entry_search MATCH'))
      ?.params[0];
    if (expr !== undefined) {
      // Only quoted strings, optionally with a trailing *, separated by spaces: no operator, column or paren.
      expect(String(expr)).toMatch(/^("[\p{L}\p{N}\p{M} ]+"\*?)( "[\p{L}\p{N}\p{M} ]+"\*?)*$/u);
    }
  });

  it('a query with no letters or digits returns 200 with nothing and reads no index', async () => {
    const spy = vi.spyOn(Db.prototype, 'all');
    const r = await search('!!');
    expect(r.res.status).toBe(200);
    expect(r.json).toEqual({ items: [], more: false });
    expect(spy.mock.calls.some(([s]) => s.sql.includes('entry_search'))).toBe(false);
  });

  it('a word in a double-quoted phrase that is one word is a normal term', async () => {
    expect(ids(await search('"hamilton"'))).toEqual([1]);
  });
});

describe('AC9: isolation and authorisation', () => {
  beforeEach(() =>
    world([
      { id: 1, feed: 1, title: 'Hamilton only in A’s folder' },
      { id: 2, feed: 3, title: 'Hamilton in A’s world news' },
      { id: 3, feed: 4, title: 'Hamilton shared feed', holders: ['A', 'B'] },
      { id: 4, feed: 4, title: 'Gnu only for A', holders: ['A'] },
      { id: 5, feed: 4, title: 'Hamilton only B holds', holders: ['B'] },
    ]),
  );

  it('without a session it is 401; with a bad Origin it is 403 csrf_failed', async () => {
    const none = await search('hamilton', {}, { withSession: false });
    expect(none.res.status).toBe(401);
    const bad = await search('hamilton', {}, { headers: { Origin: 'https://evil.example' } });
    expect(bad.res.status).toBe(403);
    expect(bad.json.error.code).toBe('csrf_failed');
    const missing = await search('hamilton', {}, { headers: { Origin: null } });
    expect(missing.res.status).toBe(403);
  });

  it('B searching for a word that is only in A’s articles gets nothing', async () => {
    expect(ids(await search('gnu', {}, { user: 'B' }))).toEqual([]);
  });

  it('B posting A’s folder or subscription ID gets 404 not_found', async () => {
    for (const body of [
      { view: 'folder', id: 'f1' },
      { view: 'feed', id: 'a-sub-1' },
      { view: 'feed', id: 'nope' },
    ]) {
      const r = await search('hamilton', body, { user: 'B' });
      expect(r.res.status, JSON.stringify(body)).toBe(404);
      expect(r.json.error.code).toBe('not_found');
    }
  });

  it('B’s results never include an entry B does not hold, even when A holds one with the same words', async () => {
    expect(ids(await search('hamilton', {}, { user: 'B' })).sort()).toEqual([3, 5]);
    expect(ids(await search('hamilton')).sort()).toEqual([1, 2, 3]);
  });
});

describe('AC10: privacy', () => {
  const SECRET = 'zzquokkasecret';
  beforeEach(() => world([{ id: 1, feed: 1, title: `About ${SECRET}` }]));

  it('responses carry Cache-Control: no-store and no header holds the query', async () => {
    const r = await search(SECRET);
    expect(r.res.headers.get('Cache-Control')).toContain('no-store');
    expect([...r.res.headers.values()].join('\n')).not.toContain(SECRET);
  });

  it('the only log line is counts-only, and no log holds the query', async () => {
    const lines: string[] = [];
    for (const m of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, m).mockImplementation((...a: unknown[]) => {
        lines.push(
          a.map((x) => (x instanceof Error ? `${x.message}\n${x.stack}` : String(x))).join(' '),
        );
      });
    }
    const ok = await search(SECRET);
    expect(ok.res.status).toBe(200);
    const logged = lines.filter((l) => l.includes('"event":"search"'));
    expect(logged).toHaveLength(1);
    expect(Object.keys(JSON.parse(logged[0] as string)).sort()).toEqual([
      'event',
      'ms',
      'results',
      'rowsRead',
    ]);

    // A failing search: D1 throws an error that quotes the FTS expression, as a real FTS5 error does.
    const broken = new Proxy(env.DB, {
      get(target, key) {
        if (key === 'prepare') {
          return (text: string) =>
            text.includes('entry_search MATCH')
              ? {
                  bind: (...args: unknown[]) => ({
                    all: async () => {
                      throw new Error(`D1_ERROR: fts5: syntax error near "${String(args[0])}"`);
                    },
                  }),
                }
              : target.prepare(text);
        }
        const v = Reflect.get(target, key) as unknown;
        return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
      },
    });
    const bad = await search(
      `${SECRET} more`,
      {},
      { environment: { ...env, DB: broken } as typeof env },
    );
    expect(bad.res.status).toBe(500);
    expect(bad.text).not.toContain(SECRET);
    expect(lines.join('\n')).not.toContain(SECRET);
    expect(lines.some((l) => l.includes('unhandled error'))).toBe(true);
  });
});

describe('AC11: the daily read cap', () => {
  beforeEach(() => world([{ id: 1, feed: 1, title: 'Hamilton wins' }]));
  const day = (ms: number) => Math.floor(ms / 1000) - (Math.floor(ms / 1000) % 86_400);
  const setCounter = (count: number, windowStart = day(nowMs)) =>
    run(
      'INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET window_start = excluded.window_start, count = excluded.count',
      SEARCH_READS_KEY,
      windowStart,
      count,
    );
  const counter = async () =>
    (
      await db.first<{ count: number; window_start: number }>(
        sql('SELECT count, window_start FROM rate_limits WHERE key = ?', SEARCH_READS_KEY),
      )
    )?.count ?? 0;

  it('at or above the cap it is 429 rate_limited with Retry-After to 00:00 UTC, reading only the counter', async () => {
    await setCounter(SEARCH_DAILY_READS);
    const spy = vi.spyOn(Db.prototype, 'all');
    const firstSpy = vi.spyOn(Db.prototype, 'first');
    const r = await search('hamilton');
    expect(r.res.status).toBe(429);
    expect(r.json.error.code).toBe('rate_limited');
    const secs = Math.floor(nowMs / 1000);
    expect(r.res.headers.get('Retry-After')).toBe(String(86_400 - (secs % 86_400)));
    // No search statement, no scope lookup: only the counter was read.
    expect(spy.mock.calls.some(([s]) => s.sql.includes('entry_search'))).toBe(false);
    const reads = [
      ...firstSpy.mock.calls.map(([s]) => s.sql),
      ...spy.mock.calls.map(([s]) => s.sql),
    ];
    expect(reads.some((t) => t.includes('FROM rate_limits WHERE key'))).toBe(true);
    expect(reads.some((t) => /FROM (folders|subscriptions)/.test(t))).toBe(false);
    expect(await counter()).toBe(SEARCH_DAILY_READS);
  });

  it('below the cap the counter grows by the statement’s rows_read', async () => {
    await setCounter(1000);
    const expected = (await searchEntries(db, 'A', { match: '"hamilton"*', view: 'all' })).meta
      .rows_read as number;
    const r = await search('hamilton');
    expect(r.res.status).toBe(200);
    expect(await counter()).toBe(1000 + expected);
  });

  it('the counter resets with the UTC day', async () => {
    await setCounter(SEARCH_DAILY_READS + 5, day(nowMs) - 86_400);
    // Yesterday's window is over the cap but it is not today's: the search runs and restarts the count.
    const r = await search('hamilton');
    expect(r.res.status).toBe(200);
    const after = await counter();
    expect(after).toBeGreaterThan(0);
    expect(after).toBeLessThan(100);

    // And the day the cap is hit it stays hit until midnight, then clears.
    await setCounter(SEARCH_DAILY_READS);
    expect((await search('hamilton')).res.status).toBe(429);
    nowMs += 86_400_000;
    tokens.A = await seedSession('A', { now: Math.floor(nowMs / 1000) });
    expect((await search('hamilton')).res.status).toBe(200);
  });
});

describe('AC12: rows read in a seeded 4,000-entry database', () => {
  const N = 4_000;
  beforeEach(async () => {
    await world([]);
    // 20 feeds' worth of articles over feeds 1 to 4 (feeds 1 and 2 are the folder).
    await db.run(
      sql(
        `WITH RECURSIVE s(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM s WHERE i < ${N})
         INSERT INTO entries (id, feed_id, guid_hash, title, summary, content_html, published_at, fetched_at)
         SELECT i, 1 + (i % 4), 'g' || i,
                'Story number ' || i || CASE WHEN i % 1000 = 0 THEN ' quokka' ELSE '' END
                  || CASE WHEN i % 3 = 0 THEN ' common' ELSE '' END,
                'Summary ' || i, '<p>x</p>', ? - i * 60, ? - i * 60 FROM s`,
        BASE,
        BASE,
      ),
    );
    await run(
      `INSERT INTO user_entries (user_id, entry_id, feed_id, published_at, is_read)
       SELECT 'A', id, feed_id, published_at, id % 2 FROM entries`,
    );
    await run(
      "INSERT INTO entry_search (rowid, title, summary) SELECT id, title, COALESCE(summary, '') FROM entries",
    );
  });

  const matching = async (expr: string) =>
    (await db.all(sql('SELECT rowid FROM entry_search WHERE entry_search MATCH ?', expr))).rows
      .length;

  // Measured here: 3 metered rows per matching entry (the index row, the user_entries primary-key probe and the
  // sorter's row; ADR 0022 expected 1) plus about 4 per returned row. Spec 9.5 carries the figure.
  it.each([
    ['a rare word', '"quokka"*'],
    ['a common word', '"common"*'],
    ['no match', '"zzznothing"*'],
  ])(
    '%s: reads at most 3 x matches + 4 x results + 10, in All and in a folder',
    async (_n, expr) => {
      const inIndex = await matching(expr);
      for (const scope of [{ view: 'all' as const }, { view: 'folder' as const, id: 'f1' }]) {
        const page = await searchEntries(db, 'A', { match: expr, ...scope });
        const reads = Number(page.meta.rows_read);
        expect(reads, `${_n} ${scope.view}`).toBeLessThanOrEqual(
          3 * inIndex + 4 * page.items.length + 10,
        );
        if (inIndex === 0) expect(reads).toBeLessThanOrEqual(10);
        console.log(
          `AC12 ${_n} ${scope.view}: index ${inIndex}, results ${page.items.length}, rows read ${reads}`,
        );
      }
    },
  );

  it('the statement drives from entry_search with CROSS JOINs, so a miss never walks user_entries', async () => {
    const text = searchStatement('A', { match: '"x"', view: 'all' }).sql;
    expect(text).toMatch(
      /FROM entry_search WHERE entry_search MATCH \?\) k\s+CROSS JOIN user_entries/,
    );
    expect(text).toMatch(/CROSS JOIN entries e/);
    const plan = await db.all<{ detail: string }>(
      sql(`EXPLAIN QUERY PLAN ${text}`, '"x"', 'A', 51),
    );
    const details = plan.rows.map((r) => r.detail);
    const first = details.find((d) => /SCAN|SEARCH/.test(d)) ?? '';
    expect(first).toMatch(/entry_search|k/);
    expect(details.some((d) => /SCAN (ue|user_entries)/.test(d))).toBe(false);
  });
});
