import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router';
import { ArrowLeft, Clock, X } from 'lucide-react';
import { SEARCH_MAX_CHARS, SEARCH_MAX_RESULTS } from '@tidings/shared';
import { ApiRequestError } from '../api';
import { DESKTOP_QUERY, useMediaQuery } from '../lib/hooks';
import { useFolders, useSubscriptions } from '../lib/queries';
import {
  addRecent,
  clearRecent,
  isSearchable,
  normaliseQuery,
  readRecent,
  readSearchUrl,
  removeRecent,
  searchBase,
  searchRequest,
  searchWords,
  useSearchResults,
  viewOfBase,
} from '../lib/search';
import { useSession } from '../lib/session';
import { toast } from '../lib/toast';
import { topicChipsPref, topicFromParams, topicName, useTopics } from '../lib/topics';
import { isStandalone, prefersReducedMotion, settleTo, useSwipe } from '../lib/useSwipe';
import { ArticleRow } from '../lists/ArticleRow';
import { OfflineBanner } from '../shell/OfflineBanner';
import { LayerContext, useChromeInsets } from '../shell/slots';

const BUTTON =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-line-strong bg-surface px-4 text-base font-medium text-fg active:bg-sunken';
const TEXT_BUTTON =
  'inline-flex min-h-11 items-center rounded-md px-1 text-sm font-medium text-accent active:bg-sunken';

/** After this long without an answer the results region says so (docs/ux/screens/search.md 2.3). */
const SLOW_MS = 1200;
const DEBOUNCE_MS = 300;
/** The search bar's drop and lift (CSS classes in index.css); a timer covers a missed `animationend`. */
const BAR_MS = 220;

function Notice({
  title,
  children,
  testId,
}: {
  title: string;
  children?: ReactNode;
  testId?: string;
}) {
  return (
    <div data-testid={testId} className="px-2 py-10 text-center">
      <h2 className="line-clamp-2 break-words text-lg font-semibold text-fg">{title}</h2>
      <div className="mt-2 flex flex-col items-center gap-3 text-base text-fg-muted">
        {children}
      </div>
    </div>
  );
}

function ResultsSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Searching" data-testid="search-skeleton">
      <div
        aria-hidden="true"
        className="mb-2 mt-4 h-4 w-16 animate-skeleton rounded-sm bg-sunken"
      />
      <ul aria-hidden="true">
        {[0, 1, 2, 3].map((n) => (
          <li key={n} className="flex gap-3 border-b border-line py-4">
            <div className="size-24 shrink-0 animate-skeleton rounded-lg bg-sunken" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-1/3 animate-skeleton rounded-sm bg-sunken" />
              <div className="h-5 w-11/12 animate-skeleton rounded-sm bg-sunken" />
              <div className="h-4 w-4/5 animate-skeleton rounded-sm bg-sunken" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The search layer (TID-080, docs/ux/screens/search.md): a layer above the list it was opened from, in the
 * article's family. The list stays mounted and frozen underneath (AppShell treats the route as covered),
 * so Back finds it as it was. The layer's header (Back, the field, the scope strip) drops down from the
 * top edge when search opens and lifts away when it closes; an article opened from a result is the
 * layer's own child route, above it. The results scroll inside the layer, so the layer keeps its place
 * under an open article without any freezing.
 */
export function SearchLayer({ covered }: { covered: boolean }) {
  const { root, sidebarHidden } = useContext(LayerContext);
  const left = sidebarHidden ? '' : 'lg:left-72';
  const location = useLocation();
  const navigate = useNavigate();
  const navType = useNavigationType();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const [params, setParams] = useSearchParams();
  const session = useSession();
  const topics = useTopics();

  const base = searchBase(location.pathname);
  const list = viewOfBase(base);
  const folders = useFolders(list.view === 'folder');
  const subscriptions = useSubscriptions(list.view === 'feed');
  const url = readSearchUrl(params);
  const topic = topicFromParams(params, list.view, topicChipsPref(session.data?.user?.settings));
  const narrowLabel =
    list.view === 'folder'
      ? (folders.data?.find((f) => f.id === list.id)?.name ?? 'this folder')
      : list.view === 'feed'
        ? (subscriptions.data?.find((s) => s.id === list.id)?.title ?? 'this feed')
        : topic
          ? topicName(topic, topics.data)
          : 'all articles';
  const canWiden = list.view !== 'all' || topic !== null;
  const widened = url.widened && canWiden;
  const scopeLabel = widened ? 'all articles' : narrowLabel;

  // ── The field and the query ────────────────────────────────
  const [text, setText] = useState(url.q);
  const input = useRef<HTMLInputElement>(null);
  const committed = normaliseQuery(url.q);
  const commit = useCallback(
    (value: string) => {
      const q = normaliseQuery(value);
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (q) next.set('q', q);
          else next.delete('q');
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );
  useEffect(() => {
    if (normaliseQuery(text) === committed) return;
    const t = window.setTimeout(() => commit(text), DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [text, committed, commit]);

  const [recent, setRecent] = useState<string[]>(() => readRecent());
  const saveRecent = (q: string) => setRecent(addRecent(q));

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    commit(text);
    if (isSearchable(text)) saveRecent(text);
    // On a touch screen the keyboard closes so the results are visible.
    if (window.matchMedia?.('(pointer: coarse)').matches) input.current?.blur();
  }

  const searchable = isSearchable(committed);
  const request = searchRequest(committed, list, { widened }, topic);
  const results = useSearchResults(request, searchable);
  const words = useMemo(() => searchWords(committed), [committed]);

  // A 429 keeps the last results and says so once (UX: rate limited).
  const lastGood = useRef<typeof results.data>(undefined);
  if (results.data && !results.isPlaceholderData) lastGood.current = results.data;
  const rateLimited = results.error instanceof ApiRequestError && results.error.status === 429;
  useEffect(() => {
    if (rateLimited) toast.error('Too many requests. Try again in a minute.');
  }, [rateLimited, results.errorUpdatedAt]);
  const shown = results.data ?? (rateLimited ? lastGood.current : undefined);
  const settled = !!results.data && !results.isPlaceholderData;

  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!searchable || !results.isFetching) return setSlow(false);
    const t = window.setTimeout(() => setSlow(true), SLOW_MS);
    return () => {
      window.clearTimeout(t);
      setSlow(false);
    };
  }, [searchable, results.isFetching, request.q, request.view, request.id]);

  // ── Opening, leaving ───────────────────────────────────────
  const standalone = useMemo(isStandalone, []);
  const hasAppHistory = location.key !== 'default';
  const animate = !prefersReducedMotion();
  // The bar drops in only when the person opened search (not on a reload or a direct link).
  const dropIn = useRef(navType !== 'POP' && animate);
  const [closing, setClosing] = useState(false);
  const leaving = useRef(false);
  const header = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [headerEl, setHeaderEl] = useState<HTMLElement | null>(null);
  const setHeader = useCallback((el: HTMLDivElement | null) => {
    header.current = el;
    setHeaderEl(el);
  }, []);
  useChromeInsets(scroller, headerEl, null, true);

  useEffect(() => {
    if (!root) return;
    input.current?.focus({ preventScroll: true });
    // Once, when the layer first mounts.
  }, [!!root]);

  /** The list's own URL: the path without /search, keeping the state and topic the list had. */
  const listUrl = () => {
    const p = new URLSearchParams();
    const state = params.get('state');
    if (state) p.set('state', state);
    if (topic) p.set('topic', topic);
    const qs = p.toString();
    return { pathname: base, search: qs ? `?${qs}` : '' };
  };
  const navigateBack = () => {
    if (leaving.current) return;
    leaving.current = true;
    // TID-070: the installed app keeps no history of its own, so Back replaces the search with its list.
    if (standalone) navigate(listUrl(), { replace: true });
    else if (hasAppHistory) navigate(-1);
    else navigate(listUrl(), { replace: true });
  };
  const close = () => {
    if (closing || leaving.current) return;
    input.current?.blur();
    if (!animate) return navigateBack();
    setClosing(true);
    window.setTimeout(navigateBack, BAR_MS + 80);
  };

  // Escape: clears a non-empty field, then leaves (UX keyboard table).
  useEffect(() => {
    if (covered) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (text !== '') {
        setText('');
        commit('');
        input.current?.focus({ preventScroll: true });
      } else close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  function flipScope() {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (widened) next.delete('scope');
        else next.set('scope', 'all');
        return next;
      },
      { replace: true },
    );
    setAnnounce(widened ? `Searching ${narrowLabel}` : 'Searching all articles');
  }

  // ── Edge swipe back (installed app only) ───────────────────
  const width = () => window.innerWidth;
  const parts = () => [header.current, scroller.current];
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
    ignoreWithin: 'input',
    extent: width,
    commitAt: 0.35,
    onStart: () => input.current?.blur(),
    onDrag: place,
    onCommit: () => {
      if (!scroller.current?.style.transform) return navigateBack(); // reduced motion: no drag
      const away = { transform: `translateX(${width()}px)` };
      settleTo(header.current, away);
      settleTo(scroller.current, away, navigateBack);
    },
    onCancel: () => {
      settleTo(header.current, { transform: 'translateX(0)' });
      settleTo(scroller.current, { transform: 'translateX(0)' }, () => {
        for (const el of parts()) if (el) el.style.transform = '';
      });
    },
  });

  // ── Live status ────────────────────────────────────────────
  const [announce, setAnnounce] = useState('');
  const count = shown?.items.length ?? 0;
  const status = !searchable
    ? ''
    : !settled
      ? announce
      : count === 0
        ? `No matches for ${committed} in ${scopeLabel}`
        : `${shown?.more ? `${count}+` : count} ${count === 1 ? 'match' : 'matches'} for ${committed} in ${scopeLabel}`;

  // Down from the field goes to the first result; Up from the first result returns to the field.
  function onFieldKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      const first = scroller.current?.querySelector<HTMLAnchorElement>('ul a');
      if (first) {
        e.preventDefault();
        first.focus();
      }
    }
  }
  // Up from the first result returns to the field (a native listener: the scroller is a container, not a control).
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'ArrowUp') return;
      const first = el.querySelector<HTMLAnchorElement>('ul a');
      if (first && document.activeElement === first) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    el.addEventListener('keydown', onKey);
    return () => el.removeEventListener('keydown', onKey);
  }, [root]);

  const now = Date.now();
  const linkParams = params.toString();
  const itemTo = (id: string) => `${base}/search/a/${id}${linkParams ? `?${linkParams}` : ''}`;

  // One character typed: say so at once, without waiting for the debounce.
  const typed = normaliseQuery(text);
  let body: ReactNode;
  if (typed !== '' && !isSearchable(typed)) {
    body = <p className="pt-4 text-sm text-fg-muted">Type at least 2 characters.</p>;
  } else if (committed === '') {
    body =
      recent.length > 0 ? (
        <section aria-labelledby="recent-h" className="pt-2">
          <div className="flex items-center justify-between">
            <h2 id="recent-h" className="text-sm font-semibold text-fg-muted">
              Recent
            </h2>
            <button
              type="button"
              className={TEXT_BUTTON}
              onClick={() => {
                clearRecent();
                setRecent([]);
                setAnnounce('Recent searches cleared.');
                input.current?.focus({ preventScroll: true });
              }}
            >
              Clear
            </button>
          </div>
          <ul>
            {recent.map((r) => (
              <li key={r} className="flex min-h-12 items-center border-b border-line">
                <button
                  type="button"
                  onClick={() => {
                    setText(r);
                    commit(r);
                    saveRecent(r);
                  }}
                  className="flex min-h-12 min-w-0 flex-1 items-center gap-3 text-left text-base text-fg"
                >
                  <Clock aria-hidden="true" className="size-5 shrink-0 text-fg-muted" />
                  <span className="truncate">{r}</span>
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${r} from recent searches`}
                  onClick={() => setRecent(removeRecent(r))}
                  className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-fg-muted active:bg-sunken"
                >
                  <X aria-hidden="true" className="size-5" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p className="pt-4 text-base text-fg-muted">
          Searches titles and summaries of articles from the last 30 days.
        </p>
      );
  } else if (!shown && results.isError && !rateLimited) {
    body = (
      <Notice title="Something went wrong on our side." testId="search-error">
        <button type="button" onClick={() => void results.refetch()} className={BUTTON}>
          Try again
        </button>
      </Notice>
    );
  } else if (!shown && results.fetchStatus === 'paused') {
    body = (
      <Notice title="Search needs a connection" testId="search-offline">
        <p>Reconnect to search {scopeLabel}.</p>
      </Notice>
    );
  } else if (!shown) {
    body = <ResultsSkeleton />;
  } else if (shown.items.length === 0) {
    body = (
      <Notice title={`No matches for “${committed}”`} testId="search-empty">
        <p>
          {canWiden && !widened
            ? `Nothing in ${narrowLabel} matches. Try different words, or search all articles.`
            : 'Try fewer or different words.'}
        </p>
        {canWiden && !widened && (
          <button type="button" onClick={flipScope} className={BUTTON}>
            Search all articles
          </button>
        )}
      </Notice>
    );
  } else {
    body = (
      <>
        {slow && (
          <p className="pt-2 text-sm text-fg-muted" role="status">
            Still searching...
          </p>
        )}
        <ul data-testid="search-results" aria-busy={results.isFetching && !settled}>
          {shown.items.map((entry) => (
            <ArticleRow
              key={entry.id}
              entry={entry}
              to={itemTo(entry.id)}
              now={now}
              search={{ words }}
              onOpen={() => saveRecent(committed)}
            />
          ))}
        </ul>
        {shown.more && (
          <p className="p-4 text-center text-sm text-fg-muted">
            Showing the top {SEARCH_MAX_RESULTS}. Try a more specific search.
          </p>
        )}
        {canWiden && !widened && settled && (
          <div className="flex flex-col items-center gap-2 px-2 py-8 text-center">
            <p className="text-sm text-fg-muted">Not here? Try all your articles.</p>
            <button type="button" onClick={flipScope} className={BUTTON}>
              Search all articles
            </button>
          </div>
        )}
      </>
    );
  }

  if (!root) return null;
  const fieldLabel = `Search ${narrowLabel}`;
  return createPortal(
    <>
      <div
        ref={setHeader}
        data-testid="search-header"
        onAnimationEnd={() => closing && navigateBack()}
        className={`fixed inset-x-0 top-0 z-[31] flex-none touch-pan-y ${left} ${
          closing ? 'search-lift' : dropIn.current ? 'search-drop' : ''
        }`}
        inert={covered}
      >
        <header className="glass-bar border-b border-line pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[env(safe-area-inset-top)]">
          <div className="flex min-h-14 items-center gap-2 py-2 lg:mx-auto lg:max-w-2xl">
            <button
              type="button"
              aria-label="Back"
              onClick={close}
              className="-ml-2 inline-flex size-11 shrink-0 items-center justify-center rounded-md text-fg active:bg-sunken"
            >
              <ArrowLeft aria-hidden="true" className="size-6" />
            </button>
            <h1 className="sr-only">{fieldLabel}</h1>
            <form
              role="search"
              aria-label={fieldLabel}
              onSubmit={onSubmit}
              className="relative min-w-0 flex-1"
            >
              <input
                ref={input}
                id="search-field"
                data-search-input=""
                type="search"
                value={text}
                onChange={(e) => setText(e.target.value.replace(/[\r\n]+/g, ' '))}
                onKeyDown={onFieldKey}
                placeholder={fieldLabel}
                aria-label={fieldLabel}
                enterKeyHint="search"
                inputMode="search"
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                maxLength={SEARCH_MAX_CHARS}
                className="min-h-11 w-full appearance-none rounded-md border border-line-strong bg-sunken pl-3 pr-11 text-base text-fg placeholder:text-fg-muted [&::-webkit-search-cancel-button]:hidden"
              />
              {text !== '' && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setText('');
                    commit('');
                    input.current?.focus({ preventScroll: true });
                  }}
                  className="absolute right-0 top-0 inline-flex size-11 items-center justify-center rounded-md text-fg-muted"
                >
                  <X aria-hidden="true" className="size-5" />
                </button>
              )}
            </form>
          </div>
          <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 text-sm lg:mx-auto lg:max-w-2xl">
            <p className="min-w-0 truncate" data-testid="search-scope">
              <span className="text-fg-muted">Searching </span>
              <span className="font-semibold text-fg">
                {scopeLabel === 'all articles' ? 'All articles' : scopeLabel}
              </span>
            </p>
            {canWiden && (
              <button type="button" onClick={flipScope} className={TEXT_BUTTON}>
                {widened ? `Search ${narrowLabel} only` : 'Search all articles'}
              </button>
            )}
          </div>
        </header>
        <OfflineBanner />
      </div>
      <div
        ref={scroller}
        data-testid="search-scroll"
        aria-busy={searchable && !settled}
        inert={covered}
        onScroll={() => {
          // Dragging the results closes the touch keyboard, like a native list; a wheel on a keyboard device does not.
          if (window.matchMedia?.('(pointer: coarse)').matches) input.current?.blur();
        }}
        className={`fixed inset-x-0 bottom-0 top-[var(--header-h,6rem)] z-30 touch-pan-y overflow-y-auto overscroll-contain bg-canvas ${left} ${
          closing ? 'search-fade' : dropIn.current ? 'search-reveal' : ''
        }`}
      >
        <main
          id="main"
          tabIndex={-1}
          className="mx-auto min-h-full max-w-2xl pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]"
        >
          <div role="status" className="sr-only" data-testid="search-status">
            {status}
          </div>
          {body}
        </main>
      </div>
    </>,
    root,
  );
}
