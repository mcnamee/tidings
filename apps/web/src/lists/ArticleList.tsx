import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { flushSync } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowUp,
  Check,
  CheckCheck,
  EyeOff,
  Loader2,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import {
  MARK_ALL_CONFIRM_OVER,
  TOPIC_SCAN_LIMIT,
  type EntryListState,
  type EntryListView,
  type Subscription,
} from '@tidings/shared';
import { ApiRequestError } from '../api';
import {
  COUNTS_KEY,
  entriesKey,
  isGroupedList,
  refreshOnEnter,
  trimToFirstPage,
  useCounts,
  useFolders,
  useTopicCounts,
  useEntries,
  useSubscriptions,
} from '../lib/queries';
import { useOffline } from '../lib/connectivity';
import { useHiddenCount, useHiddenReasons } from '../lib/hide';
import { isSearchPath, searchPath } from '../lib/search';
import { openState } from '../lib/articleNav';
import { markAllRead } from '../lib/markAllRead';
import { useSession } from '../lib/session';
import { effectiveSort, markReadOnScroll, unreadOnlyDefault } from '../lib/settings';
import { topicChipsPref, topicFromParams, topicName, useTopics } from '../lib/topics';
import { useUpdateSettings } from '../settings/useUpdateSettings';
import { useMarkReadOnScroll } from '../lib/readOnScroll';
import { isStandalone, prefersReducedMotion } from '../lib/useSwipe';
import { usePullToRefresh } from '../lib/usePullToRefresh';
import { SHEET_BUTTON, Sheet } from '../manage/Sheet';
import { HeaderActions, RevealContext, ShellSlotsContext } from '../shell/slots';
import { flattenItems } from '../lib/stories';
import { ArticleRow, LIST_GRID } from './ArticleRow';
import { StoryCard } from './StoryCard';
import { BreakingSection } from './BreakingSection';
import { EventCard } from './EventCard';
import { CaughtUpArt } from './CaughtUpArt';
import { FilterPanel, type HiddenPanelState } from './FilterPanel';
import { TopicChips, TopicChipsSkeleton } from './TopicChips';

const COUNT_FORMAT = new Intl.NumberFormat('en-US');
const formatCount = (n: number) => COUNT_FORMAT.format(n);

/** A 44px round icon button in the header's right-hand glass pill (TID-084). */
const HEADER_ICON =
  'inline-flex size-[44px] shrink-0 items-center justify-center rounded-full text-fg active:bg-sunken disabled:text-fg-muted';

const BUTTON =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-line-strong bg-surface px-4 text-base font-medium text-fg active:bg-sunken';

function State({
  title,
  art = false,
  children,
}: {
  title: string;
  /** A random spot illustration above the title (TID-073). */
  art?: boolean;
  children?: ReactNode;
}) {
  return (
    <div
      className={`px-2 text-center ${
        art
          ? 'flex min-h-[calc(100dvh-var(--header-h,4rem)-var(--bar-h,0px)-2rem)] flex-col items-center justify-center pb-10 lg:min-h-[70vh]'
          : 'py-10'
      }`}
    >
      {art && <CaughtUpArt />}
      <h2 className="text-lg font-semibold text-fg">{title}</h2>
      <div className="mt-2 flex flex-col items-center gap-2 text-base text-fg-muted">
        {children}
      </div>
    </div>
  );
}

function Skeleton() {
  return (
    <ul
      aria-busy="true"
      aria-label="Loading articles"
      data-testid="list-skeleton"
      className={LIST_GRID}
    >
      {[0, 1, 2, 3, 4, 5].map((n) => (
        <li
          key={n}
          className="flex gap-3 border-b border-line py-4 lg:flex-col lg:gap-0 lg:border-b-0 lg:p-3"
        >
          <div className="flex-1 space-y-2 lg:mt-3">
            <div className="h-4 w-1/3 animate-skeleton rounded-sm bg-sunken" />
            <div className="h-5 w-11/12 animate-skeleton rounded-sm bg-sunken" />
            <div className="h-4 w-4/5 animate-skeleton rounded-sm bg-sunken" />
          </div>
          <div className="order-first size-24 animate-skeleton rounded-lg bg-sunken lg:aspect-video lg:size-auto lg:w-full" />
        </li>
      ))}
    </ul>
  );
}

