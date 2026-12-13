import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate, useNavigationType } from 'react-router';
import { ArrowLeft, X } from 'lucide-react';
import { DESKTOP_QUERY, useMediaQuery } from '../lib/hooks';
import { isListOpen, parentListPath } from '../lib/articleNav';
import {
  CLOSE_CONTENT,
  CLOSE_IMAGE_TO,
  clearMotion,
  commitDuration,
  EASE_EXIT,
  EASE_IOS,
  EASE_STANDARD,
  FADE_IN_MS,
  FADE_OUT_MS,
  imageOffset,
  OPEN_CONTENT,
  OPEN_IMAGE,
  OPEN_TOTAL_MS,
  placeAt,
  RUBBER_SETTLE_MS,
  scrimOpacity,
  SHEET_MS,
  SHEET_OFFSCREEN_PX,
  SHEET_OVERSCAN_PX,
  sheetOffset,
  transitionTo,
} from '../lib/sheetMotion';
import { isStandalone, prefersReducedMotion, settleTo } from '../lib/useSwipe';
import { useSheetDrag } from '../lib/useSheetDrag';
import { GLASS_TITLE_PILL, GLASS_TITLE_WRAP } from '../shell/glassTitle';
import { OfflineBanner } from '../shell/OfflineBanner';
import { LayerContext, ShellSlotsContext, useChromeInsets } from '../shell/slots';
import { findRoute } from '../routes/table';
import { useRouteTitle } from '../shell/useRouteTitle';
import { HeroContext, type HeroSlot } from './heroContext';

/** Previous / Next: the new article's text slides in from this far away while fading in. */
const STEP_PX = 32;
const STEP_MS = 180;
/** A replace with no direction (a link to another article) only cross-fades. */
const CROSS_FADE_MS = 120;
/** The id of the article's own title, which names the dialog. */
export const ARTICLE_TITLE_ID = 'article-title';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/** Where Previous / Next came from, passed in history state so the slide can face the right way. */
export interface StepState {
  step?: -1 | 1;
}

/**
 * The article above its list (TID-055), and below 1024px an iOS-style bottom sheet (TID-088,
 * docs/ux/screens/article-sheet.md). The list stays mounted underneath, inert and aria-hidden,
 * frozen in place by AppShell, under a scrim that dims it (it is not scaled). The layer is
 * portalled next to the page so the page's transform never becomes its containing block.
 *
 * Below lg the sheet is one box: the grab strip and header, the scroller (`article-layer`, which
 * scrolls the article, not the document) and the bottom bar all live inside it, so a single
 * transform on the sheet moves them together. It opens by a tap with a rise (the image and the
 * text trail it a little), closes by X, Escape or a swipe down (`useSheetDrag`), is a modal dialog
 * (inert background, a Tab trap, Escape), and goes back to the list the way Back always did. From
 * 1024px nothing of that applies: the layer is a fixed box beside the sidebar with `main` as its
 * own scroller, a Back arrow, no grabber and no motion.
 */
