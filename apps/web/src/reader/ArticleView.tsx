import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  useLocation,
  useNavigate,
  useNavigationType,
  useParams,
  useSearchParams,
} from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, ExternalLink, Loader2, Share } from 'lucide-react';
import type { Entry, EntryListState, EntrySummary } from '@tidings/shared';
import { ApiRequestError } from '../api';
import { isUserOpen, stepState } from '../lib/articleNav';
import { DESKTOP_QUERY, useMediaQuery } from '../lib/hooks';
import { heroLayout } from '../lib/hero';
import { isKnownBroken, isKnownSmall } from '../lists/rowLayout';
import { clickThrough, sendEngagement } from '../lib/engagement';
import { useEntries, useEntry } from '../lib/queries';
import {
  isSearchPath,
  isSearchable,
  normaliseQuery,
  readSearchUrl,
  searchBase,
  searchRequest,
  useSearchResults,
  viewOfBase,
} from '../lib/search';
import { setEntryRead } from '../lib/readState';
import { flattenItems, noteOpened, otherUnreadInCard } from '../lib/stories';
import { useEvent, useStoryOrder } from '../lib/events';
import { useSession } from '../lib/session';
import { effectiveSort, markReadOnOpen, unreadOnlyDefault } from '../lib/settings';
import { topicChipsPref, topicFromParams, topicName, useTopics } from '../lib/topics';
import { toast } from '../lib/toast';
import { BottomBar, HeaderActions } from '../shell/slots';
import { ArticleContent } from './ArticleContent';
import { ArticleHero, type HeroState } from './ArticleHero';
import { ARTICLE_TITLE_ID, ArticleLayer } from './ArticleLayer';
import { HeroContext } from './heroContext';

const BAR_BUTTON =
  'inline-flex min-h-11 items-center justify-center gap-1 rounded-md px-2 text-base font-medium text-fg active:bg-sunken disabled:text-fg-muted';
// Previous and Next show only their chevron below 26rem (416 px, and at any large text size, since
// rem grows with it), so the three actions fit on one row. The words stay as the accessible name.
const BAR_STEP = `${BAR_BUTTON} min-w-14 flex-none min-[26rem]:flex-1`;
const BAR_STEP_LABEL = 'max-[26rem]:sr-only';

/** A phone held sideways is too short for a hero: a strip across the screen is a banner, not a photo. */
const SHORT_LANDSCAPE = '(orientation: landscape) and (max-height: 32rem)';
const GUTTERS =
  'pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]';

const DATE = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/**
 * Share (below lg): the system share sheet with the article's original URL, never a Tidings one. A
 * cancel (AbortError) is not an error. Without `navigator.share` the URL is copied and a toast says
 * so; if copying fails too, the original opens in a new tab (counted as a click-through).
 */
export async function shareArticle(url: string, title: string, entryId: string): Promise<void> {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, url });
      return;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      // Any other failure falls through to the copy.
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast.success('Link copied');
  } catch {
    window.open(url, '_blank', 'noopener,noreferrer');
    sendEngagement(entryId, 'click');
  }
}

/**
 * Where this article was opened from: the list's view, its ID and the path of the list itself (or of the
 * search layer, `<list>/search`, for an article opened from a result).
 */
function listContext(pathname: string, params: Record<string, string | undefined>) {
  const base = pathname.replace(/\/a\/[^/]+$/, '');
  if (pathname.startsWith('/folders/')) {
    return { view: 'folder' as const, id: params.folderId ?? '', base };
  }
  if (pathname.startsWith('/feeds/')) {
    return { view: 'feed' as const, id: params.subscriptionId ?? '', base };
  }
  return { view: 'all' as const, id: null, base };
}

/** The list's own summary of an entry, used until the full entry arrives. */
function fromList(
  items: EntrySummary[],
  entryId: string,
): (Entry & { contentHtml: null }) | undefined {
  const found = items.find((i) => i.id === entryId);
  return found ? { ...found, contentHtml: null } : undefined;
}

