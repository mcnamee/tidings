/**
 * Hide rules: storage, the apply step and the preview (TID-079, ADR 0023, spec 7.10 and 8.10).
 *
 * Every statement here is scoped to `userId`. Keywords and topic IDs are bound values, never SQL text. The
 * apply step runs inside D1 as one `UPDATE` that writes only rows whose value changes, over a bounded set of
 * the user's rows (hidden and held rows, unread rows up to {@link HIDE_APPLY_UNREAD}, the newest
 * {@link HIDE_APPLY_READ} read rows) in the feeds a change touches.
 */
import {
  HIDE_APPLY_READ,
  HIDE_APPLY_UNREAD,
  HIDE_DAILY_SAVES,
  HIDE_DAILY_WRITES,
  HIDE_RULE_LIMIT,
  TOPICS,
  lowerAscii,
  type HideChanged,
  type HideKeywordField,
  type HideMatch,
  type HideRule,
  type HideScope,
} from '@tidings/shared';
import { Db, sql, type SqlValue, type Statement } from '../db/client';
import { toIso } from '../db/ids';
import { JOIN_SUBSCRIPTION, UE_REFS, visibilitySql } from './visibility';

const DAY = 86_400;

export interface RuleRow {
  id: string;
  subscription_id: string | null;
  folder_id: string | null;
  kind: 'topic' | 'keyword';
  topic_id: number | null;
  pattern: string | null;
  pattern_lc: string | null;
  field: HideKeywordField | null;
  created_at: number;
}

const RULE_COLUMNS =
  'id, subscription_id, folder_id, kind, topic_id, pattern, pattern_lc, field, created_at';

const SLUG_OF = new Map(TOPICS.map((t) => [t.id, t.slug]));
const ID_OF = new Map(TOPICS.map((t) => [t.slug, t.id]));

export function ruleToApi(r: RuleRow): HideRule | null {
  const scope: HideScope = r.subscription_id
    ? { kind: 'feed', id: r.subscription_id }
    : r.folder_id
      ? { kind: 'folder', id: r.folder_id }
      : { kind: 'all' };
  let match: HideMatch;
  if (r.kind === 'topic') {
    const slug = SLUG_OF.get(r.topic_id ?? -1);
    if (!slug) return null; // a retired topic: nothing to show
    match = { kind: 'topic', topic: slug };
  } else {
    match = { kind: 'keyword', text: r.pattern ?? '', in: r.field ?? 'title' };
  }
  return { id: r.id, scope, match, createdAt: toIso(r.created_at) };
}

/** The user's rules, oldest first (at most {@link HIDE_RULE_LIMIT}). */
export async function loadRules(db: Db, userId: string): Promise<RuleRow[]> {
  const { rows } = await db.all<RuleRow>(
    sql(
      `SELECT ${RULE_COLUMNS} FROM hide_rules WHERE user_id = ? ORDER BY created_at, rowid LIMIT ${HIDE_RULE_LIMIT + 1}`,
      userId,
    ),
  );
  return rows;
}

export async function loadRule(db: Db, userId: string, id: string): Promise<RuleRow | null> {
  return db.first<RuleRow>(
    sql(`SELECT ${RULE_COLUMNS} FROM hide_rules WHERE id = ? AND user_id = ?`, id, userId),
  );
}

/** The columns a rule is stored in, from the validated API shape. */
export interface RuleValues {
  subscriptionId: string | null;
  folderId: string | null;
  kind: 'topic' | 'keyword';
  topicId: number | null;
  pattern: string | null;
  patternLc: string | null;
  field: HideKeywordField | null;
}

export function valuesOf(scope: HideScope, match: HideMatch): RuleValues {
  return {
    subscriptionId: scope.kind === 'feed' ? scope.id : null,
    folderId: scope.kind === 'folder' ? scope.id : null,
    kind: match.kind,
    topicId: match.kind === 'topic' ? (ID_OF.get(match.topic) ?? null) : null,
    pattern: match.kind === 'keyword' ? match.text : null,
    patternLc: match.kind === 'keyword' ? lowerAscii(match.text) : null,
    field: match.kind === 'keyword' ? match.in : null,
  };
}

