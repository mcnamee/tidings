import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { ApiError, EntriesResponse } from '@tidings/shared';
import { createApp } from '../src/api/app';
import { SESSION_COOKIE } from '../src/auth/session';
import { Db, sql } from '../src/db';
import { runProfiles } from '../src/recommend/profile';
import { DIMS, encodeEmbedding } from '../src/recommend/vector';
import { seedSession, seedUser } from './support/seed';

// QA round 3 (TID-067, ADR 0018): cases the engineer's recommended.test.ts does not cover, written by
// the tester. User A = 'seed-user' owns entries 1 to 500 (folder 1 = feeds 1-3); user B owns 1, 11, 21.
// Workers AI is not available locally; where a test needs a binding it is a spy that must not be called.
const A = 'seed-user';
const B = 'user-b';
const BASE = 1_760_000_000;
const NOW = BASE + 10_000;
const NOW_MS = NOW * 1000;
const db = new Db(env.DB);
const run = (s: string, ...p: (string | number | null)[]) => db.run(sql(s, ...p));
const tokens: Record<string, string> = {};
const app = createApp({ clock: () => NOW_MS });

function vec(seed: number): number[] {
  let x = seed;
  return Array.from({ length: DIMS }, () => {
    x = (x * 1_103_515_245 + 12_345) % 2_147_483_648;
    return x / 2_147_483_648 - 0.5;
  });
}
const TOPIC_X = vec(1000);
const TOPIC_Y = vec(2000);
const isX = (id: number) => id % 3 === 0;
const entryVec = (id: number) =>
  (isX(id) ? TOPIC_X : TOPIC_Y).map((b, i) => b + 0.3 * (vec(id)[i] as number));