/** What an empty list says, in order of how specific it is (FR-RD-12). */
function Empty({
  view,
  state,
  subscription,
  noSubscriptions,
  topic,
  onShowRead,
  onShowAll,
}: {
  view: EntryListView;
  state: EntryListState;
  subscription: Subscription | undefined;
  noSubscriptions: boolean;
  /** TID-078: the chosen topic on All articles. */
  topic: { slug: string; name: string } | null;
  onShowRead: () => void;
  onShowAll: () => void;
}) {
  if (topic) {
    // No picture and no "all caught up": an article tagged a little later may still arrive (UX 1.4a).
    return state === 'unread' ? (
      <State title={`Nothing unread in ${topic.name}`}>
        <button type="button" onClick={onShowRead} className={BUTTON}>
          Show read articles too
        </button>
        <button type="button" onClick={onShowAll} className={BUTTON}>
          Show all topics
        </button>
      </State>
    ) : (
      <State title={`No articles about ${topic.name} yet`}>
        <button type="button" onClick={onShowAll} className={BUTTON}>
          Show all topics
        </button>
      </State>
    );
  }
  if (noSubscriptions) {
    return (
      <State title="No feeds yet">
        <p>Add a feed or import your OPML file.</p>
        <Link
          to="/manage/add"
          replace={isStandalone()}
          className="inline-flex min-h-11 items-center text-accent underline"
        >
          Add a feed
        </Link>
        <Link
          to="/manage/import"
          replace={isStandalone()}
          className="inline-flex min-h-11 items-center text-accent underline"
        >
          Import from Inoreader
        </Link>
      </State>
    );
  }
  if (subscription) {
    const { state: feedState, errorMessage, lastSuccessAt } = subscription.health;
    if (feedState === 'failing' || feedState === 'dead' || feedState === 'gone') {
      return (
        <State title="This feed has problems">
          {errorMessage && <p>{errorMessage}</p>}
          <Link
            to="/manage"
            replace={isStandalone()}
            className="inline-flex min-h-11 items-center text-accent underline"
          >
            Manage feeds
          </Link>
        </State>
      );
    }
    if (feedState === 'pending' && lastSuccessAt === null) {
      return (
        <State title="Waiting for the first fetch">
          <p>This feed hasn&apos;t been fetched yet. Articles will appear here soon.</p>
        </State>
      );
    }
  }
  if (state === 'unread') {
    return (
      // Owner, 2026-11-21: just the picture and the title; Unread only in the header shows the rest.
      <State title="All caught up" art />
    );
  }
  return (
    <State title={view === 'feed' ? 'No articles yet' : 'Nothing here yet'} art>
      <p>
        {view === 'feed' ? 'This feed has no articles.' : 'There are no articles in this view.'}
      </p>
    </State>
  );
}

/** TID-079 ux C2: the first thing in the hidden list. A labelled section, not a heading (article titles are the headings). */
function HiddenCard({ onBack }: { onBack: () => void }) {
  return (
    <section
      aria-label="Hidden articles"
      data-testid="hidden-card"
      className="mb-3 mt-3 rounded-md border border-line bg-surface p-3"
    >
      <p className="flex items-center gap-2 text-base font-semibold text-fg">
        <EyeOff aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.75} />
        Hidden articles
      </p>
      <p className="mt-1 text-sm text-fg-muted">
        Your filters keep these out of your lists and unread counts. Articles marked Waiting for
        topics are held until Tidings has tagged them, usually within 15 minutes.
      </p>
      <button
        type="button"
        onClick={onBack}
        className="mt-3 flex min-h-11 w-full items-center justify-center rounded-md border border-line-strong bg-surface px-4 text-base font-medium text-fg active:bg-sunken"
      >
        Back to normal list
      </button>
    </section>
  );
}

/**
 * The three list views (`/all`, `/folders/:id`, `/feeds/:id`): FR-RD-1 to FR-RD-6, FR-RD-11 and
 * FR-RD-12. The unread/all filter lives in the URL (`?state=`), so Back from an article keeps it.
 */