export function valuesOfRow(r: RuleRow): RuleValues {
  return {
    subscriptionId: r.subscription_id,
    folderId: r.folder_id,
    kind: r.kind,
    topicId: r.topic_id,
    pattern: r.pattern,
    patternLc: r.pattern_lc,
    field: r.field,
  };
}

/** Two rules are the same when scope, kind, topic or lower-cased keyword, and field are equal. */
export function sameRule(a: RuleValues, b: RuleValues): boolean {
  return (
    a.subscriptionId === b.subscriptionId &&
    a.folderId === b.folderId &&
    a.kind === b.kind &&
    a.topicId === b.topicId &&
    a.patternLc === b.patternLc &&
    a.field === b.field
  );
}

export function insertRuleStatement(
  userId: string,
  id: string,
  v: RuleValues,
  now: number,
): Statement {
  // The count guard is inside the INSERT so a race cannot pass the limit.
  return sql(
    `INSERT INTO hide_rules (id, user_id, subscription_id, folder_id, kind, topic_id, pattern, pattern_lc, field, created_at)
     SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE (SELECT COUNT(*) FROM hide_rules WHERE user_id = ?) < ${HIDE_RULE_LIMIT}`,
    id,
    userId,
    v.subscriptionId,
    v.folderId,
    v.kind,
    v.topicId,
    v.pattern,
    v.patternLc,
    v.field,
    now,
    userId,
  );
}

export function updateRuleStatement(userId: string, id: string, v: RuleValues): Statement {
  return sql(
    `UPDATE hide_rules SET subscription_id = ?, folder_id = ?, kind = ?, topic_id = ?, pattern = ?,
            pattern_lc = ?, field = ? WHERE id = ? AND user_id = ?`,
    v.subscriptionId,
    v.folderId,
    v.kind,
    v.topicId,
    v.pattern,
    v.patternLc,
    v.field,
    id,
    userId,
  );
}

export function deleteRuleStatement(userId: string, id: string): Statement {
  return sql('DELETE FROM hide_rules WHERE id = ? AND user_id = ?', id, userId);
}

// ── Scope to feeds ─────────────────────────────────────────────

/** The feeds a set of scopes touches, as a subquery over the user's subscriptions (binds follow the text). */
function feedSet(
  userId: string,
  scopes: readonly HideScope[],
): { text: string; binds: SqlValue[] } {
  const binds: SqlValue[] = [userId];
  const conds: string[] = [];
  for (const s of scopes) {
    if (s.kind === 'all') {
      conds.push('1');
    } else if (s.kind === 'folder') {
      conds.push('s2.folder_id = ?');
      binds.push(s.id);
    } else {
      conds.push('s2.id = ?');
      binds.push(s.id);
    }
  }
  return {
    text: `SELECT s2.feed_id FROM subscriptions s2 WHERE s2.user_id = ? AND (${conds.join(' OR ') || '0'})`,
    binds,
  };
}

/** The feeds of one feed's subscription (a feed moved between folders): its scope is the feed itself. */
export const feedScope = (subscriptionId: string): HideScope => ({
  kind: 'feed',
  id: subscriptionId,
});

/**
 * The rows a change looks at, as the body of a CTE named `cand`: every hidden or held row in the feeds,
 * the unread visible rows (at most HIDE_APPLY_UNREAD, newest first) and the newest HIDE_APPLY_READ read
 * visible rows. Bounded by constants, so a rule change can never do unbounded work.
 */
