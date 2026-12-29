import {
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router';
import { ArrowLeft, Check, CheckCheck, ChevronDown, Layers, X, Zap } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import {
  EVENT_SCREEN_MAX,
  type EntrySummary,
  type ReadStateRequest,
  type ReadStateResponse,
} from '@tidings/shared';
import { ApiRequestError, apiPost } from '../api';
import { openState } from '../lib/articleNav';
import { useOffline } from '../lib/connectivity';
import {
  fromBreaking,
  plural,
  publishStoryOrder,
  sameReportLabel,
  sameReportRows,
  useEvent,
  eventKey,
  type ScreenRow,
  type StoryPreview,
} from '../lib/events';
import { DESKTOP_QUERY, useMediaQuery } from '../lib/hooks';
import { scheduleCountsRefetch } from '../lib/queries';
import { applyRead } from '../lib/readState';
import { toast } from '../lib/toast';
import { isStandalone, prefersReducedMotion } from '../lib/useSwipe';
import { useBottomSheet } from '../lib/useBottomSheet';
import { HeadlineMeta } from '../lists/EventCard';
import { Latest } from '../lists/BreakingSection';
import { isKnownSmall, rememberBroken, rememberSmall, MIN_FEATURE_WIDTH } from '../lists/rowLayout';
import { OfflineBanner } from '../shell/OfflineBanner';
import { BottomBar, LayerContext, ShellSlotsContext, useChromeInsets } from '../shell/slots';

export const MARK_STORY_ERROR = "Couldn't mark these as read. Try again.";

const BUTTON =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-line-strong bg-surface px-4 text-base font-medium text-fg active:bg-sunken';
const ACTION =
  'inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md border border-line-strong bg-surface px-4 py-2 text-center text-base font-medium text-accent active:bg-sunken';
/** The layer's header drop and lift (index.css), as search; a timer covers a missed `animationend`. */
const BAR_MS = 220;
/** The heading's id, which names the sheet's dialog. */
const TITLE_ID = 'story-title';

function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="px-2 py-10 text-center">
      <h2 className="break-words text-lg font-semibold text-fg">{title}</h2>
      <div className="mt-2 flex flex-col items-center gap-3 text-base text-fg-muted">
        {children}
      </div>
    </div>
  );
}

function RowSkeletons() {
  return (
    <ul aria-hidden="true">
      {[0, 1, 2, 3, 4].map((n) => (
        <li key={n} className="space-y-2 border-b border-line py-3">
          <div className="h-4 w-1/3 animate-skeleton rounded-sm bg-sunken" />
          <div className="h-5 w-11/12 animate-skeleton rounded-sm bg-sunken" />
        </li>
      ))}
    </ul>
  );
}

function Headline({ entry, to, now }: { entry: EntrySummary; to: string; now: number }) {
  const [broken, setBroken] = useState(false);
  const [small, setSmall] = useState(() => isKnownSmall(entry.imageUrl));
  const image = !!entry.imageUrl && !broken && !small;
  return (
    <Link
      to={to}
      replace={isStandalone()}
      state={openState()}
      className="breaking-link flex min-h-11 items-start gap-3 py-3 active:bg-sunken"
    >
      <span className="min-w-0 flex-1">
        <HeadlineMeta article={entry} now={now} />
        <h2
          className={`line-clamp-3 break-words text-[1.0625rem] leading-snug ${
            entry.isRead ? 'font-normal text-fg-muted' : 'font-semibold text-fg'
          }`}
        >
          {entry.title?.trim() || 'Untitled article'}
        </h2>
      </span>
      {image && (
        <img
          src={entry.imageUrl ?? undefined}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => {
            if (entry.imageUrl) rememberBroken(entry.imageUrl);
            setBroken(true);
          }}
          onLoad={(e) => {
            const w = e.currentTarget.naturalWidth;
            if (w > 0 && w < MIN_FEATURE_WIDTH && entry.imageUrl) {
              rememberSmall(entry.imageUrl);
              setSmall(true);
            }
          }}
          className={`size-14 shrink-0 rounded-md bg-sunken object-cover ${entry.isRead ? 'opacity-60' : ''}`}
        />
      )}
    </Link>
  );
}

function Rows({ rows, to, now }: { rows: ScreenRow[]; to: (id: string) => string; now: number }) {
  return (
    <>
      {rows.map((row) =>
        row.kind === 'one' ? (
          <li key={row.item.id} className="border-b border-line">
            <Headline entry={row.item} to={to(row.item.id)} now={now} />
          </li>
        ) : (
          <li key={`${row.key}-${row.items[0]?.id}`} className="border-b border-line pt-3">
            <p className="flex items-center gap-1.5 text-sm font-medium text-fg-muted">
              <Layers aria-hidden="true" className="size-4 shrink-0" />
              {sameReportLabel(row.items)}
            </p>
            <ul
              aria-label={`Same report, ${plural(row.items.length, 'article')}`}
              className="border-l-2 border-line-strong pl-3"
            >
              {row.items.map((item) => (
                <li key={item.id}>
                  <Headline entry={item} to={to(item.id)} now={now} />
                </li>
              ))}
            </ul>
          </li>
        ),
      )}
    </>
  );
}

