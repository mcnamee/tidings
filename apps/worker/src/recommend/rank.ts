/**
 * The recommended list (TID-067, ADR 0018, spec 8.6). Unread only, scoped to `userId`.
 *
 * Phase 1 ranks the newest {@link CANDIDATE_LIMIT} unread entries of the view by
 * `cosine(profile, entry) + freshness`; phase 2 serves the rest newest first, so nothing is
 * unreachable. The cursor of phase 1 freezes the clock (`t`) and the candidate boundary, so a page
 * boundary is an exact position `(score, id)` that does not move while the user scrolls, and an entry
 * marked read meanwhile only drops out. A cursor of phase 2 is an ordinary newest-first cursor.
 */
import { TOPIC_SCAN_LIMIT } from '@tidings/shared';
import {
  Db,
  decodeJsonCursor,
  encodeCursor,
  encodeJsonCursor,
  listEntries,
  sql,
  TOPIC_MATCH,
  readEventIds,
  topicIdFor,
  ValidationError,
  type EntryPage,
  type EntrySummaryRow,
  type ListEntriesParams,
  type SqlValue,
} from '../db';
import { encodeGroupedCursor } from '../db/cursor';
import {
  assemble,
  byStory,
  cursorCarry,
  eventPlacement,
  outsideEvents,
  type EventPlan,
  listGroupedNewest,
  loadMembers,
  type GroupedItem,
  type GroupedPage,
  type MemberRow,
} from '../stories/lists';
import type { EventRow } from '../stories/events';
import { blendScore, CANDIDATE_LIMIT, scoreKey } from './score';
import { decodeProfile, dotEncoded } from './vector';

/** Extra candidates allowed on later pages for entries that arrived after the first page. */
const ARRIVAL_SLACK = 200;

interface RankCursor {
  /** Frozen clock, epoch seconds. */
  t: number;
  /** Position of the last item served: score key and entry id. */
  s: number;
  i: number;
  /** Boundary of the ranked set: its oldest candidate (published_at, entry id). */
  bp: number;
  bi: number;
  /** 1 when older unread entries exist beyond the boundary. */
  x: 0 | 1;
  /** TID-086: 1 for a grouped list's cursor. A grouped cursor is not valid for an ungrouped list, nor the reverse. */
  g?: 1;
  /** TID-089: developing stories left out (All) and shown as cards (folder and topic lists). */
  ev?: number[];
  k?: number[];
}

function parseRankCursor(raw: Record<string, unknown>): RankCursor {
  const ints = ['t', 's', 'i', 'bp', 'bi'] as const;
  for (const k of ints) {
    if (!Number.isSafeInteger(raw[k])) throw malformed();
  }
  if (raw.x !== 0 && raw.x !== 1) throw malformed();
  if (raw.g !== undefined && raw.g !== 1) throw malformed();
  readEventIds(raw.ev);
  readEventIds(raw.k);
  if (raw.g !== 1 && (raw.ev !== undefined || raw.k !== undefined)) throw malformed();
  if ((raw.t as number) < 0 || (raw.i as number) < 0 || (raw.bp as number) < 0) throw malformed();
  return raw as unknown as RankCursor;
}

const malformed = () => new ValidationError('Malformed cursor', { field: 'cursor' });

export interface RecommendedParams extends Omit<ListEntriesParams, 'unreadOnly'> {
  /** Base64 float32 profile text from `user_profiles.vec`. */
  profile: string;
  /** Seconds; ignored when the cursor carries its own frozen clock. */
  now: number;
  /** Test hook: the ranked set size, default {@link CANDIDATE_LIMIT}. */
  candidateLimit?: number;
  /** TID-086: build cards (spec 8.6). The result is then a {@link GroupedPage}. */
  group?: boolean;
  /** TID-089: the developing stories of a grouped list. */
  events?: EventPlan;
}

const SELECT_ROW =
  'SELECT ue.entry_id, ue.feed_id, ue.published_at, ue.is_read, ue.is_starred, ue.hidden, ' +
  'e.title, e.author, e.url, e.summary, e.image_url, e.topics, e.story_id ';

/** The user's stored profile, or null when none has been built. One row read. */
export async function loadProfile(
  db: Db,
  userId: string,
): Promise<{ vec: string; signals: number } | null> {
  return db.first<{ vec: string; signals: number }>(
    sql('SELECT vec, signals FROM user_profiles WHERE user_id = ?', userId),
  );
}