function candidates(
  userId: string,
  scopes: readonly HideScope[],
): { text: string; binds: SqlValue[] } {
  const one = () => feedSet(userId, scopes);
  const a = one();
  const b = one();
  const c = one();
  return {
    text:
      `SELECT entry_id FROM user_entries INDEXED BY ue_hidden WHERE user_id = ? AND hidden != 0 AND feed_id IN (${a.text}) ` +
      `UNION ALL SELECT entry_id FROM (SELECT entry_id FROM user_entries INDEXED BY ue_unread_feed ` +
      `WHERE user_id = ? AND is_read = 0 AND hidden = 0 AND feed_id IN (${b.text}) ` +
      `ORDER BY published_at DESC, entry_id DESC LIMIT ${HIDE_APPLY_UNREAD}) ` +
      `UNION ALL SELECT entry_id FROM (SELECT entry_id FROM user_entries INDEXED BY ue_feed ` +
      `WHERE user_id = ? AND feed_id IN (${c.text}) AND is_read = 1 AND hidden = 0 ` +
      `ORDER BY published_at DESC, entry_id DESC LIMIT ${HIDE_APPLY_READ})`,
    binds: [userId, ...a.binds, userId, ...b.binds, userId, ...c.binds],
  };
}

/**
 * Re-evaluates the user's rows in the feeds of `scopes` (ADR 0023 section 5) in one statement that writes
 * only rows whose value changes, and returns the new value of each changed row. Holding is allowed only for
 * a row that is already held. Run it after the rule change, in the same D1 batch.
 */
export function applyStatement(userId: string, scopes: readonly HideScope[]): Statement {
  const cand = candidates(userId, scopes);
  return sql(
    `WITH cand AS MATERIALIZED (${cand.text}),
          v AS MATERIALIZED (
            SELECT ue.entry_id AS entry_id,
                   ${visibilitySql(UE_REFS, { whenHeld: 'ue.hidden' })} AS h
              FROM user_entries ue ${JOIN_SUBSCRIPTION}
              JOIN entries e ON e.id = ue.entry_id
             WHERE ue.user_id = ? AND ue.entry_id IN (SELECT entry_id FROM cand))
     UPDATE user_entries SET hidden = v.h FROM v
      WHERE user_entries.user_id = ? AND user_entries.entry_id = v.entry_id AND user_entries.hidden != v.h
     RETURNING user_entries.hidden AS hidden`,
    ...cand.binds,
    userId,
    userId,
  );
}

export function changedOf(rows: readonly { hidden: number }[]): HideChanged {
  let hidden = 0;
  for (const r of rows) if (r.hidden !== 0) hidden += 1;
  return { hidden, shown: rows.length - hidden };
}

// ── Preview ────────────────────────────────────────────────────

/** SQL (with binds) true when the entry `e` matches a rule that is not stored yet. */
function matchSql(match: HideMatch): { text: string; binds: SqlValue[] } {
  if (match.kind === 'topic') {
    const id = ID_OF.get(match.topic) ?? -1;
    return {
      text: '(e.topics IS NOT NULL AND (? = (e.topics & 255) OR ? = ((e.topics >> 8) & 255) OR ? = ((e.topics >> 16) & 255)))',
      binds: [id, id, id],
    };
  }
  const lc = lowerAscii(match.text);
  return match.in === 'title'
    ? { text: "instr(lower(coalesce(e.title, '')), ?) > 0", binds: [lc] }
    : {
        text: "(instr(lower(coalesce(e.title, '')), ?) > 0 OR instr(lower(coalesce(e.summary, '')), ?) > 0)",
        binds: [lc, lc],
      };
}

export interface Preview {
  /** Articles among the rows an apply would look at that the rule matches. */
  matches: number;
  unread: number;
  rowsRead: number;
}

/**
 * How many of the user's articles a rule would hide now: the rows an apply of `scope` looks at, counted
 * as articles (not rows written). Writes nothing.
 */
export async function previewRule(
  db: Db,
  userId: string,
  scope: HideScope,
  match: HideMatch,
): Promise<Preview> {
  const cand = candidates(userId, [scope]);
  const m = matchSql(match);
  const { rows, meta } = await db.all<{ n: number; unread: number | null }>(
    sql(
      `WITH cand AS MATERIALIZED (${cand.text})
       SELECT COUNT(*) AS n, SUM(ue.is_read = 0) AS unread
         FROM user_entries ue JOIN entries e ON e.id = ue.entry_id
        WHERE ue.user_id = ? AND ue.entry_id IN (SELECT entry_id FROM cand) AND ${m.text}`,
      ...cand.binds,
      userId,
      ...m.binds,
    ),
  );
  return {
    matches: rows[0]?.n ?? 0,
    unread: rows[0]?.unread ?? 0,
    rowsRead: Number(meta.rows_read ?? 0),
  };
}

