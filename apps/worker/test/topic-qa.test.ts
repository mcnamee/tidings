import { env } from 'cloudflare:workers';
import { applyD1Migrations, createExecutionContext } from 'cloudflare:test';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiError, EntriesResponse, Entry, TopicsResponse, User } from '@tidings/shared';
import { TOPICS, TOPICS_VERSION } from '@tidings/shared';
import { createApp } from '../src/api/app';
import { SESSION_COOKIE } from '../src/auth/session';
import { Db, sql } from '../src/db';
import { Recommender } from '../src/recommend/entrypoint';
import {
  TAG_DAILY_NEURON_CAP,
  TAG_SPEND_KEY,
  runTagPending,
  tagUpperBound,
  type Tagger,
} from '../src/recommend/tag';
import { buildTagPrompt, packTopics, SOURCE_MODEL, topicSlugs } from '../src/recommend/topics';
import { seedSession, seedUser } from './support/seed';
import { seedDataset } from './support/seed-dataset';

// QA round 3 (TID-077 and TID-078): cases the engineer's topic-tagging, topic-filter and topic-counts
// tests do not cover, written by the tester. User A = 'seed-user' owns entries 1 to 500 (every 4th
// read); user B owns 1, 11 and 21. Workers AI is not available locally: taggers are fakes.
const A = 'seed-user';
const B = 'user-b';
const BASE = 1_760_000_000;
const NOW = BASE + 10_000;
const NOW_MS = NOW * 1000;
const db = new Db(env.DB);
const run = (s: string, ...p: (string | number | null)[]) => db.run(sql(s, ...p));
const all = async <T>(s: string, ...p: (string | number | null)[]) =>
  (await db.all<T>(sql(s, ...p))).rows;
const tokens: Record<string, string> = {};
const app = createApp({ clock: () => NOW_MS });

async function call(
  user: string | null,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const h = new Headers({ Origin: env.APP_ORIGIN, ...headers });
  if (user) h.set('Cookie', `${SESSION_COOKIE}=${tokens[user]}`);
  if (body !== undefined) h.set('Content-Type', 'application/json');
  const res = await app.fetch(
    new Request(`${env.APP_ORIGIN}${path}`, {
      method,
      headers: h,
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    }),
    env,
  );
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { res, json };
}
const code = (json: unknown) => (json as ApiError).error.code;

const topicsOf = async (id: number) =>
  (await all<{ topics: number | null }>('SELECT topics FROM entries WHERE id = ?', id))[0]
    ?.topics ?? null;
const counter = async (key: string) =>
  (await all<{ count: number }>('SELECT count FROM rate_limits WHERE key = ?', key))[0]?.count ?? 0;
const deps = (tagger: Tagger) => ({
  db,
  tagger,
  embedder: null,
  clock: () => NOW_MS,
  sleep: () => new Promise<void>(() => undefined),
  upgrade: false,
});
/** Only these entries are untagged (and unread); everything else is read and already tagged. */
async function only(ids: number[]) {
  await run('UPDATE entries SET topics = ?', packTopics([1], SOURCE_MODEL));
  await env.DB.exec('UPDATE user_entries SET is_read = 1');
  await run(
    'UPDATE entries SET topics = NULL WHERE id IN (SELECT value FROM json_each(?))',
    JSON.stringify(ids),
  );
  await run(
    'UPDATE user_entries SET is_read = 0 WHERE entry_id IN (SELECT value FROM json_each(?))',
    JSON.stringify(ids),
  );
}

beforeAll(async () => {
  await seedDataset();
  await seedUser(B);
  await run(
    'INSERT INTO subscriptions (id, user_id, feed_id, title_override, created_at) VALUES (?, ?, 1, NULL, ?)',
    'b-sub-1',
    B,
    BASE,
  );
  for (const i of [1, 11, 21]) {
    await run(
      'INSERT INTO user_entries (user_id, entry_id, feed_id, published_at, is_read) VALUES (?, ?, 1, ?, 0)',
      B,
      i,
      BASE - 1000 + i,
    );
  }
  tokens[A] = await seedSession(A, { now: BASE });
  tokens[B] = await seedSession(B, { now: BASE });
});
beforeEach(async () => {
  await env.DB.exec('DELETE FROM rate_limits');
});
afterEach(() => vi.restoreAllMocks());

