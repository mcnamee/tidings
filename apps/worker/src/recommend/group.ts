/**
 * The story grouping step (TID-086, ADR 0024 section 3, spec 7.7): the D1 side of the pure matching rule in
 * `./stories.ts`. It runs right after an embed run that stored embeddings, in its own invocation per chunk
 * (`Recommender.groupEntries`). It makes no AI call and writes only `entries.story_id`, `entries.event_id`
 * and `news_events` (never a `user_entries` row). Every statement is parameterised. TID-089 (ADR 0026) runs
 * the developing-story rule over the same pool, after the story rule, and writes both labels in one batch.
 */
import { GROUP_CHUNK, STORY_CANDIDATES } from '@tidings/shared';
import { Db, sql, type Meta, type Statement } from '../db';
import { DEFAULT_EVENT_PARAMS, groupEvents, type EventEntry, type EventParams } from './events';
import {
  DEFAULT_STORY_PARAMS,
  groupBatch,
  prepareEntries,
  type StoryParams,
  type StoryRow,
} from './stories';

export interface GroupSummary {
  /** Entries given to the call. */
  entries: number;
  /** Entries put in a story. */
  joined: number;
  newStories: number;
  /** Embedded entries read as the pool. */
  candidates: number;
  rowsRead: number;
  rowsWritten: number;
  /** TID-089: counts only. */
  eventJoined: number;
  eventSeeded: number;
  eventAbsorbed: number;
  eventsTouched: number;
}

export interface GroupDeps {
  db: Db;
  params?: StoryParams;
  eventParams?: EventParams;
  /** Epoch milliseconds (default the wall clock): the developing-story absorb window. */
  clock?: () => number;
  /** TID-089 backfill: label developing stories only; `story_id` is not touched. */
  eventsOnly?: boolean;
}

const count = (m: Meta | undefined, key: 'rows_read' | 'rows_written'): number =>
  Number(m?.[key] ?? 0);

interface PoolRow {
  id: number;
  feed_id: number;
  story_id: number | null;
  event_id: number | null;
  fetched_at: number;
  vec: string;
}

/**
 * The pool in one statement: the newest `STORY_CANDIDATES` embedded entries by entry ID (the primary key
 * order of `entry_embeddings`, so it reads exactly that many rows and never walks the table; IDs grow with
 * `fetched_at`, and the window is applied in the matching rule), plus the batch's own entries wherever they
 * are. About 2 rows read per entry: the embedding and its `entries` row.
 */
export const POOL_SQL =
  'SELECT ee.entry_id AS id, e.feed_id, e.story_id, e.event_id, e.fetched_at, ee.vec FROM entry_embeddings ee ' +
  'JOIN entries e ON e.id = ee.entry_id ORDER BY ee.entry_id DESC LIMIT ?';

/** The batch's own entries wherever they are (they are normally inside the newest rows already). */
export const BATCH_SQL =
  'SELECT ee.entry_id AS id, e.feed_id, e.story_id, e.event_id, e.fetched_at, ee.vec FROM entry_embeddings ee ' +
  'JOIN entries e ON e.id = ee.entry_id WHERE ee.entry_id IN (SELECT value FROM json_each(?))';

/** The labels, in one statement: a label is only ever set where it is NULL. 2 rows written per entry. */
export const WRITE_SQL =
  'UPDATE entries SET story_id = json_extract(j.value, ' +
  "'$[1]') FROM json_each(?) j WHERE entries.id = json_extract(j.value, '$[0]') AND entries.story_id IS NULL";

/** The newest developing-story ID, so a new one gets the next number (1 row read). */
export const EVENT_MAX_SQL = 'SELECT COALESCE(MAX(id), 0) AS m FROM news_events';

/** Developing-story labels: only ever set where NULL. 2 rows written per entry (the row and `entries_event`). */
export const EVENT_WRITE_SQL =
  'UPDATE entries SET event_id = json_extract(j.value, ' +
  "'$[1]') FROM json_each(?) j WHERE entries.id = json_extract(j.value, '$[0]') AND entries.event_id IS NULL";

/**
 * One upsert for every developing story touched: `[id, added, feedIds, firstAt, lastAt]`. Counts and feeds
 * are added in SQL, so nothing is read first. 2 rows written each (the row and `news_events_last`).
 */
export const EVENT_UPSERT_SQL =
  'INSERT INTO news_events (id, members, feed_ids, first_at, last_at) ' +
  "SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]'), " +
  "json_extract(value, '$[3]'), json_extract(value, '$[4]') FROM json_each(?) WHERE true " +
  'ON CONFLICT (id) DO UPDATE SET members = news_events.members + excluded.members, ' +
  'feed_ids = (SELECT json_group_array(value) FROM (SELECT value FROM json_each(news_events.feed_ids) ' +
  'UNION SELECT value FROM json_each(excluded.feed_ids))), ' +
  'first_at = MIN(news_events.first_at, excluded.first_at), last_at = MAX(news_events.last_at, excluded.last_at)';