export async function listRecommended(
  db: Db,
  userId: string,
  params: RecommendedParams & { group: true },
): Promise<GroupedPage>;
export async function listRecommended(
  db: Db,
  userId: string,
  params: RecommendedParams,
): Promise<EntryPage & { rowsRead: number }>;
export async function listRecommended(
  db: Db,
  userId: string,
  params: RecommendedParams,
): Promise<(EntryPage & { rowsRead: number }) | GroupedPage> {
  const { view, limit } = params;
  const profile = decodeProfile(params.profile);
  if (!profile) throw new Error('unreadable profile');
  const grouped = params.group === true;

  let cursor: RankCursor | null = null;
  if (params.cursor) {
    const raw = decodeJsonCursor(params.cursor);
    if (raw.m !== 'r') {
      // Phase 2: an ordinary newest-first cursor over the older unread entries (a grouped one carries `a`).
      if (grouped) {
        return listGroupedNewest(db, userId, {
          view,
          ...(params.id === undefined ? {} : { id: params.id }),
          ...(params.topic === undefined ? {} : { topic: params.topic }),
          limit,
          cursor: params.cursor,
          now: params.now,
          ...(params.events ? { events: params.events } : {}),
        });
      }
      const page = await listEntries(db, userId, { ...params, unreadOnly: true });
      return { ...page, rowsRead: Number(page.meta.rows_read ?? 0) };
    }
    cursor = parseRankCursor(raw);
    if ((cursor.g === 1) !== grouped) throw malformed();
  }
  const t = cursor?.t ?? params.now;
  const cap = params.candidateLimit ?? CANDIDATE_LIMIT;

  // Candidates: unread rows of the view, newest first, with the embedding beside each.
  type Cand = { id: number; p: number; v: string | null; sid: number | null; eid?: number | null };
  let cands: Cand[];
  let meta: EntryPage['meta'];
  let bp = cursor?.bp ?? 0;
  let bi = cursor?.bi ?? 0;
  let more: 0 | 1 = cursor?.x ?? 0;
  let ranked: Cand[];

  if (params.topic !== undefined) {
    // TID-078 (ADR 0021 section 7): the matching entries among the newest TOPIC_SCAN_LIMIT unread rows
    // are the candidates (at most `cap` of them). `entries.topics` is not indexed, so the scan is bounded
    // and every scanned row comes back with a match flag; only matches read their embedding. When the
    // ranked set stops short of the end of the scan, or the scan did not reach the end of the index, the
    // boundary is the last row it covered, and phase 2 (the topic scan) carries on below it.
    const topicId = topicIdFor(view, params.topic);
    const match = TOPIC_MATCH('e.topics');
    const binds: SqlValue[] = [userId];
    let scan =
      'SELECT entry_id, published_at FROM user_entries INDEXED BY ue_unread_all ' +
      'WHERE user_id = ? AND is_read = 0 AND hidden = 0';
    if (cursor) {
      scan += ' AND (published_at, entry_id) >= (?, ?)';
      binds.push(cursor.bp, cursor.bi);
    }
    const scanLimit = cursor ? TOPIC_SCAN_LIMIT + ARRIVAL_SLACK : TOPIC_SCAN_LIMIT + 1;
    scan += ' ORDER BY published_at DESC, entry_id DESC LIMIT ' + scanLimit;
    const res = await db.all<Cand & { m: number }>(
      sql(
        'SELECT k.entry_id AS id, k.published_at AS p, ' +
          match +
          ' AS m, ee.vec AS v, e.story_id AS sid, e.event_id AS eid FROM (' +
          scan +
          ') k JOIN entries e ON e.id = k.entry_id ' +
          'LEFT JOIN entry_embeddings ee ON ee.entry_id = k.entry_id AND ' +
          match +
          ' ORDER BY k.published_at DESC, k.entry_id DESC',
        // Positional: the flag in the select list, then the scan, then the join condition.
        topicId,
        topicId,
        topicId,
        ...binds,
        topicId,
        topicId,
        topicId,
      ),
    );
    meta = res.meta;
    if (cursor) {
      ranked = res.rows.filter((r) => r.m === 1);
    } else {
      const beyond = res.rows.length > TOPIC_SCAN_LIMIT;
      const scanned = beyond ? res.rows.slice(0, TOPIC_SCAN_LIMIT) : res.rows;
      const matches = scanned.filter((r) => r.m === 1);
      if (matches.length > cap) {
        ranked = matches.slice(0, cap);
        const last = ranked[cap - 1] as { id: number; p: number };
        bp = last.p;
        bi = last.id;
        more = 1;
      } else {
        ranked = matches;
        const last = scanned[scanned.length - 1];
        if (beyond && last) {
          bp = last.p;
          bi = last.id;
          more = 1;
        }
      }
    }
    cands = ranked;
  } else {
    const binds: SqlValue[] = [userId];
    const index = view === 'feed' ? 'ue_unread_feed' : 'ue_unread_all';
    // TID-086: a grouped list also needs each candidate's story label, one more `entries` row per candidate.
    let text =
      'SELECT ue.entry_id AS id, ue.published_at AS p, ee.vec AS v, ' +
      (grouped ? 'e.story_id AS sid, e.event_id AS eid' : 'NULL AS sid, NULL AS eid') +
      ' FROM user_entries ue INDEXED BY ' +
      index +
      (grouped ? ' JOIN entries e ON e.id = ue.entry_id' : '') +
      ' LEFT JOIN entry_embeddings ee ON ee.entry_id = ue.entry_id WHERE ue.user_id = ? AND ue.is_read = 0 AND ue.hidden = 0';
    if (view === 'feed') {
      text += ' AND ue.feed_id = ?';
      binds.push(Number(params.id));
    } else if (view === 'folder') {
      text +=
        ' AND ue.feed_id IN (SELECT feed_id FROM subscriptions WHERE user_id = ? AND folder_id = ?)';
      binds.push(userId, String(params.id));
    }
    if (cursor) {
      text += ' AND (ue.published_at, ue.entry_id) >= (?, ?)';
      binds.push(cursor.bp, cursor.bi);
    }
    text += ' ORDER BY ue.published_at DESC, ue.entry_id DESC LIMIT ?';
    binds.push(cursor ? cap + ARRIVAL_SLACK : cap + 1);

    const res = await db.all<Cand>(sql(text, ...binds));
    meta = res.meta;
    cands = res.rows;
    ranked = cands;
    if (!cursor && cands.length > cap) {
      ranked = cands.slice(0, cap);
      const last = ranked[cap - 1] as { id: number; p: number };
      bp = last.p;
      bi = last.id;
      more = 1;
    }
  }

  const scored: { id: number; key: number; sid: number | null; eid: number | null }[] = [];
  for (const c of ranked) {
    const cos = c.v === null ? null : dotEncoded(profile, c.v);
    const key = scoreKey(blendScore(cos, c.p, t));
    if (cursor && (key > cursor.s || (key === cursor.s && c.id >= cursor.i))) continue;
    scored.push({ id: c.id, key, sid: c.sid, eid: c.eid ?? null });
  }
  scored.sort((a, b) => b.key - a.key || b.id - a.id);

  if (grouped) {
    return groupRanked(db, userId, params, profile, {
      t,
      scored,
      more,
      bp,
      bi,
      rowsRead: Number(meta.rows_read ?? 0),
    });
  }

  const page = scored.slice(0, limit);
  const last = page[page.length - 1];
  let nextCursor: string | null = null;
  if (scored.length > limit && last) {
    nextCursor = encodeJsonCursor({ m: 'r', t, s: last.key, i: last.id, bp, bi, x: more });
  } else if (more === 1) {
    nextCursor = encodeCursor({ p: bp, i: bi });
  }

  if (page.length === 0)
    return { items: [], nextCursor, meta, rowsRead: Number(meta.rows_read ?? 0) };
  const detail = await db.all<EntrySummaryRow>(
    sql(
      SELECT_ROW +
        'FROM user_entries ue JOIN entries e ON e.id = ue.entry_id ' +
        'WHERE ue.user_id = ? AND ue.entry_id IN (SELECT value FROM json_each(?))',
      userId,
      JSON.stringify(page.map((s) => s.id)),
    ),
  );
  const byId = new Map(detail.rows.map((r) => [r.entry_id, r]));
  const items = page.flatMap((s) => {
    const r = byId.get(s.id);
    return r ? [r] : [];
  });
  return {
    items,
    nextCursor,
    meta: detail.meta,
    rowsRead: Number(meta.rows_read ?? 0) + Number(detail.meta.rows_read ?? 0),
  };
}

