import { env } from 'cloudflare:workers';
import type {
  ApiError,
  Counts,
  EntriesResponse,
  HideRuleRequest,
  HideRuleResponse,
  HideScope,
  HiddenCountResponse,
  TopicCounts,
} from '@tidings/shared';
import { topicIdOfSlug } from '@tidings/shared';
import { createApp } from '../../src/api/app';
import { SESSION_COOKIE } from '../../src/auth/session';
import { Db, sql } from '../../src/db';
import { packTopics, SOURCE_MODEL } from '../../src/recommend/topics';
import { seedSession, seedUser } from './seed';

/**
 * TID-079 test harness: a small library for user `u1` (and `u2`), with the owner's two cases built in
 * (World news and News / Aus folders, a Formula 1 folder, an OzBargain feed and a second deals feed).
 * Entries are inserted straight into D1 (hidden = 0) so that rule changes are what hides them.
 */
export const db = new Db(env.DB);
export const NOW = 1_800_000_000; // epoch seconds, the fixed clock
export const app = createApp({ clock: () => NOW * 1000 });
export const run = (s: string, ...p: (string | number | null)[]) => db.run(sql(s, ...p));
export const all = async <T>(s: string, ...p: (string | number | null)[]) =>
  (await db.all<T>(sql(s, ...p))).rows;

export const U1 = 'u1';
export const U2 = 'u2';
export const tokens: Record<string, string> = {};

/** Feeds: id, folder (null = none). Subscription IDs are `sub-<feed id>` for u1 and `b-sub-<id>` for u2. */
export const FEEDS = {
  world: { id: 1, folder: 'f-world', title: 'BBC World' },
  aus: { id: 2, folder: 'f-aus', title: 'ABC Australia' },
  f1: { id: 3, folder: 'f-f1', title: 'F1 Feed' },
  oz: { id: 4, folder: 'f-deals', title: 'OzBargain' },
  other: { id: 5, folder: null, title: 'Other Deals' },
  tech: { id: 6, folder: null, title: 'Tech' },
} as const;
export type FeedKey = keyof typeof FEEDS;
export const FOLDERS = [
  ['f-world', 'World news'],
  ['f-aus', 'News / Aus'],
  ['f-f1', 'Formula 1'],
  ['f-deals', 'Deals'],
] as const;
export const sub = (k: FeedKey, user = U1) =>
  user === U1 ? `sub-${FEEDS[k].id}` : `b-sub-${FEEDS[k].id}`;

export const topic = (...slugs: string[]) =>
  packTopics(
    slugs.map((s) => topicIdOfSlug(s) as number),
    SOURCE_MODEL,
  );

export async function reset(): Promise<void> {
  for (const t of [
    'hide_rules',
    'news_events',
    'rate_limits',
    'sessions',
    'engagement',
    'entry_search',
    'embed_queue',
    'image_queue',
    'user_entries',
    'entries',
    'subscriptions',
    'folders',
    'feeds',
    'users',
  ]) {
    await env.DB.exec(`DELETE FROM ${t}`);
  }
  await seedUser(U1);
  await seedUser(U2);
  for (const [id, name] of FOLDERS) {
    await run(
      'INSERT INTO folders (id, user_id, name, created_at) VALUES (?, ?, ?, 0)',
      id,
      U1,
      name,
    );
    await run(
      'INSERT INTO folders (id, user_id, name, created_at) VALUES (?, ?, ?, 0)',
      `b-${id}`,
      U2,
      name,
    );
  }
  for (const f of Object.values(FEEDS)) {
    await run(
      "INSERT INTO feeds (id, url, title, next_fetch_at, state, created_at) VALUES (?, ?, ?, 0, 'ok', 0)",
      f.id,
      `https://feed${f.id}.example.com/rss`,
      f.title,
    );
    await run(
      'INSERT INTO subscriptions (id, user_id, feed_id, folder_id, created_at) VALUES (?, ?, ?, ?, 0)',
      `sub-${f.id}`,
      U1,
      f.id,
      f.folder,
    );
    await run(
      'INSERT INTO subscriptions (id, user_id, feed_id, folder_id, created_at) VALUES (?, ?, ?, ?, 0)',
      `b-sub-${f.id}`,
      U2,
      f.id,
      f.folder ? `b-${f.folder}` : null,
    );
  }
  tokens[U1] = await seedSession(U1, { now: NOW });
  tokens[U2] = await seedSession(U2, { now: NOW });
}

