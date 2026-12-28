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
import { ArrowLeft, Check, CheckCheck, ChevronDown, Layers, Zap } from 'lucide-react';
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
import { isStandalone, prefersReducedMotion, settleTo, useSwipe } from '../lib/useSwipe';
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
 * The developing-story screen (TID-089, UX Part C): a layer over the list it came from, like search, so the
 * list keeps its place. Every headline of the story, unread first, the ones read before this visit under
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
  const animate = !prefersReducedMotion();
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
  const close = () => {
    if (closing || leaving.current) return;
    if (!animate) return navigateBack();
    setClosing(true);
    window.setTimeout(navigateBack, BAR_MS + 80);
  };
  useEffect(() => {
    if (covered) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ── Chrome ─────────────────────────────────────────────────
  const scroller = useRef<HTMLDivElement>(null);
  const header = useRef<HTMLDivElement | null>(null);
  const [headerEl, setHeaderEl] = useState<HTMLElement | null>(null);
  const setHeader = useCallback((el: HTMLDivElement | null) => {
    header.current = el;
    setHeaderEl(el);
  }, []);
  const [barEl, setBarEl] = useState<HTMLElement | null>(null);
  useChromeInsets(scroller, headerEl, barEl, true);
  const slots = useMemo(
    () => ({ headerActions: null, bottomBar: barEl, inactive: covered }),
    [barEl, covered],
  );

  // The title pill shows once the h1 has scrolled under the header.
  const title = useRef<HTMLHeadingElement>(null);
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
  const focused = useRef(false);
  useEffect(() => {
    if (focused.current || covered || !title.current) return;
    focused.current = true;
    title.current.focus({ preventScroll: true });
  }, [root, hasTitle, covered]);

  // Edge swipe back (installed app only), as search.
  const width = () => window.innerWidth;
  const parts = () => [header.current, scroller.current, barEl];
  const place = (p: number) => {
    for (const el of parts()) {
      if (!el) continue;
      el.style.transition = '';
      el.style.transform = `translateX(${p * width()}px)`;
    }
  };
  useSwipe({
    enabled: standalone && !isDesktop && !!root && !covered,
    direction: 'right',
    extent: width,
    commitAt: 0.35,
    onDrag: place,
    onCommit: () => {
      if (!scroller.current?.style.transform) return navigateBack();
      const away = { transform: `translateX(${width()}px)` };
      settleTo(header.current, away);
      settleTo(barEl, away);
      settleTo(scroller.current, away, navigateBack);
    },
    onCancel: () => {
      settleTo(header.current, { transform: 'translateX(0)' });
      settleTo(barEl, { transform: 'translateX(0)' });
      settleTo(scroller.current, { transform: 'translateX(0)' }, () => {
        for (const el of parts()) if (el) el.style.transform = '';
      });
    },
  });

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
        ref={setHeader}
        onAnimationEnd={() => closing && navigateBack()}
        className={`fixed inset-x-0 top-0 z-[29] flex-none touch-pan-y bg-canvas ${left} ${
          closing ? 'search-lift' : dropIn.current ? 'search-drop' : ''
        }`}
        inert={covered}
      >
        <header className="relative pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[env(safe-area-inset-top)]">
          <div aria-hidden="true" className="glass-header" />
          <div className="relative flex min-h-14 items-center gap-2 py-2 lg:mx-auto lg:max-w-2xl">
            <button
              type="button"
              aria-label="Back"
              onClick={close}
              className="glass-ctl inline-flex size-11 shrink-0 items-center justify-center text-fg active:bg-sunken"
            >
              <ArrowLeft aria-hidden="true" className="size-6" />
            </button>
            <p
              aria-hidden="true"
              className={`glass-ctl min-w-0 truncate px-4 py-2 text-base font-semibold text-fg transition-opacity duration-200 motion-reduce:transition-none ${
                titleHidden && head ? 'opacity-100' : 'opacity-0'
              }`}
            >
              {head?.heading}
            </p>
          </div>
        </header>
        <OfflineBanner />
      </div>
      <div
        ref={scroller}
        data-testid="story-scroll"
        aria-busy={loading}
        inert={covered}
        className={`fixed inset-x-0 bottom-[var(--bar-h,0px)] top-[var(--header-h,4rem)] z-[28] touch-pan-y overflow-y-auto overscroll-contain bg-canvas ${left} ${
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
          ref={setBarEl}
          className={`fixed inset-x-0 bottom-0 z-[29] border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] empty:hidden ${left}`}
          inert={covered}
        />
      )}
      {!isDesktop && button && <BottomBar>{button}</BottomBar>}
    </ShellSlotsContext.Provider>,
    root,
  );
}
