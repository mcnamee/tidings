import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Outlet, useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { useSyncAppearance } from '../lib/appearance';
import { DESKTOP_QUERY, useMediaQuery } from '../lib/hooks';
import { saveLastList } from '../lib/lastList';
import { useSidebarHidden } from '../lib/sidebar';
import { useCounts } from '../lib/queries';
import { findRoute } from '../routes/table';
import { useActiveTopic } from '../lib/topics';
import { isStandalone, prefersReducedMotion, SWIPE_EDGE_PX, useSwipe } from '../lib/useSwipe';
import { Drawer, drawerWidth, type DrawerControl } from './Drawer';
import { Lockup } from './Logo';
import { GLASS_TITLE_PILL, GLASS_TITLE_SECOND, GLASS_TITLE_WRAP } from './glassTitle';
import { MenuIcon } from './MenuIcon';
import { FeedNav } from './FeedNav';
import {
  LayerContext,
  RevealContext,
  ShellSlotsContext,
  useChromeInsets,
  type PanelReveal,
  type PanelState,
} from './slots';
import { OfflineBanner } from './OfflineBanner';
import { PasskeyBanner } from './PasskeyBanner';
import { useDocumentTitle } from './useDocumentTitle';
import { useRouteTitle } from './useRouteTitle';
import { useRouteUnread } from './useRouteUnread';

/** The round glass disc at the header's left (Menu, Back): TID-084, DESIGN_SYSTEM section 15. */
const GLASS_DISC =
  'glass-ctl inline-flex size-[44px] shrink-0 items-center justify-center text-fg active:bg-sunken';

function drawerFlag(state: unknown): boolean {
  return (
    typeof state === 'object' && state !== null && (state as { drawer?: unknown }).drawer === true
  );
}

/**
 * The authenticated app shell (docs/ux/screens/app-shell.md). Below 1024px the feed tree is a modal
 * drawer that pushes one history entry (state.drawer) so system Back closes it; from 1024px it is a
 * permanent sidebar.
 */
