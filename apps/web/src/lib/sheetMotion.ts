/**
 * TID-088: the numbers and pure rules behind the article bottom sheet
 * (docs/ux/screens/article-sheet.md sections 4 to 9, DESIGN_SYSTEM.md section 18.2). Everything the
 * gesture and the animations decide lives here as plain functions so it can be tested without a
 * DOM; the DOM helpers at the bottom only write CSSOM styles (the CSP forbids style attributes).
 *
 * Sign convention (spec 8.4): offsets are in the sheet's own frame, positive is lower than the
 * sheet and negative is higher. The hero image is locked to the sheet (no offset of its own; owner
 * decision 2026-12-14). The body card (the rounded panel over the hero's bottom) lags: it is lower
 * while the sheet rises and higher while the sheet falls.
 */

/** The sheet's top edge sits this far below the status bar (px, so text zoom does not change it). */
export const SHEET_GAP_PX = 12;
/** The sheet's box reaches this far below the screen so the up-pull never shows the list under the bar. */
export const SHEET_OVERSCAN_PX = 16;
/** Extra distance beyond the sheet's own height that puts it fully off screen (shadow included). */
export const SHEET_OFFSCREEN_PX = 12;

/** Open and close of the sheet (`SLIDE_MS` of TID-058). */
export const SHEET_MS = 300;
export const EASE_IOS = 'var(--ease-ios)';
export const EASE_STANDARD = 'var(--ease-standard)';
export const EASE_EXIT = 'var(--ease-exit)';

/**
 * Layered open (owner decision 2026-12-14): the sheet and the image rise together; the card starts
 * `from` px lower than the sheet and settles `delay` ms after it, so it arrives just after the image.
 */
export const OPEN_CARD = { from: 40, delay: 70, ms: 300 } as const;
/** Everything has settled by here (the ceiling is 400 ms). */
export const OPEN_TOTAL_MS = Math.max(SHEET_MS, OPEN_CARD.delay + OPEN_CARD.ms);

/** Close by X, Back or Escape, and a committed drag: the card trails the sheet, up to `to` px, `delay` ms late. */
export const CLOSE_CARD = { to: -40, delay: 60 } as const;
/** Cancel: the card settles this much after the sheet. */
export const CANCEL_CARD_DELAY_MS = 60;

/** Reduced motion (spec 9): a fade, 200 ms in and 150 ms out. */
export const FADE_IN_MS = 200;
export const FADE_OUT_MS = 150;

/** Drag: the card lags the finger by this share of the travel, up to this many px (it covers more of the image). */
export const CARD_LAG_RATIO = 0.15;
export const CARD_LAG_MAX_PX = 40;
/** The card's per-frame writes while dragging ease over this long, so it follows a beat late rather than rigidly. */
export const CARD_FOLLOW_MS = 90;
/** Up from rest the sheet gives way by at most this many px (`R` of the rubber band) and returns in `RUBBER_SETTLE_MS`. */
export const RUBBER_PX = 12;
export const RUBBER_SETTLE_MS = 200;

/** Release rules (spec 7.4). Speeds are px/ms, positive downward, over the last `SAMPLE_WINDOW_MS`. */
export const COMMIT_FRACTION = 0.25;
export const FLICK_SPEED = 0.5;
export const FLICK_MIN_PX = 20;
export const UP_FLICK_SPEED = -0.3;
export const SAMPLE_WINDOW_MS = 100;
export const COMMIT_MIN_MS = 160;
export const COMMIT_MAX_MS = 300;
export const COMMIT_MIN_SPEED = 1;

/** Up from rest (`d < 0`): slope 1 at the start, never more than `RUBBER_PX` however far the finger goes. */
export function rubberBand(d: number): number {
  if (d >= 0) return 0;
  const a = -d;
  return -RUBBER_PX * (1 - 1 / (1 + a / RUBBER_PX));
}

/** The sheet's translateY for a finger travel of `d` px since the lock: 1:1 going down, resisted going up. */
export function sheetOffset(d: number): number {
  return d >= 0 ? d : rubberBand(d);
}

/** The card's translateY while dragging: it sits higher than the sheet by 15% of the travel, up to 40 px. */
export function cardOffset(d: number): number {
  if (d <= 0) return 0;
  return -Math.min(CARD_LAG_MAX_PX, CARD_LAG_RATIO * d);
}

/**
 * What a release does. `d` is the travel in px since the lock, `v` the downward speed in px/ms and
 * `height` the sheet's height. A flick back up cancels even past the threshold (the reader changed
 * their mind); otherwise a quarter of the height, or a flick of at least 0.5 px/ms that has moved
 * at least 20 px, commits.
 */
export function releaseDecision(d: number, v: number, height: number): 'commit' | 'cancel' {
  if (v <= UP_FLICK_SPEED) return 'cancel';
  if (d >= COMMIT_FRACTION * height) return 'commit';
  if (v >= FLICK_SPEED && d >= FLICK_MIN_PX) return 'commit';
  return 'cancel';
}

/** How long a committed drag takes to finish its slide: the distance left at the release speed, clamped. */
export function commitDuration(remaining: number, v: number): number {
  const ms = Math.max(0, remaining) / Math.max(COMMIT_MIN_SPEED, v);
  return Math.min(COMMIT_MAX_MS, Math.max(COMMIT_MIN_MS, ms));
}

/** Average downward speed over the trailing window from timestamped samples (px/ms); 0 with fewer than two. */
export function releaseSpeed(samples: readonly { t: number; y: number }[]): number {
  const first = samples[0];
  const last = samples[samples.length - 1];
  if (!first || !last || last.t <= first.t) return 0;
  return (last.y - first.y) / (last.t - first.t);
}

// ---------------------------------------------------------------------------------------------
// CSSOM helpers. Only transform and opacity are ever written, on the sheet and the card.
// ---------------------------------------------------------------------------------------------

export interface MotionTarget {
  transform?: string;
  opacity?: string;
}

/** Starts a transition on `el` towards `to`. The caller committed the start frame (a reflow) first. */
export function transitionTo(
  el: HTMLElement | null,
  to: MotionTarget,
  ms: number,
  ease: string,
  delay = 0,
): void {
  if (!el) return;
  const props: string[] = [];
  if (to.transform !== undefined) props.push(`transform ${ms}ms ${ease} ${delay}ms`);
  if (to.opacity !== undefined) props.push(`opacity ${ms}ms ${ease} ${delay}ms`);
  el.style.transition = props.join(', ');
  if (to.transform !== undefined) el.style.transform = to.transform;
  if (to.opacity !== undefined) el.style.opacity = to.opacity;
}

/** Puts `el` at a frame with no transition (the start of an animation, or a frame of a drag). */
export function placeAt(el: HTMLElement | null, at: MotionTarget): void {
  if (!el) return;
  el.style.transition = '';
  if (at.transform !== undefined) el.style.transform = at.transform;
  if (at.opacity !== undefined) el.style.opacity = at.opacity;
}

/** Removes every inline motion property: at rest nothing is left on the element (AC 4, 9). */
export function clearMotion(el: HTMLElement | null): void {
  if (!el) return;
  el.style.transition = '';
  el.style.transform = '';
  el.style.opacity = '';
  el.style.willChange = '';
  // An emptied style attribute still counts as one (the CSP-minded tests look for the attribute).
  if (el.getAttribute('style') === '') el.removeAttribute('style');
}