let nextEntry = 1;
export interface EntrySeed {
  feed: FeedKey;
  title: string;
  summary?: string | null;
  topics?: number | null;
  read?: boolean;
  /** Seconds before NOW (default: newer entries get smaller ages in insertion order). */
  age?: number;
  users?: string[];
  hidden?: number;
}

/** Inserts an entry and a `user_entries` row for each user (default u1 only). Returns the entry id. */
export async function addEntry(e: EntrySeed): Promise<number> {
  const id = nextEntry++;
  const published = NOW - (e.age ?? 10_000 - id);
  await run(
    `INSERT INTO entries (id, feed_id, guid_hash, url, title, summary, topics, published_at, fetched_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    FEEDS[e.feed].id,
    `g-${id}`,
    `https://x.example.com/${id}`,
    e.title,
    e.summary ?? null,
    e.topics ?? null,
    published,
    published,
  );
  await run(
    'INSERT INTO entry_search (rowid, title, summary) VALUES (?, ?, ?)',
    id,
    e.title,
    e.summary ?? '',
  );
  for (const user of e.users ?? [U1]) {
    await run(
      'INSERT INTO user_entries (user_id, entry_id, feed_id, published_at, is_read, hidden) VALUES (?, ?, ?, ?, ?, ?)',
      user,
      id,
      FEEDS[e.feed].id,
      published,
      e.read ? 1 : 0,
      e.hidden ?? 0,
    );
  }
  return id;
}

export async function call<T = unknown>(
  user: string,
  method: string,
  path: string,
  body?: unknown,
) {
  const headers = new Headers({
    Origin: env.APP_ORIGIN,
    Cookie: `${SESSION_COOKIE}=${tokens[user]}`,
  });
  if (method !== 'GET') headers.set('Content-Type', 'application/json');
  const res = await app.fetch(
    new Request(`${env.APP_ORIGIN}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    env,
  );
  const text = await res.text();
  return { res, json: (text ? JSON.parse(text) : null) as T & ApiError };
}

export const scope = {
  all: { kind: 'all' } as HideScope,
  folder: (id: string): HideScope => ({ kind: 'folder', id }),
  feed: (k: FeedKey, user = U1): HideScope => ({ kind: 'feed', id: sub(k, user) }),
};
export const topicRule = (s: HideScope, slug: string): HideRuleRequest => ({
  scope: s,
  match: { kind: 'topic', topic: slug },
});
export const keywordRule = (
  s: HideScope,
  text: string,
  field: 'title' | 'title_summary' = 'title',
): HideRuleRequest => ({ scope: s, match: { kind: 'keyword', text, in: field } });

export async function addRule(user: string, req: HideRuleRequest) {
  const r = await call<HideRuleResponse>(user, 'POST', '/api/hide-rules', req);
  if (r.res.status !== 201)
    throw new Error(`create failed: ${r.res.status} ${JSON.stringify(r.json)}`);
  return r.json;
}

/** Every page of a list, until `nextCursor` is null. Returns entry IDs (strings), newest first. */
export async function ids(user: string, qs: string): Promise<string[]> {
  const out: string[] = [];
  let cursor: string | null = null;
  for (let guard = 0; guard < 50; guard++) {
    const r: { res: Response; json: EntriesResponse & ApiError } = await call(
      user,
      'GET',
      `/api/entries?${qs}&limit=100${cursor ? `&cursor=${cursor}` : ''}`,
    );
    if (r.res.status !== 200)
      throw new Error(`list ${qs}: ${r.res.status} ${JSON.stringify(r.json)}`);
    out.push(...r.json.items.map((i) => i.id));
    cursor = r.json.nextCursor;
    if (cursor === null) return out;
  }
  throw new Error('did not end');
}
export const counts = async (user = U1) => (await call<Counts>(user, 'GET', '/api/counts')).json;
export const topicCounts = async (user = U1) =>
  (await call<TopicCounts>(user, 'GET', '/api/counts/topics')).json;
export const hiddenCount = async (qs: string, user = U1) =>
  (await call<HiddenCountResponse>(user, 'GET', `/api/counts/hidden?${qs}`)).json;
export const hiddenOf = async (entryId: number, user = U1) =>
  (
    await all<{ hidden: number }>(
      'SELECT hidden FROM user_entries WHERE user_id = ? AND entry_id = ?',
      user,
      entryId,
    )
  )[0]?.hidden;
export const s = (n: number) => String(n);