/**
 * The developing-story screen (TID-089, UX Part C): a layer over the list it came from, so the list keeps
 * its place. Below lg it is a bottom sheet like the article's (lib/useBottomSheet, owner decision
 * 2026-12-29), and an article opened from it is a second sheet on top; from lg it drops in as search does. Every headline of the story, unread first, the ones read before this visit under
 * "Already read"; rows read during the visit stay where they are (FR-RD-4).
 */
export function StoryLayer({ eventId, covered }: { eventId: string; covered: boolean }) {
  const { root, sidebarHidden } = useContext(LayerContext);
  const left = sidebarHidden ? '' : 'lg:left-72';
  const location = useLocation();
  const navigate = useNavigate();
  const navType = useNavigationType();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const client = useQueryClient();
  const [params] = useSearchParams();
  const offline = useOffline();
  const query = useEvent(eventId);
  const notFound = query.error instanceof ApiRequestError && query.error.status === 404;
  const data = notFound ? undefined : query.data;
  useEffect(() => {
    if (notFound) client.removeQueries({ queryKey: eventKey(eventId), type: 'inactive' });
  }, [notFound, client, eventId]);

  const preview = (location.state as { preview?: StoryPreview } | null)?.preview;
  const head = data ?? (notFound ? undefined : preview);
  const [breaking] = useState(() => fromBreaking.has(eventId));

  // Which section a row is in is decided the first time it is seen, so reading one never moves it.
  const readOnArrival = useRef(new Map<string, boolean>());
  for (const i of data?.items ?? []) {
    if (!readOnArrival.current.has(i.id)) readOnArrival.current.set(i.id, i.isRead);
  }
  const items = data?.items ?? [];
  const current = items.filter((i) => !readOnArrival.current.get(i.id));
  const earlier = items.filter((i) => readOnArrival.current.get(i.id));
  const [showRead, setShowRead] = useState(false);
  const keys = useMemo(
    () => new Map((data?.items ?? []).map((i, n) => [i.id, data?.storyKeys[n] ?? null])),
    [data],
  );
  const visible = [...current, ...(showRead ? earlier : [])].map((i) => i.id);
  useEffect(() => {
    if (data) publishStoryOrder(eventId, visible);
  });

  // ── Leaving ────────────────────────────────────────────────
  const standalone = useMemo(isStandalone, []);
  const hasAppHistory = location.key !== 'default';
  // The drop and lift of search: from lg only (below it the sheet moves).
  const animate = isDesktop && !prefersReducedMotion();
  const dropIn = useRef(navType !== 'POP' && animate);
  const [closing, setClosing] = useState(false);
  const leaving = useRef(false);
  const base = location.pathname.replace(/\/d\/[^/]+$/, '');
  const listUrl = { pathname: base, search: params.toString() };
  const navigateBack = () => {
    if (leaving.current) return;
    leaving.current = true;
    if (standalone) navigate(listUrl, { replace: true });
    else if (hasAppHistory) navigate(-1);
    else navigate(listUrl, { replace: true });
  };

  // ── Chrome ─────────────────────────────────────────────────
  const sheetRef = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const header = useRef<HTMLDivElement | null>(null);
  const [headerEl, setHeaderEl] = useState<HTMLElement | null>(null);
  const setHeader = useCallback((el: HTMLDivElement | null) => {
    header.current = el;
    setHeaderEl(el);
  }, []);
  const barRef = useRef<HTMLDivElement | null>(null);
  const [barEl, setBarEl] = useState<HTMLElement | null>(null);
  const setBar = useCallback((el: HTMLDivElement | null) => {
    barRef.current = el;
    setBarEl(el);
  }, []);
  useChromeInsets(scroller, headerEl, barEl, true);
  const slots = useMemo(
    () => ({ headerActions: null, bottomBar: barEl, inactive: covered }),
    [barEl, covered],
  );

  // The heading takes focus once it exists: after the sheet has risen, and not under an article.
  const title = useRef<HTMLHeadingElement>(null);
  const focused = useRef(false);
  const focusTitle = () => {
    if (focused.current || covered || !title.current) return;
    focused.current = true;
    title.current.focus({ preventScroll: true });
  };
  const sheet = useBottomSheet({
    root,
    isDesktop,
    active: !covered,
    sheetRef,
    headerRef: header,
    scrollerRef: scroller,
    barRef,
    animateOpen: () => navType !== 'POP',
    onOpened: () => focusTitle(),
    navigateBack,
  });

  /** Back, X, Done and Escape. */
  const close = () => {
    if (!isDesktop) return sheet.close();
    if (closing || leaving.current) return;
    if (!animate) return navigateBack();
    setClosing(true);
    window.setTimeout(navigateBack, BAR_MS + 80);
  };
  useEffect(() => {
    // Below lg the sheet handles Escape itself.
    if (covered || !isDesktop) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // From lg the title pill shows once the h1 has scrolled under the header.
  const [titleHidden, setTitleHidden] = useState(false);
  const hasTitle = !!head;
  useEffect(() => {
    const el = title.current;
    if (!el || !root || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (hits) => setTitleHidden(!hits[hits.length - 1]?.isIntersecting),
      { root: scroller.current },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [root, hasTitle]);
  useEffect(() => {
    if (!sheet.opening()) focusTitle();
  }, [root, hasTitle, covered]);

  // ── Mark all as read ───────────────────────────────────────
  const unread = items.filter((i) => !i.isRead);
  async function markAll() {
    const changed = items.filter((i) => !i.isRead);
    if (changed.length === 0) return;
    const set = (to: boolean) => {
      for (const a of changed) applyRead(client, a, to);
    };
    const send = (to: boolean) =>
      apiPost<ReadStateResponse>('/api/entries/read-state', {
        entryIds: changed.map((a) => a.id),
        isRead: to,
      } satisfies ReadStateRequest);
    void client.cancelQueries({ queryKey: eventKey(eventId) });
    set(true);
    try {
      await send(true);
    } catch {
      set(false);
      toast.error(MARK_STORY_ERROR);
      scheduleCountsRefetch(client);
      return;
    }
    scheduleCountsRefetch(client);
    toast.undo(`Marked ${changed.length} as read`, () => {
      set(false);
      void send(false)
        .catch(() => {
          set(true);
          toast.error("Couldn't undo. Your change was kept.");
        })
        .finally(() => scheduleCountsRefetch(client));
    });
  }

  if (!root) return null;
  const now = Date.now();
  const search = params.toString();
  const to = (id: string) =>
    `${location.pathname.replace(/\/a\/[^/]+$/, '')}/a/${id}${search ? `?${search}` : ''}`;
  const loading = !data && !notFound && !query.isError && query.fetchStatus !== 'paused';
  const isEmpty =
    !!data && current.length === 0 && items.every((i) => i.isRead) && unread.length === 0;
  const nothingNew = !!data && current.length === 0;
  const button =
    !data || notFound || nothingNew ? null : unread.length > 0 ? (
      <button type="button" onClick={() => void markAll()} className={ACTION}>
        <CheckCheck aria-hidden="true" className="size-5 shrink-0" />
        {unread.length === 1 ? 'Mark 1 as read' : `Mark all ${unread.length} as read`}
      </button>
    ) : (
      <button type="button" onClick={close} className={ACTION}>
        <Check aria-hidden="true" className="size-5 shrink-0" />
        Done
      </button>
    );

  let body: ReactNode;
  if (notFound) {
    body = (
      <Notice title="This story is no longer available">
        <Link to="/all" replace className={BUTTON}>
          Go to All articles
        </Link>
      </Notice>
    );
  } else if (!data && (query.fetchStatus === 'paused' || (query.isError && offline))) {
    body = (
      <Notice title="This story isn't saved on this device">
        <p>Reconnect to see its headlines.</p>
      </Notice>
    );
  } else if (!data && query.isError) {
    body = (
      <Notice title="Something went wrong on our side.">
        <button type="button" onClick={() => void query.refetch()} className={BUTTON}>
          Try again
        </button>
      </Notice>
    );
  } else if (loading) {
    body = (
      <div role="status" aria-busy="true" aria-label="Loading story">
        <RowSkeletons />
      </div>
    );
  } else if (data) {
    body = (
      <>
        {isEmpty && (
          <Notice title="You've read everything in this story">
            <button type="button" onClick={close} className={BUTTON}>
              Back
            </button>
          </Notice>
        )}
        {current.length > 0 && (
          <ul data-testid="story-rows">
            <Rows rows={sameReportRows(current, keys)} to={to} now={now} />
          </ul>
        )}
        {earlier.length > 0 && (
          <>
            <button
              type="button"
              aria-expanded={showRead}
              onClick={() => setShowRead((v) => !v)}
              className="flex min-h-11 w-full items-center justify-between gap-2 text-left text-base font-medium text-accent"
            >
              Already read ({earlier.length})
              <ChevronDown
                aria-hidden="true"
                className={`size-5 shrink-0 ${showRead ? 'rotate-180' : ''}`}
              />
            </button>
            {showRead && (
              <ul>
                <Rows rows={sameReportRows(earlier, keys)} to={to} now={now} />
              </ul>
            )}
          </>
        )}
        {data.total > EVENT_SCREEN_MAX && (
          <p className="py-4 text-center text-sm text-fg-muted">
            Showing the newest {EVENT_SCREEN_MAX} articles.
          </p>
        )}
      </>
    );
  }

  return createPortal(
    <ShellSlotsContext.Provider value={slots}>
      <div
        ref={sheetRef}
        data-testid="story-sheet"
        data-sheet="story"
        {...(isDesktop
          ? {}
          : {
              role: 'dialog',
              'aria-modal': true,
              'aria-label': 'Story',
              'aria-labelledby': head ? TITLE_ID : undefined,
            })}
        inert={covered}
        className="sheet sheet-story lg:contents"
      >
        <div
          ref={setHeader}
          onAnimationEnd={() => closing && navigateBack()}
          className={`z-[2] flex-none max-lg:absolute max-lg:inset-x-0 max-lg:top-0 lg:fixed lg:inset-x-0 lg:top-0 lg:z-[29] lg:bg-canvas ${left} ${
            closing ? 'search-lift' : dropIn.current ? 'search-drop' : ''
          }`}
        >
          <header className="relative pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] max-lg:pt-[var(--sheet-grab,16px)] lg:pt-[env(safe-area-inset-top)]">
            <div aria-hidden="true" className="glass-header" />
            {!isDesktop && (
              <div aria-hidden="true" data-testid="story-grabber" className="sheet-grabber" />
            )}
            <div className="relative flex items-center gap-2 max-lg:pb-2 lg:mx-auto lg:min-h-14 lg:max-w-2xl lg:py-2">
              <button
                type="button"
                aria-label={isDesktop ? 'Back' : 'Close story'}
                onClick={close}
                className="glass-ctl inline-flex size-11 shrink-0 items-center justify-center text-fg active:bg-sunken"
              >
                {isDesktop ? (
                  <ArrowLeft aria-hidden="true" className="size-6" />
                ) : (
                  <X aria-hidden="true" className="size-6" strokeWidth={1.75} />
                )}
              </button>
              {/* As on the article (owner decision 2026-12-14), there is no title pill below lg. */}
              {isDesktop && (
                <p
                  aria-hidden="true"
                  className={`glass-ctl min-w-0 truncate px-4 py-2 text-base font-semibold text-fg transition-opacity duration-200 motion-reduce:transition-none ${
                    titleHidden && head ? 'opacity-100' : 'opacity-0'
                  }`}
                >
                  {head?.heading}
                </p>
              )}
            </div>
          </header>
          <OfflineBanner />
        </div>
        <div
          ref={scroller}
          data-testid="story-scroll"
          aria-busy={loading}
          className={`sheet-scroller bg-canvas max-lg:pt-[var(--header-h,4rem)] lg:fixed lg:inset-x-0 lg:bottom-[var(--bar-h,0px)] lg:top-[var(--header-h,4rem)] lg:z-[28] lg:overflow-y-auto lg:overscroll-contain ${left} ${
            closing ? 'search-fade' : dropIn.current ? 'search-reveal' : ''
          }`}
        >
          <main
            id={covered ? undefined : 'main'}
            tabIndex={-1}
            className="mx-auto min-h-full max-w-2xl pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]"
          >
            {head && (
              <div className="border-b border-line pb-3 pt-2">
                {breaking && (
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-fg-muted">
                    <Zap aria-hidden="true" className="size-4 shrink-0" />
                    Breaking news
                  </p>
                )}
                <h1
                  ref={title}
                  id={TITLE_ID}
                  tabIndex={-1}
                  className="mt-1 break-words text-2xl font-bold leading-tight text-fg"
                >
                  {head.heading}
                </h1>
                <p className="mt-1 flex flex-wrap gap-x-1.5 text-sm text-fg-muted">
                  <span>
                    {plural(head.total, 'article')} from {plural(head.sources, 'source')}
                  </span>
                  <span aria-hidden="true">&middot;</span>
                  <span>{head.unread === 0 ? 'all read' : `${head.unread} unread`}</span>
                  <span aria-hidden="true">&middot;</span>
                  <Latest at={head.newestAt} now={now} />
                </p>
                {isDesktop && button && <div className="mt-3 ml-auto w-fit">{button}</div>}
              </div>
            )}
            {body}
          </main>
        </div>
        {!isDesktop && (
          <div
            ref={setBar}
            className="sheet-bar absolute inset-x-0 z-[2] border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] empty:hidden"
          />
        )}
        {!isDesktop && button && <BottomBar>{button}</BottomBar>}
      </div>
    </ShellSlotsContext.Provider>,
    root,
  );
}
