/**
 * Grouped unread lists (TID-086, ADR 0024 section 4, spec 8.6). Every query is scoped to the caller: the
 * scan reads the caller's unread index, and members come only through the caller's `user_entries` rows
 * (`user_id = ?` in the join), so another user's feeds, read state and hide rules never reach a card.
 *
 * Three steps: scan (at most `2 x limit + 1` rows, the ungrouped queries with a wider page), members (one
 * query for the scanned rows' stories), place (`./place.ts`, pure).
 */
import { STORY_MAX_PANELS } from '@tidings/shared';
import {
  Db,
  decodeCursor,
  decodeGroupedCursor,
  encodeGroupedCursor,
  listEntries,
  sql,
  TOPIC_MATCH,
  topicIdFor,
  encodeCursor,
  type EntrySummaryRow,
  type EntryView,
  type SqlValue,
} from '../db';
import { placeRows, type EventPlacement, type ScanRow, type StoryMember } from './place';
import type { EventRow } from './events';

/** A card, or a plain row when `members` is empty; a developing-story card when `eventId` is set. */
export interface GroupedItem {
  row: EntrySummaryRow;
  members: EntrySummaryRow[];
  eventId?: number;
}

/**
 * TID-089: how developing stories shape this page. `excluded` are in the Breaking News section; `cards` are
 * shown inline, each with its qualifying articles in newest-first order (the Recommended order re-sorts
 * them by score).
 */
export interface EventPlan {
  excluded: ReadonlySet<number>;
  cards: ReadonlyMap<number, readonly EventRow[]>;
}

/** The placement view of a plan: each card sits at its first article. */
export function eventPlacement(
  plan: EventPlan | undefined,
  cards: ReadonlyMap<number, readonly EventRow[]> = plan?.cards ?? new Map(),
): EventPlacement | undefined {
  if (!plan) return undefined;
  const first = new Map<number, number>();
  for (const [event, rows] of cards) {
    const lead = rows[0];
    if (lead) first.set(event, lead.entry_id);
  }
  return { excluded: plan.excluded, cards: first };
}

/** Story members that are not in an excluded or carded developing story (those appear there instead). */
export function outsideEvents<T extends { event_id?: number | null }>(
  rows: readonly T[],
  plan: EventPlan | undefined,
): readonly T[] {
  if (!plan) return rows;
  return rows.filter(
    (r) =>
      r.event_id === null ||
      r.event_id === undefined ||
      (!plan.excluded.has(r.event_id) && !plan.cards.has(r.event_id)),
  );
}

export interface GroupedPage {
  items: GroupedItem[];
  nextCursor: string | null;
  /** Rows read by the scan, the member query and any detail query. */
  rowsRead: number;
}

export interface GroupedParams {
  view: EntryView;
  id?: string | number;
  topic?: string;
  limit: number;
  cursor?: string | null;
  /** Epoch seconds: the snapshot time for a first page. A cursor carries its own. */
  now: number;
  /** TID-089: the developing stories of this list (a cursor carries their IDs, the caller loads the cards). */
  events?: EventPlan;
}

/** What the member query needs to know about the list. */
export interface MemberScope {
  view: EntryView;
  id?: string | number;
  topic?: string;
  /** The snapshot: epoch seconds. */
  asOf: number;
}

export interface MemberRow extends EntrySummaryRow {
  story_id: number;
  read_at: number | null;
  /** The stored embedding, when asked for (the Recommended order scores members). */
  vec?: string | null;
}

/**
 * The qualifying members of `storyIds` for this caller: in the same view (a folder's feeds) and topic,
 * visible (`hidden = 0`), fetched at or before the snapshot and unread at it (`is_read = 0` or read at or
 * after it). Newest first. Reads about 3 rows per member (the index entry, the entry, the user row).
 */
export async function loadMembers(
  db: Db,
  userId: string,
  scope: MemberScope,
  storyIds: readonly number[],
  withVec = false,
): Promise<{ rows: MemberRow[]; rowsRead: number }> {
  if (storyIds.length === 0) return { rows: [], rowsRead: 0 };
  const binds: SqlValue[] = [JSON.stringify(storyIds), userId, scope.asOf, scope.asOf];
  let text =
    'SELECT e.id AS entry_id, ue.feed_id, ue.published_at, ue.is_read, ue.is_starred, ue.hidden, ' +
    'ue.read_at, e.title, e.author, e.url, e.summary, e.image_url, e.topics, e.story_id, e.event_id' +
    (withVec ? ', ee.vec AS vec' : '') +
    // CROSS JOIN fixes the order: the stories, then their entries by `entries_story`, then the user's rows
    // (left to itself the planner walks every `user_entries` row of the user).
    ' FROM json_each(?) j CROSS JOIN entries e ON e.story_id = j.value AND e.story_id IS NOT NULL' +
    ' CROSS JOIN user_entries ue ON ue.user_id = ? AND ue.entry_id = e.id' +
    (withVec ? ' LEFT JOIN entry_embeddings ee ON ee.entry_id = e.id' : '') +
    ' WHERE 1 = 1' +
    ' AND ue.hidden = 0 AND e.fetched_at <= ? AND (ue.is_read = 0 OR ue.read_at >= ?)';
  if (scope.view === 'folder') {
    text +=
      ' AND ue.feed_id IN (SELECT feed_id FROM subscriptions WHERE user_id = ? AND folder_id = ?)';
    binds.push(userId, String(scope.id));
  } else if (scope.view === 'feed') {
    text += ' AND ue.feed_id = ?';
    binds.push(Number(scope.id));
  }
  if (scope.topic !== undefined) {
    const topicId = topicIdFor(scope.view, scope.topic);
    text += ' AND ' + TOPIC_MATCH('e.topics');
    binds.push(topicId, topicId, topicId);
  }
  text += ' ORDER BY ue.published_at DESC, e.id DESC';
  const { rows, meta } = await db.all<MemberRow>(sql(text, ...binds));
  return { rows, rowsRead: Number(meta.rows_read ?? 0) };
}

