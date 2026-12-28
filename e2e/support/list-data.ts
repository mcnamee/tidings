import { runSql, SEED_USER_ID } from './auth-state.ts';

// Folders, feeds and articles for the owner that the E2E database starts with (TID-018). Specs that
// add rows remove them again with `clearListData()` so the resting state stays "an owner, nothing
// else". Setup only: never build these statements from page input.

const q = (s: string) => `'${s.replaceAll("'", "''")}'`;

export interface SeedFolder {
  id: string;
  name: string;
}
export interface SeedSub {
  id: string;
  feedId: number;
  title: string;
  folderId?: string;
}
export interface SeedEntry {
  id: number;
  feedId: number;
  title: string;
  summary?: string;
  author?: string;
  url?: string;
  /** The article's preview image (TID-075 screenshots, intercepted in the browser). */
  imageUrl?: string;
  /** Raw feed HTML, as stored (TID-019). */
  contentHtml?: string;
  publishedAt: number;
  isRead?: boolean;
  /** Packed `entries.topics` (TID-078); see {@link packTopics}. Omitted = not tagged. */
  topics?: number;
  /** TID-086: the entry's story label (the lead's entry ID); omitted = in no story. */
  storyId?: number;
  /** TID-089: the entry's developing story; its `news_events` row is written from `events`. */
  eventId?: number;
}

/** The packed value of up to 3 topic IDs (ai 13, formula-1 21, uk-politics 28, technology 12), source "model". */
export function packTopics(...ids: number[]): number {
  return ids.slice(0, 3).reduce((v, id, i) => v | (id << (8 * i)), 1 << 24);
}

export function seedListData(data: {
  folders?: SeedFolder[];
  subs?: SeedSub[];
  entries?: SeedEntry[];
  /** TID-089: developing stories, with their stored headings. Members are the entries with this `eventId`. */
  events?: { id: number; heading: string }[];
}): void {
  const sql: string[] = [];
  for (const f of data.folders ?? []) {
    sql.push(
      `INSERT INTO folders (id, user_id, name, created_at) VALUES (${q(f.id)}, ${q(SEED_USER_ID)}, ${q(f.name)}, 0);`,
    );
  }
  for (const s of data.subs ?? []) {
    // next_fetch_at far in the future: the refresh cron never picks these feeds up.
    sql.push(
      `INSERT INTO feeds (id, url, title, next_fetch_at, state, last_success_at, created_at) VALUES (${s.feedId}, ${q(`https://e2e-${s.feedId}.example.com/rss`)}, ${q(s.title)}, 9999999999, 'ok', 1, 0);`,
      `INSERT INTO subscriptions (id, user_id, feed_id, folder_id, created_at) VALUES (${q(s.id)}, ${q(SEED_USER_ID)}, ${s.feedId}, ${s.folderId ? q(s.folderId) : 'NULL'}, 0);`,
    );
  }
  for (const e of data.entries ?? []) {
    sql.push(
      `INSERT INTO entries (id, feed_id, guid_hash, url, title, author, summary, content_html, image_url, published_at, fetched_at, topics, story_id, event_id) VALUES (${e.id}, ${e.feedId}, ${q(`e2e-guid-${e.id}`)}, ${e.url ? q(e.url) : 'NULL'}, ${q(e.title)}, ${e.author ? q(e.author) : 'NULL'}, ${e.summary ? q(e.summary) : 'NULL'}, ${e.contentHtml ? q(e.contentHtml) : 'NULL'}, ${e.imageUrl ? q(e.imageUrl) : 'NULL'}, ${e.publishedAt}, ${e.publishedAt}, ${e.topics ?? 'NULL'}, ${e.storyId ?? 'NULL'}, ${e.eventId ?? 'NULL'});`,
      `INSERT INTO user_entries (user_id, entry_id, feed_id, published_at, is_read) VALUES (${q(SEED_USER_ID)}, ${e.id}, ${e.feedId}, ${e.publishedAt}, ${e.isRead ? 1 : 0});`,
      // TID-080: what the owner holds is searchable (ADR 0022).
      `INSERT INTO entry_search (rowid, title, summary) VALUES (${e.id}, ${q(e.title)}, ${q(e.summary ?? '')});`,
    );
  }
  for (const ev of data.events ?? []) {
    const members = (data.entries ?? []).filter((e) => e.eventId === ev.id);
    const times = members.map((e) => e.publishedAt);
    sql.push(
      `INSERT INTO news_events (id, heading, heading_src, members, feed_ids, first_at, last_at) VALUES (${ev.id}, ${q(ev.heading)}, 1, ${members.length}, ${q(JSON.stringify([...new Set(members.map((e) => e.feedId))]))}, ${Math.min(...times)}, ${Math.max(...times)});`,
    );
  }
  if (sql.length > 0) runSql(sql.join(' '));
}

export function clearListData(): void {
  runSql(
    'DELETE FROM hide_rules; DELETE FROM news_events; DELETE FROM entry_search; DELETE FROM user_entries; DELETE FROM entries; DELETE FROM subscriptions; DELETE FROM folders; DELETE FROM feeds;',
  );
}
