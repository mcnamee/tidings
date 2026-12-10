import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Check, CheckCheck, ChevronLeft, ChevronRight, Layers, RotateCcw } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import type { EntrySummary } from '@tidings/shared';
import { openState } from '../lib/articleNav';
import { isStandalone, prefersReducedMotion } from '../lib/useSwipe';
import { relativeTime, relativeTimeLong } from '../lib/time';
import {
  cardArticles,
  markStory,
  noteOpened,
  recalledPosition,
  rememberPosition,
  storyLabel,
  useLastOpened,
} from '../lib/stories';
import { isKnownSmall, MIN_FEATURE_WIDTH, rememberBroken, rememberSmall } from './rowLayout';

/** The scroller keeps this much on the left so a panel rests on the gutter (matches `.story-row`). */
const GUTTER_PX = 16;

/**
 * One panel of a story card (docs/ux/screens/story-cards.md A2): image on top (dropped when it is broken
 * or small), then source and time, the title (3 lines) and, without an image, a 3-line summary. From `lg`
 * every panel shows its summary. The whole panel is one link. Feed text is rendered as text only.
 */
export function StoryPanel({
  article,
  to,
  now,
}: {
  article: EntrySummary;
  to: string;
  now: number;
}) {
  const [broken, setBroken] = useState(false);
  const [small, setSmall] = useState(() => isKnownSmall(article.imageUrl));
  const title = article.title?.trim() || 'Untitled article';
  const summary = article.summary?.replace(/\s+/g, ' ').trim() ?? '';
  const image = !!article.imageUrl && !broken && !small;
  return (
    <li
      data-panel-id={article.id}
      className="w-[calc(100%-24px)] max-w-[352px] flex-none snap-start lg:w-auto lg:max-w-none"
    >
      <Link
        to={to}
        replace={isStandalone()}
        state={openState()}
        onClick={() => noteOpened(article.id)}
        className={`story-panel flex h-full min-h-11 flex-col overflow-hidden rounded-md border border-line lg:rounded-lg lg:hover:bg-sunken lg:active:bg-sunken ${
          article.isRead ? 'bg-canvas' : 'bg-surface'
        }`}
      >
        {image && (
          <img
            src={article.imageUrl ?? undefined}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => {
              if (article.imageUrl) rememberBroken(article.imageUrl);
              setBroken(true);
            }}
            onLoad={(e) => {
              const w = e.currentTarget.naturalWidth;
              if (w > 0 && w < MIN_FEATURE_WIDTH && article.imageUrl) {
                rememberSmall(article.imageUrl);
                setSmall(true);
              }
            }}
            className={`aspect-[5/2] w-full bg-sunken object-cover ${article.isRead ? 'opacity-60' : ''}`}
          />
        )}
        <div className="min-w-0 p-3">
          <p className="flex items-center gap-1.5 text-sm leading-snug text-fg-muted">
            {article.isRead ? (
              <>
                <Check aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={2} />
                <span className="sr-only">Read.</span>
              </>
            ) : (
              <>
                <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-accent" />
                <span className="sr-only">Unread.</span>
              </>
            )}
            <span className="min-w-0 truncate font-medium text-accent">{article.feedTitle}</span>
            <span aria-hidden="true">&middot;</span>
            <time dateTime={article.publishedAt} className="shrink-0">
              <span aria-hidden="true">{relativeTime(article.publishedAt, now)}</span>
              <span className="sr-only">{relativeTimeLong(article.publishedAt, now)}</span>
            </time>
          </p>
          <h2
            className={`mt-1.5 line-clamp-3 break-words text-base leading-snug lg:text-lg ${
              article.isRead ? 'font-normal text-fg-muted' : 'font-semibold text-fg'
            }`}
          >
            {title}
          </h2>
          {summary && (
            <p
              data-testid="story-summary"
              className={`mt-1.5 line-clamp-3 break-words text-sm leading-normal text-fg-muted ${
                image ? 'hidden lg:block' : ''
              }`}
            >
              {summary}
            </p>
          )}
        </div>
      </Link>
    </li>
  );
}

/**
 * A story card (TID-086, UX Parts A to D): a header with the count, the reads and Mark story read, then a
 * sideways row of panels. Below `lg` it is a flat strip with a 32px peek of the next panel; from `lg` a
 * full-width card with the panels side by side and chevron buttons when they overflow.
 */