describe('TID-077 AC6: the cap boundary is exact', () => {
  it('AC6: a call is made when spent + its upper bound is exactly the cap, and is refused one neuron later', async () => {
    const one = buildTagPrompt([{ title: 'Entry 500', summary: 'Summary of entry 500' }]);
    const upper = tagUpperBound(one);
    expect(Number.isInteger(upper)).toBe(false); // so "exactly the cap" needs a fractional counter
    // spent is stored as an integer, so the boundary is at floor(cap - upper).
    const room = Math.floor(TAG_DAILY_NEURON_CAP - upper);

    await only([500]);
    await run(
      'INSERT OR REPLACE INTO rate_limits (key, window_start, count) VALUES (?, ?, ?)',
      TAG_SPEND_KEY,
      NOW - (NOW % 86_400),
      room,
    );
    const calls: string[] = [];
    const tagger: Tagger = async (p) => {
      calls.push(p.user);
      return { text: '1: 13', usage: { prompt_tokens: 100, completion_tokens: 5 } };
    };
    const s = await runTagPending(deps(tagger));
    expect(calls).toHaveLength(1);
    expect(s.tagModel).toBe(1);

    await only([500]);
    await run('UPDATE rate_limits SET count = ? WHERE key = ?', room + 1, TAG_SPEND_KEY);
    calls.length = 0;
    const s2 = await runTagPending(deps(tagger));
    expect(calls).toHaveLength(0);
    expect(s2.tagModel).toBe(0);
    expect(s2.untagged).toBe(1); // no embedding either: stays NULL, nothing fails
    expect(await topicsOf(500)).toBeNull();
  });

  it('AC6: the counter is not touched by a run with nothing to tag', async () => {
    await only([]);
    await run(
      'INSERT OR REPLACE INTO rate_limits (key, window_start, count) VALUES (?, ?, (SELECT MAX(id) FROM entries))',
      'ai:tagseen',
      NOW,
    );
    const s = await runTagPending(deps(async () => ({ text: '' })));
    expect(s).toMatchObject({ entries: 0, calls: 0, rowsWritten: 0 });
    expect(await counter(TAG_SPEND_KEY)).toBe(0);
  });
});

describe('TID-077 AC5 and AC14: a hostile model never stores text or breaks a statement', () => {
  it('AC5: SQL in the model answer is only ever parsed, never executed or stored', async () => {
    await only([500, 499]);
    const marker = 'ZZ-MODEL-MARKER-ZZ';
    const tagger: Tagger = async () => ({
      text: `1: Robert'); DROP TABLE entries;--\n2: AI; ${marker}\n${marker}`,
    });
    await runTagPending(deps(tagger));
    expect((await all('SELECT COUNT(*) AS n FROM entries'))[0]).toMatchObject({ n: 500 });
    // 500 had no valid topic: no tag and no embedding, so it stays NULL; 499 got AI only.
    expect(await topicsOf(500)).toBeNull();
    expect(topicSlugs(await topicsOf(499))).toEqual(['ai']);
    // The marker is nowhere in the database.
    const dumps = {
      entries: (await env.DB.prepare('SELECT * FROM entries').all()).results,
      rate_limits: (await env.DB.prepare('SELECT * FROM rate_limits').all()).results,
      topic_vectors: (await env.DB.prepare('SELECT * FROM topic_vectors').all()).results,
      embed_queue: (await env.DB.prepare('SELECT * FROM embed_queue').all()).results,
    };
    for (const [t, rows] of Object.entries(dumps)) {
      expect(JSON.stringify(rows), t).not.toContain(marker);
    }
  });

  it('AC15: through the entrypoint, model text appears in no log line, warning or error', async () => {
    await only([500]);
    const marker = 'ZZ-MODEL-MARKER-ZZ';
    const spies = [
      vi.spyOn(console, 'log').mockImplementation(() => undefined),
      vi.spyOn(console, 'warn').mockImplementation(() => undefined),
      vi.spyOn(console, 'error').mockImplementation(() => undefined),
      vi.spyOn(console, 'info').mockImplementation(() => undefined),
    ];
    const ai = {
      run: async () => ({
        response: `1: AI ${marker}\n${marker}`,
        usage: { prompt_tokens: 50, completion_tokens: 5 },
      }),
    };
    const rec = new Recommender(createExecutionContext(), { ...env, AI: ai } as never);
    await rec.tagPending();
    // And once more when the call throws with the marker in the error.
    await only([500]);
    const bad = {
      run: async () => {
        throw new Error(marker);
      },
    };
    await new Recommender(createExecutionContext(), { ...env, AI: bad } as never).tagPending();
    const text = spies.flatMap((s) => s.mock.calls.map((c) => c.map(String).join(' '))).join('\n');
    expect(text).not.toContain(marker);
    expect(text).not.toContain('Entry 500');
  });
});

