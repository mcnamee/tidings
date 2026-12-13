import { useEffect, useRef, type RefObject } from 'react';
import { releaseDecision, releaseSpeed, SAMPLE_WINDOW_MS } from './sheetMotion';
import { prefersReducedMotion, SWIPE_LOCK_PX } from './useSwipe';

export interface SheetRelease {
  /** Finger travel in px since the lock point (negative: above where the drag started). */
  d: number;
  /** Downward speed over the last 100 ms, px/ms (0 when the finger had stopped, or the touch was cancelled). */
  v: number;
  /** The release rules (`releaseDecision`) say close. Always false for a cancelled touch. */
  commit: boolean;
  /** The sheet followed the finger (`onStart` and `onDrag` were called). False with reduced motion. */
  followed: boolean;
}

export interface SheetDragOptions {
  enabled: boolean;
  /** The sheet: touches that start inside it are candidates. */
  target: RefObject<HTMLElement | null>;
  /**
   * Decided once, at touch start, from the element touched: the grab strip and header always, the
   * body only when it is scrolled to the top, the bottom bar never. Not revisited during the touch.
   */
  shouldStart: (target: EventTarget | null) => boolean;
  /** The sheet's height in px (the 100% of the scrim and of the commit threshold). */
  height: () => number;
  /** The drag locked (downward and mostly vertical, 10 px in). Not called with reduced motion. */
  onStart?: () => void;
  /** At most once a frame, with the travel since the lock. Not called with reduced motion. */
  onDrag?: (d: number) => void;
  /** The finger lifted, or the browser took the touch (then `commit` is false). Only after the lock. */
  onEnd: (release: SheetRelease) => void;
}

interface Track {
  id: number;
  x0: number;
  y0: number;
  locked: boolean;
  lockY: number;
  lastY: number;
  d: number;
  samples: { t: number; y: number }[];
}

/**
 * Swipe down to close the article sheet (TID-088, spec 7). Touch events drive it (iOS Safari
 * ignores `touch-action`, so pointer events alone are cancelled as soon as iOS starts its own
 * scroll). The non-passive `touchmove` listener exists only while a touch that `shouldStart` is
 * being tracked, as in `useSwipe` and `usePullToRefresh`: a permanent one makes iOS wait for the
 * main thread on every scroll step. `preventDefault()` is called only once the gesture has locked.
 *
 * The gesture locks after `SWIPE_LOCK_PX` and only when the move is downward and mostly vertical;
 * anything else (sideways, upward, a second finger) drops it and the page scrolls as usual. The
 * travel `d` is measured from the lock point, so the 10 px dead zone is not a jump. Drag frames are
 * coalesced with requestAnimationFrame and reach the caller as plain numbers: nothing here touches
 * React state. After a locked gesture the next click is swallowed (a drag that began on the X must
 * not also press it). With `prefers-reduced-motion` nothing follows the finger and only the final
 * decision is reported.
 */
