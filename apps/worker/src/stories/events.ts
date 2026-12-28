/**
 * The read side of developing stories (TID-089, ADR 0026 sections 4 to 6, spec 8.5, 8.6). Everything a
 * list or the story screen shows is built from the caller's own `user_entries` rows (`user_id = ?` in the
 * join): `news_events` is global and holds no user data, and its `members` / `feed_ids` only pre-filter
 * candidates (they are never returned).
 */
import {
  BREAKING_CANDIDATES,
  BREAKING_FRESH_S,
  BREAKING_MAX,
  BREAKING_MIN_ARTICLES,
  BREAKING_MIN_SOURCES,
  BREAKING_WINDOW_S,
  EVENT_HEADLINES,
  EVENT_SCREEN_MAX,
  type DevelopingStory,
  type EventArticle,
  type EntrySummary,
} from '@tidings/shared';
import { Db, sql, toIso, type EntrySummaryRow, type FeedLabel } from '../db';
import { summaryOf } from '../entries/summary';
import { topicSlugs } from '../recommend/topics';

export interface EventRow extends EntrySummaryRow {
  fetched_at: number;
  read_at: number | null;
  story_id: number | null;
  event_id: number;
  /** The stored embedding, when asked for (the Recommended order scores a card's members). */
  vec?: string | null;
}

export interface EventData {
  id: number;
  heading: string | null;
  /** The caller's visible articles fetched at or before the snapshot, newest published first. */
  members: EventRow[];
}

export interface Read<T> {
  value: T;
  rowsRead: number;
}

const rowsRead = (m: { rows_read?: unknown }) => Number(m.rows_read ?? 0);

/** The caller's visible articles of these developing stories (about 3 rows read each). */
export async function loadEventMembers(
  db: Db,
  userId: string,
  ids: readonly number[],
  asOf: number,
  withVec = false,
): Promise<Read<Map<number, EventRow[]>>> {
  const out = new Map<number, EventRow[]>();
  if (ids.length === 0) return { value: out, rowsRead: 0 };
  const { rows, meta } = await db.all<EventRow>(
    sql(
      'SELECT e.id AS entry_id, ue.feed_id, ue.published_at, e.fetched_at, ue.is_read, ue.is_starred, ' +
        'ue.hidden, ue.read_at, e.title, e.author, e.url, e.summary, e.image_url, e.topics, e.story_id, ' +
        'e.event_id' +
        (withVec ? ', ee.vec AS vec' : '') +
        // CROSS JOIN fixes the order: the stories, their entries by `entries_event`, then the user's rows.
        ' FROM json_each(?) j CROSS JOIN entries e ON e.event_id = j.value AND e.event_id IS NOT NULL' +
        ' CROSS JOIN user_entries ue ON ue.user_id = ? AND ue.entry_id = e.id' +
        (withVec ? ' LEFT JOIN entry_embeddings ee ON ee.entry_id = e.id' : '') +
        ' WHERE ue.hidden = 0 AND e.fetched_at <= ? ORDER BY ue.published_at DESC, e.id DESC',
      JSON.stringify(ids),
      userId,
      asOf,
    ),
  );
  for (const r of rows) {
    const list = out.get(r.event_id);
    if (list) list.push(r);
    else out.set(r.event_id, [r]);
  }
  return { value: out, rowsRead: rowsRead(meta) };
}

/** Headings of these developing stories (1 row each). */
export async function loadHeadings(
  db: Db,
  ids: readonly number[],
): Promise<Read<Map<number, string | null>>> {
  if (ids.length === 0) return { value: new Map(), rowsRead: 0 };
  const { rows, meta } = await db.all<{ id: number; heading: string | null }>(
    sql(
      'SELECT id, heading FROM news_events WHERE id IN (SELECT value FROM json_each(?))',
      JSON.stringify(ids),
    ),
  );
  return { value: new Map(rows.map((r) => [r.id, r.heading])), rowsRead: rowsRead(meta) };
}

/**
 * The breaking rule (Q35), PURE: at least {@link BREAKING_MIN_ARTICLES} of the caller's articles fetched in
 * the last {@link BREAKING_WINDOW_S} from at least {@link BREAKING_MIN_SOURCES} feeds, the newest within
 * {@link BREAKING_FRESH_S}, and at least one unread; at most {@link BREAKING_MAX}, the most articles in the
 * window first, then the newest.
 */
export function pickBreaking(events: readonly EventData[], asOf: number): EventData[] {
  const scored: { e: EventData; n: number; newest: number }[] = [];
  for (const e of events) {
    const recent = e.members.filter((m) => m.fetched_at > asOf - BREAKING_WINDOW_S);
    if (recent.length < BREAKING_MIN_ARTICLES) continue;
    if (new Set(recent.map((m) => m.feed_id)).size < BREAKING_MIN_SOURCES) continue;
    const newest = Math.max(...recent.map((m) => m.fetched_at));
    if (newest < asOf - BREAKING_FRESH_S) continue;
    if (!e.members.some((m) => m.is_read === 0)) continue;
    scored.push({ e, n: recent.length, newest });
  }
  return scored
    .sort((a, b) => b.n - a.n || b.newest - a.newest || b.e.id - a.e.id)
    .slice(0, BREAKING_MAX)
    .map((x) => x.e);
}