export function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const navType = useNavigationType();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const [sidebarHidden, toggleSidebar] = useSidebarHidden();
  // Keeps the unread counts warm (focus and 5-minute refetch, FR-RD-10) whether or not the tree shows.
  useCounts();
  // FR-ST-1: the account's theme and text size win over what this device remembered.
  useSyncAppearance();
  const route = findRoute(location.pathname);
  // TID-078: the topic chosen on All articles shows in the header (the chip row scrolls away).
  const [searchParams] = useSearchParams();
  const onAll = location.pathname === '/all' || location.pathname.startsWith('/all/');
  const topic = useActiveTopic(onAll ? 'all' : 'folder', searchParams);
  const title = useRouteTitle(route, location.pathname);
  const unread = useRouteUnread(route, location.pathname);
  // TID-079: the hidden list (`?hidden=1`) says so on the header's second line and in the document title.
  const hiddenList = route.kind === 'list' && searchParams.get('hidden') === '1';
  // TID-080: the search layer's title names the scope and the query (docs/ux/screens/search.md).
  const searchScope = topic
    ? topic.name
    : route.path === '/all/search'
      ? 'all articles'
      : title.documentTitle;
  const searchQuery = searchParams.get('q')?.trim() ?? '';
  useDocumentTitle(
    route.kind === 'search'
      ? searchQuery
        ? `\u201c${searchQuery}\u201d in ${searchScope}`
        : `Search ${searchScope}`
      : hiddenList
        ? `Hidden - ${title.documentTitle}`
        : topic
          ? `${topic.name} - ${title.documentTitle}`
          : title.documentTitle,
  );

  const initialKey = useRef(location.key);
  // A drawer entry that survived a reload is stale: only entries pushed in this session count.
  const open = !isDesktop && drawerFlag(location.state) && location.key !== initialKey.current;

  const [headerActionsEl, setHeaderActionsEl] = useState<HTMLElement | null>(null);
  const [bottomBarEl, setBottomBarEl] = useState<HTMLElement | null>(null);
  // An article is a full-screen layer above the list it was opened from (reader/ArticleLayer). The
  // list stays mounted underneath, inert and hidden from assistive tech, so Back finds it as it was.
  const covered = route.kind === 'article' || route.kind === 'search' || route.kind === 'story';

  // TID-075: below lg the drawers are revealed under the page, which becomes a card that slides
  // aside. The left drawer's states live here: `peeking` while an edge swipe drags it in, `closing`
  // while it slides out after `open` dropped (every close slides out, owner 2026-11-21: the page
  // strip, the close button, Escape, a link and Back all drop `open` at once, so the same Drawer
  // stays mounted, set during render so it never unmounts in between).
  const [peeking, setPeeking] = useState(false);
  useEffect(() => {
    if (open) setPeeking(false);
  }, [open]);
  const [wasOpen, setWasOpen] = useState(open);
  const [closing, setClosing] = useState(false);
  // A reopen during the slide-out starts a fresh Drawer (its own entrance), not the leaving one.
  const [drawerGen, setDrawerGen] = useState(0);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open && closing) setDrawerGen((g) => g + 1);
    setClosing(!open && !isDesktop && !prefersReducedMotion());
  }
  // The list's Filters panel is the right-hand drawer; it reports its state through RevealContext.
  const [panel, setPanel] = useState<PanelState>('off');
  const panelTap = useRef<(() => void) | null>(null);
  const drawerShown = open || peeking || closing;
  const side: 'left' | 'right' | null = isDesktop
    ? null
    : drawerShown
      ? 'left'
      : panel !== 'off'
        ? 'right'
        : null;
  // The page is detached from the document's scroll (a fixed card) while an article covers it or a
  // drawer is revealed under it; its scroll is restored exactly afterwards.
  const frozen = !isDesktop && (covered || side !== null);
  // Its contents are inert while a drawer is open (not while one slides out, so the page is usable
  // as soon as it is back).
  const pageInert = open || (!isDesktop && panel === 'open');

  const slots = useMemo(
    () => ({
      headerActions: headerActionsEl,
      bottomBar: bottomBarEl,
      inactive: covered,
      revealed: side !== null,
    }),
    [headerActionsEl, bottomBarEl, covered, side],
  );
  const [layerEl, setLayerEl] = useState<HTMLElement | null>(null);
  // TID-069: below lg the document is the scroller (status-bar tap, native bounce at both ends)
  // and the header and bottom bar are `position: fixed`, with their heights published as
  // --header-h / --bar-h for the content's padding and the end-of-list space.
  const [headerEl, setHeaderEl] = useState<HTMLElement | null>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const shadeRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  useChromeInsets(pageRef, headerEl, bottomBarEl, !isDesktop);
  const panelReveal = useMemo<PanelReveal>(
    () => ({ page: pageRef, shade: shadeRef, side, pageInert, setPanel, tap: panelTap }),
    [side, pageInert],
  );
  const layer = useMemo(
    () => ({ root: layerEl, underlay: pageRef, sidebarHidden }),
    [layerEl, sidebarHidden],
  );
  // While an article is open the document scrolls the article, and while a drawer is revealed the
  // page is a card (TID-075), so the list is frozen: taken out of the flow (fixed) and its content
  // shifted up by the scroll it had. Closing puts it back and restores that scroll exactly. A
  // transform on that card is also what makes its fixed header and bar move with it. `lastY`
  // follows the list's scroll while it is shown.
  const lastY = useRef(0);
  const frozenAt = useRef<number | null>(null);
  useEffect(() => {
    if (frozen) return;
    const track = () => {
      lastY.current = Math.max(0, window.scrollY);
    };
    track();
    window.addEventListener('scroll', track, { passive: true });
    return () => window.removeEventListener('scroll', track);
  }, [frozen]);
  // A different list (menu, sidebar, Manage) starts at the top; an article of the same list does not.
  const listKey = location.pathname
    .replace(/\/(search|d\/[^/]+)(\/a\/[^/]+)?$/, '')
    .replace(/\/a\/[^/]+$/, '');
  const shownList = useRef(listKey);
  useLayoutEffect(() => {
    const main = mainRef.current;
    const freeze = frozen;
    if (freeze && frozenAt.current === null && main) {
      frozenAt.current = lastY.current;
      main.style.top = `-${frozenAt.current}px`;
      window.scrollTo(0, 0);
    } else if (!freeze && frozenAt.current !== null) {
      const y = frozenAt.current;
      frozenAt.current = null;
      if (main) main.style.top = '';
      // A swipe or slide leaves a transform on the page, which would make its fixed header scroll
      // away with it for a frame; the layer clears it too, but only after paint.
      const page = pageRef.current;
      if (page) {
        page.style.transition = '';
        page.style.transform = '';
        page.style.borderRadius = '';
        page.style.boxShadow = '';
      }
      const shade = shadeRef.current;
      if (shade) {
        shade.style.transition = '';
        shade.style.opacity = '';
      }
      window.scrollTo(0, y);
    }
    if (shownList.current !== listKey) {
      shownList.current = listKey;
      if (!freeze) window.scrollTo(0, 0);
      else if (!covered && main) {
        // Chosen in the drawer while it slides out: the new list is already under the card, at the top.
        frozenAt.current = 0;
        main.style.top = '';
      }
    }
  }, [frozen, covered, listKey]);
  // Lists get a wider column on desktop for the card grid (TID-062); the rest keeps reading width.
  const wide = route.kind === 'list';

  const menuButton = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  // Guards so repeated inputs before React re-renders push at most one entry and pop only our own.
  // Cleared whenever the location changes (the push, the pop, or a drawer link's replace landed).
  const openPending = useRef(false);
  const closePending = useRef(false);
  useEffect(() => {
    openPending.current = false;
    closePending.current = false;
  }, [location.key, open]);

  // In the installed app there is no browser Back button, but iOS's own edge swipe-back would step
  // through any entry we push. So there the drawer replaces the current entry instead of pushing
  // one, and its links replace too: choosing another list never leaves a list to swipe back to.
  const historyless = useMemo(() => isStandalone(), []);
  const here = { pathname: location.pathname, search: location.search, hash: location.hash };

  const openDrawer = useCallback(() => {
    if (open || openPending.current) return;
    openPending.current = true;
    navigate(here, { state: { drawer: true }, replace: historyless });
  }, [navigate, open, historyless, location.pathname, location.search, location.hash]);

  const closeDrawer = useCallback(() => {
    if (closePending.current) return;
    closePending.current = true;
    if (historyless) navigate(here, { replace: true, state: null });
    else navigate(-1);
  }, [navigate, historyless, location.pathname, location.search, location.hash]);

  // The sidebar takes over when the viewport grows to 1024px; drop the drawer's history entry.
  const stale = isDesktop && drawerFlag(location.state) && location.key !== initialKey.current;
  useEffect(() => {
    if (!stale) return;
    if (historyless) navigate(here, { replace: true, state: null });
    else navigate(-1);
  }, [stale, navigate, historyless]);

  useEffect(() => saveLastList(location.pathname), [location.pathname]);

  // Arriving from sign-in: focus goes to the destination's h1 (login.md 4, auth-common 6). So does
  // a first load of a sub-page (Add, Import, Topics), so a deep link starts at its title (TID-052)
  // and the page's own first heading does not take focus. Lists keep the skip link as the first
  // Tab stop on load.
  const arrivedFromSignIn =
    typeof location.state === 'object' &&
    location.state !== null &&
    (location.state as { focusHeading?: unknown }).focusHeading === true;
  useEffect(() => {
    if (arrivedFromSignIn || route.kind === 'sub') heading.current?.focus();
    // Only on arrival: later renders must not steal focus.
  }, []);

  // Focus: new screen's h1 after a route change (not after Back/Forward); Menu after the drawer
  // closes without navigating.
  const prev = useRef<{ open: boolean; pathname: string } | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = { open, pathname: location.pathname };
    if (!before) return;
    if (before.pathname !== location.pathname) {
      // An article's layer moves focus to its own heading. Coming back from an article (a replace
      // in the installed app, TID-070) leaves focus alone, like Back does: the list is as it was.
      const fromKind = findRoute(before.pathname).kind;
      const fromArticle = fromKind === 'article' || fromKind === 'search' || fromKind === 'story';
      if (navType !== 'POP' && !covered && !fromArticle) heading.current?.focus();
    } else if (before.open && !open) {
      menuButton.current?.focus();
    }
  }, [open, location.pathname, navType, covered]);

  const showBack = route.kind === 'sub';
  // 'default' is the key of the first entry in a tab: nothing of the app's own to go back to.
  const hasAppHistory = location.key !== 'default';
  function goBack() {
    // The Add/Import sub-pages go one entry back when the app has history (spec 11.2).
    // The installed app keeps no history of its own (TID-070), so it goes to the parent directly.
    if (hasAppHistory && !historyless) navigate(-1);
    else navigate(route.parent ?? '/all', { replace: true });
  }

  // TID-055: edge swipes, only in the installed app (in a browser tab the edges belong to the
  // browser's own back gesture). Below 1024px: from the left edge a screen with the Menu button
  // drags the drawer in, an article drags right and goes back (one history step, like Back).
  const standalone = useMemo(isStandalone, []);
  const drawerControl = useRef<DrawerControl>(null);
  useEffect(() => {
    if (!closing) return;
    const control = drawerControl.current;
    if (!control) return setClosing(false);
    let live = true;
    control.settle(false, () => {
      if (live) setClosing(false);
    });
    return () => {
      live = false;
    };
  }, [closing]);
  useSwipe({
    enabled:
      standalone &&
      !isDesktop &&
      !open &&
      panel === 'off' &&
      !showBack &&
      !covered &&
      route.kind !== 'auth',
    direction: 'right',
    // The topic chip row scrolls sideways under the finger, so the menu swipe ignores it, except from the
    // very left edge (TID-078): a rightward drag from the bezel still opens the menu over the row.
    ignoreWithin: '[data-swipe-ignore]',
    ignoreExemptEdgePx: SWIPE_EDGE_PX,
    extent: drawerWidth,
    commitAt: 0.4,
    onStart: () => flushSync(() => setPeeking(true)),
    onDrag: (p) => drawerControl.current?.setOpenness(p),
    onCommit: () => {
      if (!drawerControl.current) return openDrawer(); // reduced motion: no drag, just open
      // The same Drawer keeps going from where the finger left it. It stays mounted as a peek
      // until the history entry lands (`open`), then switches to open in place (no remount, no
      // entrance animation). The timer only covers an open that never lands.
      drawerControl.current.settle(true);
      openDrawer();
      window.setTimeout(() => setPeeking(false), 1000);
    },
    onCancel: () => drawerControl.current?.settle(false, () => setPeeking(false)),
  });

  return (
    <ShellSlotsContext.Provider value={slots}>
      <LayerContext.Provider value={layer}>
        <RevealContext.Provider value={panelReveal}>
          <div>
            <a
              href="#main"
              inert={pageInert || (covered && !isDesktop)}
              className="absolute left-4 top-2 z-50 -translate-y-24 rounded-md bg-accent px-4 py-3 font-medium text-accent-fg focus:translate-y-0"
            >
              Skip to content
            </a>
            <div className="group/shell lg:flex" data-sidebar={sidebarHidden ? 'hidden' : 'shown'}>
              {isDesktop && (
                // Hidden: width 0 and inert (out of the tab order and the accessibility tree). The
                // inner box keeps its width so the tree does not reflow while the column animates.
                <aside
                  id="sidebar"
                  inert={sidebarHidden}
                  className={`sticky top-0 h-dvh shrink-0 overflow-hidden bg-surface transition-[width] duration-200 ease-out motion-reduce:transition-none ${
                    sidebarHidden ? 'w-0' : 'w-72 border-r border-line'
                  }`}
                >
                  <div className="flex h-full w-72 flex-col">
                    <div className="flex min-h-14 items-center px-4">
                      <Lockup />
                    </div>
                    <FeedNav />
                  </div>
                </aside>
              )}
              <div
                ref={pageRef}
                inert={covered}
                aria-hidden={covered || undefined}
                data-testid="list-underlay"
                className={`flex min-h-dvh min-w-0 flex-1 flex-col bg-canvas max-lg:pb-[var(--bar-h,0px)] max-lg:pt-[var(--header-h,4rem)] ${
                  frozen ? 'max-lg:fixed max-lg:inset-0 max-lg:overflow-hidden' : ''
                } ${side === null ? '' : 'max-lg:z-10 reveal-card'}`}
              >
                {/* `contents`: no box of its own; it only carries inert, so the shade below stays tappable. */}
                <div className="contents" inert={pageInert}>
                  <div ref={setHeaderEl} className="fixed inset-x-0 top-0 z-20 shrink-0 lg:sticky">
                    <header className="relative pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[env(safe-area-inset-top)]">
                      <div aria-hidden="true" className="glass-header" />
                      <div
                        className={`relative flex min-h-14 items-center gap-2 py-2 lg:mx-auto ${wide ? 'lg:max-w-[100rem]' : 'lg:max-w-2xl'}`}
                      >
                        {showBack ? (
                          <button
                            type="button"
                            aria-label="Back"
                            onClick={goBack}
                            className={GLASS_DISC}
                          >
                            <ArrowLeft aria-hidden="true" className="size-6" />
                          </button>
                        ) : (
                          <button
                            ref={menuButton}
                            type="button"
                            {...(isDesktop
                              ? {
                                  'aria-label': sidebarHidden ? 'Show sidebar' : 'Hide sidebar',
                                  'aria-expanded': !sidebarHidden,
                                  'aria-controls': 'sidebar',
                                  onClick: toggleSidebar,
                                }
                              : {
                                  'aria-label': 'Open navigation',
                                  'aria-haspopup': 'dialog' as const,
                                  'aria-expanded': open,
                                  'aria-controls': 'nav-drawer',
                                  onClick: openDrawer,
                                })}
                            className={GLASS_DISC}
                          >
                            <MenuIcon />
                          </button>
                        )}
                        {/* TID-085: the title is a glass pill between the disc and the actions (from lg it is
                            plain text on the bar). The h1 is the title; the second line (the topic's
                            context, or the unread count) sits beneath it, centred. One line each. */}
                        <div
                          className={`${GLASS_TITLE_PILL} glass-ctl glass-title flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center px-[14px] py-1 text-center lg:items-start lg:px-0 lg:text-left`}
                        >
                          <h1
                            ref={heading}
                            tabIndex={-1}
                            {...(title.heading === null
                              ? { 'aria-busy': true, 'aria-label': 'Loading' }
                              : {})}
                            className={`max-w-full text-base font-bold text-fg lg:text-lg lg:font-semibold ${
                              topic && title.heading === 'All articles'
                                ? 'flex flex-col-reverse items-center lg:items-start'
                                : `truncate leading-tight ${GLASS_TITLE_WRAP}`
                            }`}
                          >
                            {topic && title.heading === 'All articles' ? (
                              // The kicker and the topic's name are both inside the one h1, so it reads
                              // "All articles Formula 1"; flex-col-reverse puts the kicker beneath as the second line.
                              <>
                                <span
                                  className={`block max-w-full truncate text-xs font-normal leading-4 text-fg lg:text-fg-muted ${GLASS_TITLE_SECOND}`}
                                >
                                  All articles
                                </span>
                                <span
                                  data-testid="header-topic"
                                  className={`block max-w-full truncate leading-tight ${GLASS_TITLE_WRAP}`}
                                >
                                  {topic.name}
                                </span>
                              </>
                            ) : title.heading === 'All articles' ? (
                              // Owner, 2026-11-21: the home list shows the logo; the heading text stays for
                              // screen readers.
                              <>
                                <span className="sr-only">All articles</span>
                                <span
                                  aria-hidden="true"
                                  data-testid="header-logo"
                                  className="flex items-center"
                                >
                                  <Lockup />
                                </span>
                              </>
                            ) : (
                              (title.heading ?? (
                                <span
                                  aria-hidden="true"
                                  className="block h-6 w-32 animate-skeleton rounded-md bg-sunken"
                                />
                              ))
                            )}
                          </h1>
                          {hiddenList && (
                            <p
                              data-testid="header-hidden"
                              className={`max-w-full truncate text-xs leading-4 text-fg lg:text-fg-muted ${GLASS_TITLE_SECOND}`}
                            >
                              Hidden articles
                            </p>
                          )}
                          {unread !== null &&
                            !hiddenList &&
                            !topic &&
                            title.heading !== 'All articles' && (
                              <p
                                data-testid="header-unread"
                                className={`max-w-full truncate text-xs leading-4 text-fg lg:text-fg-muted ${GLASS_TITLE_SECOND}`}
                              >
                                {unread.toLocaleString('en')} unread
                              </p>
                            )}
                        </div>
                        <div ref={setHeaderActionsEl} className="glass-ctl flex items-center" />
                      </div>
                    </header>
                    <OfflineBanner />
                  </div>
                  <main
                    ref={mainRef}
                    id={covered ? undefined : 'main'}
                    tabIndex={-1}
                    data-testid="main-scroll"
                    className="relative min-h-0 flex-1 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]"
                  >
                    <div
                      className={`mx-auto max-w-2xl py-4 pb-[max(1rem,env(safe-area-inset-bottom))] ${wide ? 'lg:max-w-[100rem]' : ''}`}
                    >
                      <PasskeyBanner />
                      <Outlet />
                    </div>
                  </main>
                  <div
                    id={covered ? undefined : 'bottom-bar'}
                    ref={setBottomBarEl}
                    className="fixed inset-x-0 bottom-0 shrink-0 lg:sticky lg:bottom-0 z-20 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] empty:hidden"
                  />
                </div>
                {/* The shade over the page card: dims it in step with the reveal, and its visible
                    strip is the tap target that closes the panel (it replaces the old scrim). It is
                    always rendered, hidden when nothing is revealed, so a panel's layout effects
                    find it in the same commit that detaches the page. */}
                <div
                  ref={shadeRef}
                  aria-hidden="true"
                  data-testid={side === 'right' ? 'filter-scrim' : 'drawer-scrim'}
                  onClick={() => (side === 'left' ? closeDrawer() : panelTap.current?.())}
                  className={`absolute inset-0 z-40 bg-reveal-shade opacity-0 ${
                    side === null
                      ? 'hidden'
                      : (side === 'left' ? open : panel === 'open')
                        ? ''
                        : 'pointer-events-none'
                  }`}
                />
              </div>
            </div>
          </div>
          <div ref={setLayerEl} className="max-lg:overflow-x-clip" />
          {drawerShown && (
            <Drawer
              key={drawerGen}
              onClose={closeDrawer}
              page={pageRef}
              shade={shadeRef}
              peeking={(peeking || closing) && !open}
              closing={closing && !open}
              control={drawerControl}
            />
          )}
        </RevealContext.Provider>
      </LayerContext.Provider>
    </ShellSlotsContext.Provider>
  );
}
