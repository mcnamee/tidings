/**
 * Reading hidden articles (TID-079, ADR 0023 section 7, spec 8.10): the `hidden=only` list, the hidden count
 * and the `hiddenBy` reason. Every query puts `user_id = ?` in its SQL and reads `ue_hidden`.
 */
import { HIDDEN_COUNT_LIMIT } from '@tidings/shared';
import {
  Db,
  decodeCursor,
  encodeCursor,
  sql,
  type EntryPage,
  type EntrySummaryRow,
  type FeedLabel,
  type SqlValue,
} from '../db';
import { SELECT } from '../db/entries';
import { loadRules, oldestMatchingRule } from './rules';

/** Hidden rows the view covers: `all`, a folder (its feeds) or one feed (already resolved to the caller's). */
interface HiddenView {
  view: 'all' | 'folder' | 'feed';
  id?: string | number;
}

function viewFilter(userId: string, v: HiddenView, binds: SqlValue[]): string {
  if (v.view === 'feed') {
    binds.push(Number(v.id));
    return ' AND feed_id = ?';
  }
  if (v.view === 'folder') {
    binds.push(userId, String(v.id));
    return ' AND feed_id IN (SELECT feed_id FROM subscriptions WHERE user_id = ? AND folder_id = ?)';
  }
  return '';
}

/**
 * One page of the view's hidden and held articles, newest first, read and unread. The key step is a
 * covering read of `ue_hidden`; the row and entry columns are fetched for the page's keys only.
 */
export async function listHiddenEntries(
  db: Db,
  userId: string,
  v: HiddenView & { limit: number; cursor?: string | null },
): Promise<EntryPage> {
  const binds: SqlValue[] = [userId];
  let keys =
    'SELECT published_at, entry_id FROM user_entries INDEXED BY ue_hidden WHERE user_id = ? AND hidden != 0' +
    viewFilter(userId, v, binds);
  if (v.cursor) {
    const c = decodeCursor(v.cursor);
    keys += ' AND (published_at, entry_id) < (?, ?)';
    binds.push(c.p, c.i);
  }
  keys += ' ORDER BY published_at DESC, entry_id DESC LIMIT ?';
  binds.push(v.limit + 1);
  const { rows, meta } = await db.all<EntrySummaryRow>(
    sql(
      SELECT +
        'FROM (' +
        keys +
        ') k JOIN user_entries ue ON ue.user_id = ? AND ue.entry_id = k.entry_id ' +
        'JOIN entries e ON e.id = k.entry_id ORDER BY k.published_at DESC, k.entry_id DESC',
      ...binds,
      userId,
    ),
  );
  const hasMore = rows.length > v.limit;
  const items = hasMore ? rows.slice(0, v.limit) : rows;
  const last = items[items.length - 1];
  return {
    items,
    nextCursor: hasMore && last ? encodeCursor({ p: last.published_at, i: last.entry_id }) : null,
    meta,
  };
}

/** The view's hidden and held count, scanning at most {@link HIDDEN_COUNT_LIMIT} rows of `ue_hidden`. */
export async function hiddenCount(
  db: Db,
  userId: string,
  v: HiddenView,
): Promise<{ count: number; capped: boolean }> {
  const binds: SqlValue[] = [userId];
  const filter = viewFilter(userId, v, binds);
  const row = await db.first<{ n: number }>(
    sql(
      'SELECT COUNT(*) AS n FROM (SELECT 1 FROM user_entries INDEXED BY ue_hidden ' +
        'WHERE user_id = ? AND hidden != 0' +
        filter +
        ' LIMIT ' +
        HIDDEN_COUNT_LIMIT +
        ')',
      ...binds,
    ),
  );
  const count = row?.n ?? 0;
  return { count, capped: count >= HIDDEN_COUNT_LIMIT };
}

/** The `hiddenBy` value for a row hidden by a rule whose matching rule is no longer found (a race). */
export const HIDDEN_BY_UNKNOWN = 'unknown';

/**
 * `hiddenBy` for the page's hidden rows: the ID of the oldest rule that matches (rules are oldest first),
 * computed here from the caller's rules (at most 100) against the page's rows. Reads the rules only when
 * the page holds a hidden row. A held row (2) has no `hiddenBy`.
 */
export async function hiddenByFor(
  db: Db,
  userId: string,
  rows: readonly EntrySummaryRow[],
  labels: ReadonlyMap<number, FeedLabel>,
): Promise<Map<number, string | null>> {
  const out = new Map<number, string | null>();
  const hidden = rows.filter((r) => r.hidden === 1);
  if (hidden.length === 0) return out;
  const rules = await loadRules(db, userId);
  for (const r of hidden) {
    const label = labels.get(r.feed_id);
    out.set(
      r.entry_id,
      label
        ? (oldestMatchingRule(rules, {
            subscriptionId: label.subscriptionId,
            folderId: label.folderId,
            title: r.title,
            summary: r.summary,
            topics: r.topics,
          }) ?? HIDDEN_BY_UNKNOWN)
        : HIDDEN_BY_UNKNOWN,
    );
  }
  return out;
}
