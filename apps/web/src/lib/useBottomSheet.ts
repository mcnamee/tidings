import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import {
  CANCEL_CARD_DELAY_MS,
  cardOffset,
  CARD_FOLLOW_MS,
  CLOSE_CARD,
  clearMotion,
  commitDuration,
  EASE_IOS,
  EASE_STANDARD,
  FADE_IN_MS,
  FADE_OUT_MS,
  OPEN_CARD,
  OPEN_TOTAL_MS,
  placeAt,
  RUBBER_SETTLE_MS,
  SHEET_MS,
  SHEET_OFFSCREEN_PX,
  SHEET_OVERSCAN_PX,
  sheetOffset,
  transitionTo,
} from './sheetMotion';
import { useSheetDrag } from './useSheetDrag';
import { prefersReducedMotion } from './useSwipe';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

export interface BottomSheetOptions {
  /** Where the sheet is portalled; nothing happens until it exists. */
  root: HTMLElement | null;
  /** From lg there is no sheet: no motion, no swipe, no dialog keys; `close` just goes back. */
  isDesktop: boolean;
  /** False while another sheet is stacked on this one: it takes no Escape, Tab or swipe. */
  active?: boolean;
  /** The sheet box, its grab strip and header, its scroller and its bottom bar. */
  sheetRef: RefObject<HTMLElement | null>;
  headerRef: RefObject<HTMLElement | null>;
  scrollerRef: RefObject<HTMLElement | null>;
  barRef: RefObject<HTMLElement | null>;
  /** A layer inside the sheet that trails it (the article's body card over its hero). */
  cardEl?: () => HTMLElement | null;
  /** Asked once, when the sheet first mounts: rise into place, or simply be there. */
  animateOpen: () => boolean;
  /** The open has ended (put focus inside). Not called when the sheet mounts without motion. */
  onOpened?: () => void;
  /** The reader is closing the sheet (X, Escape, swipe): called before `navigateBack`. */
  onClosing?: () => void;
  navigateBack: () => void;
}

/**
 * The behaviour of an iOS-style bottom sheet below lg (TID-088, shared with the story screen in
 * TID-089; docs/ux/screens/article-sheet.md): it rises in, closes in reverse (X or Escape through
 * `close`), follows a swipe down from its header or from a body scrolled to the top, and is a modal
 * dialog (Escape, a Tab trap). The markup is the caller's (`.sheet`, `.sheet-scroller`,
 * `.sheet-bar`, `.sheet-grabber` in index.css). At rest nothing is left inline on the elements.
 */
