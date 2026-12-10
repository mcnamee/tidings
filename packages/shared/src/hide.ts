/**
 * Hide rules (TID-079, ADR 0023, spec 3.10 and 8.10): the contract shared by the Worker and the SPA.
 * Types and constants only, plus the one keyword helper both sides agree on.
 */

/** Spec 8.10. A feed scope's `id` is a subscription ID. */
export type HideScope =
  { kind: 'all' } | { kind: 'folder'; id: string } | { kind: 'feed'; id: string };

export type HideKeywordField = 'title' | 'title_summary';

export type HideMatch =
  { kind: 'topic'; topic: string } | { kind: 'keyword'; text: string; in: HideKeywordField };

export interface HideRule {
  id: string;
  scope: HideScope;
  match: HideMatch;
  createdAt: string;
}

/** The body of `POST /api/hide-rules`, `POST /api/hide-rules/preview` and (partly) `PATCH`. */
export interface HideRuleRequest {
  scope: HideScope;
  match: HideMatch;
}

/** `hidden` counts rows that became hidden or held, `shown` rows that became visible. */
export interface HideChanged {
  hidden: number;
  shown: number;
}

export interface HideRuleResponse {
  rule: HideRule;
  changed: HideChanged;
}

export interface HideRulesResponse {
  items: HideRule[];
}

export interface HideDeleteResponse {
  changed: HideChanged;
}

/** The articles a rule would hide now (counted as articles, not rows written). */
export interface HidePreviewResponse {
  matches: number;
  unread: number;
}

/**
 * `429 rate_limited` on a save past a daily cap. `limit` is 'writes' (the save would write too many rows;
 * `wouldChange` is how many articles it would change; also the meaning when `limit` is absent) or 'saves'
 * (30 re-evaluating saves already made today; `wouldChange` is 0).
 */
export interface HideCapDetails {
  wouldChange: number;
  limit?: 'writes' | 'saves';
}

/** `GET /api/counts/hidden`. `capped` when the scan stopped at {@link HIDDEN_COUNT_LIMIT}. */
export interface HiddenCountResponse {
  count: number;
  capped: boolean;
}

export const HIDE_RULE_LIMIT = 100;
export const HIDE_KEYWORD_MIN = 2;
export const HIDE_KEYWORD_MAX = 100;
/** Per user per UTC day: D1 rows written by rule creates and edits (10% of the free 100,000). */
export const HIDE_DAILY_WRITES = 10_000;
/**
 * Per user per UTC day: rule saves that re-evaluate articles (create, an edit that changes what the rule
 * matches). Each costs up to about 43,000 D1 reads, so this bounds the reads to about 1.3 million (26%) a
 * day. Undo (`restore: true`) is exempt and not counted; a delete is counted but never refused.
 */
export const HIDE_DAILY_SAVES = 30;
/** Rows looked at when a rule changes: unread rows, then the newest read rows, in the affected feeds. */
export const HIDE_APPLY_UNREAD = 5_000;
export const HIDE_APPLY_READ = 1_000;
export const HIDDEN_COUNT_LIMIT = 1_000;
/**
 * A held article is released by maintenance when its entry was fetched longer ago than this: 30 minutes,
 * 2.5 times the longest normal wait for a tag (TID-087, ADR 0025; was 90 minutes).
 */
export const HIDE_HOLD_RELEASE_S = 30 * 60;

/**
 * Q24 (owner answered 2026-12-09: wait until tagged). The single switch: when false, no article is ever
 * held, so a topic rule hides an article only once it is tagged ("show, then hide"). One line, no migration.
 */
export const HOLD_UNTIL_TAGGED = true;

/**
 * SQLite's `lower()` folds A to Z only. Keywords are lower-cased the same way here before they are stored,
 * so a stored pattern and the lower-cased text it is compared with always agree.
 */
export const lowerAscii = (text: string): string =>
  text.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32));

/** True for text with a control character (C0, DEL or C1), which a keyword may not contain. */
// eslint-disable-next-line no-control-regex
export const hasControlChars = (text: string): boolean => /[\u0000-\u001f\u007f-\u009f]/.test(text);
