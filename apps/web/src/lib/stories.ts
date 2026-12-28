/**
 * Story cards on the client (TID-086, ADR 0024, docs/ux/screens/story-cards.md). A list item with
 * `story` is a card: the item is the lead and `story.members` are the other panels, in the order the API
 * sends them. Everything here is plain functions, so the list, the reader and the scroll rule share them.
 */
import { useSyncExternalStore } from 'react';
import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import {
  STORY_OPEN_MARKS,
  STORY_SCROLL_MARKS,
  type EntriesResponse,
  type EntrySummary,
  type ReadStateRequest,
  type ReadStateResponse,
} from '@tidings/shared';
import { apiPost } from '../api';
import { eventScrollTargets } from './events';
import { scheduleCountsRefetch, entryKey } from './queries';
import { applyRead } from './readState';
import { toast } from './toast';

export const STORY_READ_ERROR = "Couldn't mark the story as read. Try again.";
export const STORY_UNREAD_ERROR = "Couldn't mark the story as unread. Try again.";
export const STORY_UNDO_ERROR = "Couldn't undo. Your change was kept.";

/**
 * The lead, then the other panels: the articles of one list item. A developing-story card (TID-089) is
 * its headlines, so Previous and Next walk them in order.
 */
export function cardArticles(item: EntrySummary): EntrySummary[] {
  if (item.event) return item.event.headlines;
  return item.story?.members?.length ? [item, ...item.story.members] : [item];
}

/** Every article of a page's items in reading order: Previous and Next walk this (ADR 0024 section 6). */
export function flattenItems(items: readonly EntrySummary[]): EntrySummary[] {
  return items.flatMap(cardArticles);
}

/** What scrolling the item past marks read (`STORY_SCROLL_MARKS`, `EVENT_SCROLL_MARKS`). */
export function scrollTargets(
  item: EntrySummary,
): Pick<EntrySummary, 'id' | 'subscriptionId' | 'isRead'>[] {
  if (item.event) return eventScrollTargets(item.event);
  return STORY_SCROLL_MARKS === 'story' ? cardArticles(item) : [item];
}

export interface StoryLabel {
  count: number;
  /** "sources" when every article is from its own feed, else "articles" (Q25: counts are articles). */
  noun: 'sources' | 'articles';
  read: number;
  /** "3 sources", with the reads: "3 sources · 1 read" / "3 sources · all read". */
  text: string;
  /** "Story, 3 sources". */
  group: string;
  allRead: boolean;
  unread: number;
}

export function storyLabel(articles: readonly EntrySummary[]): StoryLabel {
  const count = articles.length;
  const feeds = new Set(articles.map((a) => a.subscriptionId)).size;
  const noun = feeds === count ? 'sources' : 'articles';
  const read = articles.filter((a) => a.isRead).length;
  const suffix = read === count ? ' · all read' : read > 0 ? ` · ${read} read` : '';
  return {
    count,
    noun,
    read,
    text: `${count} ${noun}${suffix}`,
    group: `Story, ${count} ${noun}`,
    allRead: read === count,
    unread: count - read,
  };
}

/**
 * "Mark story read" / "Mark story unread" (UX B3): every article of the card that is not in that state is
 * changed at once in every cache, then one `read-state` request is sent with those IDs. The same IDs (and
 * only those) come back on Undo. Resolves when the request has settled (never rejects).
 */
export async function markStory(
  client: QueryClient,
  articles: readonly EntrySummary[],
  isRead: boolean,
): Promise<void> {
  const changed = articles.filter((a) => a.isRead !== isRead);
  if (changed.length === 0) return;
  const set = (to: boolean) => {
    for (const a of changed) applyRead(client, a, to);
  };
  for (const a of changed) void client.cancelQueries({ queryKey: entryKey(a.id) });
  set(isRead);
  const send = (to: boolean) =>
    apiPost<ReadStateResponse>('/api/entries/read-state', {
      entryIds: changed.map((a) => a.id),
      isRead: to,
    } satisfies ReadStateRequest);
  try {
    await send(isRead);
  } catch {
    set(!isRead);
    toast.error(isRead ? STORY_READ_ERROR : STORY_UNREAD_ERROR);
    scheduleCountsRefetch(client);
    return;
  }
  scheduleCountsRefetch(client);
  toast.undo(isRead ? 'Story marked as read.' : 'Story marked as unread.', () => {
    set(!isRead);
    void send(!isRead)
      .catch(() => {
        set(isRead);
        toast.error(STORY_UNDO_ERROR);
      })
      .finally(() => scheduleCountsRefetch(client));
  });
}

/**
 * `STORY_OPEN_MARKS = 'story'`: opening one article of a card marks the rest read too. With the default
 * (`'one'`) this does nothing. Returns the other unread articles of the card that holds `entryId`.
 */
export function otherUnreadInCard(client: QueryClient, entryId: string): EntrySummary[] {
  if (STORY_OPEN_MARKS !== 'story') return [];
  for (const [, data] of client.getQueriesData<InfiniteData<EntriesResponse, string | null>>({
    queryKey: ['entries'],
  })) {
    for (const page of data?.pages ?? []) {
      for (const item of page.items) {
        if (item.event) continue;
        const card = cardArticles(item);
        if (card.length > 1 && card.some((a) => a.id === entryId)) {
          return card.filter((a) => a.id !== entryId && !a.isRead);
        }
      }
    }
  }
  return [];
}

// ---- Where each card was left (UX B2) ----------------------------------------------------------------

/** Each card's sideways position, by its lead's entry ID. Kept for the page's life, like the list's scroll. */
const positions = new Map<string, number>();
export const rememberPosition = (leadId: string, left: number) => void positions.set(leadId, left);
export const recalledPosition = (leadId: string): number | undefined => positions.get(leadId);

/** The article the person last opened (also by Previous and Next): its panel is aligned on return. */
let lastOpened: string | null = null;
const listeners = new Set<() => void>();
export function noteOpened(entryId: string | null): void {
  if (lastOpened === entryId) return;
  lastOpened = entryId;
  listeners.forEach((l) => l());
}
export function useLastOpened(): string | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => lastOpened,
    () => null,
  );
}
