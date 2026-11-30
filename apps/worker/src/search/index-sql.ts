/**
 * The statements that keep `entry_search` (migration 0014, ADR 0022 section 1) in step with the entries
 * people hold. Every path that links an entry to a user (the refresh fan-out, a new subscription, a change
 * of feed URL) puts {@link indexLinkedEntries} in the batch that links, and the maintenance purge and the
 * dead-feed delete put {@link removePurgedAt} in theirs. `test/search-index-guard.test.ts` fails when a
 * statement that inserts into `user_entries` has no index insert beside it.
 *
 * The index is contentless, so it accepts a second insert of the same rowid silently and doubles the
 * postings. Every insert is therefore guarded by `NOT EXISTS (… rowid = e.id)`: 1 row read and 1 metered
 * row written per entry.
 */
import { sql, type Statement, type SqlValue } from '../db/client';

/**
 * Index the entries chosen by `where` (a condition on `entries e`, with its `params`) that are held by at
 * least one user, have content, and are not indexed yet.
 */
export function indexLinkedEntries(where: string, ...params: SqlValue[]): Statement {
  return sql(
    `INSERT INTO entry_search (rowid, title, summary)
     SELECT e.id, COALESCE(e.title, ''), COALESCE(e.summary, '')
       FROM entries e
      WHERE (${where}) AND e.purged_at IS NULL
        AND EXISTS (SELECT 1 FROM user_entries ue WHERE ue.entry_id = e.id)
        AND NOT EXISTS (SELECT 1 FROM entry_search s WHERE s.rowid = e.id)`,
    ...params,
  );
}

/** Remove the entries that were purged at `purgedAt` (the statement before this one in the batch set it). */
export function removePurgedAt(purgedAt: number): Statement {
  return sql(
    `DELETE FROM entry_search WHERE rowid IN (
       SELECT id FROM entries INDEXED BY entries_tombstones WHERE purged_at = ?)`,
    purgedAt,
  );
}
