import { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Counts, EntriesResponse, EntrySummary, Subscription } from '@tidings/shared';
import {
  COUNTS_KEY,
  SUBSCRIPTIONS_KEY,
  entriesKey,
  isGroupedList,
  refreshOnEnter,
} from './queries';
import { applyRead } from './readState';
import {
  cardArticles,
  flattenItems,
  otherUnreadInCard,
  scrollTargets,
  storyLabel,
} from './stories';

// TID-086: the pure client pieces (the card's articles, the label rule, the cache updates and the switches).

const e = (id: string, over: Partial<EntrySummary> = {}): EntrySummary =>
  ({
    id,
    subscriptionId: `s${id}`,
    isRead: false,
    title: id,
    story: null,
    topics: [],
    hidden: false,
    ...over,
  }) as EntrySummary;
const card = (lead: EntrySummary, ...members: EntrySummary[]): EntrySummary => ({
  ...lead,
  story: { members },
});

describe('the card and its articles', () => {
  it('a card is its lead then its panels; a plain row is just itself', () => {
    const c = card(e('1'), e('2'), e('3'));
    expect(cardArticles(c).map((a) => a.id)).toEqual(['1', '2', '3']);
    expect(cardArticles(e('9')).map((a) => a.id)).toEqual(['9']);
    // Previous and Next walk the lead, then the panels, then the next item.
    expect(flattenItems([e('0'), c, e('4')]).map((a) => a.id)).toEqual(['0', '1', '2', '3', '4']);
  });

  it('"sources" when every article is from its own feed, "articles" when a feed repeats', () => {
    expect(storyLabel([e('1'), e('2'), e('3')]).text).toBe('3 sources');
    expect(storyLabel([e('1'), e('2', { subscriptionId: 's1' })]).text).toBe('2 articles');
    expect(storyLabel([e('1'), e('2', { subscriptionId: 's1' })]).group).toBe('Story, 2 articles');
  });

  it('the label counts reads: "1 read", then "all read"', () => {
    expect(storyLabel([e('1', { isRead: true }), e('2'), e('3')]).text).toBe('3 sources · 1 read');
    const done = storyLabel([e('1', { isRead: true }), e('2', { isRead: true })]);
    expect(done.text).toBe('2 sources · all read');
    expect(done.allRead).toBe(true);
  });
});

describe('the constants flip the behaviours', () => {
  beforeEach(() => vi.resetModules());

  it('GROUP_STORIES = false sends no group parameter and puts none in the key', async () => {
    vi.doMock('@tidings/shared', async (orig) => ({
      ...(await orig<typeof import('@tidings/shared')>()),
      GROUP_STORIES: false,
    }));
    const q = await import('./queries');
    expect(q.isGroupedList('all', 'unread')).toBe(false);
    expect(q.entriesKey('all', null, 'unread').at(-1)).toBe(false);
    vi.doUnmock('@tidings/shared');
  });

  it('STORY_SCROLL_MARKS = lead registers only the lead; story registers every article', async () => {
    const c = card(e('1'), e('2'), e('3'));
    expect(scrollTargets(c).map((a) => a.id)).toEqual(['1', '2', '3']);
    vi.doMock('@tidings/shared', async (orig) => ({
      ...(await orig<typeof import('@tidings/shared')>()),
      STORY_SCROLL_MARKS: 'lead',
    }));
    const s = await import('./stories');
    expect(s.scrollTargets(c).map((a) => a.id)).toEqual(['1']);
    vi.doUnmock('@tidings/shared');
  });

  it('STORY_OPEN_MARKS = story marks the rest of the card when one is opened; the default marks none', async () => {
    const client = new QueryClient();
    client.setQueryData(['entries', 'all', null, 'unread', 'newest', null, false, true], {
      pages: [
        { items: [card(e('1'), e('2'), e('3', { isRead: true }))], nextCursor: null, asOf: '' },
      ],
      pageParams: [null],
    });
    expect(otherUnreadInCard(client, '2')).toEqual([]);
    vi.doMock('@tidings/shared', async (orig) => ({
      ...(await orig<typeof import('@tidings/shared')>()),
      STORY_OPEN_MARKS: 'story',
    }));
    const s = await import('./stories');
    expect(s.otherUnreadInCard(client, '2').map((a) => a.id)).toEqual(['1']);
    vi.doUnmock('@tidings/shared');
  });
});

describe('the list key', () => {
  it('has the group flag, so an ungrouped cached page is never shown as grouped', () => {
    expect(entriesKey('all', null, 'unread')).toEqual([
      'entries',
      'all',
      null,
      'unread',
      'newest',
      null,
      false,
      true,
    ]);
    expect(entriesKey('all', null, 'all').at(-1)).toBe(false);
    expect(entriesKey('feed', 's1', 'unread').at(-1)).toBe(false);
    expect(entriesKey('folder', 'f1', 'unread').at(-1)).toBe(true);
    expect(entriesKey('all', null, 'all', 'newest', null, true).at(-1)).toBe(false);
    expect(isGroupedList('all', 'unread', true)).toBe(false);
  });
});

describe('cache updates reach a card’s panels', () => {
  let client: QueryClient;
  const KEY = ['entries', 'all', null, 'unread', 'newest', null, false, true];
  const items = () => client.getQueryData<{ pages: EntriesResponse[] }>(KEY)!.pages[0]!.items;
  beforeEach(() => {
    client = new QueryClient();
    client.setQueryData(SUBSCRIPTIONS_KEY, [
      { id: 's1', folderId: null },
      { id: 's2', folderId: null },
      { id: 's3', folderId: null },
    ] as Subscription[]);
    client.setQueryData<Counts>(COUNTS_KEY, {
      total: 3,
      folders: {},
      subscriptions: { s1: 1, s2: 1, s3: 1 },
    });
    client.setQueryData(KEY, {
      pages: [
        {
          items: [
            card(
              e('1', { subscriptionId: 's1' }),
              e('2', { subscriptionId: 's2' }),
              e('3', { subscriptionId: 's3' }),
            ),
          ],
          nextCursor: null,
          asOf: '',
        },
      ],
      pageParams: [null],
    });
  });

  it('a read-state change to a panel changes the panel, not the lead, and the count', () => {
    applyRead(client, { id: '2', subscriptionId: 's2' }, true);
    const [lead] = items();
    expect(lead!.isRead).toBe(false);
    expect(lead!.story!.members.map((m) => m.isRead)).toEqual([true, false]);
    expect(client.getQueryData<Counts>(COUNTS_KEY)!.total).toBe(2);
    applyRead(client, { id: '1', subscriptionId: 's1' }, true);
    expect(items()[0]!.isRead).toBe(true);
  });

  it('leaving the list drops a card only when every article of it was read', () => {
    applyRead(client, { id: '1', subscriptionId: 's1' }, true);
    refreshOnEnter(client, KEY, 'unread');
    expect(items()).toHaveLength(1);
    applyRead(client, { id: '2', subscriptionId: 's2' }, true);
    applyRead(client, { id: '3', subscriptionId: 's3' }, true);
    refreshOnEnter(client, KEY, 'unread');
    expect(items()).toHaveLength(0);
  });
});