export function useBottomSheet(options: BottomSheetOptions) {
  const opts = useRef(options);
  opts.current = options;
  const { root, isDesktop, sheetRef, active = true } = options;

  const timers = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };
  const stopTimers = () => {
    timers.current.forEach(window.clearTimeout);
    timers.current = [];
  };
  useEffect(() => stopTimers, []);
  /**
   * idle: at rest. opening / closing: a timed motion is under way. dragging: a finger is down.
   * settling: a cancelled drag is returning. Only `idle` may start a drag.
   */
  const phase = useRef<'idle' | 'opening' | 'closing' | 'dragging' | 'settling'>('idle');

  const cardEl = () => opts.current.cardEl?.() ?? null;
  /** The visible height of the sheet (the box reaches `SHEET_OVERSCAN_PX` below the screen). */
  const sheetHeight = () => Math.max(1, (sheetRef.current?.offsetHeight ?? 0) - SHEET_OVERSCAN_PX);
  /** Every inline motion property off, the moving marker and the fade class removed: the sheet is at rest. */
  const clearAll = () => {
    const sheet = sheetRef.current;
    for (const el of [sheet, cardEl()]) clearMotion(el);
    sheet?.removeAttribute('data-moving');
    sheet?.classList.remove('sheet-fade');
    sheet?.removeAttribute('data-leaving');
  };
  /** Marks the sheet as moving (the backdrop blurs go, the layers are promoted). */
  const startMoving = () => {
    sheetRef.current?.setAttribute('data-moving', '');
    for (const el of [sheetRef.current, cardEl()]) if (el) el.style.willChange = 'transform';
  };
  const navigateBack = () => opts.current.navigateBack();

  // The sheet rises over what is under it (which is not dimmed), and the card, if there is one,
  // settles a beat after it.
  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    if (!root || isDesktop || !sheet || !opts.current.animateOpen()) return;
    phase.current = 'opening';
    const finish = () => {
      phase.current = 'idle';
      clearAll();
      opts.current.onOpened?.();
    };
    if (prefersReducedMotion()) {
      // A fade, with its own class: the global reduced-motion rule would turn it into a jump.
      sheet.classList.add('sheet-fade');
      sheet.style.opacity = '0';
      void sheet.getBoundingClientRect();
      sheet.style.opacity = '';
      later(finish, FADE_IN_MS);
      return;
    }
    const card = cardEl();
    startMoving();
    placeAt(sheet, { transform: `translateY(calc(100% + ${SHEET_OFFSCREEN_PX}px))` });
    placeAt(card, { transform: `translateY(${OPEN_CARD.from}px)` });
    void sheet.getBoundingClientRect(); // commit the start frame before the transitions
    transitionTo(sheet, { transform: 'translateY(0)' }, SHEET_MS, EASE_IOS);
    transitionTo(card, { transform: 'translateY(0)' }, OPEN_CARD.ms, EASE_IOS, OPEN_CARD.delay);
    // A sheet with a card to trail it is done once the card has settled too.
    later(finish, opts.current.cardEl ? OPEN_TOTAL_MS : SHEET_MS);
    // Once, when the layer first mounts.
  }, [!!root]);

  /** Closes at once, with no reverse motion: the sheet was still opening, or there is nothing to animate. */
  const closeNow = () => {
    stopTimers();
    clearAll();
    phase.current = 'closing';
    opts.current.onClosing?.();
    navigateBack();
  };
  /** X, Escape (and the Back arrow on desktop): the open in reverse, then back (spec 5.1). */
  const close = () => {
    if (phase.current === 'closing' || phase.current === 'dragging') return;
    const sheet = sheetRef.current;
    if (isDesktop || !sheet) return navigateBack();
    if (phase.current === 'opening') return closeNow();
    phase.current = 'closing';
    opts.current.onClosing?.();
    if (prefersReducedMotion()) {
      sheet.classList.add('sheet-fade');
      sheet.setAttribute('data-leaving', '');
      sheet.style.opacity = '0';
      later(navigateBack, FADE_OUT_MS);
      return;
    }
    startMoving();
    transitionTo(
      sheet,
      { transform: `translateY(calc(100% + ${SHEET_OFFSCREEN_PX}px))` },
      SHEET_MS,
      EASE_IOS,
    );
    transitionTo(
      cardEl(),
      { transform: `translateY(${CLOSE_CARD.to}px)` },
      SHEET_MS,
      EASE_IOS,
      CLOSE_CARD.delay,
    );
    later(navigateBack, SHEET_MS);
  };
  // The listeners below are bound once; they always call the latest closure.
  const closeRef = useRef(close);
  closeRef.current = close;

  // Escape closes with focus anywhere (not while an IME is composing); Tab and Shift+Tab cycle
  // inside the sheet. Below lg only: from lg the layer is not a dialog.
  useEffect(() => {
    if (!root || isDesktop || !active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (e.isComposing || e.defaultPrevented) return;
        e.preventDefault();
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const sheet = sheetRef.current;
      if (!sheet) return;
      const stops = [...sheet.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (el) => !el.closest('[inert], [aria-hidden="true"]'),
      );
      const first = stops[0];
      const last = stops[stops.length - 1];
      if (!first || !last) return;
      const focused = document.activeElement;
      const inside = !!focused && sheet.contains(focused);
      if (e.shiftKey ? !inside || focused === first : !inside || focused === last) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [!!root, isDesktop, active]);

  // Swipe down: from the grab strip and header at any time, from the body only when it is scrolled
  // to the top, never from the bottom bar (spec 7.1).
  const startsDrag = (target: EventTarget | null) => {
    if (phase.current !== 'idle' || !(target instanceof Node)) return false;
    if (opts.current.barRef.current?.contains(target)) return false;
    if (opts.current.headerRef.current?.contains(target)) return true;
    const scroller = opts.current.scrollerRef.current;
    return !!scroller?.contains(target) && scroller.scrollTop <= 0;
  };
  useSheetDrag({
    enabled: !isDesktop && !!root && active,
    target: sheetRef,
    shouldStart: startsDrag,
    height: sheetHeight,
    onStart: () => {
      phase.current = 'dragging';
      stopTimers();
      startMoving();
    },
    onDrag: (d) => {
      placeAt(sheetRef.current, { transform: `translateY(${sheetOffset(d)}px)` });
      // The card follows a beat late: each frame's write eases in over CARD_FOLLOW_MS.
      const card = cardEl();
      if (card) {
        card.style.transition = `transform ${CARD_FOLLOW_MS}ms ease-out`;
        card.style.transform = `translateY(${cardOffset(d)}px)`;
      }
    },
    onEnd: ({ d, v, commit, followed }) => {
      const sheet = sheetRef.current;
      if (!followed) {
        // Reduced motion: nothing followed the finger; a release that commits fades the sheet out.
        if (commit) close();
        return;
      }
      if (commit) {
        phase.current = 'closing';
        opts.current.onClosing?.();
        const H = sheetHeight();
        const ms = commitDuration(H + SHEET_OFFSCREEN_PX - sheetOffset(d), v);
        transitionTo(sheet, { transform: `translateY(${H + SHEET_OFFSCREEN_PX}px)` }, ms, EASE_IOS);
        transitionTo(
          cardEl(),
          { transform: `translateY(${CLOSE_CARD.to}px)` },
          ms,
          EASE_IOS,
          CLOSE_CARD.delay,
        );
        later(navigateBack, ms);
        return;
      }
      // Cancel: sheet (and with it the image) return together, the card settles a touch after,
      // and every inline style is cleared. From an
      // up-pull (the rubber band) it settles in 200 ms.
      phase.current = 'settling';
      const up = d < 0;
      const ms = up ? RUBBER_SETTLE_MS : SHEET_MS;
      const ease = up ? EASE_STANDARD : EASE_IOS;
      transitionTo(sheet, { transform: 'translateY(0)' }, ms, ease);
      transitionTo(cardEl(), { transform: 'translateY(0)' }, ms, ease, CANCEL_CARD_DELAY_MS);
      later(() => {
        phase.current = 'idle';
        clearAll();
      }, ms + CANCEL_CARD_DELAY_MS);
    },
  });

  /** True from the first mount until the rise has ended: focus waits for it. */
  const opening = () => phase.current === 'opening';

  return { close, opening, later, timers };
}