export function ArticleList({
  view,
  id,
  base,
  covered = false,
}: {
  view: EntryListView;
  id: string | null;
  /** The list's own path (`/all`, `/folders/:id`, `/feeds/:id`): rows link to `${base}/a/:entryId`. */
  base: string;
  /** An article is open above this list: no pull to refresh, no mark-read-on-scroll underneath. */
  covered?: boolean;
}) {
  const client = useQueryClient();
  const session = useSession();
  const [params, setParams] = useSearchParams();

  // TID-079: `?hidden=1` is the hidden list: this view's hidden and held articles, newest first, read and unread.
  const hiddenMode = params.get('hidden') === '1';
  const asParam = params.get('state');
  // The value Unread only keeps while the hidden list ignores it (ux C1).
  const listState: EntryListState =
    asParam === 'all' || asParam === 'unread'
      ? asParam
      : unreadOnlyDefault(session.data?.user?.settings)
        ? 'unread'
        : 'all';
  const state: EntryListState = hiddenMode ? 'all' : listState;
  // TID-067: the order is a setting kept across devices; Recommended applies to unread lists only.
  const sort = effectiveSort(session.data?.user?.settings, state);
  const updateSettings = useUpdateSettings();
  // TID-078: the topic chips (a setting) and the chosen one (`?topic=`, All articles only).
  const chips = topicChipsPref(session.data?.user?.settings);
  const topicSlug = hiddenMode ? null : topicFromParams(params, view, chips);
  const topics = useTopics();
  const topic =
    topicSlug === null ? null : { slug: topicSlug, name: topicName(topicSlug, topics.data) };
  const key = entriesKey(view, id, state, sort, topicSlug, hiddenMode);

  // TID-075: while a drawer is revealed under the page it is a frozen card; it neither pulls nor marks rows read.
  const { revealed = false } = useContext(ShellSlotsContext);

  // TID-074: the filter panel is local state (no history entry), so an edge swipe cannot leave it.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [panelRefreshing, setPanelRefreshing] = useState(false);
  const filterButton = useRef<HTMLButtonElement>(null);
  const closeFilters = useCallback(() => setFiltersOpen(false), []);
  // Focus returns to the button once the page is no longer inert: from lg the panel's cleanup
  // lifts it first; below lg (TID-075) the shell does, one render after the panel starts closing.
  const wasOpen = useRef(false);
  const returnFocus = useRef(false);
  const pageInert = useContext(RevealContext)?.pageInert ?? false;
  useEffect(() => {
    if (wasOpen.current && !filtersOpen) returnFocus.current = true;
    if (filtersOpen) returnFocus.current = false;
    wasOpen.current = filtersOpen;
    if (returnFocus.current && !pageInert) {
      returnFocus.current = false;
      filterButton.current?.focus();
    }
  }, [filtersOpen, pageInert]);
  // A dot on the button while the list is not in the state the person starts lists in.
  const nonDefault =
    hiddenMode || state !== (unreadOnlyDefault(session.data?.user?.settings) ? 'unread' : 'all');

  // An article opens as a layer above this list, which stays mounted: Back finds the loaded
  // pages, the rows read meanwhile (shown as read, FR-RD-4) and the scroll position as they were.
  // Any other arrival starts again from page 1, with the browser's scroll restoration off.
  useState(() => trimToFirstPage(client, key));
  // TID-078, FR-RD-4: a chip (or the Unread only switch) changes the key while this list stays mounted, so
  // the new key's cache would be served as it was left. Choosing one counts as leaving the list: read rows
  // go, and page 1 is fetched again. Done before `useEntries` reads the cache; idempotent.
  const lastKey = useRef(JSON.stringify(key));
  if (lastKey.current !== JSON.stringify(key)) {
    lastKey.current = JSON.stringify(key);
    refreshOnEnter(client, key, state);
  }
  useLayoutEffect(() => {
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
  }, []);

  const entries = useEntries(view, id, state, 'always', sort, topicSlug, true, hiddenMode);
  const subscriptions = useSubscriptions();
  const items = entries.data?.pages.flatMap((p) => p.items) ?? [];
  const reasonOf = useHiddenReasons(items);
  const offline = useOffline();

  async function refresh() {
    // FR-RD-11: cached server data only. These are the list and the counts, never a feed fetch.
    trimToFirstPage(client, key);
    await Promise.all([entries.refetch(), client.refetchQueries({ queryKey: COUNTS_KEY })]);
  }
  /** List end (owner, 2026-11-21): back to the top, then refresh once it gets there. */
  async function scrollTopThenRefresh() {
    const smooth = !prefersReducedMotion();
    window.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'auto' });
    if (smooth) {
      const started = performance.now();
      await new Promise<void>((done) => {
        const check = () =>
          window.scrollY <= 1 || performance.now() - started > 2000
            ? done()
            : requestAnimationFrame(check);
        requestAnimationFrame(check);
      });
    }
    await refresh();
  }
  const stretchRef = useRef<HTMLDivElement>(null);
  // TID-069: the window is the scroller on every layout (the header and bottom bar are fixed).
  const { state: pull, native } = usePullToRefresh(refresh, !covered && !revealed, stretchRef);
  // The indicator waits above the list content and is uncovered as the content is pulled down, by
  // the browser's own bounce or by our transform. It shows in the flow instead with reduced motion
  // (nothing stretches), and while a native pull refreshes (the bounce has settled back to the top).
  const stretches = native ? pull !== 'refreshing' : !prefersReducedMotion();

  // FR-RD-9. The watermark is the first page's `asOf`; the number for the confirm step is the
  // unread count the sidebar already holds for this view (or the loaded unread rows, if more).
  const counts = useCounts();
  const [confirming, setConfirming] = useState(false);
  const asOf = entries.data?.pages[0]?.asOf;
  // Counts are articles (Q25): a card's other articles are loaded unread articles too.
  // TID-089: the Breaking News section (All articles, unread, no topic). Its articles are in no list row.
  const breaking =
    view === 'all' && state === 'unread' && !topicSlug && !hiddenMode
      ? (entries.data?.pages[0]?.breaking ?? [])
      : [];
  const storyUnread = breaking.reduce((n, s) => n + s.unread, 0);
  // A developing-story card counts every unread article of it in this view, not only its 3 headlines.
  const loadedUnread =
    items.reduce(
      (n, i) => n + (i.event ? i.event.unread : flattenItems([i]).filter((a) => !a.isRead).length),
      0,
    ) + storyUnread;
  const scrollMarks = markReadOnScroll(session.data?.user?.settings);
  const known =
    view === 'all'
      ? counts.data?.total
      : view === 'folder'
        ? counts.data?.folders[id ?? '']
        : counts.data?.subscriptions[id ?? ''];
  // DEF-112: the server marks every unread article of the topic up to the watermark, so a topic's number is
  // its unread count from `GET /api/counts/topics` (the one the chip row uses), not the rows loaded so far.
  // That count is exact only while the whole unread backlog fits the scan (TOPIC_SCAN_LIMIT); beyond it
  // it is a floor, and the sheet says "N+" like a count that is at least that many.
  const showRow = view === 'all' && chips.length > 0 && !hiddenMode;
  const topicCounts = useTopicCounts(showRow && (state === 'unread' || topic !== null));
  // The tick waits for the topic's number (a moment), so it never offers the loaded-rows figure, which is smaller.
  const topicWaiting =
    topic !== null && topicCounts.isPending && topicCounts.fetchStatus === 'fetching';
  const topicKnown = topic ? topicCounts.data?.topics[topic.slug] : undefined;
  const topicFloor = topicKnown !== undefined && (counts.data?.total ?? 0) > TOPIC_SCAN_LIMIT;
  const toMark = topic
    ? Math.max(topicKnown ?? 0, loadedUnread)
    : Math.max(known ?? 0, loadedUnread);
  const markLabel = (n: number) => `${formatCount(n)}${topic && topicFloor ? '+' : ''}`;
  function markAll() {
    if (!asOf) return;
    setConfirming(false);
    void markAllRead(client, { view, id, before: asOf, topic });
  }

  // TID-026: rows scrolled past are marked read (batched). Rows stay in an unread-only list.
  const listRef = useRef<HTMLUListElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  useMarkReadOnScroll(
    client,
    listRef,
    items,
    !covered && !revealed && !hiddenMode && scrollMarks,
    sectionRef,
    breaking,
  );

  const sentinel = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = entries;
  const canObserve = typeof IntersectionObserver !== 'undefined';
  const pagesLoaded = entries.data?.pages.length ?? 0;
  // A topic page can come back short or empty with a cursor (spec 8.6). With nothing to show yet the end of
  // the list is already in view, so keep asking until a page has rows or the cursor is null (TID-078 AC4).
  // The same holds for a grouped page (TID-086): never "caught up" until the cursor is null.
  const keepLooking =
    (topicSlug !== null || isGroupedList(view, state, hiddenMode)) &&
    items.length === 0 &&
    !!hasNextPage &&
    !entries.isFetchNextPageError;
  useEffect(() => {
    if (keepLooking && !isFetchingNextPage) void fetchNextPage();
  }, [keepLooking, isFetchingNextPage, fetchNextPage, pagesLoaded]);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasNextPage || !canObserve) return;
    const observer = new IntersectionObserver(
      (hits) => {
        if (hits.some((h) => h.isIntersecting) && !isFetchingNextPage) void fetchNextPage();
      },
      { rootMargin: '400px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
    // A page can come back with no new rows: the sentinel is still in view, so look again per page.
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, canObserve, items.length, pagesLoaded]);

  function setState(next: EntryListState) {
    const p = new URLSearchParams(params);
    p.set('state', next);
    setParams(p, { replace: true });
  }

  // TID-078: a chip changes `?topic=` with replace (Back leaves All articles, not every chip) and starts the
  // list at the top. The status line is read out because focus stays on the chip.
  const [announce, setAnnounce] = useState('');
  function chooseTopic(next: string | null) {
    const p = new URLSearchParams(params);
    if (next === null) p.delete('topic');
    else p.set('topic', next);
    setParams(p, { replace: true });
    window.scrollTo({ top: 0, behavior: 'auto' });
    setAnnounce(next === null ? 'Showing all articles' : `Showing ${topicName(next, topics.data)}`);
  }
  // TID-079: Show hidden sets or removes `?hidden=1` with replace (like Unread only). Turning it on drops `?topic=`.
  function setHiddenMode(on: boolean) {
    const p = new URLSearchParams(params);
    if (on) {
      p.set('hidden', '1');
      p.delete('topic');
    } else {
      p.delete('hidden');
    }
    setParams(p, { replace: true });
    window.scrollTo({ top: 0, behavior: 'auto' });
    const where = view === 'all' ? 'All articles' : (listName ?? 'this list');
    setAnnounce(on ? `Showing hidden articles in ${where}.` : `Showing ${where}.`);
  }
  // An unknown, retired or no-longer-chosen topic, or any topic on a folder or feed, is "All": the
  // parameter is dropped without an error (not while an article covers the list).
  useEffect(() => {
    if (covered || !params.has('topic') || topicSlug !== null) return;
    const p = new URLSearchParams(params);
    p.delete('topic');
    setParams(p, { replace: true });
  }, [covered, params, topicSlug, setParams]);
  const chosenTopics = chips.flatMap((slug) => topics.data?.find((t) => t.id === slug) ?? []);
  // TID-078 amendment: with Unread only on, a chip shows only while that topic has unread articles (the
  // chosen one always stays, so the person is never stranded). No chip but All: no row. While the numbers
  // load a skeleton holds the place; if they cannot load, every chosen chip shows.
  const unreadByTopic = topicCounts.data?.topics;
  const shownTopics =
    state !== 'unread' || !unreadByTopic
      ? chosenTopics
      : chosenTopics.filter((t) => (unreadByTopic[t.id] ?? 0) > 0 || t.id === topicSlug);
  const countsLoading =
    state === 'unread' && topicCounts.isPending && topicCounts.fetchStatus === 'fetching';
  const chipRow = !showRow ? null : topics.data ? (
    countsLoading ? (
      <TopicChipsSkeleton chosen={chips.length} />
    ) : shownTopics.length === 0 ? null : (
      <TopicChips topics={shownTopics} selected={topicSlug} onSelect={chooseTopic} />
    )
  ) : topics.isPending && topics.fetchStatus === 'fetching' ? (
    <TopicChipsSkeleton chosen={chips.length} />
  ) : null;

  // TID-080: search within this list. The button sits in the header between the tick and Filters; it opens the
  // search layer (a child route of this list, so the list stays mounted under it). The topic chip carries in.
  const navigate = useNavigate();
  const location = useLocation();
  const searching = isSearchPath(location.pathname);
  const folders = useFolders(view === 'folder');
  const searchButton = useRef<HTMLButtonElement>(null);
  const listName =
    view === 'folder'
      ? folders.data?.find((f) => f.id === id)?.name
      : view === 'feed'
        ? subscriptions.data?.find((s) => s.id === id)?.title
        : topic
          ? topic.name
          : 'all articles';
  function openSearch() {
    if (covered || revealed || filtersOpen) return;
    // iOS opens the keyboard only for a field focused inside the tap's own event, so the layer renders
    // synchronously and the field is focused here.
    flushSync(() =>
      navigate(searchPath(base, { topic: topicSlug, state: params.get('state') }), {
        replace: isStandalone(),
        state: openState(),
      }),
    );
    document.getElementById('search-field')?.focus({ preventScroll: true });
  }
  // "/" opens search from a list when no text field has focus and nothing is open (like most readers).
  const openSearchRef = useRef(openSearch);
  openSearchRef.current = openSearch;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const t = e.target;
      if (
        t instanceof HTMLElement &&
        (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
      ) {
        return;
      }
      if (document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      openSearchRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // Back from search returns focus to the button, with no scroll (the list is restored where it was).
  const wasSearching = useRef(false);
  useEffect(() => {
    if (wasSearching.current && !searching) searchButton.current?.focus({ preventScroll: true });
    wasSearching.current = searching;
  }, [searching]);

  // TID-089: back from the story screen, focus returns to the link that opened it, without scrolling.
  const openStory = /\/d\/([^/]+)/.exec(location.pathname)?.[1] ?? null;
  const lastStory = useRef<string | null>(null);
  useEffect(() => {
    if (lastStory.current !== null && openStory === null) {
      document
        .querySelector<HTMLElement>(`[data-story-link="${CSS.escape(lastStory.current)}"]`)
        ?.focus({ preventScroll: true });
    }
    lastStory.current = openStory;
  }, [openStory]);

  const hiddenCount = useHiddenCount(view, id, filtersOpen);
  const hiddenPanel: HiddenPanelState = {
    on: hiddenMode,
    onChange: setHiddenMode,
    count: hiddenCount.data,
    status: hiddenCount.data
      ? 'ready'
      : hiddenCount.isError
        ? offline
          ? 'offline'
          : 'error'
        : offline
          ? 'offline'
          : 'loading',
  };

  const notFound =
    entries.error instanceof ApiRequestError && entries.error.status === 404 && !entries.data;
  const subscription = view === 'feed' ? subscriptions.data?.find((s) => s.id === id) : undefined;
  const now = Date.now();

  // Nothing to list: no bottom bar either (owner, 2026-11-21); pull to refresh still works.
  const isEmpty =
    !notFound &&
    !entries.isPending &&
    !(entries.isError && !entries.data) &&
    items.length === 0 &&
    breaking.length === 0 &&
    !hasNextPage;
  const stateQuery = `?state=${state}${topicSlug ? `&topic=${topicSlug}` : ''}${hiddenMode ? '&hidden=1' : ''}`;
  const storyTo = (storyId: string) => `${base}/d/${storyId}${stateQuery}`;
  let body: ReactNode;
  if (notFound) {
    body = (
      <State title="We couldn't find that page.">
        <Link
          to="/all"
          replace={isStandalone()}
          className="inline-flex min-h-11 items-center text-accent underline"
        >
          Go to All articles
        </Link>
      </State>
    );
  } else if (
    hiddenMode &&
    entries.isPending &&
    !entries.isError &&
    entries.fetchStatus === 'paused'
  ) {
    body = (
      <State title="Hidden articles aren't saved on this device">
        <p>Reconnect to see them.</p>
        <button type="button" onClick={() => setHiddenMode(false)} className={BUTTON}>
          Back to normal list
        </button>
      </State>
    );
  } else if (entries.isPending && !entries.isError && topic && entries.fetchStatus === 'paused') {
    // Offline and this topic was never loaded here (UX 1.4a): say so instead of a skeleton that never ends.
    body = (
      <State title="This topic isn't saved on this device">
        <p>Reconnect to load {topic.name}.</p>
        <button type="button" onClick={() => chooseTopic(null)} className={BUTTON}>
          Show all topics
        </button>
      </State>
    );
  } else if (entries.isPending && !entries.isError) {
    body = <Skeleton />;
  } else if (entries.isError && !entries.data) {
    body = (
      <State title="Something went wrong on our side.">
        <button type="button" onClick={() => void entries.refetch()} className={BUTTON}>
          Try again
        </button>
      </State>
    );
  } else if (isEmpty && hiddenMode) {
    body = (
      <State title="Nothing hidden here">
        <p>
          Articles your filters hide in{' '}
          {view === 'all' ? 'All articles' : (listName ?? 'this list')} will show here.
        </p>
        <button type="button" onClick={() => setHiddenMode(false)} className={BUTTON}>
          Back to normal list
        </button>
        <Link to="/settings/filters" replace={isStandalone()} className={BUTTON}>
          Manage filters
        </Link>
      </State>
    );
  } else if (isEmpty) {
    body = (
      <Empty
        view={view}
        state={state}
        subscription={subscription}
        noSubscriptions={view === 'all' && subscriptions.data?.length === 0}
        topic={topic}
        onShowRead={() => setState('all')}
        onShowAll={() => chooseTopic(null)}
      />
    );
  } else {
    body = (
      <>
        {/* No note when Recommended falls back to newest first (owner, 2026-11-19): the list just
            shows newest first until there is enough to recommend. */}
        {breaking.length > 0 && (
          <BreakingSection ref={sectionRef} stories={breaking} linkFor={storyTo} now={now} />
        )}
        {items.length === 0 && hasNextPage && <Skeleton />}
        <ul ref={listRef} data-testid="article-grid" className={LIST_GRID}>
          {items.map((entry, i) => {
            const linkFor = (a: { id: string }) => `${base}/a/${a.id}${stateQuery}`;
            if (entry.event) {
              return (
                <EventCard
                  key={entry.id}
                  item={entry}
                  story={entry.event}
                  linkFor={linkFor}
                  storyTo={storyTo(entry.event.id)}
                  now={now}
                  scrollMarks={scrollMarks}
                />
              );
            }
            return entry.story ? (
              <StoryCard key={entry.id} lead={entry} linkFor={linkFor} now={now} />
            ) : (
              <ArticleRow
                key={entry.id}
                entry={entry}
                to={linkFor(entry)}
                now={now}
                prev={items[i - 1]}
                reason={reasonOf(entry)}
              />
            );
          })}
        </ul>
        {!hasNextPage && (
          // A screen plus a little: the last rows can scroll fully past the header, so mark read on
          // scroll reaches them too (on every layout; the old 160 px desktop end left them unread).
          <div
            data-testid="list-end"
            className="flex min-h-[calc(100dvh-var(--header-h,0px)-var(--bar-h,0px)+2rem)] flex-col items-center justify-center gap-3 text-sm text-fg-muted"
          >
            {!hiddenMode && loadedUnread === 0 && (
              <>
                <Check aria-hidden="true" className="size-5" strokeWidth={1.75} />
                <p>You&apos;re all caught up</p>
              </>
            )}
            {/* TID-089: nothing below the section, but its stories still hold unread articles. */}
            {items.length === 0 && storyUnread > 0 && <p>End of list</p>}
            <button
              type="button"
              onClick={() => void scrollTopThenRefresh()}
              disabled={pull === 'refreshing'}
              className={BUTTON}
            >
              <ArrowUp aria-hidden="true" className="size-5" strokeWidth={1.75} />
              Scroll to top
            </button>
          </div>
        )}
        {hasNextPage && (
          <div ref={sentinel} className="flex min-h-14 items-center justify-center py-4">
            {entries.isFetchNextPageError ? (
              <button type="button" onClick={() => void fetchNextPage()} className={BUTTON}>
                Couldn&apos;t load more. Try again
              </button>
            ) : !canObserve ? (
              <button type="button" onClick={() => void fetchNextPage()} className={BUTTON}>
                Load more
              </button>
            ) : (
              <Loader2 aria-hidden="true" className="size-5 animate-spin text-fg-muted" />
            )}
          </div>
        )}
      </>
    );
  }

  return (
    <div>
      <HeaderActions>
        {!isEmpty && !hiddenMode && (
          <button
            type="button"
            aria-label="Mark all as read"
            onClick={() => (toMark > MARK_ALL_CONFIRM_OVER ? setConfirming(true) : markAll())}
            disabled={!asOf || toMark === 0 || topicWaiting}
            className={HEADER_ICON}
          >
            <CheckCheck aria-hidden="true" className="size-6" strokeWidth={1.75} />
          </button>
        )}
        {!notFound && !(view === 'all' && subscriptions.data?.length === 0) && (
          <button
            ref={searchButton}
            type="button"
            aria-label={listName ? `Search ${listName}` : 'Search'}
            aria-keyshortcuts="/"
            onClick={openSearch}
            className={HEADER_ICON}
          >
            <Search aria-hidden="true" className="size-6" strokeWidth={1.75} />
          </button>
        )}
        <button
          ref={filterButton}
          type="button"
          aria-label="Filters"
          aria-haspopup="dialog"
          aria-expanded={filtersOpen}
          onClick={() => setFiltersOpen(true)}
          className={`${HEADER_ICON} relative`}
        >
          <SlidersHorizontal aria-hidden="true" className="size-6" strokeWidth={1.75} />
          {nonDefault && (
            <span
              data-testid="filter-dot"
              aria-hidden="true"
              className="absolute right-2 top-2 size-2 rounded-full bg-accent"
            />
          )}
        </button>
      </HeaderActions>
      <FilterPanel
        open={filtersOpen}
        onClose={closeFilters}
        unreadOnly={listState === 'unread'}
        onUnreadOnly={(on) => setState(on ? 'unread' : 'all')}
        recommended={state === 'unread' ? sort === 'recommended' : null}
        onRecommended={(on) => void updateSettings({ listSort: on ? 'recommended' : 'newest' })}
        hidden={hiddenPanel}
        refreshing={pull === 'refreshing' || panelRefreshing}
        onRefresh={() => {
          setPanelRefreshing(true);
          void refresh().finally(() => setPanelRefreshing(false));
        }}
      />
      {confirming && (
        <Sheet
          title={
            topic
              ? `Mark ${markLabel(toMark)} ${topic.name} articles as read?`
              : `Mark ${markLabel(toMark)} articles as read?`
          }
          onClose={() => setConfirming(false)}
        >
          <div className="mt-4 space-y-2">
            <button
              type="button"
              onClick={markAll}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-accent px-4 text-base font-medium text-accent-fg"
            >
              Mark {markLabel(toMark)} as read
            </button>
            <button type="button" onClick={() => setConfirming(false)} className={SHEET_BUTTON}>
              Cancel
            </button>
          </div>
        </Sheet>
      )}
      <div role="status" className="sr-only">
        {pull === 'refreshing' ? 'Refreshing' : ''}
      </div>
      <div role="status" data-testid="topic-status" className="sr-only">
        {announce}
      </div>
      <div ref={stretchRef} className="relative">
        {pull !== 'idle' && (
          <p
            aria-hidden="true"
            className={`flex h-10 items-center justify-center gap-2 text-sm text-fg-muted ${stretches ? 'absolute inset-x-0 bottom-full' : ''}`}
          >
            {pull === 'refreshing' ? (
              <Loader2 className="size-4 animate-spin" />
            ) : pull === 'ready' ? (
              'Release to refresh'
            ) : (
              'Pull to refresh'
            )}
          </p>
        )}
        {chipRow}
        {hiddenMode && !notFound && <HiddenCard onBack={() => setHiddenMode(false)} />}
        {body}
      </div>
    </div>
  );
}