/** Rows written a change would cost: 5 per unread article, 2 per read one (ADR 0023 section 5). */
export const estimateWrites = (p: { matches: number; unread: number }): number =>
  5 * p.unread + 2 * (p.matches - p.unread);

// ── Daily cap ──────────────────────────────────────────────────

const dayStart = (now: number): number => now - (now % DAY);
const writesKey = (userId: string) => `hide:writes:${userId}`;
const savesKey = (userId: string) => `hide:saves:${userId}`;
const undoKey = (userId: string) => `hide:undo:${userId}`;
/** A restore (Undo) is exempt from the cap only this long after a delete. */
export const UNDO_WINDOW_S = 600;

/** Today's rows written and re-evaluating saves, from the two `rate_limits` rows in one read. */
export async function usageToday(
  db: Db,
  userId: string,
  now: number,
): Promise<{ writes: number; saves: number }> {
  const { rows } = await db.all<{ key: string; count: number; window_start: number }>(
    sql(
      'SELECT key, count, window_start FROM rate_limits WHERE key IN (?, ?)',
      writesKey(userId),
      savesKey(userId),
    ),
  );
  const today = (key: string): number => {
    const row = rows.find((r) => r.key === key);
    return row && row.window_start === dayStart(now) ? row.count : 0;
  };
  return { writes: today(writesKey(userId)), saves: today(savesKey(userId)) };
}

/** Counts one re-evaluating save (create, an edit that changes the match, delete) today. */
export function addSaveStatement(userId: string, now: number): Statement {
  return addCountStatement(savesKey(userId), now, 1);
}

export const savesLeft = (used: number): number => Math.max(0, HIDE_DAILY_SAVES - used);

/** Adds rows written to today's counter (resets it on a new UTC day). */
export function addWritesStatement(userId: string, now: number, rows: number): Statement {
  return addCountStatement(writesKey(userId), now, rows);
}

function addCountStatement(key: string, now: number, rows: number): Statement {
  return sql(
    `INSERT INTO rate_limits (key, window_start, count) VALUES (?1, ?2, ?3)
     ON CONFLICT (key) DO UPDATE SET
       count = CASE WHEN rate_limits.window_start = excluded.window_start
                    THEN rate_limits.count + excluded.count ELSE excluded.count END,
       window_start = excluded.window_start`,
    key,
    dayStart(now),
    Math.max(0, Math.ceil(rows)),
  );
}

export const secondsToMidnightUtc = (now: number): number => DAY - (now % DAY);

export const capLeft = (used: number): number => Math.max(0, HIDE_DAILY_WRITES - used);

/** A delete leaves a ticket that lets the next restore (Undo) through the cap. */
export function undoTicketStatement(userId: string, now: number): Statement {
  return sql(
    `INSERT INTO rate_limits (key, window_start, count) VALUES (?1, ?2, 1)
     ON CONFLICT (key) DO UPDATE SET
       count = CASE WHEN rate_limits.window_start >= ?2 - ${UNDO_WINDOW_S} THEN rate_limits.count + 1 ELSE 1 END,
       window_start = ?2`,
    undoKey(userId),
    now,
  );
}

/** Spends one undo ticket if there is a fresh one. True when the restore is exempt. */
export async function spendUndoTicket(db: Db, userId: string, now: number): Promise<boolean> {
  const meta = await db.run(
    sql(
      'UPDATE rate_limits SET count = count - 1 WHERE key = ? AND count > 0 AND window_start >= ?',
      undoKey(userId),
      now - UNDO_WINDOW_S,
    ),
  );
  return Number(meta.changes ?? 0) > 0;
}

// ── Which rule hid an article ──────────────────────────────────

export interface ArticleFacts {
  subscriptionId: string;
  folderId: string | null;
  title: string | null;
  summary: string | null;
  topics: number | null;
}

