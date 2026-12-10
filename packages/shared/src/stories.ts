/**
 * Story grouping constants (TID-086, ADR 0024, spec 3.11). One place, so a change is one line.
 *
 * The matching thresholds are PLACEHOLDERS until the calibration run (ADR 0024 section 7, backlog AC5) sets
 * them from real data. The orchestrator runs that calibration with the replay script
 * (`apps/worker/scripts/replay-stories.mjs`) and edits these two constants.
 */

/** Best-match cosine at or above which an article joins a story (placeholder, calibrate before merge). */
export const STORY_MIN_COSINE = 0.85;
/** Mean cosine with the story's members in the window at or above which it joins (placeholder). */
export const STORY_MEAN_MIN_COSINE = 0.8;
/** The window the candidates are drawn from: 48 hours, in seconds. */
export const STORY_WINDOW_S = 48 * 3600;
/** The newest embedded entries compared with a new one. */
export const STORY_CANDIDATES = 500;
/** A story takes no more members than this among the candidates. */
export const STORY_MAX_MEMBERS = 10;
/** New entries grouped per `Recommender.groupEntries` call (its own invocation, its own CPU budget). */
export const GROUP_CHUNK = 8;
/** A card holds at most this many articles (lead plus panels) in a list. */
export const STORY_MAX_PANELS = 10;

/**
 * What opening a panel marks read: `'one'` the article opened, `'story'` every article in the card.
 * Q26 and ADR 0024 section 5: the default is one. Client only.
 */
export const STORY_OPEN_MARKS: 'one' | 'story' = 'one';
/**
 * What scrolling a card past marks read (with mark-read-on-scroll on): `'story'` every article in the
 * card (owner's answer to Q26), `'lead'` only the lead. Client only.
 */
export const STORY_SCROLL_MARKS: 'story' | 'lead' = 'story';
/** The SPA sends `group=stories` on unread All and folder lists while this is true. Client only. */
export const GROUP_STORIES = true;
