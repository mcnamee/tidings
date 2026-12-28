/** One list row of the API (spec 8.5), from a D1 row and the caller's feed label. */
import type { EntrySummary } from '@tidings/shared';
import { toIso, type EntrySummaryRow, type FeedLabel } from '../db';
import { HIDDEN_BY_UNKNOWN } from '../hide/lists';
import { topicSlugs } from '../recommend/topics';

/**
 * `hiddenBy` is the matching rule's ID for a row hidden by a rule (from {@link hiddenByFor}), null for a
 * visible row and for a held one (waiting for topics).
 */
export function summaryOf(
  r: EntrySummaryRow,
  label: FeedLabel,
  hiddenBy?: ReadonlyMap<number, string | null>,
): EntrySummary {
  return {
    id: String(r.entry_id),
    subscriptionId: label.subscriptionId,
    feedTitle: label.title,
    title: r.title,
    author: r.author,
    url: r.url,
    summary: r.summary,
    imageUrl: r.image_url,
    publishedAt: toIso(r.published_at),
    isRead: r.is_read === 1,
    isStarred: r.is_starred === 1,
    topics: topicSlugs(r.topics),
    hidden: r.hidden !== 0,
    hiddenBy: r.hidden === 1 ? (hiddenBy?.get(r.entry_id) ?? HIDDEN_BY_UNKNOWN) : null,
    // TID-086: only a card's lead in a grouped list has a story (set by the list below).
    story: null,
  };
}