async function api(
  user: string,
  path: string,
  init: { method?: string; body?: unknown } = {},
  environment: typeof env = env,
) {
  const headers = new Headers({
    Origin: environment.APP_ORIGIN,
    Cookie: `${SESSION_COOKIE}=${tokens[user]}`,
  });
  if (init.body !== undefined) headers.set('Content-Type', 'application/json');
  const res = await app.fetch(
    new Request(`${environment.APP_ORIGIN}${path}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    }),
    environment,
  );
  const text = await res.text();
  return { res, json: (text ? JSON.parse(text) : null) as EntriesResponse & ApiError };
}
const q = (extra = '') => `/api/entries?view=all&state=unread&sort=recommended${extra}`;

beforeAll(async () => {
  for (const line of env.SEED_SQL.split('\n')) if (line.trim()) await env.DB.exec(line);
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
  for (let i = 1; i <= 500; i++) {
    await run(
      'INSERT OR REPLACE INTO entry_embeddings (entry_id, vec) VALUES (?, ?)',
      i,
      encodeEmbedding(entryVec(i)),
    );
  }
  // 25 signals on topic X for A, and a profile built from them.
  for (const id of Array.from({ length: 500 }, (_, i) => i + 1)
    .filter(isX)
    .slice(0, 25)) {
    await run(
      `INSERT INTO engagement (user_id, entry_id, feed_id, title, opened_at, last_at, embedding)
       VALUES (?, ?, 1, ?, ?, ?, ?)`,
      A,
      id,
      `Title ${id}`,
      NOW - 100,
      NOW - 100,
      encodeEmbedding(entryVec(id)),
    );
  }
  await runProfiles({ db, embedder: null, clock: () => NOW_MS });
});

describe('TID-067 AC1: nothing a user does calls Workers AI', () => {
  it('AC1: lists (newest and recommended), the single entry, read state, engagement, counts and mark-all-read never touch the AI binding', async () => {
    const aiRun = vi.fn(async () => {
      throw new Error('Workers AI must not be called from a user request');
    });
    const spyEnv = { ...env, AI: { run: aiRun } } as unknown as typeof env;

    const first = await api(A, q('&limit=20'), {}, spyEnv);
    expect(first.res.status).toBe(200);
    expect(first.json.sort).toBe('recommended');
    const second = await api(A, q(`&limit=20&cursor=${first.json.nextCursor}`), {}, spyEnv);
    expect(second.res.status).toBe(200);
    expect(
      (await api(A, '/api/entries?view=all&state=unread&limit=5', {}, spyEnv)).res.status,
    ).toBe(200);
    expect((await api(A, '/api/entries/3', {}, spyEnv)).res.status).toBe(200);
    expect(
      (
        await api(
          A,
          '/api/entries/3/engagement',
          { method: 'POST', body: { kind: 'open' } },
          spyEnv,
        )
      ).res.status,
    ).toBe(200);
    expect(
      (
        await api(
          A,
          '/api/entries/read-state',
          { method: 'POST', body: { entryIds: ['4'], isRead: true } },
          spyEnv,
        )
      ).res.status,
    ).toBe(200);
    expect((await api(A, '/api/counts', {}, spyEnv)).res.status).toBe(200);
    expect(
      (
        await api(
          A,
          '/api/entries/mark-all-read',
          {
            method: 'POST',
            body: { view: 'feed', id: 'seed-sub-9', before: new Date(BASE * 1000).toISOString() },
          },
          spyEnv,
        )
      ).res.status,
    ).toBe(200);
    expect(aiRun).not.toHaveBeenCalled();
  });
});

describe('TID-067 AC4: paging edges', () => {
  it('AC4: walking the whole Recommended list in odd-sized pages returns every unread article exactly once, ranked part first', async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let guard = 0; guard < 200; guard++) {
      const { res, json } = await api(A, q(`&limit=7${cursor ? `&cursor=${cursor}` : ''}`));
      expect(res.status).toBe(200);
      expect(json.items.length).toBeLessThanOrEqual(7);
      seen.push(...json.items.map((i) => i.id));
      cursor = json.nextCursor;
      if (cursor === null) break;
    }
    expect(cursor).toBeNull();
    expect(new Set(seen).size).toBe(seen.length);
    const unread = (
      await db.all<{ entry_id: number }>(
        sql('SELECT entry_id FROM user_entries WHERE user_id = ? AND is_read = 0', A),
      )
    ).rows.map((r) => String(r.entry_id));
    expect([...seen].sort()).toEqual([...unread].sort());
    // The ranked part comes first: the first articles are the engaged topic.
    expect(seen.slice(0, 20).every((id) => isX(Number(id)))).toBe(true);
  });

  it('AC4: one article per page gives the same order as one big page', async () => {
    const big = (await api(A, q('&limit=40'))).json.items.map((i) => i.id);
    const one: string[] = [];
    let cursor: string | null = null;
    for (let n = 0; n < 40; n++) {
      const { json } = await api(A, q(`&limit=1${cursor ? `&cursor=${cursor}` : ''}`));
      one.push(...json.items.map((i) => i.id));
      cursor = json.nextCursor;
      if (cursor === null) break;
    }
    expect(one).toEqual(big);
  });

  it('AC4: limit must be 1 to 100 for a Recommended list too', async () => {
    for (const bad of ['0', '101', '-1', 'abc', '1.5']) {
      expect((await api(A, q(`&limit=${bad}`))).res.status, bad).toBe(400);
    }
    expect((await api(A, q('&limit=100'))).json.items).toHaveLength(100);
  });

  it('AC4: a page that is the last one returns a null cursor, and a Recommended list of an empty view is empty with no cursor', async () => {
    // Feed 10 belongs to A but has no unread rows once every row is read.
    await run(
      "UPDATE user_entries SET is_read = 1 WHERE user_id = ? AND feed_id = (SELECT feed_id FROM subscriptions WHERE id = 'seed-sub-10')",
      A,
    );
    const { res, json } = await api(
      A,
      '/api/entries?view=feed&id=seed-sub-10&state=unread&sort=recommended',
    );
    expect(res.status).toBe(200);
    expect(json.items).toEqual([]);
    expect(json.nextCursor).toBeNull();
    expect(json.sort).toBe('recommended');
    await run(
      "UPDATE user_entries SET is_read = 0 WHERE user_id = ? AND feed_id = (SELECT feed_id FROM subscriptions WHERE id = 'seed-sub-10') AND entry_id % 4 <> 0",
      A,
    );
  });
});

describe('TID-067 AC10: isolation of the new input', () => {
  it("AC10: user B presenting A's recommended cursor never receives an entry that is not B's", async () => {
    const first = await api(A, q('&limit=10'));
    expect(first.json.nextCursor).toBeTruthy();
    const mine = new Set(['1', '11', '21']);
    for (const qs of [
      q(`&cursor=${first.json.nextCursor}`),
      `/api/entries?view=all&state=unread&cursor=${first.json.nextCursor}`,
    ]) {
      const { res, json } = await api(B, qs);
      expect([200, 400], qs).toContain(res.status);
      if (res.status === 200)
        for (const i of json.items) expect(mine.has(i.id), `${i.id} in ${qs}`).toBe(true);
    }
  });

  it('AC10: a forged cursor with huge or negative numbers is a 400 or a normal page, never a 500', async () => {
    const forge = (o: unknown) =>
      btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    for (const o of [
      { m: 'r', t: -1, s: -1, i: -1, bp: -1, bi: -1, x: 1 },
      { m: 'r', t: 1e300, s: 1e300, i: 1e300, bp: 1e300, bi: 1e300, x: 0 },
      { m: 'r', t: 'a', s: 'b', i: 'c', bp: 'd', bi: 'e', x: 'f' },
      { m: 'r', t: NOW, s: 0, i: 0, bp: 0, bi: 0, x: 1 },
      { m: 'r' },
      { m: 'x', t: NOW },
      [],
      null,
    ]) {
      const { res, json } = await api(A, q(`&cursor=${forge(o)}`));
      expect([200, 400], JSON.stringify(o)).toContain(res.status);
      if (res.status === 200) expect(Array.isArray(json.items)).toBe(true);
    }
    expect((await api(A, q('&cursor=%00'))).res.status).toBe(400);
    expect((await api(A, q(`&cursor=${'A'.repeat(5000)}`))).res.status).toBe(400);
  });

  it('AC10: without a session the Recommended list is 401, and a folder or feed of another user is 404 with no sort fields', async () => {
    const res = await app.fetch(new Request(`${env.APP_ORIGIN}${q()}`), env);
    expect(res.status).toBe(401);
    const other = await api(
      B,
      '/api/entries?view=feed&id=seed-sub-1&state=unread&sort=recommended',
    );
    expect(other.res.status).toBe(404);
    expect(other.json.items).toBeUndefined();
  });
});