describe('TID-077 AC13: the entry endpoints', () => {
  it('AC13: GET /api/entries/:id carries topics as slugs, [] when untagged, and no raw packed value', async () => {
    await run('UPDATE entries SET topics = ? WHERE id = 3', packTopics([13, 12], SOURCE_MODEL));
    await run('UPDATE entries SET topics = NULL WHERE id = 5');
    await run('UPDATE entries SET topics = ? WHERE id = 6', packTopics([], SOURCE_MODEL));
    const three = (await call(A, 'GET', '/api/entries/3')).json as Entry;
    expect(three.topics).toEqual(['ai', 'technology']);
    expect(((await call(A, 'GET', '/api/entries/5')).json as Entry).topics).toEqual([]);
    expect(((await call(A, 'GET', '/api/entries/6')).json as Entry).topics).toEqual([]);
    const list = (await call(A, 'GET', '/api/entries?view=all&state=all&limit=10'))
      .json as EntriesResponse;
    for (const item of list.items) {
      expect(Array.isArray(item.topics)).toBe(true);
      expect(Object.keys(item)).not.toContain('topicsPacked');
      expect(JSON.stringify(item)).not.toMatch(/"topics":\d/);
    }
  });

  it('AC13: another user cannot read my entry (and its topics) by ID', async () => {
    await run('UPDATE entries SET topics = ? WHERE id = 7', packTopics([13], SOURCE_MODEL));
    expect((await call(B, 'GET', '/api/entries/7')).res.status).toBe(404);
  });

  it('AC13: GET /api/topics is 401 without a session, JSON, in display order, with the slug as id and no descriptions', async () => {
    expect((await call(null, 'GET', '/api/topics')).res.status).toBe(401);
    const { res, json } = await call(A, 'GET', '/api/topics');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    const body = json as TopicsResponse;
    expect(body.version).toBe(TOPICS_VERSION);
    expect(body.items.map((i) => i.id)).toEqual(TOPICS.map((t) => t.slug));
    expect(body.items.map((i) => i.name)).toEqual(TOPICS.map((t) => t.name));
    for (const i of body.items) expect(Object.keys(i).sort()).toEqual(['id', 'name']);
    // Write methods are not allowed on it.
    for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const r = await call(A, m, '/api/topics', {});
      expect([404, 405], m).toContain(r.res.status);
    }
  });
});