/**
 * One group call for `ids` (at most about `GROUP_CHUNK`; the dispatcher chunks). Reads the pool once,
 * applies the matching rule, and writes the labels in one statement.
 */
export async function runGroupEntries(
  deps: GroupDeps,
  ids: readonly number[],
): Promise<GroupSummary> {
  const params = deps.params ?? DEFAULT_STORY_PARAMS;
  const batch = [...new Set(ids)].filter((n) => Number.isSafeInteger(n) && n > 0);
  const out: GroupSummary = {
    entries: batch.length,
    joined: 0,
    newStories: 0,
    candidates: 0,
    rowsRead: 0,
    rowsWritten: 0,
    eventJoined: 0,
    eventSeeded: 0,
    eventAbsorbed: 0,
    eventsTouched: 0,
  };
  if (batch.length === 0) return out;

  // Two statements in one D1 batch (one subrequest): a UNION of the two re-reads the pool in the simulator.
  const [poolRes, batchRes, maxRes] = await deps.db.batch([
    sql(POOL_SQL, Math.min(params.candidates, STORY_CANDIDATES)),
    sql(BATCH_SQL, JSON.stringify(batch)),
    sql(EVENT_MAX_SQL),
  ]);
  out.rowsRead =
    count(poolRes?.meta, 'rows_read') +
    count(batchRes?.meta, 'rows_read') +
    count(maxRes?.meta, 'rows_read');
  const seen = new Set<number>();
  const rows: PoolRow[] = [];
  for (const r of [
    ...((poolRes?.results ?? []) as PoolRow[]),
    ...((batchRes?.results ?? []) as PoolRow[]),
  ]) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    rows.push(r);
  }
  const pool: StoryRow[] = rows.map((r) => ({
    id: r.id,
    feedId: r.feed_id,
    storyId: r.story_id,
    fetchedAt: r.fetched_at,
    vec: r.vec,
  }));
  const entries = prepareEntries(pool);
  out.candidates = entries.length;

  const outcome = deps.eventsOnly ? null : groupBatch(entries, batch, params);
  out.joined = outcome?.joined ?? 0;
  out.newStories = outcome?.newStories ?? 0;

  // TID-089: the developing-story rule, over the same pool with this call's story labels applied.
  const stories = new Map((outcome?.labels ?? []).map((l) => [l.id, l.storyId]));
  const events = new Map(rows.map((r) => [r.id, r.event_id]));
  const withEvents: EventEntry[] = entries.map((e) => ({
    ...e,
    storyId: stories.get(e.id) ?? e.storyId,
    eventId: events.get(e.id) ?? null,
  }));
  const nextId = Number((maxRes?.results?.[0] as { m?: number } | undefined)?.m ?? 0) + 1;
  const eventOutcome = groupEvents(
    withEvents,
    batch,
    nextId,
    Math.floor((deps.clock ?? Date.now)() / 1000),
    deps.eventParams ?? DEFAULT_EVENT_PARAMS,
  );
  out.eventJoined = eventOutcome.joined;
  out.eventSeeded = eventOutcome.seeded;
  out.eventAbsorbed = eventOutcome.absorbed;
  out.eventsTouched = eventOutcome.touched.length;

  const statements: Statement[] = [];
  if (outcome && outcome.labels.length > 0) {
    statements.push(sql(WRITE_SQL, JSON.stringify(outcome.labels.map((l) => [l.id, l.storyId]))));
  }
  if (eventOutcome.labels.length > 0) {
    statements.push(
      sql(EVENT_WRITE_SQL, JSON.stringify(eventOutcome.labels.map((l) => [l.id, l.eventId]))),
      sql(
        EVENT_UPSERT_SQL,
        JSON.stringify(
          eventOutcome.touched.map((t) => [
            t.id,
            t.added,
            JSON.stringify(t.feedIds),
            t.firstAt,
            t.lastAt,
          ]),
        ),
      ),
    );
  }
  if (statements.length > 0) {
    for (const r of await deps.db.batch(statements)) {
      out.rowsWritten += count(r.meta as Meta, 'rows_written');
      out.rowsRead += count(r.meta as Meta, 'rows_read');
    }
  }
  return out;
}

/** The chunks the dispatcher calls `groupEntries` with: ascending IDs, `GROUP_CHUNK` at a time. */
export function chunkIds(ids: readonly number[], size = GROUP_CHUNK): number[][] {
  const sorted = [...new Set(ids)].sort((a, b) => a - b);
  const chunks: number[][] = [];
  for (let i = 0; i < sorted.length; i += size) chunks.push(sorted.slice(i, i + size));
  return chunks;
}
