import { forwardRef } from 'react';
import { Link } from 'react-router';
import { ChevronRight, Zap } from 'lucide-react';
import type { DevelopingStory } from '@tidings/shared';
import { openState } from '../lib/articleNav';
import { fromBreaking, newestHeadline, plural } from '../lib/events';
import { relativeTime, relativeTimeLong } from '../lib/time';
import { isStandalone } from '../lib/useSwipe';

const Dot = () => <span aria-hidden="true">&middot;</span>;

/** "latest 8m", read out as "latest 8 minutes ago". */
export function Latest({ at, now }: { at: string; now: number }) {
  return (
    <span>
      <span aria-hidden="true">latest {relativeTime(at, now)}</span>
      <span className="sr-only">latest {relativeTimeLong(at, now)}</span>
    </span>
  );
}

function Row({
  story,
  to,
  now,
  alone,
}: {
  story: DevelopingStory;
  to: string;
  now: number;
  alone: boolean;
}) {
  const read = story.unread === 0;
  const headline = newestHeadline(story);
  return (
    <li
      data-event-id={story.id}
      className="breaking-row border-t border-line lg:border-l lg:first:border-l-0"
    >
      <Link
        to={to}
        replace={isStandalone()}
        state={{
          ...openState(),
          preview: {
            heading: story.heading,
            unread: story.unread,
            total: story.total,
            sources: story.sources,
            newestAt: story.newestAt,
          },
        }}
        onClick={() => fromBreaking.add(story.id)}
        data-story-link={story.id}
        className="breaking-link flex h-full min-h-11 items-start gap-2 px-4 py-2.5 hover:bg-sunken active:bg-sunken"
      >
        <span className="min-w-0 flex-1">
          <h3
            className={`line-clamp-2 break-words text-[1.0625rem] leading-snug ${
              read ? 'font-normal text-fg-muted' : 'font-semibold text-fg'
            }`}
          >
            {story.heading}
          </h3>
          <span className="flex flex-wrap gap-x-1.5 text-sm text-fg-muted">
            <span>{read ? 'All read' : `${story.unread} unread`}</span>
            <Dot />
            <span>{plural(story.sources, 'source')}</span>
            <Dot />
            <Latest at={story.newestAt} now={now} />
          </span>
          {headline && (
            <span
              className={`breaking-headline mt-0.5 block break-words text-[0.9375rem] ${
                alone ? 'lg:line-clamp-2' : 'truncate'
              } ${read ? 'text-fg-muted' : 'text-fg'}`}
            >
              {headline.title?.trim() || 'Untitled article'}
            </span>
          )}
        </span>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-fg-muted" />
      </Link>
    </li>
  );
}

/**
 * The Breaking News section (TID-089, docs/ux/screens/breaking-news.md Part A): one card above the list on
 * All articles, at most three rows. With mark-read-on-scroll on, a row scrolled past marks its story read
 * (the list's observer watches `li[data-event-id]`).
 */
export const BreakingSection = forwardRef<
  HTMLElement,
  { stories: DevelopingStory[]; linkFor: (id: string) => string; now: number }
>(function BreakingSection({ stories, linkFor, now }, ref) {
  return (
    <section ref={ref} aria-labelledby="breaking-title" className="breaking-card mb-2 mt-1">
      <h2
        id="breaking-title"
        className="flex items-center gap-1.5 px-4 pb-1.5 pt-2.5 text-sm font-semibold text-fg-muted"
      >
        <Zap aria-hidden="true" className="size-4 shrink-0" />
        Breaking news
      </h2>
      <ul
        className={
          stories.length === 3
            ? 'lg:grid lg:grid-cols-3'
            : stories.length === 2
              ? 'lg:grid lg:grid-cols-2'
              : ''
        }
      >
        {stories.map((s) => (
          <Row key={s.id} story={s} to={linkFor(s.id)} now={now} alone={stories.length === 1} />
        ))}
      </ul>
    </section>
  );
});