export function ArticleLayer({
  contentKey,
  children,
}: {
  /** The article's ID: a new article starts at the top. */
  contentKey: string;
  children: ReactNode;
}) {
  const { root, underlay, sidebarHidden } = useContext(LayerContext);
  // Desktop: the layer covers the content column only, so its left edge follows the sidebar.
  const left = sidebarHidden ? '' : 'lg:left-72';
  const location = useLocation();
  const navigate = useNavigate();
  const navType = useNavigationType();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const route = findRoute(location.pathname);
  const title = useRouteTitle(route, location.pathname);

  const [headerActionsEl, setHeaderActionsEl] = useState<HTMLElement | null>(null);
  const [bottomBarEl, setBottomBarEl] = useState<HTMLElement | null>(null);
  const [headerFrame, setHeaderFrameEl] = useState<HTMLElement | null>(null);
  const headerRef = useRef<HTMLDivElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const setHeaderFrame = useCallback((el: HTMLDivElement | null) => {
    headerRef.current = el;
    setHeaderFrameEl(el);
  }, []);
  const setBar = useCallback((el: HTMLDivElement | null) => {
    barRef.current = el;
    setBottomBarEl(el);
  }, []);
  const slots = useMemo(
    () => ({ headerActions: headerActionsEl, bottomBar: bottomBarEl }),
    [headerActionsEl, bottomBarEl],
  );

  const sheetRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);

  // TID-083: the phone hero (set by the article screen) and whether the card has reached the header.
  const [heroActive, setHeroActive] = useState(false);
  const [heroCollapsed, setHeroCollapsed] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(0);
  const heroAnchor = useRef<{ el: HTMLElement; top: number } | null>(null);
  const hero = useMemo<HeroSlot>(
    () => ({
      setActive: setHeroActive,
      setCollapsed: setHeroCollapsed,
      headerHeight,
      anchor: heroAnchor,
      scroller: layerRef,
    }),
    [headerHeight],
  );
  // When the hero collapses after the reader has scrolled, the content moves up by its height: move
  // the scroller the same amount so the text under the reader's eyes stays put.
  useLayoutEffect(() => {
    const a = heroAnchor.current;
    if (heroActive || !a) return;
    heroAnchor.current = null;
    const moved = a.el.getBoundingClientRect().top - a.top;
    const scroller = layerRef.current;
    if (moved !== 0 && scroller && scroller.scrollTop > 0) scroller.scrollBy(0, moved);
  }, [heroActive]);

  const heading = useRef<HTMLHeadingElement>(null);
  const timers = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };
  const stopTimers = () => {
    timers.current.forEach(window.clearTimeout);
    timers.current = [];
  };
  /**
   * idle: at rest. opening / closing: a timed motion is under way. dragging: a finger is down.
   * settling: a cancelled drag is returning. Only `idle` may start a drag.
   */
  const phase = useRef<'idle' | 'opening' | 'closing' | 'dragging' | 'settling'>('idle');
  const focusHeading = () => heading.current?.focus({ preventScroll: true });
  // Opening an article, and Previous/Next, put focus on the heading; Back and reload do not. When
  // the sheet rises, focus waits for the end of the motion (see the open effect below).
  useEffect(() => {
    if (!root || navType === 'POP') return;
    if (phase.current !== 'opening') focusHeading();
    // On each new article, once the layer has somewhere to mount.
  }, [!!root, location.pathname]);

  // Focus goes back to the row that opened the article when the sheet is closed by the reader
  // (X, Escape, swipe), if it is still there, otherwise to the list's heading.
  const opener = useRef<HTMLElement | null>(null);
  const restoreFocus = useRef(false);
  useLayoutEffect(() => {
    if (!root) return;
    const active = document.activeElement;
    opener.current = active instanceof HTMLElement && active !== document.body ? active : null;
    // Once, when the layer first mounts.
  }, [!!root]);
  const pathAtOpen = useRef(location.pathname);
  useEffect(
    () => () => {
      stopTimers();
      if (!restoreFocus.current) return;
      const list = underlay?.current;
      // The list is inert until React has put it back, so wait a tick.
      window.setTimeout(() => {
        const row = opener.current;
        if (row && row.isConnected && list?.contains(row) && !row.closest('[inert]')) {
          return row.focus({ preventScroll: true });
        }
        const link = [...(list?.querySelectorAll<HTMLAnchorElement>('a[href]') ?? [])].find(
          (a) => a.pathname === pathAtOpen.current,
        );
        (link ?? list?.querySelector<HTMLElement>('h1'))?.focus({ preventScroll: true });
      }, 0);
    },
    [],
  );

  // 'default' is the key of the first entry in a tab: nothing of the app's own to go back to.
  const hasAppHistory = location.key !== 'default';
  const standalone = useMemo(isStandalone, []);
  const navigateBack = () => {
    // TID-070: the installed app keeps no history of its own (iOS's swipe-back would animate it
    // with a blank snapshot), so going back replaces the article with its list.
    if (standalone) {
      navigate(
        { pathname: route.parent ?? parentListPath(location.pathname), search: location.search },
        { replace: true },
      );
    } else if (hasAppHistory) navigate(-1);
    else navigate(route.parent ?? '/all');
  };

  useChromeInsets(layerRef, headerFrame, bottomBarEl, true);
  useLayoutEffect(() => {
    if (!headerFrame) return;
    const publish = () => setHeaderHeight(headerFrame.offsetHeight);
    publish();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(publish);
    observer?.observe(headerFrame);
    return () => observer?.disconnect();
  }, [headerFrame]);

  // ---- The sheet's motion (below lg only) ---------------------------------------------------

  const imageEl = () => sheetRef.current?.querySelector<HTMLElement>('.hero-img') ?? null;
  const contentEl = () =>
    sheetRef.current?.querySelector<HTMLElement>('[data-sheet-content]') ?? null;
  /** The visible height of the sheet (the box reaches `SHEET_OVERSCAN_PX` below the screen). */
  const sheetHeight = () => Math.max(1, (sheetRef.current?.offsetHeight ?? 0) - SHEET_OVERSCAN_PX);
  /** Every inline motion property off, the moving marker and the fade class removed: the sheet is at rest. */
  const clearAll = () => {
    const sheet = sheetRef.current;
    for (const el of [sheet, scrimRef.current, imageEl(), contentEl()]) clearMotion(el);
    sheet?.removeAttribute('data-moving');
    for (const el of [sheet, scrimRef.current]) {
      el?.classList.remove('sheet-fade');
      el?.removeAttribute('data-leaving');
    }
  };
  /** Marks the sheet as moving (the backdrop blurs go, the layers are promoted). */
  const startMoving = () => {
    sheetRef.current?.setAttribute('data-moving', '');
    for (const el of [sheetRef.current, imageEl()]) if (el) el.style.willChange = 'transform';
  };

  // Opened by a tap (PUSH, or REPLACE in the installed app): the sheet rises over the list while the
  // scrim fades in, and the image and the text arrive a little behind it. Not for a direct link or
  // reload (POP): then the sheet is simply there.
  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    const scrim = scrimRef.current;
    if (!root || isDesktop || !sheet || !scrim || !isListOpen(navType, location.state)) return;
    phase.current = 'opening';
    const finish = () => {
      phase.current = 'idle';
      clearAll();
      focusHeading();
    };
    if (prefersReducedMotion()) {
      // A fade, with its own class: the global reduced-motion rule would turn it into a jump.
      for (const el of [sheet, scrim]) {
        el.classList.add('sheet-fade');
        el.style.opacity = '0';
      }
      void sheet.getBoundingClientRect();
      for (const el of [sheet, scrim]) el.style.opacity = '';
      later(finish, FADE_IN_MS);
      return;
    }
    const image = imageEl();
    const content = contentEl();
    startMoving();
    placeAt(sheet, { transform: `translateY(calc(100% + ${SHEET_OFFSCREEN_PX}px))` });
    placeAt(scrim, { opacity: '0' });
    placeAt(image, { transform: `translateY(${OPEN_IMAGE.from}px)` });
    placeAt(content, { transform: `translateY(${OPEN_CONTENT.from}px)`, opacity: '0' });
    void sheet.getBoundingClientRect(); // commit the start frame before the transitions
    transitionTo(sheet, { transform: 'translateY(0)' }, SHEET_MS, EASE_IOS);
    transitionTo(scrim, { opacity: '1' }, SHEET_MS, EASE_IOS);
    transitionTo(
      image,
      { transform: 'translateY(0)' },
      OPEN_IMAGE.ms,
      EASE_STANDARD,
      OPEN_IMAGE.delay,
    );
    transitionTo(
      content,
      { transform: 'translateY(0)', opacity: '1' },
      OPEN_CONTENT.ms,
      EASE_STANDARD,
      OPEN_CONTENT.delay,
    );
    later(finish, OPEN_TOTAL_MS);
    // Once, when the layer first mounts.
  }, [!!root]);

  // Previous / Next replace the entry: the new article's text slides in from the side it came from;
  // a replace with no direction cross-fades. The sheet itself does not move. Below lg the sheet's
  // scroller (not the document) goes back to the top.
  const main = useRef<HTMLElement>(null);
  const shown = useRef(contentKey);
  useLayoutEffect(() => {
    if (shown.current === contentKey) return;
    shown.current = contentKey;
    if (!isDesktop && layerRef.current) layerRef.current.scrollTop = 0;
    const el = main.current;
    if (!el || navType !== 'REPLACE' || isDesktop || prefersReducedMotion()) return;
    const dir = (location.state as StepState | null)?.step;
    el.style.transition = '';
    el.style.opacity = '0';
    if (dir === undefined) {
      el.style.transform = '';
      void el.getBoundingClientRect();
      later(() => clearMotion(el), CROSS_FADE_MS);
      transitionTo(el, { opacity: '1' }, CROSS_FADE_MS, EASE_STANDARD);
      return;
    }
    el.style.transform = `translateX(${dir * STEP_PX}px)`;
    void el.getBoundingClientRect();
    timers.current.push(settleTo(el, { transform: '', opacity: '' }, undefined, STEP_MS, EASE_IOS));
  }, [contentKey]);

  /** Closes at once, with no reverse motion: the sheet was still opening, or there is nothing to animate. */
  const closeNow = () => {
    stopTimers();
    clearAll();
    phase.current = 'closing';
    restoreFocus.current = true;
    navigateBack();
  };
  /** X, Escape (and the Back arrow on desktop): the open in reverse, then back (spec 5.1). */
  const close = () => {
    if (phase.current === 'closing' || phase.current === 'dragging') return;
    const sheet = sheetRef.current;
    const scrim = scrimRef.current;
    if (isDesktop || !sheet || !scrim) return navigateBack();
    if (phase.current === 'opening') return closeNow();
    phase.current = 'closing';
    restoreFocus.current = true;
    if (prefersReducedMotion()) {
      for (const el of [sheet, scrim]) {
        el.classList.add('sheet-fade');
        el.setAttribute('data-leaving', '');
        el.style.opacity = '0';
      }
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
    transitionTo(scrim, { opacity: '0' }, SHEET_MS, EASE_IOS);
    transitionTo(
      contentEl(),
      { transform: `translateY(${CLOSE_CONTENT.to}px)`, opacity: '0' },
      CLOSE_CONTENT.ms,
      EASE_EXIT,
    );
    transitionTo(imageEl(), { transform: `translateY(${CLOSE_IMAGE_TO}px)` }, SHEET_MS, EASE_IOS);
    later(navigateBack, SHEET_MS);
  };
  // The listeners below are bound once; they always call the latest closure.
  const closeRef = useRef(close);
  closeRef.current = close;

  // Escape closes with focus anywhere (not while an IME is composing); Tab and Shift+Tab cycle
  // inside the sheet. Below lg only: from lg the layer is not a dialog.
  useEffect(() => {
    if (!root || isDesktop) return;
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
      const active = document.activeElement;
      const inside = !!active && sheet.contains(active);
      if (e.shiftKey ? !inside || active === first : !inside || active === last) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [!!root, isDesktop]);

  // Swipe down: from the grab strip and header at any time, from the body only when it is scrolled
  // to the top, never from the bottom bar (spec 7.1).
  const startsDrag = (target: EventTarget | null) => {
    if (phase.current !== 'idle' || !(target instanceof Node)) return false;
    if (barRef.current?.contains(target)) return false;
    if (headerRef.current?.contains(target)) return true;
    const scroller = layerRef.current;
    return !!scroller?.contains(target) && scroller.scrollTop <= 0;
  };
  useSheetDrag({
    enabled: !isDesktop && !!root,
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
      placeAt(scrimRef.current, { opacity: String(scrimOpacity(d, sheetHeight())) });
      placeAt(imageEl(), { transform: `translateY(${imageOffset(d)}px)` });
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
        restoreFocus.current = true;
        const H = sheetHeight();
        const ms = commitDuration(H + SHEET_OFFSCREEN_PX - sheetOffset(d), v);
        transitionTo(sheet, { transform: `translateY(${H + SHEET_OFFSCREEN_PX}px)` }, ms, EASE_IOS);
        transitionTo(scrimRef.current, { opacity: '0' }, ms, EASE_IOS);
        later(navigateBack, ms);
        return;
      }
      // Cancel: sheet, scrim and image return together and every inline style is cleared. From an
      // up-pull (the rubber band) it settles in 200 ms.
      phase.current = 'settling';
      const up = d < 0;
      const ms = up ? RUBBER_SETTLE_MS : SHEET_MS;
      const ease = up ? EASE_STANDARD : EASE_IOS;
      transitionTo(sheet, { transform: 'translateY(0)' }, ms, ease);
      transitionTo(scrimRef.current, { opacity: '1' }, ms, ease);
      transitionTo(imageEl(), { transform: 'translateY(0)' }, ms, ease);
      later(() => {
        phase.current = 'idle';
        clearAll();
      }, ms);
    },
  });

  if (!root) return null;
  const phoneHero = heroActive && !isDesktop;
  return createPortal(
    <ShellSlotsContext.Provider value={slots}>
      <HeroContext.Provider value={hero}>
        <div
          ref={scrimRef}
          aria-hidden="true"
          data-testid="article-scrim"
          className={`pointer-events-none fixed inset-0 z-30 bg-scrim opacity-0 max-lg:opacity-100 ${left}`}
        />
        <div
          ref={sheetRef}
          data-testid="article-sheet"
          {...(isDesktop
            ? {}
            : {
                role: 'dialog',
                'aria-modal': true,
                'aria-label': 'Article',
                'aria-labelledby': ARTICLE_TITLE_ID,
              })}
          className="sheet lg:contents"
        >
          <div
            ref={setHeaderFrame}
            data-hero={phoneHero ? (heroCollapsed ? 'collapsed' : 'expanded') : undefined}
            className={`z-[2] flex-none max-lg:absolute max-lg:inset-x-0 max-lg:top-0 lg:fixed lg:inset-x-0 lg:top-0 lg:z-[31] ${left}`}
          >
            <header className="relative pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] max-lg:pt-[var(--sheet-grab,16px)] lg:pt-[env(safe-area-inset-top)]">
              {/* The glass is its own layer so the hero can fade it without fading the controls. */}
              <div aria-hidden="true" className="hero-glass glass-header" />
              {!isDesktop && (
                <div aria-hidden="true" data-testid="article-grabber" className="sheet-grabber" />
              )}
              <div className="relative flex items-center gap-2 max-lg:pb-2 lg:mx-auto lg:min-h-14 lg:max-w-2xl lg:py-2">
                <button
                  type="button"
                  aria-label={isDesktop ? 'Back' : 'Close article'}
                  onClick={close}
                  className="glass-ctl inline-flex size-11 shrink-0 items-center justify-center text-fg active:bg-sunken"
                >
                  {isDesktop ? (
                    <ArrowLeft aria-hidden="true" className="size-6" />
                  ) : (
                    <X aria-hidden="true" className="size-6" strokeWidth={1.75} />
                  )}
                </button>
                {/* TID-085: the list's name in a glass pill; the pill fades out with the hero. */}
                <div
                  className={`${GLASS_TITLE_PILL} hero-title glass-ctl glass-title flex min-h-11 min-w-0 flex-1 items-center justify-center px-[14px] py-1 text-center lg:justify-start lg:px-0 lg:text-left`}
                >
                  <h1
                    ref={heading}
                    tabIndex={-1}
                    {...(title.heading === null
                      ? { 'aria-busy': true, 'aria-label': 'Loading' }
                      : {})}
                    className={`max-w-full truncate text-base font-bold leading-tight text-fg lg:text-lg lg:font-semibold ${GLASS_TITLE_WRAP}`}
                  >
                    {title.heading ?? (
                      <span
                        aria-hidden="true"
                        className="block h-6 w-32 animate-skeleton rounded-md bg-sunken"
                      />
                    )}
                  </h1>
                </div>
                <div ref={setHeaderActionsEl} className="glass-ctl flex items-center" />
              </div>
            </header>
            <OfflineBanner />
          </div>
          <div
            ref={layerRef}
            data-testid="article-layer"
            className={`sheet-scroller bg-canvas lg:fixed lg:inset-x-0 lg:bottom-[var(--bar-h,0px)] lg:top-[var(--header-h,4rem)] lg:z-30 lg:flex lg:min-h-0 lg:flex-col ${phoneHero ? '' : 'max-lg:pt-[var(--header-h,4rem)]'} ${left}`}
          >
            <main
              key={contentKey}
              ref={main}
              id="main"
              tabIndex={-1}
              data-testid="article-scroll"
              className={`lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain ${phoneHero ? '' : 'py-4 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]'}`}
            >
              {/* With the hero the screen is full-bleed: the card carries the gutters and the width. */}
              <div className={phoneHero ? '' : 'mx-auto max-w-2xl'}>{children}</div>
            </main>
          </div>
          <div
            id="bottom-bar"
            ref={setBar}
            className={`sheet-bar z-[2] flex-none border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] empty:hidden max-lg:absolute max-lg:inset-x-0 lg:fixed lg:inset-x-0 lg:bottom-0 lg:z-[31] ${left}`}
          />
        </div>
      </HeroContext.Provider>
    </ShellSlotsContext.Provider>,
    root,
  );
}