/** The same test as the SQL expression, for the rows of one page (at most 100 rules against 50 articles). */
export function ruleMatches(r: RuleRow, a: ArticleFacts): boolean {
  const inScope =
    r.subscription_id !== null
      ? r.subscription_id === a.subscriptionId
      : r.folder_id !== null
        ? r.folder_id === a.folderId
        : true;
  if (!inScope) return false;
  if (r.kind === 'topic') {
    const t = a.topics;
    if (t === null || r.topic_id === null) return false;
    return (
      r.topic_id === (t & 255) ||
      r.topic_id === ((t >> 8) & 255) ||
      r.topic_id === ((t >> 16) & 255)
    );
  }
  const lc = r.pattern_lc ?? '';
  if (lowerAscii(a.title ?? '').includes(lc)) return true;
  return r.field === 'title_summary' && lowerAscii(a.summary ?? '').includes(lc);
}

/** The ID of the oldest rule (rules are oldest first) that hides the article, or null. */
export function oldestMatchingRule(rules: readonly RuleRow[], a: ArticleFacts): string | null {
  for (const r of rules) if (ruleMatches(r, a)) return r.id;
  return null;
}

// ── Tag and release paths ──────────────────────────────────────

/**
 * Tag time (spec 7.10 path 2): re-evaluates every `user_entries` row of the given entries, held or not,
 * through `ue_entry`, each against its own user's rules. Holding is not allowed (a tagged entry has topics),
 * so held rows are released and an upgraded fallback tag is applied. Writes only rows whose value changes.
 * Run it in the same D1 batch, after the `UPDATE entries SET topics`.
 */
export function tagEvaluateStatement(entryIds: readonly number[]): Statement {
  return sql(
    `WITH v AS MATERIALIZED (
       SELECT ue.user_id AS user_id, ue.entry_id AS entry_id,
              ${visibilitySql(UE_REFS, 'never')} AS h
         FROM user_entries ue ${JOIN_SUBSCRIPTION}
         JOIN entries e ON e.id = ue.entry_id
        WHERE ue.entry_id IN (SELECT value FROM json_each(?)))
     UPDATE user_entries SET hidden = v.h FROM v
      WHERE user_entries.user_id = v.user_id AND user_entries.entry_id = v.entry_id AND user_entries.hidden != v.h`,
    JSON.stringify(entryIds),
  );
}

/** Held rows released per hourly maintenance run, at most. */
export const RELEASE_CHUNK = 500;

/**
 * Release (spec 7.10 path 4): held rows whose entry was fetched before `cutoff` are evaluated with holding
 * not allowed, so only keyword rules can hide them. Oldest first through `ue_held`.
 */
export function releaseStatement(cutoff: number): Statement {
  return sql(
    `WITH due AS MATERIALIZED (
       SELECT ue.user_id AS user_id, ue.entry_id AS entry_id, ue.feed_id AS feed_id
         FROM user_entries ue INDEXED BY ue_held JOIN entries e ON e.id = ue.entry_id
        WHERE ue.hidden = 2 AND e.fetched_at < ?
        ORDER BY ue.entry_id LIMIT ${RELEASE_CHUNK}),
     v AS MATERIALIZED (
       SELECT ue.user_id AS user_id, ue.entry_id AS entry_id,
              ${visibilitySql(UE_REFS, 'never')} AS h
         FROM due ue ${JOIN_SUBSCRIPTION}
         JOIN entries e ON e.id = ue.entry_id)
     UPDATE user_entries SET hidden = v.h FROM v
      WHERE user_entries.user_id = v.user_id AND user_entries.entry_id = v.entry_id AND user_entries.hidden != v.h`,
    cutoff,
  );
}

/** True when the user has any rule. With none, nothing of theirs is hidden, so a move or delete needs no apply. */
export async function userHasRules(db: Db, userId: string): Promise<boolean> {
  const row = await db.first<{ n: number }>(
    sql('SELECT 1 AS n FROM hide_rules WHERE user_id = ? LIMIT 1', userId),
  );
  return row !== null;
}

/** The rows written by the apply step of a batch, for the daily counter (move and delete are counted, never refused). */
export const rowsWrittenOf = (results: readonly D1Result[]): number =>
  results.reduce((n, r) => n + Number(r.meta.rows_written ?? 0), 0);