function Skeleton() {
  return (
    <div aria-busy="true" data-testid="article-skeleton" className="space-y-3">
      <div className="h-4 w-5/6 animate-skeleton rounded-sm bg-sunken" />
      <div className="h-4 w-full animate-skeleton rounded-sm bg-sunken" />
      <div className="h-4 w-11/12 animate-skeleton rounded-sm bg-sunken" />
      <div className="h-4 w-2/3 animate-skeleton rounded-sm bg-sunken" />
    </div>
  );
}

/**
 * The article screens (`/all/a/:id`, `/folders/:id/a/:id`, `/feeds/:id/a/:id`), FR-RD-7 and
 * FR-RD-8, shown as a layer above the list (ArticleLayer). Previous and Next walk the list the article was opened from, in its order, using
 * history `replace` so Back is always one step to the list (spec 11.1).
 */
export function ArticleRoute() {
  const { entryId = '', ...params } = useParams();
  const { pathname } = useLocation();
  const [search] = useSearchParams();
  const session = useSession();
  const navigate = useNavigate();
  const { view, id, base } = listContext(pathname, params);
  // TID-066/070: a tap from a list or Previous / Next is the user opening an article, marked in the
  // navigation state (the installed app replaces instead of pushing). A direct link, reload or
  // history Back/Forward is not, so it earns no signal.
  const navType = useNavigationType();
  const { state: locState } = useLocation();
  const userOpened = isUserOpen(navType, locState);

  // TID-079: opened from the hidden list (`?hidden=1`), Previous and Next walk that list.
  const hiddenList = search.get('hidden') === '1';
  const asParam = search.get('state');
  const state: EntryListState = hiddenList
    ? 'all'
    : asParam === 'all' || asParam === 'unread'
      ? asParam
      : unreadOnlyDefault(session.data?.user?.settings)
        ? 'unread'
        : 'all';
  // The list is only read here, never refetched on mount: Back must show the list as it was.
  // TID-078: an article opened from a topic list steps through that topic's articles.
  const topic = topicFromParams(search, view, topicChipsPref(session.data?.user?.settings));
  // TID-080: opened from a search result, Previous and Next walk the results (at most 50, no paging).
  const inSearch = isSearchPath(base);
  const searchUrl = readSearchUrl(search);
  const searchList = viewOfBase(searchBase(base));
  const searchTopic = topicFromParams(
    search,
    searchList.view,
    topicChipsPref(session.data?.user?.settings),
  );
  const q = normaliseQuery(searchUrl.q);
  const searched = useSearchResults(
    searchRequest(q, searchList, searchTopic),
    inSearch && isSearchable(q),
  );
  const list = useEntries(
    view,
    id,
    state,
    false,
    effectiveSort(session.data?.user?.settings, state),
    topic,
    !inSearch && !/\/d\/[^/]+$/.test(base),
    hiddenList,
  );
  // TID-089: opened from the developing-story screen, Previous and Next walk that screen's visible order.
  const storyId = /\/d\/([^/]+)$/.exec(base)?.[1] ?? '';
  const story = useEvent(storyId, storyId !== '', false);
  const storyOrder = useStoryOrder(storyId);
  // A story card is its lead then its panels (ADR 0024 section 6): Previous and Next walk them in that order.
  const storyItems = storyOrder
    ? storyOrder.flatMap((e) => story.data?.items.find((i) => i.id === e) ?? [])
    : (story.data?.items ?? []);
  const items = inSearch
    ? (searched.data?.items ?? [])
    : storyId
      ? storyItems
      : flattenItems(list.data?.pages.flatMap((p) => p.items) ?? []);
  const hasNextPage = !inSearch && !storyId && !!list.hasNextPage;
  const index = items.findIndex((i) => i.id === entryId);
  const [loadingMore, setLoadingMore] = useState(false);
  // The list's story cards align to the panel last opened when the person comes back (UX B2).
  useEffect(() => {
    if (!inSearch && entryId) noteOpened(entryId);
  }, [entryId, inSearch]);

  const go = (to: EntrySummary, step: -1 | 1) =>
    navigate(
      storyId
        ? `${base}/a/${to.id}?${search.toString()}`
        : inSearch
          ? `${base}/a/${to.id}?${search.toString()}`
          : `${base}/a/${to.id}?state=${state}${topic ? `&topic=${topic}` : ''}${hiddenList ? '&hidden=1' : ''}`,
      {
        replace: true,
        state: stepState(step),
      },
    );

  async function step(dir: -1 | 1) {
    if (index < 0 || loadingMore) return;
    let all = items;
    if (dir === 1 && index === items.length - 1 && hasNextPage) {
      setLoadingMore(true);
      try {
        const r = await list.fetchNextPage({ throwOnError: true });
        all = r.data ? flattenItems(r.data.pages.flatMap((p) => p.items)) : items;
      } catch {
        toast.error("Couldn't load more articles. Try again.");
        return;
      } finally {
        setLoadingMore(false);
      }
    }
    const target = all[index + dir];
    if (target) go(target, dir);
  }

  const hasPrev = index > 0;
  const hasNext = index >= 0 && (index < items.length - 1 || hasNextPage);

  return (
    <ArticleLayer contentKey={entryId}>
      <ArticleScreen
        key={entryId}
        entryId={entryId}
        userOpened={userOpened}
        items={items}
        hasPrev={hasPrev}
        hasNext={hasNext}
        busy={loadingMore}
        onStep={(dir) => void step(dir)}
      />
    </ArticleLayer>
  );
}

