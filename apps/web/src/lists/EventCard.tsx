import { Link } from 'react-router';
import { Check, ChevronRight, Zap } from 'lucide-react';
import type { DevelopingStory, EntrySummary } from '@tidings/shared';
import { openState } from '../lib/articleNav';
import { fromBreaking, plural } from '../lib/events';
import { relativeTime, relativeTimeLong } from '../lib/time';
import { isStandalone } from '../lib/useSwipe';
import { noteOpened } from '../lib/stories';

/** The unread dot, or a check for a read one, each with its word: never colour alone. */
export function ReadMark({ isRead }: { isRead: boolean }) {
  return isRead ? (
    <>
      <Check aria-hidden="true" className="size-4 shrink-0" />
      <span className="sr-only">Read.</span>
    </>
  ) : (
    <>
      <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-accent" />
      <span className="sr-only">Unread.</span>
    </>
  );
}

/** "Source · 8m" for a headline. */
export function HeadlineMeta({ article, now }: { article: EntrySummary; now: number }) {
  return (
    <span className="flex items-center gap-1.5 text-[0.9375rem] text-fg-muted">
      <ReadMark isRead={article.isRead} />
      <span className="min-w-0 truncate font-medium text-accent">{article.feedTitle}</span>
      <span aria-hidden="true">&middot;</span>
      <time dateTime={article.publishedAt} className="shrink-0">
        <span aria-hidden="true">{relativeTime(article.publishedAt, now)}</span>
        <span className="sr-only">{relativeTimeLong(article.publishedAt, now)}</span>
      </time>
    </span>
  );
}

/**
 * A developing-story card in a folder or topic list (TID-089, UX Part B). `item` is the list item that
 * carries `event`. With mark-read-on-scroll on, scrolling past it marks every unread article of the story
 * in this view (Q34), and the card says so.
 */
export function EventCard({
  item,
  story,
  linkFor,
  storyTo,
  now,
  scrollMarks,
}: {
  item: EntrySummary;
  story: DevelopingStory;
  linkFor: (a: { id: string }) => string;
  storyTo: string;
  now: number;
  /** Mark-read-on-scroll is on for this list. */
  scrollMarks: boolean;
}) {
  const state = {
    ...openState(),
    preview: {
      heading: story.heading,
      unread: story.unread,
      total: story.total,
      sources: story.sources,
      newestAt: story.newestAt,
    },
  };
  const read = story.unread === 0;
  const remember = () => fromBreaking.add(story.id);
  return (
    <li data-entry-id={item.id} data-event="true" className="my-3 lg:col-span-full">
      <div
        role="group"
        aria-label={`Developing story, ${plural(story.unread, 'article')}`}
        className="breaking-card"
      >
        <Link
          to={storyTo}
          replace={isStandalone()}
          state={state}
          onClick={remember}
          data-story-link={story.id}
          className="breaking-link block min-h-11 px-4 pb-2.5 pt-2.5 active:bg-sunken"
        >
          <span className="flex items-center gap-1.5 text-sm font-semibold text-fg-muted">
            <Zap aria-hidden="true" className="size-4 shrink-0" />
            Breaking news
          </span>
          <h2
            className={`mt-1 line-clamp-3 break-words text-[1.1875rem] leading-snug ${
              read ? 'font-normal text-fg-muted' : 'font-bold text-fg'
            }`}
          >
            {story.heading}
          </h2>
          <span className="block text-sm text-fg-muted">
            {read ? 'All read here' : `${story.unread} unread here`} &middot;{' '}
            {plural(story.sources, 'source')}
          </span>
          {scrollMarks && !read && (
            <span className="mt-0.5 block text-sm text-fg-muted">
              Scrolling past marks all {story.unread} read
            </span>
          )}
        </Link>
        <ul className="lg:grid lg:grid-cols-3">
          {story.headlines.map((h) => (
            <li key={h.id} className="border-t border-line lg:border-l lg:first:border-l-0">
              <Link
                to={linkFor(h)}
                replace={isStandalone()}
                state={openState()}
                onClick={() => noteOpened(h.id)}
                className="breaking-link block h-full min-h-11 px-4 py-2.5 hover:bg-sunken active:bg-sunken"
              >
                <HeadlineMeta article={h} now={now} />
                <h3
                  className={`line-clamp-2 break-words text-base leading-snug ${
                    h.isRead ? 'font-normal text-fg-muted' : 'font-semibold text-fg'
                  }`}
                >
                  {h.title?.trim() || 'Untitled article'}
                </h3>
              </Link>
            </li>
          ))}
        </ul>
        <Link
          to={storyTo}
          replace={isStandalone()}
          state={state}
          onClick={remember}
          className="breaking-link flex min-h-11 items-center justify-between gap-2 border-t border-line px-4 py-2 text-base font-medium text-accent active:bg-sunken"
        >
          See all {plural(story.total, 'article')}
          <ChevronRight aria-hidden="true" className="size-5 shrink-0" />
        </Link>
      </div>
    </li>
  );
}
