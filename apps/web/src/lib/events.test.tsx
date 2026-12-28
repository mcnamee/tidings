import { QueryClient } from '@tanstack/react-query';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  DevelopingStory,
  EntriesResponse,
  EntrySummary,
  EventResponse,
} from '@tidings/shared';
import { BreakingSection } from '../lists/BreakingSection';
import { EventCard } from '../lists/EventCard';
import { findRoute } from '../routes/table';
import {
  eventScrollTargets,
  eventWithRead,
  newestHeadline,
  sameReportLabel,
  sameReportRows,
  storyWithRead,
} from './events';
import { applyRead } from './readState';
import { flattenItems, scrollTargets } from './stories';

// TID-089 AC12, AC13 and AC19: the client's rules for developing stories.
afterEach(cleanup);

const entry = (id: string, over: Partial<EntrySummary> = {}): EntrySummary =>
  ({
    id,
    subscriptionId: 's1',
    feedTitle: 'Feed',
    title: `Title ${id}`,
    isRead: false,
    publishedAt: new Date(0).toISOString(),
    imageUrl: null,
    topics: [],
    ...over,
  }) as EntrySummary;
const story = (over: Partial<DevelopingStory> = {}): DevelopingStory => ({
  id: '7',
  heading: 'US strikes on Cuba',
  unread: 4,
  total: 4,
  sources: 2,
  newestAt: new Date(0).toISOString(),
  headlines: [entry('1'), entry('2'), entry('3')],
  members: ['1', '2', '3', '4'].map((id) => ({ id, subscriptionId: 's1', isRead: false })),
  ...over,
});

describe('EVENT_SCROLL_MARKS', () => {
  const s = story();
  it('all (the owner’s choice, Q34) marks every member; shown the headlines; none nothing', () => {
    expect(eventScrollTargets(s).map((t) => t.id)).toEqual(['1', '2', '3', '4']);
    expect(eventScrollTargets(s, 'shown').map((t) => t.id)).toEqual(['1', '2', '3']);
    expect(eventScrollTargets(s, 'none')).toEqual([]);
  });

  it('a card item scrolls past all its members and Previous and Next walk its headlines', () => {
    const item = entry('1', { event: s });
    expect(scrollTargets(item).map((t) => t.id)).toEqual(['1', '2', '3', '4']);
    expect(flattenItems([item, entry('9')]).map((a) => a.id)).toEqual(['1', '2', '3', '9']);
  });
});

describe('read state', () => {
  it('changes the unread count once, for a member that is not a headline too', () => {
    const next = storyWithRead(story(), '4', true);
    expect(next.unread).toBe(3);
    expect(storyWithRead(next, '4', true)).toBe(next);
    expect(storyWithRead(next, 'x', true)).toBe(next);
  });

  it('reaches the section, the card and the story screen', () => {
    const client = new QueryClient();
    const key = ['entries', 'all', null, 'unread'];
    client.setQueryData(key, {
      pages: [{ items: [entry('1', { event: story() })], breaking: [story()] }],
      pageParams: [null],
    });
    client.setQueryData(['event', '7'], {
      ...story(),
      items: [entry('2')],
      storyKeys: [null],
    } as unknown as EventResponse);
    applyRead(client, { id: '2', subscriptionId: 's1' }, true);
    const page = client.getQueryData<{ pages: EntriesResponse[] }>(key)!.pages[0]!;
    expect(page.breaking![0]!.unread).toBe(3);
    expect(page.items[0]!.event!.headlines[1]!.isRead).toBe(true);
    expect(client.getQueryData<EventResponse>(['event', '7'])!.unread).toBe(3);
    expect(
      eventWithRead(client.getQueryData<EventResponse>(['event', '7'])!, '2', true).unread,
    ).toBe(3);
  });
});

describe('the story screen rows', () => {
  it('brackets adjacent reports with the same key, saying articles when a feed repeats', () => {
    const items = [entry('1'), entry('2', { subscriptionId: 's2' }), entry('3'), entry('4')];
    const keys = new Map([
      ['1', 'a'],
      ['2', 'a'],
      ['3', null],
      ['4', 'b'],
    ]);
    const rows = sameReportRows(items, keys);
    expect(rows.map((r) => r.kind)).toEqual(['group', 'one', 'one']);
    expect(sameReportLabel(items.slice(0, 2))).toBe('2 sources, same report');
    expect(sameReportLabel([items[0]!, items[2]!])).toBe('2 articles, same report');
  });

  it('never repeats the heading as the newest headline', () => {
    const s = story({ heading: ' title 1 ' });
    expect(newestHeadline(s)!.id).toBe('2');
    expect(newestHeadline({ heading: 'Title 1', headlines: [entry('1')] })).toBeNull();
  });

  it('routes the screen and an article from it back to the right parent', () => {
    expect(findRoute('/folders/f1/d/7')).toMatchObject({ kind: 'story', parent: '/folders/f1' });
    expect(findRoute('/all/d/7/a/3')).toMatchObject({ kind: 'article', parent: '/all/d/7' });
  });
});

describe('the section and the card', () => {
  const at = Date.now();
  it('section: counts, sources, a link per story, and "All read"', () => {
    render(
      <MemoryRouter>
        <BreakingSection
          stories={[story(), story({ id: '8', heading: 'Other', unread: 0 })]}
          linkFor={(id) => `/all/d/${id}`}
          now={at}
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole('region', { name: 'Breaking news' })).toBeTruthy();
    expect(screen.getByText('4 unread')).toBeTruthy();
    expect(screen.getByText('All read')).toBeTruthy();
    expect(screen.getAllByRole('link')).toHaveLength(2);
  });

  it('card: group name, "See all", and the scroll hint only when scrolling marks', () => {
    const view = vi.fn((scrollMarks: boolean) => (
      <MemoryRouter>
        <ul>
          <EventCard
            item={entry('1')}
            story={story({ total: 52 })}
            linkFor={(a) => `/x/a/${a.id}`}
            storyTo="/x/d/7"
            now={at}
            scrollMarks={scrollMarks}
          />
        </ul>
      </MemoryRouter>
    ));
    const { rerender } = render(view(true));
    expect(screen.getByRole('group', { name: 'Developing story, 4 articles' })).toBeTruthy();
    expect(screen.getByText('See all 52 articles')).toBeTruthy();
    expect(screen.getByText('Scrolling past marks all 4 read')).toBeTruthy();
    rerender(view(false));
    expect(screen.queryByText(/Scrolling past/)).toBeNull();
  });
});
