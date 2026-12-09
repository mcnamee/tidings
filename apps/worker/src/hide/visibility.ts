/**
 * The one visibility expression (TID-079, ADR 0023 section 3, spec 7.10). A SQL fragment, with no bind
 * parameters, that evaluates to 0 (visible), 1 (hidden by a rule) or 2 (held until tagged) for one row. It is
 * used unchanged by the four write paths: link, tag, apply and release. The read paths only filter on the
 * stored column.
 *
 * Only static text is built here: the caller names the columns of its own query (never user input), and a
 * keyword reaches SQL as a stored value compared with `instr`, never as SQL text. There is no `LIKE` or
 * `GLOB`, so `[`, `]`, `%`, `_` and `*` match only themselves.
 */
import { HOLD_UNTIL_TAGGED } from '@tidings/shared';

/** The columns of the enclosing query that identify the row, its subscription and its entry. */
export interface VisibilityRefs {
  /** The row's user, for example `ue.user_id` or `s.user_id`. */
  user: string;
  /** The user's subscription to the row's feed (`subscriptions.id`). */
  sub: string;
  /** That subscription's `folder_id` (NULL when it has none). */
  folder: string;
  /** Alias of the `entries` row: its `title`, `summary` and `topics` are read. */
  entry: string;
}

/**
 * When an untagged article in the scope of a topic rule may be held (2) rather than shown:
 * `always` at link time, `never` on the tag and release paths, and `{ whenHeld }` when apply is looking at a
 * row that is already held (apply never newly holds an old article). The Q24 switch is
 * {@link HOLD_UNTIL_TAGGED}: false makes every path behave as `never`.
 */
export type HoldMode = 'always' | 'never' | { whenHeld: string };

const SCOPE = (r: VisibilityRefs) =>
  `(r.subscription_id = ${r.sub} OR r.folder_id = ${r.folder} OR (r.subscription_id IS NULL AND r.folder_id IS NULL))`;

export function visibilitySql(refs: VisibilityRefs, hold: HoldMode): string {
  const e = refs.entry;
  const keyword =
    `(r.kind = 'keyword' AND (instr(lower(coalesce(${e}.title, '')), r.pattern_lc) > 0 ` +
    `OR (r.field = 'title_summary' AND instr(lower(coalesce(${e}.summary, '')), r.pattern_lc) > 0)))`;
  const topic =
    `(r.kind = 'topic' AND ${e}.topics IS NOT NULL AND ` +
    `(r.topic_id = (${e}.topics & 255) OR r.topic_id = ((${e}.topics >> 8) & 255) OR r.topic_id = ((${e}.topics >> 16) & 255)))`;
  const hidden = `EXISTS (SELECT 1 FROM hide_rules r WHERE r.user_id = ${refs.user} AND ${SCOPE(refs)} AND (${keyword} OR ${topic}))`;

  let holdWhen: string | null = null;
  if (HOLD_UNTIL_TAGGED) {
    if (hold === 'always') holdWhen = '1';
    else if (hold !== 'never') holdWhen = `${hold.whenHeld} = 2`;
  }
  if (holdWhen === null) return `CASE WHEN ${hidden} THEN 1 ELSE 0 END`;
  const held =
    `${holdWhen} AND ${e}.topics IS NULL AND EXISTS (SELECT 1 FROM hide_rules r WHERE r.user_id = ${refs.user} ` +
    `AND r.kind = 'topic' AND ${SCOPE(refs)})`;
  return `CASE WHEN ${hidden} THEN 1 WHEN ${held} THEN 2 ELSE 0 END`;
}

/** Joins a `user_entries` alias `ue` to the user's subscription `s` for its feed (UNIQUE (user_id, feed_id)). */
export const JOIN_SUBSCRIPTION =
  'JOIN subscriptions s ON s.user_id = ue.user_id AND s.feed_id = ue.feed_id';

/** Refs for a query that has `ue` (user_entries), `s` (the user's subscription) and `e` (entries). */
export const UE_REFS: VisibilityRefs = {
  user: 'ue.user_id',
  sub: 's.id',
  folder: 's.folder_id',
  entry: 'e',
};

/** Refs for the link statements, which select from `entries e` joined to the user's subscription `s`. */
export const LINK_REFS: VisibilityRefs = {
  user: 's.user_id',
  sub: 's.id',
  folder: 's.folder_id',
  entry: 'e',
};
