/**
 * The Matches query (spec 8.9, ADR 0022 sections 1 to 4). FTS drives: the `CROSS JOIN`s keep SQLite from
 * walking the caller's `user_entries` first (30,202 rows read for a miss at 15,000 entries). Every query
 * puts `user_id = ?` in its SQL, and results are joined through the caller's `user_entries`, so another
 * user's entry can never come back even though the index is shared (spec 10.8).
 */
import { SEARCH_MAX_RESULTS } from '@tidings/shared';
import { Db, sql, TOPIC_MATCH, type EntrySummaryRow, type Meta, type SqlValue } from '../db';

export interface SearchParams {
  /** The FTS5 expression from `buildMatchExpression`. */
  match: string;
  view: 'all' | 'folder' | 'feed';
  /** Folder ID (view=folder) or feed ID (view=feed). */
  id?: string | number;
  /** A numeric topic ID (view=all only). */
  topicId?: number;
}

export interface SearchPage {
  items: EntrySummaryRow[];
  more: boolean;
  meta: Meta;
}

/**
 * The statement, exported so a test can check that the FTS table drives the join.
 *
 * Two stages. The inner one ranks: FTS rows (drive) joined to the caller's `user_entries` by primary key
 * (`INDEXED BY` stops the planner using `ue_entry`, which costs twice the reads per match), ordered by
 * relevance and cut to 51 rows. The outer one fetches the entry columns for those 51 rows only. `entries`
 * is joined in the inner stage only when a topic filter needs `entries.topics`.
 */
export function searchStatement(userId: string, p: SearchParams) {
  const binds: SqlValue[] = [p.match, userId];
  let where = 'WHERE 1';
  if (p.view === 'feed') {
    where += ' AND ue.feed_id = ?';
    binds.push(Number(p.id));
  } else if (p.view === 'folder') {
    where +=
      ' AND ue.feed_id IN (SELECT feed_id FROM subscriptions WHERE user_id = ? AND folder_id = ?)';
    binds.push(userId, String(p.id));
  }
  let topicJoin = '';
  if (p.topicId !== undefined) {
    topicJoin = 'CROSS JOIN entries te ON te.id = k.entry_id';
    where += ` AND ${TOPIC_MATCH('te.topics')}`;
    binds.push(p.topicId, p.topicId, p.topicId);
  }
  binds.push(SEARCH_MAX_RESULTS + 1);
  return sql(
    `SELECT x.entry_id, x.feed_id, x.published_at, x.is_read, x.is_starred, x.hidden,
            e.title, e.author, e.url, e.summary, e.image_url, e.topics
       FROM (SELECT k.entry_id, k.score, ue.feed_id, ue.published_at, ue.is_read, ue.is_starred, ue.hidden
               FROM (SELECT rowid AS entry_id, bm25(entry_search, 3.0, 1.0) AS score
                       FROM entry_search WHERE entry_search MATCH ?) k
               CROSS JOIN user_entries ue INDEXED BY sqlite_autoindex_user_entries_1
                 ON ue.user_id = ? AND ue.entry_id = k.entry_id
               ${topicJoin}
               ${where}
              ORDER BY k.score, ue.published_at DESC, k.entry_id DESC
              LIMIT ?) x
       CROSS JOIN entries e ON e.id = x.entry_id
      ORDER BY x.score, x.published_at DESC, x.entry_id DESC`,
    ...binds,
  );
}

export async function searchEntries(db: Db, userId: string, p: SearchParams): Promise<SearchPage> {
  const { rows, meta } = await db.all<EntrySummaryRow>(searchStatement(userId, p));
  const more = rows.length > SEARCH_MAX_RESULTS;
  return { items: more ? rows.slice(0, SEARCH_MAX_RESULTS) : rows, more, meta };
}