/** Groups member rows by story, in the order the rows came. */
export function byStory<T extends { story_id: number | null }>(rows: readonly T[]) {
  const out = new Map<number, T[]>();
  for (const r of rows) {
    if (r.story_id === null) continue;
    const list = out.get(r.story_id);
    if (list) list.push(r);
    else out.set(r.story_id, [r]);
  }
  return out;
}

/**
 * Turns scanned rows into items. `fullRow` gives a placed row's columns: the scanned row itself for the
 * newest-first scan, a detail lookup for the ranked one. `ordered` is a story's members in the list's order.
 */
export function assemble(
  scan: readonly ScanRow[],
  membersByStory: Map<number, MemberRow[]>,
  limit: number,
  events?: EventPlacement,
): { placed: ReturnType<typeof placeRows>; byId: Map<number, MemberRow> } {
  const byId = new Map<number, MemberRow>();
  const lists = new Map<number, StoryMember[]>();
  for (const [story, rows] of membersByStory) {
    lists.set(
      story,
      rows.map((r) => {
        byId.set(r.entry_id, r);
        return { id: r.entry_id, unread: r.is_read === 0 };
      }),
    );
  }
  return { placed: placeRows(scan, lists, limit, STORY_MAX_PANELS, events), byId };
}

/** The newest-first grouped page (All, a folder, or All with a topic). */
export async function listGroupedNewest(
  db: Db,
  userId: string,
  params: GroupedParams,
): Promise<GroupedPage> {
  const { limit } = params;
  const cursor = params.cursor ? decodeGroupedCursor(params.cursor) : null;
  const asOf = cursor?.a ?? params.now;
  const scanLimit = 2 * limit + 1;

  const scan = await listEntries(db, userId, {
    view: params.view,
    ...(params.id === undefined ? {} : { id: params.id }),
    unreadOnly: true,
    limit: scanLimit,
    maxLimit: scanLimit,
    cursor: cursor ? encodeCursor({ p: cursor.p, i: cursor.i }) : null,
    ...(params.topic === undefined ? {} : { topic: params.topic }),
  });
  let rowsRead = Number(scan.meta.rows_read ?? 0);

  const stories = [
    ...new Set(
      scan.items.flatMap((r) =>
        r.story_id === null || r.story_id === undefined ? [] : [r.story_id],
      ),
    ),
  ];
  const members = await loadMembers(
    db,
    userId,
    {
      view: params.view,
      ...(params.id === undefined ? {} : { id: params.id }),
      ...(params.topic === undefined ? {} : { topic: params.topic }),
      asOf,
    },
    stories,
  );
  rowsRead += members.rowsRead;

  const scanRows: ScanRow[] = scan.items.map((r) => ({
    id: r.entry_id,
    storyId: r.story_id ?? null,
    eventId: r.event_id ?? null,
  }));
  const plan = params.events;
  const { placed, byId } = assemble(
    scanRows,
    byStory(outsideEvents(members.rows, plan)),
    limit,
    eventPlacement(plan),
  );

  const rowOf = new Map(scan.items.map((r) => [r.entry_id, r]));
  const items: GroupedItem[] = placed.items.map((p) => ({
    row: rowOf.get(p.id) as EntrySummaryRow,
    members: p.kind === 'lead' ? p.memberIds.flatMap((id) => byId.get(id) ?? []) : [],
    ...(p.kind === 'event' ? { eventId: p.eventId } : {}),
  }));
  const carry = cursorCarry(plan);

  let nextCursor: string | null = null;
  if (placed.items.length >= limit) {
    // The page filled: continue after the last scanned row it used, if anything follows it.
    const last = scan.items[placed.used - 1];
    if (last && (placed.used < scan.items.length || scan.nextCursor !== null)) {
      nextCursor = encodeGroupedCursor({
        p: last.published_at,
        i: last.entry_id,
        a: asOf,
        ...carry,
      });
    }
  } else if (scan.nextCursor !== null) {
    // The scan came to its end first (skipped rows, or a topic scan limit): carry on from where it stopped.
    const c = decodeCursor(scan.nextCursor);
    nextCursor = encodeGroupedCursor({ p: c.p, i: c.i, a: asOf, ...carry });
  }
  return { items, nextCursor, rowsRead };
}

/** The IDs a cursor carries for the next page. */
export function cursorCarry(plan: EventPlan | undefined): { x: number[]; k: number[] } {
  return { x: [...(plan?.excluded ?? [])], k: [...(plan?.cards.keys() ?? [])] };
}
