/**
 * Developing stories and Breaking News (TID-089, ADR 0026, spec 3.12). One place, so a change is one line.
 *
 * The matching and breaking thresholds were set by the calibration replay of 2026-12-28 (backlog AC4, ADR
 * 0026 Amendment 1): docs/testing/breaking-news-2026-12-28/README.md. Re-run that replay to change them.
 * The breaking rule (5 articles, 2 feeds) is the owner's choice of 2026-12-28 and replaces the replay's.
 */

/** Cosine with a developing story's centroid at or above which an article joins it (calibrated). */
export const EVENT_CENTROID_COSINE = 0.77;
/** Best cross-feed match at or above which two articles with no developing story start one. */
export const EVENT_SEED_COSINE = 0.82;
/** Unlabelled pool entries fetched within this many seconds can be absorbed into a touched story. */
export const EVENT_ABSORB_S = 24 * 3600;
/** A heading is written once a developing story has this many members, and again each time it doubles. */
export const EVENT_HEADING_MIN = 5;
/** Headings written in one dispatcher tick. */
export const HEADING_PER_TICK = 3;
/** Titles given to the heading model, and the most characters of each. */
export const HEADING_TITLES = 12;
export const HEADING_TITLE_MAX = 120;
/** Longest heading stored. */
export const HEADING_MAX = 80;
/** Workers AI neurons a UTC day for headings (Q32). With the embed (1,500) and tag (8,000) caps: 10,000. */
export const EVENT_HEADING_DAILY_NEURONS = 500;

/** Breaking (Q35): at least this many of the person's articles ... */
export const BREAKING_MIN_ARTICLES = 5;
/** ... from at least this many of their feeds ... */
export const BREAKING_MIN_SOURCES = 2;
/** ... fetched in this window ... */
export const BREAKING_WINDOW_S = 24 * 3600;
/** ... with the newest fetched within this, and at least one unread. */
export const BREAKING_FRESH_S = 12 * 3600;
/** Most breaking stories at once. */
export const BREAKING_MAX = 3;
/** Developing stories whose members are read to decide which are breaking: the biggest, then the newest. */
export const BREAKING_CANDIDATES = 12;

/** The developing-story screen lists at most this many articles. */
export const EVENT_SCREEN_MAX = 200;
/** Newest headlines shown on a card and given with a section row. */
export const EVENT_HEADLINES = 3;

/**
 * What scrolling a developing story (an inline card, or a Breaking News row) fully past the top marks read,
 * with mark-read-on-scroll on: `'all'` every unread article of the story (owner's answer to Q34,
 * 2026-12-28), `'shown'` only the headlines shown, `'none'` nothing. Client only.
 */
export const EVENT_SCROLL_MARKS: 'all' | 'shown' | 'none' = 'all';
