/**
 * Developing stories on the client (TID-089, ADR 0026, docs/ux/screens/breaking-news.md): the pure rules the
 * section, the card, the story screen, the scroll rule and the reader share.
 */
import { useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  EVENT_SCROLL_MARKS,
  type DevelopingStory,
  type EntrySummary,
  type EventResponse,
} from '@tidings/shared';
import { ApiRequestError, apiGet } from '../api';
import type { Target } from './readState';

export const eventKey = (id: string) => ['event', id] as const;

/**
 * `refetchOnMount`: the story screen fetches again on every visit; the reader above it only reads what is
 * cached (a refetch there could land after its optimistic "read" and undo it).
 */
export function useEvent(
  id: string,
  enabled = true,
  refetchOnMount: boolean | 'always' = 'always',
) {
  return useQuery<EventResponse>({
    queryKey: eventKey(id),
    queryFn: ({ signal }) =>
      apiGet<EventResponse>(`/api/events/${encodeURIComponent(id)}`, { signal }),
    enabled,
    staleTime: 30_000,
    refetchOnMount,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: (count, err) =>
      !(err instanceof ApiRequestError && err.status >= 400 && err.status < 500) && count < 2,
  });
}

/**
 * What scrolling a developing story (a Breaking News row, or an inline card) fully past the top marks read.
 * The owner chose all of it (Q34): `members` are the caller's articles of the story in this view.
 */
export function eventScrollTargets(
  story: Pick<DevelopingStory, 'members' | 'headlines'>,
  mode: typeof EVENT_SCROLL_MARKS = EVENT_SCROLL_MARKS,
): (Target & { isRead: boolean })[] {
  if (mode === 'all') return story.members;
  return mode === 'shown' ? story.headlines : [];
}

/** The story with one article's read state changed; the same object when it holds no such change. */
export function storyWithRead(
  story: DevelopingStory,
  entryId: string,
  isRead: boolean,
): DevelopingStory {
  const differs = (a: { id: string; isRead: boolean }) => a.id === entryId && a.isRead !== isRead;
  const member = story.members.some(differs);
  if (!member && !story.headlines.some(differs)) return story;
  const flip = <T extends { id: string }>(a: T): T => (a.id === entryId ? { ...a, isRead } : a);
  return {
    ...story,
    unread: Math.max(0, story.unread + (member ? (isRead ? -1 : 1) : 0)),
    members: story.members.map(flip),
    headlines: story.headlines.map(flip),
  };
}

/** The same for the story screen's cached response. */
export function eventWithRead(
  data: EventResponse,
  entryId: string,
  isRead: boolean,
): EventResponse {
  if (!data.items.some((i) => i.id === entryId && i.isRead !== isRead)) return data;
  return {
    ...data,
    unread: Math.max(0, data.unread + (isRead ? -1 : 1)),
    items: data.items.map((i) => (i.id === entryId ? { ...i, isRead } : i)),
  };
}

/** The newest headline to show under a section heading: never a repeat of the heading (UX A3). */
export function newestHeadline(
  story: Pick<DevelopingStory, 'heading' | 'headlines'>,
): EntrySummary | null {
  const norm = (s: string | null) => (s ?? '').trim().toLowerCase();
  return story.headlines.find((h) => norm(h.title) !== norm(story.heading)) ?? null;
}

export type ScreenRow =
  { kind: 'one'; item: EntrySummary } | { kind: 'group'; key: string; items: EntrySummary[] };

/** Adjacent rows with the same `storyKey` become one "same report" group (two or more). */
export function sameReportRows(
  items: readonly EntrySummary[],
  keys: ReadonlyMap<string, string | null>,
): ScreenRow[] {
  const rows: ScreenRow[] = [];
  let i = 0;
  while (i < items.length) {
    const first = items[i] as EntrySummary;
    const key = keys.get(first.id) ?? null;
    let j = i + 1;
    while (key !== null && j < items.length && keys.get((items[j] as EntrySummary).id) === key) j++;
    if (key !== null && j - i > 1) rows.push({ kind: 'group', key, items: items.slice(i, j) });
    else rows.push({ kind: 'one', item: first });
    i = j;
  }
  return rows;
}

/** "3 sources, same report", or "articles" when a feed repeats (as TID-086). */
export function sameReportLabel(items: readonly EntrySummary[]): string {
  const feeds = new Set(items.map((i) => i.subscriptionId)).size;
  return `${items.length} ${feeds === items.length ? 'sources' : 'articles'}, same report`;
}

export const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** What the section or card already knows, shown while the story screen loads. */
export type StoryPreview = Pick<
  DevelopingStory,
  'heading' | 'unread' | 'total' | 'sources' | 'newestAt'
>;

// ---- The story screen's visible order, for Previous and Next in an article opened from it -------------

let order: { id: string; ids: string[] } | null = null;
const listeners = new Set<() => void>();
export function publishStoryOrder(id: string, ids: string[]): void {
  if (order?.id === id && order.ids.join() === ids.join()) return;
  order = { id, ids };
  listeners.forEach((l) => l());
}
export function useStoryOrder(id: string): string[] | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => (order?.id === id ? order.ids : null),
    () => null,
  );
}

/** Stories reached from the section or a card in this page life: their screen says "Breaking news". */
export const fromBreaking = new Set<string>();