export function useSheetDrag(options: SheetDragOptions): void {
  const opts = useRef(options);
  opts.current = options;
  const { enabled, target } = options;

  useEffect(() => {
    const root = target.current;
    if (!enabled || !root) return;
    let track: Track | null = null;
    let frame = 0;
    let moveBound = false;
    let dirty = false;

    const tMove = (ev: Event) => {
      const e = ev as TouchEvent;
      if (!track) return;
      const t = [...e.changedTouches].find((c) => c.identifier === track?.id);
      if (!t) return;
      if (moveTo(t.clientX, t.clientY) && e.cancelable) e.preventDefault();
    };
    const bindMove = () => {
      if (moveBound) return;
      moveBound = true;
      window.addEventListener('touchmove', tMove, { passive: false });
    };
    const unbindMove = () => {
      if (!moveBound) return;
      moveBound = false;
      window.removeEventListener('touchmove', tMove);
    };
    const cancelFrame = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    };
    const flush = () => {
      frame = 0;
      if (!dirty || !track?.locked) return;
      dirty = false;
      opts.current.onDrag?.(track.d);
    };
    const drop = () => {
      track = null;
      dirty = false;
      cancelFrame();
      unbindMove();
    };
    /** After a drag the browser may still send a click to what was under the finger. */
    let unswallow: (() => void) | null = null;
    const swallowClick = () => {
      unswallow?.();
      const stop = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
      };
      const timer = window.setTimeout(() => unswallow?.(), 400);
      window.addEventListener('click', stop, { capture: true, once: true });
      unswallow = () => {
        window.clearTimeout(timer);
        window.removeEventListener('click', stop, { capture: true });
        unswallow = null;
      };
    };

    /** True when the move belongs to a locked drag (the caller blocks scrolling). */
    function moveTo(x: number, y: number): boolean {
      if (!track) return false;
      const dx = x - track.x0;
      const dy = y - track.y0;
      if (!track.locked) {
        if (Math.hypot(dx, dy) < SWIPE_LOCK_PX) return false;
        // Upward, or mostly sideways: the page's. Dropped for the rest of this touch.
        if (dy <= 0 || Math.abs(dx) >= Math.abs(dy)) {
          drop();
          return false;
        }
        track.locked = true;
        track.lockY = y;
        if (!prefersReducedMotion()) opts.current.onStart?.();
      }
      const now = performance.now();
      track.lastY = y;
      track.d = y - track.lockY;
      track.samples.push({ t: now, y });
      while (track.samples.length > 2 && now - (track.samples[0]?.t ?? now) > SAMPLE_WINDOW_MS) {
        track.samples.shift();
      }
      if (!prefersReducedMotion()) {
        dirty = true;
        if (!frame) {
          frame = -1; // pending, in case the callback runs before the id comes back
          const id =
            typeof requestAnimationFrame === 'function'
              ? requestAnimationFrame(flush)
              : window.setTimeout(flush, 16);
          if (frame !== 0) frame = id;
        }
      }
      return true;
    }

    function end(cancelled: boolean) {
      if (!track) return;
      const done = track;
      const followed = !prefersReducedMotion();
      if (followed && dirty) opts.current.onDrag?.(done.d);
      drop();
      if (!done.locked) return;
      swallowClick();
      if (cancelled) return opts.current.onEnd({ d: done.d, v: 0, commit: false, followed });
      // A final sample at the release time, so a finger that stopped before lifting has no speed.
      const samples = [...done.samples, { t: performance.now(), y: done.lastY }].filter(
        (s, _i, all) => (all[all.length - 1]?.t ?? 0) - s.t <= SAMPLE_WINDOW_MS,
      );
      const v = releaseSpeed(samples);
      const commit = releaseDecision(done.d, v, opts.current.height()) === 'commit';
      opts.current.onEnd({ d: done.d, v, commit, followed });
    }

    const tStart = (ev: Event) => {
      const e = ev as TouchEvent;
      if (e.touches.length > 1) {
        // A second finger is not a swipe: a locked drag is given back as a cancel.
        if (track?.locked) end(true);
        else drop();
        return;
      }
      const t = e.changedTouches[0];
      if (!t || track) return;
      if (!opts.current.shouldStart(e.target)) return;
      track = {
        id: t.identifier,
        x0: t.clientX,
        y0: t.clientY,
        locked: false,
        lockY: t.clientY,
        lastY: t.clientY,
        d: 0,
        samples: [],
      };
      bindMove();
    };
    const tEnd = (ev: Event) => {
      const e = ev as TouchEvent;
      if (track && [...e.changedTouches].some((c) => c.identifier === track?.id)) end(false);
    };
    const tCancel = () => end(true);

    root.addEventListener('touchstart', tStart, { passive: true });
    window.addEventListener('touchend', tEnd);
    window.addEventListener('touchcancel', tCancel);
    return () => {
      root.removeEventListener('touchstart', tStart);
      window.removeEventListener('touchend', tEnd);
      window.removeEventListener('touchcancel', tCancel);
      unswallow?.();
      drop();
    };
  }, [enabled, target]);
}