/** The breaking developing stories of this caller at `asOf`, biggest first. */
export async function loadBreaking(
  db: Db,
  userId: string,
  asOf: number,
  withVec = false,
): Promise<Read<EventData[]>> {
  const candidates = await db.all<{ id: number; heading: string | null }>(
    sql(
      'SELECT id, heading FROM news_events INDEXED BY news_events_last WHERE last_at >= ? ' +
        'AND members >= ? AND json_array_length(feed_ids) >= ? ORDER BY members DESC, last_at DESC, id DESC LIMIT ?',
      asOf - BREAKING_FRESH_S,
      BREAKING_MIN_ARTICLES,
      BREAKING_MIN_SOURCES,
      BREAKING_CANDIDATES,
    ),
  );
  let read = rowsRead(candidates.meta);
  const members = await loadEventMembers(
    db,
    userId,
    candidates.rows.map((c) => c.id),
    asOf,
    withVec,
  );
  read += members.rowsRead;
  const events = candidates.rows.map((c) => ({
    id: c.id,
    heading: c.heading,
    members: members.value.get(c.id) ?? [],
  }));
  return { value: pickBreaking(events, asOf), rowsRead: read };
}

/**
 * The stored AI heading, else the newest title of the largest TID-086 story among the caller's own
 * articles, else their newest title. Computed per reader, so it never carries a feed they don't follow.
 */
export function headingOf(heading: string | null, members: readonly EventRow[]): string {
  if (heading) return heading;
  const sizes = new Map<number, number>();
  for (const m of members) {
    if (m.story_id !== null) sizes.set(m.story_id, (sizes.get(m.story_id) ?? 0) + 1);
  }
  let top: number | null = null;
  let size = 1;
  for (const [story, n] of sizes) {
    if (n > size) {
      top = story;
      size = n;
    }
  }
  const pick = members.find((m) => m.story_id === top && top !== null && m.title?.trim());
  return (pick ?? members.find((m) => m.title?.trim()))?.title?.trim() || 'Untitled article';
}

/** A member shown in a folder or topic list: in the view, and unread at the snapshot. */
export function qualifiesForCard(
  m: EventRow,
  scope: { feedIds?: ReadonlySet<number>; topic?: string; asOf: number },
): boolean {
  if (scope.feedIds && !scope.feedIds.has(m.feed_id)) return false;
  if (scope.topic !== undefined && !topicSlugs(m.topics).includes(scope.topic)) return false;
  return m.is_read === 0 || (m.read_at !== null && m.read_at >= scope.asOf);
}

const isSummary = (s: EntrySummary | null): s is EntrySummary => s !== null;

/**
 * The developing story as a list shows it. `inView` is the members that count here (all of them for the
 * section; the qualifying ones for a card), in the order the headlines follow. `headlines` are the first
 * {@link EVENT_HEADLINES} of `headlineRows`.
 */
export function developingStory(
  event: EventData,
  inView: readonly EventRow[],
  headlineRows: readonly EventRow[],
  labels: ReadonlyMap<number, FeedLabel>,
): DevelopingStory {
  const own = inView.filter((m) => labels.has(m.feed_id));
  const all = event.members.filter((m) => labels.has(m.feed_id));
  const summary = (m: EventRow): EntrySummary | null => {
    const label = labels.get(m.feed_id);
    return label ? summaryOf(m, label) : null;
  };
  const members: EventArticle[] = own.map((m) => ({
    id: String(m.entry_id),
    subscriptionId: (labels.get(m.feed_id) as FeedLabel).subscriptionId,
    isRead: m.is_read === 1,
  }));
  return {
    id: String(event.id),
    heading: headingOf(event.heading, all),
    unread: own.filter((m) => m.is_read === 0).length,
    total: all.length,
    sources: new Set(own.map((m) => m.feed_id)).size,
    newestAt: toIso(Math.max(0, ...own.map((m) => m.published_at))),
    headlines: headlineRows.map(summary).filter(isSummary).slice(0, EVENT_HEADLINES),
    members,
  };
}

/**
 * The story screen's rows: newest first, at most {@link EVENT_SCREEN_MAX}, with the reports of one TID-086
 * story adjacent at their newest one's position. `storyKeys` groups them without exposing a story label.
 */
export function orderForScreen(members: readonly EventRow[]): {
  rows: EventRow[];
  storyKeys: (string | null)[];
} {
  const top = members.slice(0, EVENT_SCREEN_MAX);
  const byStory = new Map<number, EventRow[]>();
  for (const m of top) {
    if (m.story_id === null) continue;
    const list = byStory.get(m.story_id);
    if (list) list.push(m);
    else byStory.set(m.story_id, [m]);
  }
  const rows: EventRow[] = [];
  const storyKeys: (string | null)[] = [];
  const done = new Set<number>();
  let next = 0;
  for (const m of top) {
    if (m.story_id === null) {
      rows.push(m);
      storyKeys.push(null);
      continue;
    }
    if (done.has(m.story_id)) continue;
    done.add(m.story_id);
    const group = byStory.get(m.story_id) as EventRow[];
    const key = group.length > 1 ? `s${++next}` : null;
    for (const g of group) {
      rows.push(g);
      storyKeys.push(key);
    }
  }
  return { rows, storyKeys };
}