/**
 * The grouped Recommended page (TID-086, spec 8.6). The scan is the first `2 x limit + 1` ranked rows after
 * the cursor. A story's members are in the order the list would show them: those inside the ranked set
 * (published at or after the boundary `(bp, bi)`) by score, best first, then the others newest first. So a
 * card sits at its best-scored member and the older members follow it. Scores use the page's frozen clock, so
 * a member read since the first page keeps its place.
 */
async function groupRanked(
  db: Db,
  userId: string,
  params: RecommendedParams,
  profile: Float32Array,
  r: {
    t: number;
    scored: { id: number; key: number; sid: number | null; eid: number | null }[];
    more: 0 | 1;
    bp: number;
    bi: number;
    rowsRead: number;
  },
): Promise<GroupedPage> {
  const { limit } = params;
  const scan = r.scored.slice(0, 2 * limit + 1);
  const stories = [...new Set(scan.flatMap((x) => (x.sid === null ? [] : [x.sid])))];
  const members = await loadMembers(
    db,
    userId,
    {
      view: params.view,
      ...(params.id === undefined ? {} : { id: params.id }),
      ...(params.topic === undefined ? {} : { topic: params.topic }),
      asOf: r.t,
    },
    stories,
    true,
  );
  let rowsRead = r.rowsRead + members.rowsRead;

  const inRanked = (m: MemberRow) =>
    m.published_at > r.bp || (m.published_at === r.bp && m.entry_id >= r.bi);
  const keyOf = (m: MemberRow) =>
    scoreKey(blendScore(m.vec ? dotEncoded(profile, m.vec) : null, m.published_at, r.t));
  // The list's order of a group of rows: the ranked ones by score, then the rest newest first.
  const listOrder = <T extends MemberRow>(rows: readonly T[]): T[] => [
    ...rows
      .filter(inRanked)
      .map((m) => ({ m, key: keyOf(m) }))
      .sort((a, b) => b.key - a.key || b.m.entry_id - a.m.entry_id)
      .map((x) => x.m),
    // `rows` is newest first already, so the rest keep that order.
    ...rows.filter((m) => !inRanked(m)),
  ];
  const plan = params.events;
  const ordered = new Map<number, MemberRow[]>();
  for (const [story, rows] of byStory(outsideEvents(members.rows, plan))) {
    ordered.set(story, listOrder(rows));
  }
  const cards = new Map<number, EventRow[]>();
  for (const [event, rows] of plan?.cards ?? []) {
    cards.set(event, listOrder(rows as readonly (EventRow & MemberRow)[]));
  }

  const { placed, byId } = assemble(
    scan.map((x) => ({ id: x.id, storyId: x.sid, eventId: x.eid })),
    ordered,
    limit,
    eventPlacement(plan, cards),
  );
  // Carded rows are full list rows already.
  for (const rows of cards.values()) {
    for (const m of rows) byId.set(m.entry_id, m as unknown as MemberRow);
  }

  // The columns of every placed row: a member's row already has them; the rest are one lookup.
  const rows = new Map<number, EntrySummaryRow>(byId);
  const missing = placed.items.map((p) => p.id).filter((id) => !rows.has(id));
  if (missing.length > 0) {
    const detail = await db.all<EntrySummaryRow>(
      sql(
        SELECT_ROW +
          'FROM user_entries ue JOIN entries e ON e.id = ue.entry_id ' +
          'WHERE ue.user_id = ? AND ue.entry_id IN (SELECT value FROM json_each(?))',
        userId,
        JSON.stringify(missing),
      ),
    );
    rowsRead += Number(detail.meta.rows_read ?? 0);
    for (const d of detail.rows) rows.set(d.entry_id, d);
  }
  const items: GroupedItem[] = placed.items.flatMap((p) => {
    const row = rows.get(p.id);
    if (!row) return [];
    return [
      {
        row,
        members: p.kind === 'lead' ? p.memberIds.flatMap((id) => byId.get(id) ?? []) : [],
        ...(p.kind === 'event' ? { eventId: p.eventId } : {}),
      },
    ];
  });

  const last = scan[placed.used - 1];
  let nextCursor: string | null = null;
  if (last && placed.used < r.scored.length) {
    nextCursor = encodeJsonCursor({
      m: 'r',
      t: r.t,
      s: last.key,
      i: last.id,
      bp: r.bp,
      bi: r.bi,
      x: r.more,
      g: 1,
      ...eventFields(plan),
    });
  } else if (r.more === 1) {
    // The ranked part is used up: carry on newest first below its boundary (spec 8.6).
    nextCursor = encodeGroupedCursor({ p: r.bp, i: r.bi, a: r.t, ...cursorCarry(plan) });
  }
  return { items, nextCursor, rowsRead };
}

/** A Recommended cursor's developing-story IDs (`ev` because `x` already means "more beyond"). */
function eventFields(plan: EventPlan | undefined): { ev?: number[]; k?: number[] } {
  const { x, k } = cursorCarry(plan);
  return { ...(x.length ? { ev: x } : {}), ...(k.length ? { k } : {}) };
}
