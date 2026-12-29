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
import { clearMotion, EASE_IOS, EASE_STANDARD, transitionTo } from '../lib/sheetMotion';
import { isStandalone, prefersReducedMotion, settleTo } from '../lib/useSwipe';
import { useBottomSheet } from '../lib/useBottomSheet';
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

/** Where Previous / Next came from, passed in history state so the slide can face the right way. */
export interface StepState {
  step?: -1 | 1;
}

/**
 * The article above its list (TID-055), and below 1024px an iOS-style bottom sheet (TID-088,
 * docs/ux/screens/article-sheet.md). The list stays mounted underneath, inert and aria-hidden,
 * frozen in place by AppShell, not dimmed (owner decision 2026-12-14: no scrim; a soft shadow along
 * the sheet's top edge separates the two). The layer is
 * portalled next to the page so the page's transform never becomes its containing block.
 *
 * Below lg the sheet is one box: the grab strip and header, the scroller (`article-layer`, which
 * scrolls the article, not the document) and the bottom bar all live inside it, so a single
 * transform on the sheet moves them together. It opens by a tap with a rise (the image rides with
 * it, the body card settles a beat later), closes by X, Escape or a swipe down (`useSheetDrag`), is a modal dialog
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
  const focusHeading = () => heading.current?.focus({ preventScroll: true });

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
      if (!restoreFocus.current) return;
      const list = underlay?.current;
      // The list is inert until React has put it back, so wait a tick.
      window.setTimeout(() => {
        // TID-089: opened from a story sheet, the row is in that sheet, not in the list under it.
        const story = document.querySelector<HTMLElement>('[data-sheet="story"]:not([inert])');
        const row = opener.current;
        if (
          row &&
          row.isConnected &&
          (list?.contains(row) || story?.contains(row)) &&
          !row.closest('[inert]')
        ) {
          return row.focus({ preventScroll: true });
        }
        const host = story ?? list;
        const link = [...(host?.querySelectorAll<HTMLAnchorElement>('a[href]') ?? [])].find(
          (a) => a.pathname === pathAtOpen.current,
        );
        (link ?? host?.querySelector<HTMLElement>('h1'))?.focus({ preventScroll: true });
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

  // ---- The sheet (below lg only): motion, swipe, Escape and Tab (lib/useBottomSheet) ---------

  /**
   * The body card: the rounded panel with the page background that overlaps the hero's bottom. Only
   * when there is a hero (the card is layered over the picture); without one the card is the whole
   * body and simply moves with the sheet.
   */
  const cardEl = () =>
    sheetRef.current?.querySelector<HTMLElement>(
      '.hero-card[data-hero="pending"], .hero-card[data-hero="shown"]',
    ) ?? null;
  const { close, opening, later, timers } = useBottomSheet({
    root,
    isDesktop,
    sheetRef,
    headerRef,
    scrollerRef: layerRef,
    barRef,
    cardEl,
    // Opened by a tap (PUSH, or REPLACE in the installed app), not a direct link or reload (POP).
    animateOpen: () => isListOpen(navType, location.state),
    onOpened: focusHeading,
    onClosing: () => {
      restoreFocus.current = true;
    },
    navigateBack,
  });
  // Opening an article, and Previous/Next, put focus on the heading; Back and reload do not. When
  // the sheet rises, focus waits for the end of the motion (`onOpened` above).
  useEffect(() => {
    if (!root || navType === 'POP') return;
    if (!opening()) focusHeading();
    // On each new article, once the layer has somewhere to mount.
  }, [!!root, location.pathname]);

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

  if (!root) return null;
  const phoneHero = heroActive && !isDesktop;
  return createPortal(
    <ShellSlotsContext.Provider value={slots}>
      <HeroContext.Provider value={hero}>
        <div
          ref={sheetRef}
          data-testid="article-sheet"
          data-sheet="article"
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
                {/* TID-085: from lg the list's name in a glass pill (it fades out with the hero). Below lg
                    (owner decision 2026-12-14) there is no pill: the heading stays for screen readers and
                    as the focus target on open, and the actions pill sits at the right edge. */}
                <div
                  className={
                    isDesktop
                      ? `${GLASS_TITLE_PILL} hero-title glass-ctl glass-title flex min-h-11 min-w-0 flex-1 items-center justify-start px-0 py-1 text-left`
                      : 'sr-only'
                  }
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
                <div ref={setHeaderActionsEl} className="glass-ctl ml-auto flex items-center" />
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