export function StoryCard({
  lead,
  linkFor,
  now,
}: {
  lead: EntrySummary;
  linkFor: (article: EntrySummary) => string;
  now: number;
}) {
  const client = useQueryClient();
  const articles = cardArticles(lead);
  const label = storyLabel(articles);
  const describedBy = useId();
  const scroller = useRef<HTMLUListElement>(null);
  const [overflow, setOverflow] = useState({ start: false, end: false });

  const measure = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const start = el.scrollLeft > 1;
    const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setOverflow((o) => (o.start === start && o.end === end ? o : { start, end }));
  }, []);

  const alignTo = useCallback((id: string) => {
    const el = scroller.current;
    const panel = Array.from(el?.querySelectorAll<HTMLElement>('[data-panel-id]') ?? []).find(
      (p) => p.dataset.panelId === id,
    );
    if (el && panel) el.scrollLeft = Math.max(0, panel.offsetLeft - GUTTER_PX);
  }, []);

  // Back: each card comes back to the panel it was on; the article last opened is aligned instead.
  const opened = useLastOpened();
  const ids = articles.map((a) => a.id).join(',');
  const restored = useRef(false);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (!restored.current) {
      restored.current = true;
      const saved = recalledPosition(lead.id);
      if (saved !== undefined) el.scrollLeft = saved;
    }
    if (opened !== null && ids.split(',').includes(opened)) alignTo(opened);
    measure();
  }, [lead.id, ids, opened, alignTo, measure]);
  useEffect(() => {
    const el = scroller.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);

  // At most one position save and edge measure per frame: a sideways swipe fires many scroll events, and
  // reading the scroll sizes on each one forced a layout per event and made the swipe stutter on iOS.
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const onRowScroll = useCallback(() => {
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const el = scroller.current;
      if (!el) return;
      rememberPosition(lead.id, el.scrollLeft);
      measure();
    });
  }, [lead.id, measure]);

  function step(dir: -1 | 1) {
    const el = scroller.current;
    const first = el?.querySelector<HTMLElement>('[data-panel-id]');
    if (!el || !first) return;
    const by = (first.offsetWidth + 12) * dir;
    if (typeof el.scrollBy === 'function') {
      el.scrollBy({ left: by, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    } else {
      el.scrollLeft += by;
    }
  }

  const toggle = label.allRead ? 'unread' : 'read';
  const description = label.allRead
    ? `${label.count} read articles in this story`
    : `${label.unread} unread ${label.unread === 1 ? 'article' : 'articles'} in this story`;
  const overflowing = overflow.start || overflow.end;
  const chevron =
    'hidden size-11 shrink-0 items-center justify-center rounded-full text-fg active:bg-sunken disabled:text-fg-muted';
  return (
    <li
      data-entry-id={lead.id}
      data-story="true"
      className="story border-b border-line pb-4 pt-1 lg:col-span-full lg:rounded-xl lg:border lg:bg-surface lg:p-3 lg:shadow-sm"
    >
      <div role="group" aria-label={label.group}>
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-2">
          <p className="flex items-center gap-1.5 text-sm font-medium text-fg-muted">
            <Layers aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} />
            <span data-testid="story-label">{label.text}</span>
          </p>
          <div className="flex items-center">
            {overflowing && (
              <>
                <button
                  type="button"
                  aria-label="Previous articles"
                  aria-disabled={!overflow.start}
                  disabled={!overflow.start}
                  onClick={() => step(-1)}
                  className={`${chevron} lg:inline-flex`}
                >
                  <ChevronLeft aria-hidden="true" className="size-5" strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  aria-label="Next articles"
                  aria-disabled={!overflow.end}
                  disabled={!overflow.end}
                  onClick={() => step(1)}
                  className={`${chevron} lg:inline-flex`}
                >
                  <ChevronRight aria-hidden="true" className="size-5" strokeWidth={1.75} />
                </button>
                <span aria-hidden="true" className="mx-1 hidden h-6 w-px bg-line lg:block" />
              </>
            )}
            <button
              type="button"
              aria-describedby={describedBy}
              onClick={() => void markStory(client, articles, toggle === 'read')}
              className="-mr-3 inline-flex min-h-11 min-w-11 items-center gap-1.5 px-3 text-sm font-medium text-accent active:bg-sunken lg:mr-0 lg:rounded-md"
            >
              {label.allRead ? (
                <RotateCcw aria-hidden="true" className="size-5" strokeWidth={1.75} />
              ) : (
                <CheckCheck aria-hidden="true" className="size-5" strokeWidth={1.75} />
              )}
              Mark story {toggle}
            </button>
            <span id={describedBy} className="sr-only">
              {description}
            </span>
          </div>
        </div>
        <ul
          ref={scroller}
          data-swipe-ignore=""
          onScroll={onRowScroll}
          className="story-row scroll-row relative -mx-4 flex snap-x snap-mandatory gap-2 px-4 py-1 lg:mx-0 lg:grid lg:grid-flow-col lg:auto-cols-[minmax(15rem,1fr)] lg:gap-3 lg:px-0"
        >
          {articles.map((a) => (
            <StoryPanel key={a.id} article={a} to={linkFor(a)} now={now} />
          ))}
        </ul>
      </div>
    </li>
  );
}