function ArticleScreen({
  entryId,
  userOpened,
  items,
  hasPrev,
  hasNext,
  busy,
  onStep,
}: {
  entryId: string;
  userOpened: boolean;
  items: EntrySummary[];
  hasPrev: boolean;
  hasNext: boolean;
  busy: boolean;
  onStep: (dir: -1 | 1) => void;
}) {
  const client = useQueryClient();
  const session = useSession();
  const topics = useTopics();
  const detail = useEntry(entryId, () => fromList(items, entryId));
  const entry = detail.data;
  const loaded = !!entry && !detail.isPlaceholderData;

  // TID-083: the hero. Decided from the entry's image URL (known from the list's summary on the
  // first render), then refined once the image loads (ArticleHero).
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const shortLandscape = useMediaQuery(SHORT_LANDSCAPE);
  const heroSlot = useContext(HeroContext);
  const imageUrl = entry?.imageUrl ?? null;
  const [heroState, setHeroState] = useState<HeroState>('pending');
  const layoutInput = { imageUrl, isDesktop, shortLandscape };
  const planned = heroLayout({
    ...layoutInput,
    knownSmall: isKnownSmall(imageUrl),
    knownBroken: isKnownBroken(imageUrl),
  });
  const layout = heroState === 'collapsed' ? 'none' : planned;
  const phone = layout === 'phone';
  // The body marks its first image when it is the hero's picture; stable once the hero collapses,
  // so the picture comes back by CSS alone, with no new HTML.
  const dupOf =
    heroLayout({ ...layoutInput, knownSmall: false, knownBroken: false }) === 'none'
      ? null
      : imageUrl;
  const card = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const setActive = heroSlot?.setActive;
  const setCollapsed = heroSlot?.setCollapsed;
  const headerHeight = heroSlot?.headerHeight ?? 0;
  const anchor = heroSlot?.anchor;
  const scroller = heroSlot?.scroller;
  // Tell the layer before the first paint, so the header and padding are right at once.
  useLayoutEffect(() => {
    if (!phone || !setActive || !setCollapsed) return;
    setActive(true);
    return () => {
      setActive(false);
      setCollapsed(false);
    };
  }, [phone, setActive, setCollapsed]);
  // The header's glass fades in when the card's top edge reaches the header's bottom edge. A 1px
  // sentinel and an observer, no scroll listener. `top < headerHeight` (not isIntersecting alone:
  // a sentinel below the fold is not intersecting either). TID-088: the sheet's scroller is the
  // observer's root and the top is measured from the root's own top edge, which is the sheet's.
  useEffect(() => {
    const el = sentinel.current;
    if (!phone || !el || !setCollapsed || headerHeight <= 0) return;
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (records) => {
        const last = records[records.length - 1];
        if (last) {
          setCollapsed(last.boundingClientRect.top - (last.rootBounds?.top ?? 0) < headerHeight);
        }
      },
      { root: scroller?.current ?? null, rootMargin: `-${headerHeight}px 0px 0px 0px` },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [phone, headerHeight, setCollapsed, scroller]);
  const collapseHero = () => {
    // Collapsing moves the text up; the layer scrolls by the difference so a reader who has
    // already scrolled keeps their place.
    if (phone && anchor && card.current && (scroller?.current?.scrollTop ?? 0) > 0) {
      anchor.current = { el: card.current, top: card.current.getBoundingClientRect().top };
    }
    setHeroState('collapsed');
  };

  // A new article starts at the top: the layer gives each one a fresh scroll container.

  // FR-RD-8: opening an unread article marks it read, once. "Mark as unread" then sticks.
  const attempted = useRef(false);
  const autoMark = markReadOnOpen(session.data?.user?.settings);
  useEffect(() => {
    if (!entry || !loaded || attempted.current) return;
    attempted.current = true;
    if (autoMark && !entry.isRead) void setEntryRead(client, entry, true);
    // STORY_OPEN_MARKS = 'story' (default 'one'): the rest of the card is marked too.
    if (autoMark)
      for (const other of otherUnreadInCard(client, entry.id))
        void setEntryRead(client, other, true);
  }, [entry, loaded, autoMark, client]);

  // ADR 0018: one `open` signal per user-initiated open, once the article has really loaded. Never
  // blocks, never toasts. Not sent for the read-state change above, scroll, or Mark all as read.
  const signalled = useRef(false);
  useEffect(() => {
    if (!loaded || signalled.current) return;
    signalled.current = true;
    if (userOpened) sendEngagement(entryId, 'open');
  }, [loaded, userOpened, entryId]);

  if (detail.isError && !loaded) {
    const gone = detail.error instanceof ApiRequestError && detail.error.status === 404;
    return (
      <div data-sheet-content className="px-2 py-10 text-center">
        <h2 id={ARTICLE_TITLE_ID} className="text-lg font-semibold text-fg">
          {gone ? "We couldn't find that article." : 'Something went wrong on our side.'}
        </h2>
        {!gone && (
          <button
            type="button"
            onClick={() => void detail.refetch()}
            className="mt-3 inline-flex min-h-11 items-center justify-center rounded-md border border-line-strong bg-surface px-4 text-base font-medium text-fg active:bg-sunken"
          >
            Try again
          </button>
        )}
      </div>
    );
  }
  if (!entry) {
    return (
      <div data-sheet-content>
        <Skeleton />
      </div>
    );
  }

  const title = entry.title?.trim() || 'Untitled article';
  return (
    <article className={phone ? '' : 'mx-auto max-w-2xl'}>
      {entry.url && (
        <HeaderActions>
          {isDesktop ? (
            <a
              href={entry.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open original"
              {...clickThrough(entry.id)}
              className="inline-flex size-11 items-center justify-center rounded-full text-fg active:bg-sunken"
            >
              <ExternalLink aria-hidden="true" className="size-6" strokeWidth={1.75} />
            </a>
          ) : (
            // Owner decision 2026-12-14: below lg the sheet's action is Share (the article's own URL).
            // The title still opens the original.
            <button
              type="button"
              aria-label="Share article"
              onClick={() => void shareArticle(entry.url as string, title, entry.id)}
              className="inline-flex size-11 items-center justify-center rounded-full text-fg active:bg-sunken"
            >
              <Share aria-hidden="true" className="size-6" strokeWidth={1.75} />
            </button>
          )}
        </HeaderActions>
      )}
      <BottomBar>
        <button
          type="button"
          onClick={() => onStep(-1)}
          disabled={!hasPrev || busy}
          className={BAR_STEP}
        >
          <ChevronLeft aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.75} />
          <span className={BAR_STEP_LABEL}>Previous</span>
        </button>
        <button
          type="button"
          onClick={() => void setEntryRead(client, entry, !entry.isRead)}
          disabled={!loaded}
          className={`${BAR_BUTTON} flex-[2] text-center`}
        >
          {entry.isRead ? 'Mark as unread' : 'Mark as read'}
        </button>
        <button
          type="button"
          onClick={() => onStep(1)}
          disabled={!hasNext || busy}
          className={BAR_STEP}
        >
          <span className={BAR_STEP_LABEL}>Next</span>
          {busy ? (
            <Loader2 aria-hidden="true" className="size-5 shrink-0 animate-spin" />
          ) : (
            <ChevronRight aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.75} />
          )}
        </button>
      </BottomBar>

      {phone && heroState !== 'collapsed' && imageUrl && (
        <ArticleHero
          url={imageUrl}
          variant="phone"
          state={heroState}
          onShown={() => setHeroState('shown')}
          onCollapse={collapseHero}
        />
      )}
      <div
        ref={card}
        data-hero={layout === 'none' ? undefined : heroState}
        className={phone ? `hero-card pb-8 pt-6 ${GUTTERS}` : undefined}
      >
        {phone && (
          <div ref={sentinel} aria-hidden="true" className="absolute inset-x-0 top-0 h-px" />
        )}
        <div data-sheet-content className={phone ? 'mx-auto max-w-2xl' : undefined}>
          {layout === 'desktop' && heroState !== 'collapsed' && imageUrl && (
            <ArticleHero
              url={imageUrl}
              variant="desktop"
              state={heroState}
              onShown={() => setHeroState('shown')}
              onCollapse={collapseHero}
            />
          )}
          {/* Title, feed, author and date are feed text: rendered as text, never as HTML (spec 10.5). */}
          <p className="break-words text-xs font-semibold uppercase tracking-[0.08em] text-accent">
            {entry.feedTitle}
          </p>
          <h2
            id={ARTICLE_TITLE_ID}
            className="mt-2 max-w-[65ch] break-words text-[1.75rem] font-bold leading-tight text-fg md:text-4xl"
          >
            {entry.url ? (
              // TID-054: the title opens the original, like the desktop header's Open original button.
              <a
                href={entry.url}
                target="_blank"
                rel="noopener noreferrer"
                {...clickThrough(entry.id)}
                className="rounded-sm text-inherit no-underline hover:text-accent active:text-accent"
              >
                {title}
              </a>
            ) : (
              title
            )}
          </h2>
          <p className="mt-3 text-sm text-fg-muted">
            <time dateTime={entry.publishedAt}>{DATE.format(new Date(entry.publishedAt))}</time>
          </p>
          {entry.author && (
            <p className="mt-0.5 break-words text-sm font-medium text-fg">By {entry.author}</p>
          )}
          {/* Owner request 2026-11-26: the assigned topics as plain tags, not links. */}
          {entry.topics.length > 0 && (
            <ul
              aria-label="Topics"
              data-testid="article-topics"
              className="mt-3 flex flex-wrap gap-1.5"
            >
              {entry.topics.map((slug) => (
                <li
                  key={slug}
                  className="rounded-full border border-line px-2 py-0.5 text-xs text-fg-muted"
                >
                  {topicName(slug, topics.data)}
                </li>
              ))}
            </ul>
          )}
          <div className="mt-6 max-w-[65ch]">
            {!loaded ? (
              <Skeleton />
            ) : entry.contentHtml ? (
              <ArticleContent html={entry.contentHtml} entryUrl={entry.url} heroUrl={dupOf} />
            ) : (
              <p className="text-base text-fg-muted">
                This article has no content here.
                {entry.url ? ' Tap the title to read it on the website.' : ''}
              </p>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
