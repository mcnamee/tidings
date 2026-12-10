/**
 * Where a story's articles go in a grouped list (TID-086, ADR 0024 section 4, spec 8.6). PURE.
 *
 * The rule needs only stored state, so every page of a list reaches the same answer: for each story, take
 * the articles the list would show (in the list's order) and keep the first `maxPanels`. A scanned row that
 * is one of those but not the first is **skipped** (it is a panel in the first one's card, shown on its page
 * or earlier). The first is a **lead** when at least one of the others is still unread; otherwise, and for a
 * row that is not among the first `maxPanels`, it is a **plain row**.
 */
import { STORY_MAX_PANELS } from '@tidings/shared';

/** A scanned list row, in the list's order. */
export interface ScanRow {
  id: number;
  /** The entry's label; null for an article in no story. */
  storyId: number | null;
}

/** One article of a story that the list would show, in the list's order. */
export interface StoryMember {
  id: number;
  /** Unread now (not at the snapshot): decides whether a card is worth showing. */
  unread: boolean;
}

export type Placed =
  { kind: 'plain'; id: number } | { kind: 'lead'; id: number; memberIds: number[] };

export interface Placement {
  items: Placed[];
  /** Scanned rows used up, counting skipped rows after the last item only up to it: the cursor sits on `scan[used - 1]`. */
  used: number;
}

/**
 * Places `scan` (in list order) into at most `limit` items. `members` maps a story to its qualifying
 * articles in list order (the caller sorts them); a story missing from it has none, so its rows are plain.
 */
export function placeRows(
  scan: readonly ScanRow[],
  members: ReadonlyMap<number, readonly StoryMember[]>,
  limit: number,
  maxPanels: number = STORY_MAX_PANELS,
): Placement {
  const items: Placed[] = [];
  let used = 0;
  for (const row of scan) {
    if (items.length >= limit) break;
    used += 1;
    if (row.storyId === null) {
      items.push({ kind: 'plain', id: row.id });
      continue;
    }
    const first = (members.get(row.storyId) ?? []).slice(0, maxPanels);
    const at = first.findIndex((m) => m.id === row.id);
    if (at < 0) {
      // Not among the first maxPanels (an 11th member), or not a member the snapshot knows (it arrived after it).
      items.push({ kind: 'plain', id: row.id });
    } else if (at > 0) {
      // A panel of the card that starts earlier in the list.
      continue;
    } else {
      const others = first.slice(1);
      items.push(
        others.some((m) => m.unread)
          ? { kind: 'lead', id: row.id, memberIds: others.map((m) => m.id) }
          : { kind: 'plain', id: row.id },
      );
    }
  }
  return { items, used };
}