describe('TID-078 AC7: PATCH /api/me topicChips against hostile bodies', () => {
  const patch = (
    settings: unknown,
    user: string | null = A,
    headers: Record<string, string> = {},
  ) => call(user, 'PATCH', '/api/me', { settings }, headers);

  it.each([
    ['null', null],
    ['a string', 'ai'],
    ['an object', { ai: true }],
    ['a number', 13],
    ['numbers as IDs', [13, 21]],
    ['ids with the wrong case', ['AI']],
    ['a name instead of a slug', ['Formula 1']],
    ['nested arrays', [['ai']]],
    ['a duplicate', ['ai', 'ai']],
    ['an empty string', ['']],
    ['a prototype key', ['__proto__']],
    ['a constructor', ['constructor']],
    ['null inside', ['ai', null]],
    ['a very long slug', ['a'.repeat(100_000)]],
    ['29 entries', [...TOPICS.map((t) => t.slug), 'ai']],
  ])('AC7: %s is 400 validation_failed and changes nothing', async (_n, value) => {
    expect((await patch({ topicChips: ['sport'] })).res.status).toBe(200);
    const r = await patch({ topicChips: value });
    expect(r.res.status).toBe(400);
    expect(code(r.json)).toBe('validation_failed');
    const me = (await call(A, 'GET', '/api/me')).json as User;
    expect(me.settings.topicChips).toEqual(['sport']);
  });

  it('AC7: a stray setting next to topicChips is refused whole, and topicChips is not applied', async () => {
    await patch({ topicChips: ['ai'] });
    const r = await patch({ topicChips: ['sport'], notASetting: 1 });
    expect(r.res.status).toBe(400);
    expect(((await call(A, 'GET', '/api/me')).json as User).settings.topicChips).toEqual(['ai']);
  });

  it('AC7: all 28 in a new order are accepted and come back in that order; the empty list clears', async () => {
    const reversed = TOPICS.map((t) => t.slug).reverse();
    expect((await patch({ topicChips: reversed })).res.status).toBe(200);
    expect(((await call(A, 'GET', '/api/me')).json as User).settings.topicChips).toEqual(reversed);
    expect((await patch({ topicChips: [] })).res.status).toBe(200);
    expect(((await call(A, 'GET', '/api/me')).json as User).settings.topicChips).toEqual([]);
  });

  it('AC7: no session is 401, and a write with a foreign Origin is refused and changes nothing', async () => {
    expect((await patch({ topicChips: ['ai'] }, null)).res.status).toBe(401);
    await patch({ topicChips: ['sport'] });
    const r = await patch({ topicChips: ['ai'] }, A, { Origin: 'https://evil.example.com' });
    expect(r.res.status).toBeGreaterThanOrEqual(400);
    expect(r.res.status).toBeLessThan(500);
    expect(((await call(A, 'GET', '/api/me')).json as User).settings.topicChips).toEqual(['sport']);
  });

  it('AC7: another user does not see my chips, and mine are untouched by their save', async () => {
    await patch({ topicChips: ['ai', 'sport'] });
    await patch({ topicChips: ['gaming'] }, B);
    expect(((await call(A, 'GET', '/api/me')).json as User).settings.topicChips).toEqual([
      'ai',
      'sport',
    ]);
    expect(((await call(B, 'GET', '/api/me')).json as User).settings.topicChips).toEqual([
      'gaming',
    ]);
  });
});

describe('TID-078 AC2: the topic query parameter against hostile values', () => {
  it.each([
    'topic=ai&topic=sport',
    'topic=ai%00',
    'topic=ai%20',
    'topic=%20ai',
    'topic=ai;DROP%20TABLE%20entries',
    `topic=${'a'.repeat(5000)}`,
    'topic=__proto__',
    'topic=constructor',
    'topic=null',
    'topic=undefined',
    'topic=%27%20OR%201%3D1--',
  ])('%s is a 400 or a list holding only that topic, never a 500 or another topic', async (qs) => {
    const { res, json } = await call(A, 'GET', `/api/entries?view=all&state=all&limit=100&${qs}`);
    expect([200, 400], qs).toContain(res.status);
    if (res.status === 200) {
      for (const i of (json as EntriesResponse).items) {
        expect(
          i.topics.some((s) => s === 'ai' || s === 'sport'),
          qs,
        ).toBe(true);
      }
    }
    expect((await all('SELECT COUNT(*) AS n FROM entries'))[0]).toMatchObject({ n: 500 });
  });

  it('AC2: mark-all-read with a repeated or non-string topic is 400 and marks nothing', async () => {
    const before = (
      await all<{ n: number }>('SELECT COUNT(*) AS n FROM user_entries WHERE is_read = 1')
    )[0]!.n;
    for (const topic of [['ai'], ['ai', 'sport'], 13, null, {}, '']) {
      const r = await call(A, 'POST', '/api/entries/mark-all-read', {
        view: 'all',
        topic,
        before: new Date(NOW_MS).toISOString(),
      });
      expect([400], JSON.stringify(topic)).toContain(r.res.status);
    }
    const after = (
      await all<{ n: number }>('SELECT COUNT(*) AS n FROM user_entries WHERE is_read = 1')
    )[0]!.n;
    expect(after).toBe(before);
  });
});

