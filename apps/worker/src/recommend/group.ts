/**
 * The story grouping step (TID-086, ADR 0024 section 3, spec 7.7): the D1 side of the pure matching rule in
 * `./stories.ts`. It runs right after an embed run that stored embeddings, in its own invocation per chunk
 * (`Recommender.groupEntries`). It makes no AI call and writes only `entries.story_id` (never a
 * `user_entries` row). Every statement is parameterised.
 */
import { GROUP_CHUNK, STORY_CANDIDATES } from '@tidings/shared';
import { Db, sql, type Meta } from '../db';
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
}

export interface GroupDeps {
  db: Db;
  params?: StoryParams;
}

const count = (m: Meta | undefined, key: 'rows_read' | 'rows_written'): number =>
  Number(m?.[key] ?? 0);

interface PoolRow {
  id: number;
  feed_id: number;
  story_id: number | null;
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
  'SELECT ee.entry_id AS id, e.feed_id, e.story_id, e.fetched_at, ee.vec FROM entry_embeddings ee ' +
  'JOIN entries e ON e.id = ee.entry_id ORDER BY ee.entry_id DESC LIMIT ?';

/** The batch's own entries wherever they are (they are normally inside the newest rows already). */
export const BATCH_SQL =
  'SELECT ee.entry_id AS id, e.feed_id, e.story_id, e.fetched_at, ee.vec FROM entry_embeddings ee ' +
  'JOIN entries e ON e.id = ee.entry_id WHERE ee.entry_id IN (SELECT value FROM json_each(?))';

/** The labels, in one statement: a label is only ever set where it is NULL. 2 rows written per entry. */
export const WRITE_SQL =
  'UPDATE entries SET story_id = json_extract(j.value, ' +
  "'$[1]') FROM json_each(?) j WHERE entries.id = json_extract(j.value, '$[0]') AND entries.story_id IS NULL";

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
  };
  if (batch.length === 0) return out;

  // Two statements in one D1 batch (one subrequest): a UNION of the two re-reads the pool in the simulator.
  const [poolRes, batchRes] = await deps.db.batch([
    sql(POOL_SQL, Math.min(params.candidates, STORY_CANDIDATES)),
    sql(BATCH_SQL, JSON.stringify(batch)),
  ]);
  out.rowsRead = count(poolRes?.meta, 'rows_read') + count(batchRes?.meta, 'rows_read');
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

  const outcome = groupBatch(entries, batch, params);
  out.joined = outcome.joined;
  out.newStories = outcome.newStories;
  if (outcome.labels.length > 0) {
    const written = await deps.db.run(
      sql(WRITE_SQL, JSON.stringify(outcome.labels.map((l) => [l.id, l.storyId]))),
    );
    out.rowsWritten = count(written, 'rows_written');
    out.rowsRead += count(written, 'rows_read');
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