describe('TID-077 AC1: migration 0013 on a populated 0012 database', () => {
  it('AC1: every existing row is kept as it was, topics is NULL, nothing is queued, and re-applying is harmless', async () => {
    const m13 = env.TEST_MIGRATIONS.find((m) => m.name.startsWith('0013'));
    if (!m13) throw new Error('0013 migration not found');
    // Back to the 0012 shape.
    await env.DB.exec('ALTER TABLE entries DROP COLUMN topics');
    await env.DB.exec('DROP TABLE topic_vectors');
    const snap = async () =>
      JSON.stringify([
        (await env.DB.prepare('SELECT * FROM entries ORDER BY id').all()).results,
        (await env.DB.prepare('SELECT * FROM user_entries ORDER BY user_id, entry_id').all())
          .results,
        (await env.DB.prepare('SELECT * FROM entry_embeddings ORDER BY entry_id').all()).results,
        (await env.DB.prepare('SELECT * FROM embed_queue ORDER BY entry_id').all()).results,
      ]);
    // Fill it with the awkward shapes: purged, no text, with embeddings, queued.
    await run('UPDATE entries SET purged_at = 5, content_html = NULL WHERE id % 50 = 0');
    await run('UPDATE entries SET title = NULL, summary = NULL WHERE id % 77 = 0');
    await run('INSERT OR REPLACE INTO entry_embeddings (entry_id, vec) VALUES (3, ?)', 'abc');
    await run('INSERT OR REPLACE INTO embed_queue (entry_id) VALUES (4)');
    const before = JSON.parse(await snap()) as Record<string, unknown>[][];
    expect(before[0]!.length).toBe(500);

    await applyD1Migrations(env.DB, [{ name: '0013_rerun', queries: m13.queries }]);

    const after = JSON.parse(await snap()) as Record<string, unknown>[][];
    expect(after[0]).toEqual(before[0]!.map((r) => ({ ...r, topics: null })));
    expect(after[1]).toEqual(before[1]);
    expect(after[2]).toEqual(before[2]);
    expect(after[3]).toEqual(before[3]); // nothing queued by the migration
    expect((await all('SELECT * FROM topic_vectors')).length).toBe(0);
    const col = await all<{ name: string; notnull: number; dflt_value: string | null }>(
      "SELECT name, \"notnull\", dflt_value FROM pragma_table_info('entries') WHERE name = 'topics'",
    );
    expect(col).toEqual([{ name: 'topics', notnull: 0, dflt_value: null }]);
    const idx = await all<{ name: string }>(
      `SELECT il.name FROM pragma_index_list('entries') il
        WHERE EXISTS (SELECT 1 FROM pragma_index_info(il.name) ii WHERE ii.name = 'topics')`,
    );
    expect(idx).toEqual([]);
    // The tag step works straight away on the migrated database.
    const s = await runTagPending(
      deps(async (p) => ({
        text: p.user
          .split('\n')
          .map((_, i) => `${i + 1}: 13`)
          .join('\n'),
      })),
    );
    expect(s.tagModel).toBeGreaterThan(0);
  });
});
